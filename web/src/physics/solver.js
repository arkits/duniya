// Contact solver for everything that moves in the city: the player's car,
// parked cars, AI traffic (grid and Sea Link), pedestrians and the player on
// foot.
//
//   const physics = createPhysics({ cars, movers, roadClear, settle,
//                                   crowd, walkers, pedClear, footClear });
//   speed = physics.step(dt, { active, speed, foot });   once per frame, after
//                                    the player car and AI traffic have moved
//
// Who moves what
//   * The player's car is integrated by vehicles/physics.js drive(), which
//     sweeps it against static geometry and other cars (roadClear) and slides.
//     When it is stopped by a car (not a wall) drive() records the velocity it
//     arrived with (userData.physics.hitV); this solver turns that into a
//     momentum exchange and writes the result back with setVelocity().
//   * AI traffic is kinematic: traffic.js / bridge-traffic.js move it along
//     lanes. Its velocity is measured from frame-to-frame displacement. A
//     contact impulse along its heading changes entry.v; one that would throw
//     it sideways or spin it sets entry.knocked and hands the car to this
//     solver until it comes to rest, then sets entry.rejoin so the AI can
//     steer back into lane (or leave a wreck to be recycled).
//   * Parked cars (and a car the player leaves while it is still rolling)
//     are free rigid bodies when awake: tyre friction along and across the
//     heading, yaw damping, swept sub-steps against roadClear, wall bounces
//     with a measured wall normal and sliding, and sleep when at rest.
//
// Contacts are capsule–capsule (the same shapes roadClear blocks), resolved
// with sequential impulses (mass, yaw inertia, restitution falling to zero
// for slow pushes, Coulomb friction) plus split positional correction.
//
// Pedestrians are circles. Moving vehicles are swept against them between
// last frame's pose and this frame's, so even a fast car finds the first
// touch. A hit pushes the person clear of the car, launches them with the
// momentum-exchange speed and reports it: crowd residents through
// crowd.impact(agent, nx, nz, speed) (crowd.js), market walkers and the
// player through the knockdown module. The car loses the matching momentum.
// The player on foot shoulders through residents and walkers: a walking
// bump makes them turn round, a sprint sends them stumbling or down.

import {
  PED_MASS,
  PED_RADIUS,
  G,
  applyImpulse,
  capsuleEnds,
  closestSegments,
  closestT,
  massOf,
  solveContact,
  tyreFriction,
  wrap,
} from "./rigid.js";
import { createGrid } from "./grid.js";
import { createKnockdown } from "./knockdown.js";
import { damageVehicle, emitImpact, scuff } from "../vehicles/damage.js";
import {
  RIDDEN_ANY,
  RIDDEN_SIDE,
  TIP_ANY,
  TIP_SIDE,
  stepTip,
  tipOver,
} from "./tipping.js";
import { ROLL_DV, rollShape, rolled, startRoll, stepRoll } from "./rollover.js";
import { setVelocity } from "../vehicles/physics.js";

export const SKIN = 0.05; // m: capsules closer than reach + SKIN touch
const HIT_SKIN = 0.14; // wider band for a car drive() just stopped short
const SLOP = 0.01; // m of overlap left to the next frame
const TELEPORT = 8; // m per frame: respawns, resets, recycling
const RANGE = 140; // m from the focus within which bodies interact
const SUBSTEP = 0.12; // m max free-body travel per sub-step
const SLEEP_V = 0.06,
  SLEEP_W = 0.04,
  SLEEP_T = 0.35;
const KNOCK_SIDE = 1.1; // m/s lateral kick that throws an AI car off its lane
const KNOCK_SPIN = 0.45; // rad/s
const PED_COOLDOWN = 0.45; // s between reported hits on one person
const PED_RANGE = 90; // m around the focus where people are simulated

const ANGLES = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);

