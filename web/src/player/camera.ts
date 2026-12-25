// Collision-aware third-person chase camera.
//
// The boom runs from a focus point (player chest / car roof) back along the
// yaw/pitch direction. Each frame it is swept against:
//   - blocks   [x, z, w, d]   building footprints, without a top for whoever is
//                              on the street; from a roof only `walls` count
//   - vehicles cars[] + traffic[].root, oriented boxes from rotation.y/userData.half
//   - posts    [x, z]         poles/trunks; the camera is pushed sideways out of them
// Every obstacle is inflated by the near-plane radius, so the clip plane never
// cuts into geometry. Low obstacles (vehicles) are cleared by lifting the boom
// over them instead of pulling the camera into the player's back. The active
// vehicle is never swept (the focus is inside it); instead the camera is kept
// beyond the point where the boom exits that vehicle's box.

import { rushOf } from "../vehicles/handling.ts";
import type { TrafficEntry, Vehicle, Point } from "../types/vehicles.ts";
import type { Post } from "../physics/props.ts";
import type { Vector3 } from "three";
import type { PerspectiveCamera } from "three";

/** Distance to the nearest streamed building along a ray. */
type Walls = (o: Point, d: Point, reach: number, padding: number) => number;
interface ChaseOptions {
  blocks?: number[][];
  cars?: Vehicle[];
  traffic?: TrafficEntry[];
  posts?: Post[];
  walking?: typeof ON_FOOT;
  ground?: (x: number, z: number, r: number, feet: number) => number;
  walls?: Walls | null;
}

const ON_FOOT = { height: 1.16, dist: 4.38 };
// Riding sits a little closer and higher so the bike fills the lower frame
// like the Sea Link reference; FOV ~50 matches the concept framing.
const RIDING = { height: 1.6, dist: 4.6 };
const DRIVING = { height: 1.24, dist: 7.4 };
const TRUCK = { height: 2.94, dist: 10.8 };
/** Not lorries, but too tall or long to see past from a car's distance. */
const TALL = new Set(["Ambulance", "Traveller", "Loader"]);
const FOV = 50;
// At speed the lens widens while the boom shortens: the vehicle keeps its
// size on screen and the street rushes past it.
const RUSH = { fov: 17, dist: 0.16, height: 0.22 };
const KICK = 0.22; // degrees wider per m/s² of acceleration
const TRAIL = 0.055; // m the boom is left behind per m/s²
const NEAR_R = 0.2; // camera sphere: covers the near-plane corners with margin
// Vehicles: on-foot focus may be 1.12 m from a taxi's axis (clearOnFoot), only
// 7 cm off the mirrors, so their inflation must stay below that gap.
const CAR_R = 0.06;
const ALOFT = 5; // m, a focus no street reaches
const POST_R = 0.3; // post radius incl. trunk bend near the ground + camera radius
// Measured from public/kaali.glb and public/auto.glb.
const TAXI = { halfW: 1.05, extraL: 1.0, top: 1.7 }; // extraL: beyond userData.half
const AUTO = { halfW: 0.92, extraL: 0.78, top: 1.96 };
export const carDims = (car: Vehicle) =>
  (car.userData?.half ?? 1.19) < 1 ? AUTO : TAXI;
const MAX_PITCH = 1.52; // only reached by lifting over a vehicle you hug
const LIFTS = [0, 0.1, 0.2, 0.32, 0.46, 0.62, 0.8, 1.0, 1.2, 1.45];

const damp = (a: number, b: number, rate: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-rate * dt));