export function createPhysics({
  cars = [],
  movers = [],
  roadClear,
  settle = () => {},
  crowd = () => null,
  walkers = () => [],
  pedClear = () => true,
  footClear = null,
} = {}) {
  const bodies = new Map(); // root -> body
  const knocks = createKnockdown();
  const grid = createGrid(4);
  const lastHit = new WeakMap(); // person -> { t, speed }
  const roadPeople = []; // {x, z, r} for traffic to yield to
  let clock = 0,
    frame = 0,
    lastActive = null,
    footPrev = null;

  const ends = [0, 0, 0, 0],
    ends2 = [0, 0, 0, 0],
    near = [0, 0, 0, 0];

  function bodyFor(root, entry) {
    let b = bodies.get(root);
    if (!b) {
      const m = massOf(root);
      b = {
        root,
        entry,
        mass: m.mass,
        invMass: 1 / m.mass,
        invInertia: 1 / m.inertia,
        half: m.half,
        radius: m.radius,
        x: root.position.x,
        z: root.position.z,
        yaw: root.rotation.y,
        px: root.position.x,
        pz: root.position.z,
        pyaw: root.rotation.y,
        vx: 0,
        vz: 0,
        w: 0,
        free: false, // integrated by this solver
        kind: "parked",
        rest: 0,
        roll: 0.55 * G, // tyre decelerations while free (m/s²)
        slide: 0.85 * G,
        spinDamp: 4,
        hitV: null,
        seen: 0,
      };
      bodies.set(root, b);
    }
    // A carjacked body leaves its traffic entry for the parked list.
    b.entry = entry;
    return b;
  }

  // ---------------------------------------------------------------- moving

  const next = {
    x: 0,
    y: 0,
    z: 0,
    clone() {
      return { x: this.x, y: this.y, z: this.z };
    },
  };
  function poseClear(b, x, z, yaw, solidOnly) {
    const r = b.root;
    const y0 = r.rotation.y;
    r.rotation.y = yaw;
    next.x = x;
    next.y = r.position.y;
    next.z = z;
    const ok = solidOnly
      ? (roadClear.solid ?? roadClear)(r, next)
      : roadClear(r, next);
    r.rotation.y = y0;
    return ok;
  }

  function place(b, x, z, yaw) {
    b.root.position.x = b.x = x;
    b.root.position.z = b.z = z;
    b.root.rotation.y = b.yaw = yaw;
  }

  // Outward wall normal at the body's pose, from which nearby offsets are
  // clear of static geometry. Null when boxed in.
  function wallNormal(b, yaw) {
    let nx = 0,
      nz = 0;
    for (const a of ANGLES) {
      const dx = Math.sin(a),
        dz = Math.cos(a);
      if (poseClear(b, b.x + dx * 0.3, b.z + dz * 0.3, yaw, true)) {
        nx += dx;
        nz += dz;
      }
    }
    const l = Math.hypot(nx, nz);
    return l > 1e-6 ? [nx / l, nz / l] : null;
  }

  // Integrate one free body for dt: tyres, sweeps, walls, cars, sleep.
  function integrate(b, dt) {
    const speed = Math.hypot(b.vx, b.vz) + Math.abs(b.w) * (b.half + b.radius);
    const n = Math.min(24, Math.max(1, Math.ceil((speed * dt) / SUBSTEP)));
    const h = dt / n;
    b.hitV = null;
    // A bike on its side slides on bars, pegs and bodywork; a car off its
    // wheels on doors and roof.
    if (b.root.userData.tip || b.root.userData.roll?.angle > 0.3)
      b.roll = b.slide = 0.5 * G;
    const trapped = !roadClear(b.root, b.root.position);
    for (let i = 0; i < n; i++) {
      tyreFriction(b, b.yaw, h, b.roll, b.slide);
      const dx = b.vx * h,
        dz = b.vz * h,
        dyaw = b.w * h;
      if (!dx && !dz && !dyaw) break;
      if (poseClear(b, b.x + dx, b.z + dz, b.yaw + dyaw, trapped)) {
        place(b, b.x + dx, b.z + dz, b.yaw + dyaw);
        continue;
      }
      if (poseClear(b, b.x + dx, b.z + dz, b.yaw, trapped)) {
        place(b, b.x + dx, b.z + dz, b.yaw);
        b.w *= -0.25;
        continue;
      }
      if (!poseClear(b, b.x + dx, b.z + dz, b.yaw, true)) {
        // A wall: reflect the normal share of the velocity and keep sliding.
        const wn = wallNormal(b, b.yaw);
        if (!wn) {
          b.vx = b.vz = b.w = 0;
          break;
        }
        const vn = b.vx * wn[0] + b.vz * wn[1];
        if (vn < 0) {
          damageVehicle(b.root, -vn, wn[0], wn[1]);
          if (-vn > TIP_ANY)
            knockOver(
              b,
              wn[0] * Math.cos(b.yaw) - wn[1] * Math.sin(b.yaw),
              -vn,
              b.vx,
              b.vz,
            );
          const e = Math.abs(vn) > 2 ? 0.18 : 0;
          b.vx -= (1 + e) * vn * wn[0];
          b.vz -= (1 + e) * vn * wn[1];
          // Scrape: friction on the tangential share, and a twist.
          const tx = -wn[1],
            tz = wn[0],
            vt = b.vx * tx + b.vz * tz,
            loss = Math.min(Math.abs(vt), 0.4 * Math.abs(vn));
          b.vx -= Math.sign(vt) * loss * tx;
          b.vz -= Math.sign(vt) * loss * tz;
          b.w += (Math.sign(vt) * Math.abs(vn) * 0.12) / (b.half + 0.5);
        }
        const mx = b.vx * h,
          mz = b.vz * h;
        if (poseClear(b, b.x + mx, b.z + mz, b.yaw, trapped))
          place(b, b.x + mx, b.z + mz, b.yaw);
        continue;
      }
      // Another vehicle: close the gap, keep the arrival velocity for the
      // contact solver.
      b.hitV ??= { x: b.vx, z: b.vz, w: b.w };
      let lo = 0,
        hi = 1;
      for (let k = 0; k < 5; k++) {
        const mid = (lo + hi) / 2;
        if (poseClear(b, b.x + dx * mid, b.z + dz * mid, b.yaw, false))
          lo = mid;
        else hi = mid;
      }
      if (lo > 0) place(b, b.x + dx * lo, b.z + dz * lo, b.yaw);
      break;
    }
    settle(b.root);
    // Sleep once still for a moment.
    const rolling = b.root.userData.roll && !b.root.userData.roll.done;
    if (
      !rolling &&
      Math.hypot(b.vx, b.vz) < SLEEP_V &&
      Math.abs(b.w) < SLEEP_W
    ) {
      b.rest += dt;
      if (b.rest > SLEEP_T) {
        b.vx = b.vz = b.w = 0;
        b.free = false;
        b.rest = 0;
        if (b.entry) {
          b.entry.knocked = false;
          b.entry.rejoin = true;
          b.entry.v = 0;
        }
      }
    } else b.rest = 0;
  }

  // Two-wheelers (not the one being ridden) go over when shoved. (vx, vz) is
  // the velocity a traffic rider leaves the saddle with (see crowd.js).
  function knockOver(b, side, shove, vx, vz) {
    if (b.kind === "player" || !topple(b.root, side, shove)) return;
    b.root.userData.tip.vx = vx;
    b.root.userData.tip.vz = vz;
    // A bike on its side can't be ridden on along its lane: the solver
    // keeps it until it lies still, then traffic writes it off as a wreck.
    b.free = true;
    b.rest = 0;
    b.roll = 5;
    b.slide = 6;
    if (b.entry) {
      b.entry.knocked = true;
      b.entry.rejoin = false;
    }
  }
  function topple(root, side, shove) {
    if (!root.userData.bike) return false;
    if (!tipOver(root, side || (Math.random() < 0.5 ? -1 : 1), shove))
      return false;
    scuff(root, root.userData.tip.side > 0 ? "right" : "left", 0.12);
    emitImpact({
      root,
      kind: "tip",
      x: root.position.x,
      y: root.position.y,
      z: root.position.z,
      nx: 0,
      nz: 0,
      loss: shove,
      amount: 0,
    });
    return true;
  }

  // A rolling car's corner hitting the road: crush that side or the roof.
  // Corners 0, 1 are on the side it rolls toward, 1, 2 at the roof.
  function landed(b, corner, speed, side) {
    const root = b.root,
      shape = rollShape(root),
      x =
        (corner < 2 ? side : -side) * (corner === 1 || corner === 2 ? 0.7 : 1),
      roof = corner === 1 || corner === 2;
    const rx = Math.cos(b.yaw),
      rz = -Math.sin(b.yaw);
    damageVehicle(
      root,
      2.6 + 1.6 * speed,
      -Math.sign(x) * rx,
      -Math.sign(x) * rz,
      b.x + rx * x * shape.w,
      b.z + rz * x * shape.w,
      { y: roof ? shape.H : 0.5, roof, ground: true },
    );
  }

  // Try to move a body by (dx, dz) without entering static geometry.
  function shift(b, dx, dz) {
    if (!dx && !dz) return true;
    if (!poseClear(b, b.x + dx, b.z + dz, b.yaw, true)) return false;
    place(b, b.x + dx, b.z + dz, b.yaw);
    return true;
  }

  // -------------------------------------------------------------- contacts

  const contacts = [];
  function touch(a, b, skin) {
    capsuleEnds(a.x, a.z, a.yaw, a.half, ends);
    capsuleEnds(b.x, b.z, b.yaw, b.half, ends2);
    const d = closestSegments(
      ends[0],
      ends[1],
      ends[2],
      ends[3],
      ends2[0],
      ends2[1],
      ends2[2],
      ends2[3],
      near,
    );
    const reach = a.radius + b.radius;
    if (d >= reach + skin) return null;
    let nx, nz;
    if (d > 1e-4) {
      nx = (near[0] - near[2]) / d;
      nz = (near[1] - near[3]) / d;
    } else {
      // Segments cross: separate along the centre line.
      nx = a.x - b.x;
      nz = a.z - b.z;
      const l = Math.hypot(nx, nz);
      if (l > 1e-6) {
        nx /= l;
        nz /= l;
      } else {
        nx = Math.cos(a.yaw);
        nz = -Math.sin(a.yaw);
      }
    }
    // Contact point midway between the two surfaces.
    const cx = (near[0] - nx * a.radius + near[2] + nx * b.radius) / 2,
      cz = (near[1] - nz * a.radius + near[3] + nz * b.radius) / 2;
    return { a, b, nx, nz, cx, cz, depth: reach - d };
  }

  // ----------------------------------------------------------- pedestrians

  const people = []; // pooled {kind, ref, x, z, vx, vz, r}
  let peopleUsed = 0;
  function person(kind, ref, x, z) {
    const p = (people[peopleUsed++] ??= {});
    p.kind = kind;
    p.ref = ref;
    p.x = x;
    p.z = z;
    p.vx = 0;
    p.vz = 0;
    p.r = PED_RADIUS;
    p.y = undefined;
    return p;
  }
  function personPos(p) {
    if (p.kind === "agent") return p.ref;
    return p.ref.position;
  }
  function movePerson(p, x, z) {
    const o = personPos(p);
    if (p.kind === "player" && footClear && !footClear({ x, y: o.y, z })) {
      // Still get out of a car body: accept if the static world allows it.
      if (!pedClear(x, z, p.ref)) return false;
    } else if (!pedClear(x, z, p.kind === "agent" ? null : p.ref)) return false;
    o.x = p.x = x;
    o.z = p.z = z;
    return true;
  }

  function react(p, nx, nz, speed, crowdApi) {
    const prev = lastHit.get(p.ref);
    if (prev && clock - prev.t < PED_COOLDOWN && speed < prev.speed + 1.5)
      return false;
    lastHit.set(p.ref, { t: clock, speed, vx: nx * speed, vz: nz * speed });
    if (p.kind === "agent") crowdApi?.impact?.(p.ref, nx, nz, speed);
    else knocks.hit(p.ref, nx, nz, speed, p.kind === "walker");
    return true;
  }

  // A person's own velocity: residents are assumed to fly off at the speed
  // we gave them and skid to a stop; knocked walkers carry their slide.
  function personVelocity(p) {
    const k = p.kind !== "agent" ? knocks.state(p.ref) : null;
    if (k) {
      p.vx += k.vx;
      p.vz += k.vz;
      return;
    }
    // Live agents publish their walking velocity. Fall back to a decaying
    // impact estimate for a thrown resident or a simpler crowd adapter.
    if (p.kind === "agent" && p.ref.moving) {
      p.vx = p.ref.vx ?? 0;
      p.vz = p.ref.vz ?? 0;
      return;
    }
    const h = lastHit.get(p.ref);
    if (!h) return;
    const left = h.speed - 6.5 * (clock - h.t);
    if (left <= 0) return;
    p.vx += (h.vx * left) / h.speed;
    p.vz += (h.vz * left) / h.speed;
  }

  function gatherPeople(fx, fz, foot, crowdApi) {
    peopleUsed = 0;
    grid.clear();
    roadPeople.length = 0;
    const agents = crowdApi?.agents;
    if (agents)
      for (const a of agents) {
        if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.z)) continue;
        if (Math.abs(a.x - fx) > PED_RANGE || Math.abs(a.z - fz) > PED_RANGE)
          continue;
        const p = person("agent", a, a.x, a.z);
        p.y = a.y;
        grid.insert(p, a.x, a.z);
      }
    for (const h of walkers() ?? []) {
      const root = h.root ?? h;
      if (!root || root.visible === false) continue;
      const q = root.position;
      if (Math.abs(q.x - fx) > PED_RANGE || Math.abs(q.z - fz) > PED_RANGE)
        continue;
      const p = person("walker", root, q.x, q.z);
      p.y = q.y;
      grid.insert(p, q.x, q.z);
    }
    if (foot?.root) {
      const q = foot.root.position;
      const p = person("player", foot.root, q.x, q.z);
      p.y = q.y;
      p.vx = foot.vx;
      p.vz = foot.vz;
      grid.insert(p, q.x, q.z);
    }
    for (let i = 0; i < peopleUsed; i++) {
      const p = people[i];
      personVelocity(p);
      roadPeople.push({ x: p.x, z: p.z, r: p.r });
    }
  }

  // Sweep a vehicle body from its previous pose to its current one against
  // the people grid; resolve each first touch.
  function sweepPeople(b, crowdApi) {
    let safe = 1;
    const dx = b.x - b.px,
      dz = b.z - b.pz,
      dyaw = wrap(b.yaw - b.pyaw);
    const travel = Math.hypot(dx, dz) + Math.abs(dyaw) * (b.half + b.radius);
    const moving = Math.hypot(b.vx, b.vz) > 0.15 || Math.abs(b.w) > 0.1;
    if (!moving && travel < 0.01) return;
    const k = Math.min(16, Math.max(1, Math.ceil(travel / 0.25)));
    const R = b.radius + PED_RADIUS;
    const pad = b.half + R;
    grid.query(
      Math.min(b.x, b.px) - pad,
      Math.min(b.z, b.pz) - pad,
      Math.max(b.x, b.px) + pad,
      Math.max(b.z, b.pz) + pad,
      (p) => {
        if (p.y !== undefined && Math.abs(p.y - b.root.position.y) > 2.2)
          return;
        // A rider coming off starts out inside their own bike.
        if (p.ref.bike === b.root && p.ref.mode === "fallen") return;
        // First touching sub-pose along the sweep.
        let hit = -1,
          nx = 0,
          nz = 0;
        for (let i = 1; i <= k; i++) {
          const f = i / k;
          capsuleEnds(
            b.px + dx * f,
            b.pz + dz * f,
            b.pyaw + dyaw * f,
            b.half,
            ends,
          );
          const t = closestT(p.x, p.z, ends[0], ends[1], ends[2], ends[3]);
          const qx = ends[0] + (ends[2] - ends[0]) * t,
            qz = ends[1] + (ends[3] - ends[1]) * t;
          const d = Math.hypot(p.x - qx, p.z - qz);
          if (d < R) {
            hit = i;
            if (d > 1e-3) {
              nx = (p.x - qx) / d;
              nz = (p.z - qz) / d;
            } else {
              const v = Math.hypot(b.vx, b.vz);
              nx = v ? b.vx / v : -Math.sin(b.yaw);
              nz = v ? b.vz / v : -Math.cos(b.yaw);
            }
            break;
          }
        }
        if (hit < 0) return;
        // Vehicle surface velocity at the contact.
        capsuleEnds(b.x, b.z, b.yaw, b.half, ends);
        const t = closestT(p.x, p.z, ends[0], ends[1], ends[2], ends[3]);
        const qx = ends[0] + (ends[2] - ends[0]) * t,
          qz = ends[1] + (ends[3] - ends[1]) * t;
        const cx = qx + nx * b.radius,
          cz = qz + nz * b.radius;
        const rx = cx - b.x,
          rz = cz - b.z;
        const vpx = b.vx + b.w * rz - p.vx,
          vpz = b.vz - b.w * rx - p.vz;
        const vn = vpx * nx + vpz * nz;
        // Push the person clear of the car where it is now.
        const ox = p.x - qx,
          oz = p.z - qz,
          od = Math.hypot(ox, oz);
        let ux = nx,
          uz = nz;
        if (od > 1e-3 && ox * nx + oz * nz > 0) {
          ux = ox / od;
          uz = oz / od;
        }
        if (od < R + 0.01) {
          const tx = qx + ux * (R + 0.02),
            tz = qz + uz * (R + 0.02);
          if (!movePerson(p, tx, tz) && dx * nx + dz * nz >= 0) {
            // Do not advance through a person who cannot move out of the
            // way. Retain the last clear sample even on a long frame.
            safe = Math.min(safe, (hit - 1) / k);
          }
        }
        if (vn <= 0.05) return;
        const m = b.mass,
          e = 0.12;
        const along = (1 + e) * vn * (m / (m + PED_MASS));
        // Dragged along by the car's sliding surface, up to friction.
        const tx = -nz,
          tz = nx,
          vt = vpx * tx + vpz * tz;
        const drag = Math.max(-0.5 * along, Math.min(0.5 * along, vt * 0.5));
        const lx = nx * along + tx * drag,
          lz = nz * along + tz * drag;
        const speed = Math.hypot(lx, lz);
        react(p, lx / speed, lz / speed, speed, crowdApi);
        // Equal and opposite on the car.
        if (b.free || b.kind === "player")
          applyImpulse(b, -lx * PED_MASS, -lz * PED_MASS, rx, rz);
        else if (b.entry && typeof b.entry.v === "number")
          b.entry.v = Math.max(0, b.entry.v - (speed * PED_MASS) / m);
      },
    );
    if (safe < 1) {
      place(b, b.px + dx * safe, b.pz + dz * safe, b.pyaw + dyaw * safe);
      b.vx = b.vz = b.w = 0;
      if (b.entry) {
        b.entry.v = 0;
        if (!b.free) b.entry.rejoin = true;
      }
      if (b.kind === "player") {
        setVelocity(b.root, 0, 0);
        b.root.userData.physics.spin = 0;
      }
      settle(b.root);
    }
  }

  // The player on foot against residents and walkers: shoulder through.
  function footPeople(foot, crowdApi) {
    if (!foot?.root) return;
    const q = foot.root.position;
    const R = 2 * PED_RADIUS + 0.04;
    grid.query(q.x - R, q.z - R, q.x + R, q.z + R, (p) => {
      if (p.kind === "player") return;
      const seated = p.kind === "agent" && p.ref.seated;
      if (
        p.y != null &&
        (q.y - p.y > (seated ? 0.99 : 1.75) || p.y - q.y > 1.75)
      )
        return;
      const dx = p.x - q.x,
        dz = p.z - q.z,
        d = Math.hypot(dx, dz);
      if (d >= R) return;
      const nx = d > 1e-4 ? dx / d : Math.sin(foot.root.rotation.y),
        nz = d > 1e-4 ? dz / d : Math.cos(foot.root.rotation.y);
      const closing = (foot.vx - p.vx) * nx + (foot.vz - p.vz) * nz;
      // Picnickers and stall workers hold their ground. Blocked walkers
      // also transfer the correction back to the player instead of letting
      // the player squeeze them through a counter or a wall.
      const anchored =
        seated || p.ref.role === "vendor" || p.ref.role === "seller";
      const overlap = 2 * PED_RADIUS - d;
      if (overlap <= 0) return;
      if (anchored || !movePerson(p, p.x + nx * overlap, p.z + nz * overlap)) {
        const next = { x: q.x - nx * overlap, y: q.y, z: q.z - nz * overlap };
        if (footClear ? footClear(next) : pedClear(next.x, next.z, foot.root)) {
          q.x = next.x;
          q.z = next.z;
        }
      }
      // Walking into someone is a bump they turn round at; a sprint
      // sends them stumbling and can floor them.
      if (!anchored && closing > 0.5)
        react(
          p,
          nx,
          nz,
          closing > 2.2 ? closing * 0.62 : Math.min(0.9, closing * 0.45),
          crowdApi,
        );
    });
  }

  // Vehicles moving into the player on foot (or anyone) are handled by
  // sweepPeople; this only measures the player's own walking velocity.
  function footVelocity(foot, dt) {
    if (!foot?.root) {
      footPrev = null;
      return foot;
    }
    const q = foot.root.position;
    let vx = 0,
      vz = 0;
    if (footPrev && footPrev.root === foot.root) {
      vx = (q.x - footPrev.x) / dt;
      vz = (q.z - footPrev.z) / dt;
      if (Math.hypot(vx, vz) * dt > 2) vx = vz = 0; // teleport
    }
    footPrev = { root: foot.root, x: q.x, z: q.z };
    return { root: foot.root, vx: foot.vx ?? vx, vz: foot.vz ?? vz };
  }

  // ------------------------------------------------------------------ step

  const list = [],
    dynamic = [];
  function step(dt, { active = null, speed = 0, foot = null } = {}) {
    if (!(dt > 0)) return speed;
    dt = Math.min(dt, 0.1);
    clock += dt;
    frame++;
    const crowdApi = crowd?.() ?? null;
    const focus = active?.position ?? foot?.root?.position ?? { x: 0, z: 0 };
    foot = footVelocity(foot, dt);

    // 1. Bodies and their velocities going into this frame.
    list.length = 0;
    dynamic.length = 0;
    const visit = (root, entry) => {
      if (!root || (root.visible === false && !entry?.knocked)) return;
      const p = root.position;
      if (
        Math.abs(p.x - focus.x) > RANGE ||
        Math.abs(p.z - focus.z) > RANGE ||
        p.y < -100 // traffic.js hides dead cars far below
      ) {
        // Left behind mid-slide: hand it back to its AI as it lies.
        if (entry?.knocked) {
          entry.knocked = false;
          entry.rejoin = true;
          entry.v = 0;
          const b = bodies.get(root);
          if (b) b.free = false;
        }
        return;
      }
      const b = bodyFor(root, entry);
      // Only this solver moves a free body: if something else put it
      // somewhere (a reset, a respawn), it starts again at rest.
      if (
        b.free &&
        b.seen === frame - 1 &&
        (p.x !== b.px || p.z !== b.pz || root.rotation.y !== b.pyaw)
      ) {
        b.free = false;
        b.vx = b.vz = b.w = 0;
        if (entry) entry.knocked = false;
      }
      b.x = p.x;
      b.z = p.z;
      b.yaw = root.rotation.y;
      // Not seen last frame (out of range, hidden) or moved implausibly far:
      // start its history afresh.
      const stale = b.seen !== frame - 1;
      b.seen = frame;
      const jump = Math.hypot(b.x - b.px, b.z - b.pz);
      if (stale || jump > TELEPORT) {
        b.px = b.x;
        b.pz = b.z;
        b.pyaw = b.yaw;
        b.vx = b.vz = b.w = 0;
        b.free = false;
        b.rest = 0;
        if (entry) entry.knocked = false;
      }
      b.hitV = null;
      // The player's car is driven, unless it is rolling over or lies on
      // its side or roof: then it is a free body like any other.
      if (root === active && !rolled(root)) {
        b.kind = "player";
        b.free = false;
        const st = root.userData.physics ?? {};
        const lat = st.lat ?? 0;
        b.vx = -Math.sin(b.yaw) * speed + Math.cos(b.yaw) * lat;
        b.vz = -Math.cos(b.yaw) * speed - Math.sin(b.yaw) * lat;
        b.w = wrap(b.yaw - b.pyaw) / dt;
        if (st.hitV) b.hitV = st.hitV;
        dynamic.push(b);
      } else if (entry && !entry.knocked) {
        b.kind = "ai";
        b.free = false;
        b.vx = (b.x - b.px) / dt;
        b.vz = (b.z - b.pz) / dt;
        b.w = wrap(b.yaw - b.pyaw) / dt;
      } else {
        if (b.kind === "player" && root === lastActive) {
          // Left while rolling: coast on, no handbrake.
          const st = root.userData.physics;
          if (st && Math.abs(st.speed ?? 0) > 0.8) {
            const lat = st.lat ?? 0;
            b.free = true;
            b.rest = 0;
            b.vx = -Math.sin(b.yaw) * st.speed + Math.cos(b.yaw) * lat;
            b.vz = -Math.cos(b.yaw) * st.speed - Math.sin(b.yaw) * lat;
            b.w = 0;
            b.roll = root.userData?.bike ? 5 : 1.2;
            b.slide = root.userData?.bike ? 6 : 0.85 * G;
          }
        }
        b.kind = entry ? "ai" : "parked";
        if (b.free) dynamic.push(b);
        else if (!entry) b.vx = b.vz = b.w = 0;
      }
      list.push(b);
    };
    for (const root of cars) visit(root, null);
    for (const t of movers) if (t && t.live !== false) visit(t.root, t);
    lastActive = active;

    // 2. Velocity solve at the poses everything reached this frame: anything
    // driven or free against everything nearby.
    findContacts(true);
    // A body drive() stopped against a car arrives with the velocity it had
    // before the stop.
    const before = new Map();
    for (const c of contacts)
      for (const b of [c.a, c.b])
        if (!before.has(b)) {
          if (b.hitV) {
            b.vx = b.hitV.x;
            b.vz = b.hitV.z;
            b.w = b.hitV.w ?? b.w;
          }
          before.set(b, { vx: b.vx, vz: b.vz, w: b.w });
        }
    for (const b of dynamic)
      if (!before.has(b)) before.set(b, { vx: b.vx, vz: b.vz, w: b.w });
    for (let it = 0; it < 6; it++)
      for (const c of contacts)
        c.impulse =
          (c.impulse ?? 0) +
          solveContact(c.a, c.b, c.nx, c.nz, c.cx, c.cz, 0.35, 0.2);
    for (const { a, b, impulse, nx, nz, cx, cz } of contacts) {
      damageVehicle(a.root, impulse * a.invMass, nx, nz, cx, cz);
      damageVehicle(b.root, impulse * b.invMass, -nx, -nz, cx, cz);
    }

    // 3. Struck traffic either takes the kick along its lane or is thrown
    // out of it; struck parked cars wake up.
    for (const b of list) {
      const was = before.get(b);
      if (!was) continue;
      const dvx = b.vx - was.vx,
        dvz = b.vz - was.vz,
        dw = b.w - was.w;
      // A hard sideways blow trips a car over its far wheels.
      const sideways = dvx * Math.cos(b.yaw) - dvz * Math.sin(b.yaw);
      if (
        !b.root.userData.bike &&
        Math.abs(sideways) > ROLL_DV &&
        startRoll(b.root, sideways, Math.abs(sideways) - ROLL_DV * 0.4)
      ) {
        b.free = true;
        b.rest = 0;
        if (b.kind === "player") b.kind = "parked";
        if (b.entry) {
          b.entry.knocked = true;
          b.entry.rejoin = false;
        }
      }
      if (b.kind === "player") continue;
      if (b.root.userData.bike) {
        const side = dvx * Math.cos(b.yaw) - dvz * Math.sin(b.yaw),
          ridden = b.kind === "ai";
        if (
          Math.abs(side) > (ridden ? RIDDEN_SIDE : TIP_SIDE) ||
          Math.hypot(dvx, dvz) > (ridden ? RIDDEN_ANY : TIP_ANY)
        )
          // The rider keeps going as the bike is stopped or shoved from
          // under them, and takes part of the blow.
          knockOver(
            b,
            side,
            Math.hypot(dvx, dvz),
            was.vx + 0.6 * dvx,
            was.vz + 0.6 * dvz,
          );
      }
      if (b.free) continue;
      if (Math.abs(dvx) + Math.abs(dvz) + Math.abs(dw) < 1e-4) continue;
      if (b.kind === "ai") {
        const fx = -Math.sin(b.yaw),
          fz = -Math.cos(b.yaw);
        const along = dvx * fx + dvz * fz,
          side = -dvx * fz + dvz * fx;
        const v = (b.entry.v ?? 0) + along;
        if (
          Math.abs(side) > KNOCK_SIDE ||
          Math.abs(dw) > KNOCK_SPIN ||
          v < -1
        ) {
          // Thrown out of lane: a free body from here, carrying its lane
          // speed plus the kick.
          b.entry.knocked = true;
          b.entry.rejoin = false;
          b.free = true;
          b.rest = 0;
          b.roll = 0.75 * G; // the driver stands on the brakes
          b.slide = 0.85 * G;
        } else b.entry.v = Math.max(0, v);
      } else if (Math.hypot(b.vx, b.vz) > 0.02 || Math.abs(b.w) > 0.02) {
        b.free = true;
        b.rest = 0;
        b.roll = b.root.userData?.bike ? 5 : 0.55 * G; // handbrake on
        b.slide = b.root.userData?.bike ? 6 : 0.85 * G;
      }
    }

    // 4. Integrate free bodies (swept against the world and other cars), and
    // let toppled bikes finish falling.
    for (const b of list)
      if (b.root.userData.tip && b.kind !== "player") stepTip(b.root, dt);
    for (const b of list) {
      const roll = b.root.userData.roll;
      if (!roll || roll.done) continue;
      const travel = stepRoll(b.root, dt, (corner, speed) =>
        landed(b, corner, speed, roll.side),
      );
      // Rolling over a corner carries the body sideways.
      shift(b, Math.cos(b.yaw) * travel, -Math.sin(b.yaw) * travel);
      b.free = true;
      b.rest = 0;
    }
    for (const b of list)
      if (b.free) {
        integrate(b, dt);
        if (!dynamic.includes(b)) dynamic.push(b);
      }

    // 5. Positional correction of what still overlaps, split by inverse mass
    // among bodies that may be moved (AI on rails only moves through speed).
    findContacts(false);
    for (const c of contacts) {
      const depth = c.depth - SLOP;
      if (depth <= 0) continue;
      const wa = c.a.kind === "ai" && !c.a.free ? 0 : c.a.invMass,
        wb = c.b.kind === "ai" && !c.b.free ? 0 : c.b.invMass,
        sum = wa + wb;
      if (!sum) continue;
      const k = (0.8 * depth) / sum;
      const okA = shift(c.a, c.nx * k * wa, c.nz * k * wa);
      const okB = shift(c.b, -c.nx * k * wb, -c.nz * k * wb);
      // One side against a wall: the other takes the whole correction.
      if (!okA && wb) shift(c.b, -c.nx * k * wa, -c.nz * k * wa);
      if (!okB && wa) shift(c.a, c.nx * k * wb, c.nz * k * wb);
    }

    // 6. People.
    gatherPeople(focus.x, focus.z, foot, crowdApi);
    if (grid.size)
      for (const b of list) {
        if (b.kind === "ai" && !b.free && Math.hypot(b.vx, b.vz) < 0.3)
          continue;
        sweepPeople(b, crowdApi);
      }
    footPeople(foot, crowdApi);
    if (footPrev) {
      footPrev.x = foot.root.position.x;
      footPrev.z = foot.root.position.z;
    }
    knocks.update(dt, (root, q) =>
      foot?.root === root && footClear
        ? footClear({ x: q.x, y: root.position.y, z: q.z })
        : pedClear(q.x, q.z, root),
    );

    // 7. The player's car takes its new velocity.
    let out = speed;
    for (const b of dynamic) {
      if (b.kind !== "player") continue;
      const was = before.get(b);
      const dv = Math.hypot(b.vx - was.vx, b.vz - was.vz);
      if (dv > 1e-4 || Math.abs(b.w - was.w) > 1e-4) {
        out = setVelocity(b.root, b.vx, b.vz, b.w - was.w);
        const st = b.root.userData.physics;
        st.impact = Math.max(st.impact ?? 0, dv);
        // The world velocity change, so a rider can tell a sideways
        // blow (traffic ploughing into them) from a head-on stop.
        st.shove = { x: b.vx - was.vx, z: b.vz - was.vz };
      }
    }

    // 8. Remember poses for next frame's velocities and sweeps.
    for (const b of list) {
      b.x = b.root.position.x;
      b.z = b.root.position.z;
      b.yaw = b.root.rotation.y;
      b.px = b.x;
      b.pz = b.z;
      b.pyaw = b.yaw;
    }
    if (active?.userData.physics) active.userData.physics.hitV = null;
    return out;
  }

  // Contacts between driven/free bodies and everything else near them.
  // `wide`: use the wider skin for bodies stopped short this frame.
  function findContacts(wide) {
    contacts.length = 0;
    for (let i = 0; i < dynamic.length; i++) {
      const a = dynamic[i];
      for (const b of list) {
        if (b === a) continue;
        const j = dynamic.indexOf(b);
        if (j >= 0 && j < i) continue; // pair already seen from b's side
        if (Math.abs(b.root.position.y - a.root.position.y) > 3) continue;
        const lim = a.half + b.half + a.radius + b.radius + HIT_SKIN;
        if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > lim * lim) continue;
        const skin = wide && (a.hitV || b.hitV) ? HIT_SKIN : SKIN;
        const c = touch(a, b, skin);
        if (c) contacts.push(c);
      }
    }
  }

  return {
    step,
    knocks,
    // Knock a two-wheeler over (also one the player just came off).
    topple,
    bodies,
    // People near the player, for traffic to yield to (refreshed each step).
    get people() {
      return roadPeople;
    },
    // Is this person (walker root / player root) off their feet?
    busy: (root) => knocks.busy(root),
    reset() {
      for (const b of bodies.values()) {
        b.vx = b.vz = b.w = 0;
        b.free = false;
        b.rest = 0;
        if (b.entry) b.entry.knocked = false;
      }
      knocks.reset();
      roadPeople.length = 0;
      lastActive = null;
      footPrev = null;
    },
  };
}