/** Ray (origin o, unit dir d) vs xz-rectangle [x0,x1]x[z0,z1] of infinite height. */
function slab2(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
) {
  let t0 = -Infinity,
    t1 = Infinity;
  for (const [o, d, lo, hi] of [
    [ox, dx, x0, x1],
    [oz, dz, z0, z1],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
    } else {
      let a = (lo - o) / d,
        b = (hi - o) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** Ray vs a yaw-rotated vehicle box, returns [enter, exit] or null. */
function carHit(car: Vehicle, o: Point, d: Point, r: number) {
  const ry = car.rotation?.y ?? 0,
    c = Math.cos(ry),
    s = Math.sin(ry),
    px = o.x - car.position.x,
    pz = o.z - car.position.z;
  // world -> local for a rotation about +Y
  const lx = px * c - pz * s,
    lz = px * s + pz * c,
    ldx = d.x * c - d.z * s,
    ldz = d.x * s + d.z * c;
  const dim = carDims(car),
    hw = (car.userData?.halfWidth ?? dim.halfW) + r,
    hl =
      (car.userData?.half ?? 1.19) +
      (car.userData?.model ? car.userData.halfWidth : dim.extraL)! +
      r;
  const hit = slab2(lx, lz, ldx, ldz, -hw, hw, -hl, hl);
  if (!hit) return null;
  let [t0, t1] = hit;
  const y0 = (car.position.y ?? 0) - r,
    y1 = (car.position.y ?? 0) + (car.userData?.height ?? dim.top) + r;
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < y0 || o.y > y1) return null;
  } else {
    let a = (y0 - o.y) / d.y,
      b = (y1 - o.y) / d.y;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  return t0 <= t1 ? [t0, t1] : null;
}

export function createChaseCamera(
  camera: PerspectiveCamera,
  {
    blocks = [],
    cars = [],
    traffic = [],
    posts = [],
    walking = ON_FOOT,
    ground = () => 0,
    // (origin, direction, reach, padding) => distance to a streamed building
    walls = null,
  }: ChaseOptions = {},
) {
  let fresh = true,
    zoom = 0,
    desiredZoom = 0,
    dist = walking.dist,
    lift = 0,
    liftTarget = 0,
    focusY = walking.height,
    fx = 0,
    fz = 0,
    blend = 0, // >0 while easing the focus between player and vehicle
    trail = 0, // m the vehicle has pulled ahead of the camera
    lastActive: Vehicle | null = null;

  const vehicles = (focus: Point, reach: number) => {
    const out: Vehicle[] = [];
    const add = (v: Vehicle | undefined) => {
      if (!v || !v.position) return;
      const dx = v.position.x - focus.x,
        dz = v.position.z - focus.z;
      if (dx * dx + dz * dz < reach * reach) out.push(v);
    };
    for (const c of cars) add(c);
    for (const t of traffic) add(t.root ?? t);
    return out;
  };

  /** Free boom length along d, split by what stops it. */
  function sweep(
    o: Point,
    d: Point,
    near: Vehicle[],
    active: Vehicle | null,
    rMargin = 0,
  ) {
    let wall = Infinity,
      car = Infinity;
    const r = NEAR_R + rMargin;
    for (let i = 0; o.y < ALOFT && i < blocks.length; i++) {
      const b = blocks[i],
        x = b[0] - r,
        z = b[1] - r;
      const h = slab2(
        o.x,
        o.z,
        d.x,
        d.z,
        x,
        x + b[2] + 2 * r,
        z,
        z + b[3] + 2 * r,
      );
      if (h && h[1] > 0) wall = Math.min(wall, Math.max(0, h[0]));
    }
    if (walls) wall = Math.min(wall, walls(o, d, 14, r));
    let exit = 0;
    for (const v of near) {
      if (v === active) {
        const h = carHit(v, o, d, CAR_R);
        if (h && h[1] > 0) exit = Math.max(exit, h[1]);
        continue;
      }
      const h = carHit(v, o, d, CAR_R + rMargin);
      // Ray starting inside a (non-active) box: ignore it rather than collapse to 0.
      if (h && h[0] > 0) car = Math.min(car, h[0]);
    }
    if (d.y < -1e-6)
      wall = Math.min(wall, (o.y - ground(o.x, o.z, 0, o.y) - NEAR_R) / -d.y);
    return { wall, car, free: Math.min(wall, car), exit };
  }

  const dirOf = (yaw: number, p: number) => ({
    x: Math.sin(yaw) * Math.cos(p),
    y: Math.sin(p),
    z: Math.cos(yaw) * Math.cos(p),
  });

  function chooseLift(
    o: Point,
    yaw: number,
    pitch: number,
    ideal: number,
    near: Vehicle[],
    active: Vehicle | null,
  ) {
    // A lift is acceptable when no vehicle is what limits the boom and the
    // camera would sit outside the active vehicle. Going *below* the current
    // target needs extra clearance, so a car on the boundary can't flicker it.
    let best = null,
      bestFree = -1;
    for (const L of LIFTS) {
      const p = Math.min(MAX_PITCH, pitch + L);
      const margin = L < liftTarget - 1e-6 ? 0.25 : 0;
      const s = sweep(o, dirOf(yaw, p), near, active, margin);
      const want = Math.min(ideal, s.wall);
      const ok = s.car >= want - 1e-6 && s.exit <= Math.min(ideal, s.free);
      if (ok) return L;
      const f = Math.min(ideal, s.free) - s.exit;
      if (f > bestFree + 0.05) {
        bestFree = f;
        best = L;
      }
      if (p >= MAX_PITCH) break;
    }
    return best ?? 0;
  }

  function update({
    dt = 1 / 60,
    pos,
    active = null,
    yaw = 0,
    pitch = 0,
    speed = 0,
    armed = false,
    pullBack = 0,
    lowest = -0.2,
  }: {
    dt?: number;
    pos: Vector3;
    active?: Vehicle | null;
    yaw?: number;
    pitch?: number;
    speed?: number;
    armed?: boolean;
    pullBack?: number;
    /** How far up from below one may look: further under water. */
    lowest?: number;
  }) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const mode =
      active?.userData?.truck || TALL.has(active?.userData?.model ?? "")
        ? TRUCK
        : active?.userData?.bike
          ? RIDING
          : active
            ? DRIVING
            : walking;
    // Unreal's portrait shot uses a 1.41 m boom and a 33.6° horizontal
    // field of view. Three.js stores the vertical field of view instead.
    zoom = active
      ? 0
      : damp(zoom, armed ? Math.max(0.44, desiredZoom) : desiredZoom, 8, dt);
    const rush = active ? rushOf(active, speed) : 0,
      surge = (active && active.userData.physics?.surge) || 0;
    trail = damp(
      trail,
      Math.max(-0.5, Math.min(0.5, surge * TRAIL * Math.sign(speed))),
      3.5,
      dt,
    );
    const ideal =
      (mode.dist + (1.41 - mode.dist) * zoom) * (1 - RUSH.dist * rush) +
      trail +
      pullBack;

    if (active !== lastActive && !fresh) blend = 0.55;
    lastActive = active;

    // FOV
    const fov = active
      ? FOV + RUSH.fov * rush + Math.max(0, KICK * Math.min(9, surge)) * rush
      : FOV - 30 * zoom;
    camera.fov = fresh ? fov : damp(camera.fov, fov, 3, dt);
    camera.updateProjectionMatrix?.();

    // Focus: xz locked to the target (eased briefly across enter/exit), y follows
    // jumps and curbs with a light spring so landings don't jolt.
    const ty =
      (pos.y ?? 0) +
      mode.height +
      (1.57 - mode.height) * zoom -
      RUSH.height * rush;
    if (fresh) {
      fx = pos.x;
      fz = pos.z;
      focusY = ty;
    } else {
      if (blend > 0) {
        blend -= dt;
        fx = damp(fx, pos.x, 10, dt);
        fz = damp(fz, pos.z, 10, dt);
        if (blend <= 0) ((fx = pos.x), (fz = pos.z));
      } else {
        fx = pos.x;
        fz = pos.z;
      }
      focusY = damp(focusY, ty, 14, dt);
      // Never trail far behind a big drop/rise (e.g. respawn)
      if (Math.abs(focusY - ty) > 1.5)
        focusY = ty - Math.sign(ty - focusY) * 1.5;
    }
    const o = { x: fx, y: focusY, z: fz };
    const near = vehicles(o, ideal + 7);

    // Boom lift over low obstacles
    liftTarget = chooseLift(o, yaw, pitch, ideal, near, active);
    const pitchAt = (L: number) =>
      Math.min(MAX_PITCH, Math.max(lowest, pitch + L));
    // A lift is "blocked" when a vehicle (not a wall) would shorten the boom
    // below what it currently is: moving there would pop the camera inward.
    const blockedAt = (L: number) => {
      const t = sweep(o, dirOf(yaw, pitchAt(L)), near, active);
      return t.car < Math.min(ideal, t.wall, fresh ? ideal : dist) - 0.05;
    };
    let next = fresh
      ? liftTarget
      : damp(lift, liftTarget, liftTarget > lift ? 9 : 4, dt);
    if (!fresh && blockedAt(next)) {
      if (next < lift && !blockedAt(lift)) next = lift; // hold until the way down is clear
      else {
        // Swing up over the vehicle rather than pulling in; if nothing fully
        // clears it, take the angle that leaves the longest boom.
        let best = next,
          bestLen = -1;
        for (
          let L = Math.min(next, lift);
          L <= LIFTS[LIFTS.length - 1] + 1e-9;
          L += 0.03
        ) {
          if (!blockedAt(L)) {
            best = L;
            break;
          }
          const t = sweep(o, dirOf(yaw, pitchAt(L)), near, active);
          const len = Math.min(t.free, ideal) - t.exit;
          if (len > bestLen + 0.05) ((bestLen = len), (best = L));
          if (pitchAt(L) >= MAX_PITCH) break;
        }
        next = best;
      }
    }
    lift = next;
    const p = pitchAt(lift);
    const d = dirOf(yaw, p);

    // Length: pull in instantly (never clip), let out smoothly (no pops)
    const s = sweep(o, d, near, active);
    const want = Math.min(ideal, s.free);
    if (fresh || want < dist) dist = want;
    else dist = damp(dist, want, 3.2, dt);
    if (s.exit > dist && s.exit <= s.free) dist = s.exit; // stay out of own vehicle

    let cx = o.x + d.x * dist,
      cy = o.y + d.y * dist,
      cz = o.z + d.z * dist;

    // Slide sideways off posts/trunks; fall back to stopping before the post.
    for (let i = 0; i < posts.length; i++) {
      const post = posts[i],
        px = post[0],
        pz = post[1],
        radius = post[2],
        clearance = radius == null ? POST_R : radius + NEAR_R,
        ex = cx - px,
        ez = cz - pz,
        e2 = ex * ex + ez * ez;
      if (e2 >= clearance * clearance) continue;
      if (cy > (post[3] ?? Infinity) + NEAR_R || post[4]?.broken) continue;
      const e = Math.sqrt(e2) || 1e-6;
      const nx = px + (ex / e) * clearance,
        nz = pz + (ez / e) * clearance;
      const inside = blocks.some(
        ([x, z, w, dd]) =>
          nx > x - NEAR_R &&
          nx < x + w + NEAR_R &&
          nz > z - NEAR_R &&
          nz < z + dd + NEAR_R,
      );
      if (!inside) {
        cx = nx;
        cz = nz;
      } else {
        const back = Math.max(0.35, dist - 2 * clearance);
        cx = o.x + d.x * back;
        cy = o.y + d.y * back;
        cz = o.z + d.z * back;
      }
    }
    cy = Math.max(cy, ground(cx, cz, 0, o.y) + NEAR_R + 0.05);

    camera.position.set(cx, cy, cz);
    camera.lookAt(o.x, o.y, o.z);
    fresh = false;
    return { focus: o, dist, lift };
  }

  function reset() {
    fresh = true;
    zoom = desiredZoom = 0;
    lift = liftTarget = 0;
    blend = trail = 0;
  }

  function zoomBy(amount: number) {
    desiredZoom = Math.max(0, Math.min(1, desiredZoom + amount));
  }

  return { update, reset, zoomBy };
}

// Exported for tests.
export const _internal = { carHit, CAR_R, NEAR_R, POST_R };
