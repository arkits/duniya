// Everything that moves in the city, put through one Rapier world: the
// player's car, parked cars, AI traffic (grid and Sea Link), torn-off parts,
// pedestrians and the player on foot.
//
//   const physics = createPhysics({ cars, movers, roadClear, settle, ground,
//                                   clear, crowd, walkers, pedClear, footClear });
//   speed = physics.step(dt, { active, speed, foot });   once per frame, after
//                                    the player car and AI traffic have moved
//   physics.furnish(breakables)      street furniture that loose vehicles can
//                                    crash through (breakables.ts)
//   physics.blast({ x, y, z, reach, power, source })
//                                    an explosion, felt in the next step
//
// Who moves what
//   * The player's car is driven by vehicles/physics.ts drive(), which sweeps
//     it against static geometry and other cars (roadClear) and slides. When a
//     car (not a wall) stops it, drive() records the velocity it arrived with
//     (userData.physics.hitV).
//   * AI traffic follows its lanes: street-traffic.ts moves it,
//     police.ts drives the patrol SUVs.
//   * This solver then plays the same frame again in Rapier. Driven cars start
//     from last frame's pose with the velocity they were given, upright and
//     held to the road. If nothing touches them they end up where they were
//     driven to. If something does, Rapier shares out the momentum: the
//     player's car takes its new pose and velocity (setVelocity), traffic
//     takes the part along its lane (entry.v), and a car thrown sideways or
//     spun sets entry.knocked and becomes a loose body until it lies still.
//     entry.rejoin then tells its AI to steer back into lane or leave a wreck.
//   * Loose bodies move in full 3D: sprung tyres that grip and scrub
//     (tyres.ts), kerbs, walls and poles (terrain.ts), and each other. They
//     can climb a kerb, trip, roll (rollover.ts) and land on the roof. A
//     two-wheeler stays upright until a shove topples it (tipping.ts).
//   * A vehicle in deep water is such a loose body too (flotation.ts), the
//     player's own included, until its wheels carry it on the bed.
//
// Only vehicles close to a driven or loose one are put into the world, and
// nothing is simulated while there are none.
//
// Pedestrians are circles. Moving vehicles are swept against them between
// last frame's pose and this frame's, so even a fast car finds the first
// touch. A hit pushes the person clear of the car, launches them with the
// momentum-exchange speed and reports it: crowd residents through
// crowd.impact(agent, nx, nz, speed) (crowd.ts), market walkers and the
// player through the knockdown module. The car loses the matching momentum.
// The player on foot shoulders through residents and walkers: a walking
// bump makes them turn round, a sprint sends them stumbling or down.

import { Quaternion, Matrix4, Vector3, Euler } from "three";
import {
  PED_MASS,
  PED_RADIUS,
  G,
  applyImpulse,
  capsuleEnds,
  closestT,
  massOf,
  tyreFriction,
  wrap,
} from "./rigid.ts";
import { createGrid } from "./grid.ts";
import { createKnockdown } from "./knockdown.ts";
import { createSpace } from "./space.ts";
import type { Blocks } from "./terrain.ts";
import { stalled } from "./flotation.ts";
import { bare, tyres } from "./tyres.ts";
import { IDLE, THROWN, UPRIGHT, rollShape, vehicleBody } from "./hull.ts";
import { damageVehicle, emitImpact, scuff } from "../vehicles/damage.ts";
import {
  RIDDEN_ANY,
  RIDDEN_SIDE,
  TIP_ANY,
  TIP_SIDE,
  tipOver,
} from "./tipping.ts";
import { rollGroup, rollKick, rolled, unroll } from "./rollover.ts";
import { setVelocity } from "../vehicles/physics.ts";
import type { Flotation } from "./flotation.ts";
import type { createBreakables } from "./breakables.ts";
import type { Object3D } from "three";
import type { Collider, Cuboid } from "@dimforge/rapier3d-compat";
import type { Hull } from "./hull.ts";
import type { RigidBody } from "./rigid.ts";
import type { Agent, CrowdApi } from "../types/crowd.ts";
import type {
  DriveState,
  Point,
  RoadClear,
  TrafficEntry,
  Vehicle,
  XZ,
} from "../types/vehicles.ts";

const TELEPORT = 8; // m per frame: respawns, resets, recycling
const RANGE = 140; // m from the focus within which bodies interact
const STILL = 1e-5; // m per frame: two things this slow can't meet
const NEAR = 3; // m of clearance at which a vehicle joins the simulation
const SLEEP_V = 0.06,
  SLEEP_W = 0.05,
  SLEEP_T = 0.35;
const LEANING = 0.45; // rad from upright at which a car counts as rolled
const LYING = 1.2; // rad: a bike down on its bars
const LANDED = 0.2; // rad: back on its wheels
const DIG = 4; // 1/s: how fast a tumble on the road dies down
const JOLT = 0.7; // m/s in one step: the road or a wall hits back
const KNOCK_SIDE = 1.1; // m/s lateral kick that throws an AI car off its lane
const KNOCK_SPIN = 0.45; // rad/s
const PED_COOLDOWN = 0.45; // s between reported hits on one person
const PED_RANGE = 90; // m around the focus where people are simulated
const LOADED = 0.3; // s without its weight before a load counts as a new one
const CAUGHT = 0.25, // s a fallen bike is pushed along before it slips aside
  SHED = 18; // m/s² it does that with, against the grip of the bumper
const HEAVY = 25, // kg and
  FELLING = 2.5; // m/s at which a piece of something knocks people down
const THROW = 10; // m/s at most that an explosion gives a vehicle

const _q = new Quaternion(),
  _level = new Quaternion(),
  _m = new Matrix4(),
  _inv = new Matrix4(),
  _up = new Vector3(),
  _fwd = new Vector3(),
  _com = new Vector3(),
  _pos = new Vector3(),
  _axis = new Vector3(),
  _one = new Vector3(1, 1, 1),
  _euler = new Euler(0, 0, 0, "YXZ");

export interface PhysicsOptions {
  cars?: Vehicle[];
  movers?: TrafficEntry[];
  roadClear?: RoadClear;
  settle?: (root: Vehicle) => void;
  /** `feet` tell a road from the one under it. */
  ground?: (x: number, z: number, feet?: number) => number;
  /** Roads over roads (physics/terrain.ts). */
  blocks?: Blocks | null;
  clear?: RoadClear["point"] | null;
  /** Where loose things may lie in the water (physics/terrain.ts). */
  wet?: RoadClear["point"] | null;
  crowd?: () => CrowdApi | null | undefined;
  /** People drawn as their own rigs, or just their roots. */
  walkers?: () => (Object3D | { root: Object3D })[];
  pedClear?: (x: number, z: number, root?: Object3D | null) => boolean;
  footClear?: ((q: Point) => boolean) | null;
  /** A vehicle ran into someone, who leaves at `speed` m/s. */
  struck?: (at: Point, speed: number) => void;
}

/** A vehicle this solver knows. */
interface Body extends RigidBody {
  root: Vehicle;
  entry: TrafficEntry | null;
  mass: number;
  half: number;
  radius: number;
  yaw: number;
  spinDamp: number;
  px: number; // where it was last frame
  pz: number;
  pyaw: number;
  free: boolean; // loose: moved by this solver
  kind: "parked" | "ai" | "player";
  rest: number;
  roll: number; // tyre decelerations while free (m/s²)
  slide: number;
  hitV: DriveState["hitV"];
  seen: number;
  hull: Hull | null; // Rapier body and colliders, made on first use
  mode: number | null; // how the hull is set up: IDLE, UPRIGHT or THROWN
  kick: Kick | null; // to start a tumble with
  sent: { vx: number; vz: number; w: number; x: number; z: number };
  swing: XZ; // how its centre moved beyond its own velocity (m/s)
  loaded: number; // when something last lay on it
  caught: number; // s a fallen bike has been on the bumper of a car
  caughtAt: number; // when it last was
  good: XZ | null; // last place clear of static geometry
  touched: boolean;
  fresh: boolean; // no pose from last frame to go by
  dt: number; // this frame's step
  travel: number; // m it can cover this frame
  was: { vx: number; vz: number; w: number } | null; // before the contacts
  shoved: number; // when the player's car was last pushed
  tilt: number;
  vy: number;
  wt: number; // rad/s of tumbling
  wheels: number; // tyres touching the road
}
interface Kick {
  side: number;
  rate: number;
  lift: number;
}
/** A body that has been put into the rigid-body world. */
type Placed = Body & { hull: Hull };

type Breakables = ReturnType<typeof createBreakables>;

/** An explosion, felt in the next step. */
export interface Blast extends Point {
  reach: number; // m
  power: number; // N s, for something right on top of it
  source?: Vehicle | null;
}

/** Someone near the player: a resident, a rigged walker or the player. */
type Person = XZ & {
  y?: number;
  vx: number;
  vz: number;
  r: number;
} & (
    | { kind: "agent"; ref: Agent }
    | { kind: "walker" | "player"; ref: Object3D }
  );
interface Foot {
  root: Object3D;
  vx?: number;
  vz?: number;
}
type Walking = Required<Foot>;

/** What two bodies, or a body and the scenery, took from each other. */
interface Strike {
  a: Placed;
  b?: Placed;
  push: number;
  nx: number;
  ny: number;
  nz: number;
  x: number;
  y: number;
  z: number;
}

export function createPhysics({
  cars = [],
  movers = [],
  roadClear = () => true,
  settle = () => {},
  ground = () => 0,
  clear = roadClear.point ?? null,
  blocks = null,
  wet = null,
  crowd = () => null,
  walkers = () => [],
  pedClear = () => true,
  footClear = null,
  struck = () => {},
}: PhysicsOptions = {}) {
  const space = createSpace({ ground, clear, wet, blocks });
  const bodies = new Map<Vehicle, Body>(); // root -> body
  const owners = new Map<number, Placed>(); // collider handle -> body
  const knocks = createKnockdown();
  const grid = createGrid<Person>(4);
  const lastHit = new WeakMap<
    object,
    { t: number; speed: number; vx: number; vz: number }
  >(); // person -> { t, speed }
  const roadPeople: (XZ & { r: number })[] = []; // {x, z, r} for traffic to yield to
  let clock = 0,
    frame = 0,
    lastActive: Vehicle | null = null,
    footPrev: ({ root: Object3D } & XZ) | null = null;

  const ends: [number, number, number, number] = [0, 0, 0, 0];
  let furniture: Breakables | null = null;
  let blasts: Blast[] = [];

  function bodyFor(root: Vehicle, entry: TrafficEntry | null) {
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
        free: false, // loose: moved by this solver
        kind: "parked",
        rest: 0,
        roll: 0.55 * G, // tyre decelerations while free (m/s²)
        slide: 0.85 * G,
        spinDamp: 4,
        hitV: null,
        seen: -2,
        hull: null, // Rapier body and colliders, made on first use
        mode: null, // how the hull is set up: IDLE, UPRIGHT or THROWN
        kick: null, // { side, rate, lift } to start a tumble with
        sent: { vx: 0, vz: 0, w: 0, x: 0, z: 0 }, // as last read back
        swing: { x: 0, z: 0 },
        loaded: -Infinity,
        caught: 0,
        caughtAt: -Infinity,
        good: null, // last place clear of static geometry
        touched: false,
        fresh: true, // no pose from last frame to go by
      } as Body;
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
  // May the body stand here, as far as static geometry goes?
  function poseClear(b: Body, x: number, z: number, yaw: number) {
    const r = b.root;
    const y0 = r.rotation.y;
    r.rotation.y = yaw;
    next.x = x;
    next.y = r.position.y;
    next.z = z;
    const ok = (roadClear.solid ?? roadClear)(r, next);
    r.rotation.y = y0;
    return ok;
  }

  function place(b: Body, x: number, z: number, yaw: number) {
    b.root.position.x = b.x = x;
    b.root.position.z = b.z = z;
    b.root.rotation.y = b.yaw = yaw;
  }

  // Off its wheels, or loose on them. Two-wheelers only leave their tyres
  // when they fall.
  const thrown = (b: Body) =>
    rolled(b.root) ||
    !!b.root.userData.tip ||
    (b.free && !b.root.userData.bike);

  // --------------------------------------------------------- Rapier bodies

  const tra = { x: 0, y: 0, z: 0 },
    rot = { x: 0, y: 0, z: 0, w: 1 },
    lin = { x: 0, y: 0, z: 0 },
    ang = { x: 0, y: 0, z: 0 };

  function setMode(b: Placed, mode: number, dynamic?: boolean) {
    const h = b.hull,
      loose = mode === THROWN;
    if (b.mode !== mode) {
      h.rb.setEnabledTranslations(true, loose, true, false);
      h.rb.setEnabledRotations(loose, true, loose, false);
      h.rb.setGravityScale(loose ? 1 : 0, false);
      h.driven.setEnabled(!loose);
      h.thrown.setEnabled(loose);
      h.skirt?.setEnabled(!loose);
      b.mode = mode;
    }
    if (!loose) h.driven.setCollisionGroups(dynamic ? UPRIGHT : IDLE);
  }

  // Turn a body on its wheels into a tumbling one, where it stands.
  function launch(b: Placed) {
    const { rb } = b.hull,
      u = b.root.userData,
      { tip } = u,
      kick = b.kick;
    setMode(b, THROWN);
    b.kick = null;
    b.good = null;
    const lean = tip ? -tip.side * tip.angle : 0;
    const pitch = b.root.rotation.x,
      level = u.afloat ? 1.2 : 0.4;
    _q.setFromEuler(
      _euler.set(Math.abs(pitch) < level ? pitch : 0, b.yaw, lean, "YXZ"),
    );
    _pos.copy(b.root.position);
    const g = u.rollBody;
    if (g && !tip) {
      _pos.add(_com.copy(g.position).applyQuaternion(_q));
      _q.multiply(g.quaternion);
    }
    space.place(rb, _pos.x, _pos.y, _pos.z);
    rb.setRotation(_q, true);
    // Roll rate about the body's own length, positive toward local +X.
    const rate = tip ? (tip.down ? 0 : tip.side * tip.rate) : 0,
      spin = -(rate + (kick ? kick.side * kick.rate : 0));
    _fwd.set(0, 0, 1).applyQuaternion(_q);
    ang.x = _fwd.x * spin;
    ang.y = _fwd.y * spin + b.w;
    ang.z = _fwd.z * spin;
    rb.setAngvel(ang, true);
    lin.x = b.vx;
    lin.y = kick?.lift ?? u.afloat?.vy ?? 0;
    lin.z = b.vz;
    rb.setLinvel(lin, true);
    sent(b);
  }
  function sent(b: Body) {
    const s = b.sent;
    s.vx = b.vx;
    s.vz = b.vz;
    s.w = b.w;
    s.x = b.root.position.x;
    s.z = b.root.position.z;
  }

  // Put a vehicle into the world as it starts this frame.
  function enter(b: Body): asserts b is Placed {
    if (!b.hull) {
      b.hull = vehicleBody(space, b.root);
      owners.set(b.hull.driven.handle, b as Placed);
      owners.set(b.hull.thrown.handle, b as Placed);
      if (b.hull.skirt) owners.set(b.hull.skirt.handle, b as Placed);
    }
    const { rb } = b.hull;
    if (!rb.isEnabled()) rb.setEnabled(true);
    b.touched = false;
    if (thrown(b)) {
      if (b.mode !== THROWN) launch(b as Placed);
      else {
        // Pushed or slowed by a person, or put somewhere else, since.
        const s = b.sent,
          { x, z } = b.root.position;
        if (b.vx !== s.vx || b.vz !== s.vz || b.w !== s.w) {
          rb.linvel(lin);
          lin.x += b.vx - s.vx;
          lin.z += b.vz - s.vz;
          rb.setLinvel(lin, true);
          rb.angvel(ang);
          ang.y += b.w - s.w;
          rb.setAngvel(ang, true);
        }
        if (x !== s.x || z !== s.z) {
          space.at(rb, tra);
          space.place(rb, tra.x + x - s.x, tra.y, tra.z + z - s.z);
        }
      }
      return;
    }
    const driven = b.kind === "player" || (b.kind === "ai" && !b.free);
    setMode(b as Placed, UPRIGHT, b.kind === "player" || b.free);
    // Whoever was driven this frame runs it again from where it began, or
    // goes on from where another car stopped it or it first appeared.
    const again = driven && !b.hitV && !b.fresh;
    const x = again ? b.px : b.x,
      z = again ? b.pz : b.z,
      yaw = again ? b.pyaw : b.yaw;
    b.swing.x = b.swing.z = 0;
    if (again) {
      const vx = (b.x - b.px) / b.dt,
        vz = (b.z - b.pz) / b.dt;
      b.swing.x = vx - b.vx;
      b.swing.z = vz - b.vz;
      b.vx = vx;
      b.vz = vz;
      b.w = wrap(b.yaw - b.pyaw) / b.dt;
    } else if (b.hitV) {
      b.vx = b.hitV.x;
      b.vz = b.hitV.z;
      b.w = b.hitV.w ?? 0;
    }
    space.place(rb, x, b.root.position.y, z);
    rot.x = rot.z = 0;
    rot.y = Math.sin(yaw / 2);
    rot.w = Math.cos(yaw / 2);
    rb.setRotation(rot, true);
    lin.x = b.vx;
    lin.y = 0;
    lin.z = b.vz;
    rb.setLinvel(lin, true);
    ang.x = ang.z = 0;
    ang.y = b.w;
    rb.setAngvel(ang, true);
  }

  // Draw a loose body: the root follows the ground under its weight with a
  // heading, the Roll group carries the rest. A fallen bike turns as a whole.
  function show(b: Placed) {
    const { root } = b,
      { rb, hc } = b.hull,
      u = root.userData;
    space.at(rb, _pos);
    rb.rotation(rot);
    _q.copy(rot);
    _up.set(0, 1, 0).applyQuaternion(_q);
    _fwd.set(0, 0, -1).applyQuaternion(_q);
    const flat = Math.hypot(_fwd.x, _fwd.z);
    const yaw = flat > 0.25 ? Math.atan2(-_fwd.x, -_fwd.z) : b.yaw;
    const tilt = Math.acos(Math.max(-1, Math.min(1, _up.y)));
    // Which way it leans, along its own right-hand side.
    const lean = _up.x * Math.cos(yaw) - _up.z * Math.sin(yaw);
    b.tilt = tilt;
    if (u.tip) {
      u.tip.angle = Math.max(0.02, tilt);
      if (tilt > 0.1) u.tip.side = lean < 0 ? -1 : 1;
      root.rotation.order = "YXZ";
      root.position.copy(_pos);
      root.quaternion.copy(_q);
      b.x = _pos.x;
      b.z = _pos.z;
      b.yaw = root.rotation.y;
      return;
    }
    _com.copy(_up).multiplyScalar(hc).add(_pos);
    place(b, _com.x, _com.z, yaw);
    if (u.afloat) {
      // Nothing under the wheels: the root goes where the body does.
      root.rotation.order = "YXZ";
      root.position.y = _com.y - hc;
      root.rotation.x = flat > 0.25 ? Math.atan2(_fwd.y, flat) : 0;
      root.rotation.z = 0;
    } else settle(root);
    if (tilt > LEANING && !u.roll) u.roll = { side: 1, angle: 0, done: false };
    if (u.roll) {
      u.roll.angle = tilt;
      u.roll.side = lean < 0 ? -1 : 1;
    }
    const g = rollGroup(root);
    root.updateMatrix();
    _inv.copy(root.matrix).invert();
    _m.compose(_pos, _q, _one).premultiply(_inv);
    _m.decompose(g.position, g.quaternion, _com);
    // Sitting on its springs: hold the body still.
    if (
      g.position.lengthSq() < 0.02 ** 2 &&
      g.quaternion.angleTo(_level) < 0.012
    ) {
      g.position.set(0, 0, 0);
      g.quaternion.identity();
    }
    // Shadows fade as the body leaves its wheels.
    for (const o of root.children)
      if (o.userData.groundShadow) o.visible = tilt < 0.5 && !u.afloat?.lift;
  }

  // Back on its wheels and nothing left to model. A car left with two wheels
  // on a kerb keeps its slant until it drives off.
  function upright(b: Body) {
    const g = b.root.userData.rollBody;
    delete b.root.userData.roll;
    if (!g || g.quaternion.angleTo(_level) + g.position.length() < 0.02)
      unroll(b.root);
    b.mode = null;
  }
  function level(b: Body, dt: number) {
    const g = b.root.userData.rollBody;
    if (!g || rolled(b.root) || b.mode === THROWN) return;
    if (Math.hypot(b.vx, b.vz) < 0.2) return;
    const k = 1 - Math.exp(-8 * dt);
    g.position.multiplyScalar(1 - k);
    g.quaternion.slerp(_level, k);
    if (g.quaternion.angleTo(_level) + g.position.length() < 0.004)
      unroll(b.root);
  }

  function comeToRest(b: Placed, dt: number) {
    const { tip, roll, afloat } = b.root.userData;
    // Bobbing about is no rest: it will fill and go down.
    if (afloat && afloat.lift > 0.5) {
      b.rest = 0;
      return;
    }
    // Down on its side, if still sliding.
    if (tip && b.tilt > LYING && (b.wt ?? 0) < 1) tip.down = true;
    // Panels hold still sooner than springs do.
    const still = b.mode === THROWN && !b.wheels ? 3 : 1;
    const moving =
      Math.hypot(b.vx, b.vz, b.vy ?? 0) > SLEEP_V * still ||
      Math.hypot(b.w, b.wt ?? 0) > SLEEP_W * still;
    b.rest = moving ? 0 : b.rest + dt;
    if (b.rest <= SLEEP_T) return;
    b.vx = b.vz = b.w = b.vy = b.wt = 0;
    b.free = false;
    delete b.root.userData.afloat;
    b.rest = 0;
    if (b.mode === THROWN) {
      b.hull.rb.sleep();
      sent(b);
      if (tip) tip.down = true;
      else if (roll && b.tilt > LEANING) roll.done = true;
      else upright(b);
    }
    if (b.entry) {
      b.entry.knocked = false;
      b.entry.rejoin = true;
      b.entry.v = 0;
    }
  }

  // Two-wheelers (not the one being ridden) go over when shoved. (vx, vz) is
  // the velocity a traffic rider leaves the saddle with (see crowd.ts).
  function knockOver(
    b: Body,
    side: number,
    shove: number,
    vx: number,
    vz: number,
  ) {
    if (b.kind === "player" || !topple(b.root, side, shove)) return;
    b.root.userData.tip!.vx = vx;
    b.root.userData.tip!.vz = vz;
    // A bike on its side can't be ridden on along its lane: the solver
    // keeps it until it lies still, then traffic writes it off as a wreck.
    loosen(b);
  }
  function topple(root: Vehicle, side: number, shove: number) {
    if (!root.userData.bike) return false;
    if (!tipOver(root, side || (Math.random() < 0.5 ? -1 : 1), shove))
      return false;
    scuff(root, root.userData.tip!.side > 0 ? "right" : "left", 0.12);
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

  // Hand a body over to the simulation until it lies still.
  function loosen(b: Body, roll = 0.55 * G, slide = 0.85 * G) {
    b.free = true;
    b.rest = 0;
    b.roll = roll;
    b.slide = slide;
    if (b.entry) {
      b.entry.knocked = true;
      b.entry.rejoin = false;
    }
  }

  // -------------------------------------------------------------- contacts

  // A loose vehicle on its way through street furniture breaks it, or is
  // stopped by it as by any wall.
  const ahead = { x: 0, y: 0, z: 0 },
    pace = { x: 0, z: 0, w: 0 };
  function plough(b: Body, dt: number) {
    if (!furniture || Math.hypot(b.vx, b.vz) < 1) return;
    // A step further than it gets: the walls around it are built next.
    const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vz) * dt) / 0.4));
    for (let i = 0; i <= n; i++) {
      const t = (i * 2 * dt) / n;
      ahead.x = b.x + b.vx * t;
      ahead.y = b.root.position.y;
      ahead.z = b.z + b.vz * t;
      pace.x = b.vx;
      pace.z = b.vz;
      pace.w = b.w;
      const left = furniture.strike(b.root, ahead, pace);
      if (!left) continue;
      b.vx = left.x;
      b.vz = left.z;
      b.w = left.w;
    }
  }

  // ------------------------------------------------------------ explosions

  // How hard a blast hits something `gap` metres away, 0..1.
  const felt = (gap: number, reach: number) =>
    Math.max(0, 1 - Math.max(0, gap) / reach) ** 2;

  // Returns the velocity change of a vehicle the solver doesn't move: the
  // player's, unless it goes over.
  function heave(b: Body, { x, y, z, reach, power, source }: Blast) {
    const own = b.root === source;
    let dx = b.x - x,
      dz = b.z - z;
    const d = Math.hypot(dx, dz);
    if (Math.abs(b.root.position.y - y) > reach) return null;
    const k = own ? 1 : felt(d - b.radius - 0.4 * b.half, reach);
    if (!k) return null;
    if (d < 0.3) {
      dx = Math.cos(b.yaw);
      dz = -Math.sin(b.yaw);
    } else {
      dx /= d;
      dz /= d;
    }
    // Its tank goes up under the car: that one leaves the ground.
    const dv = Math.min(THROW, power * k * b.invMass) * (own ? 0.25 : 1),
      lift = own
        ? Math.min(6, 0.55 * power * b.invMass)
        : Math.min(3.5, 0.3 * dv),
      spin = (Math.random() - 0.5) * Math.min(3, 0.4 * dv + (own ? 1.5 : 0));
    const was = { x: b.vx, z: b.vz };
    const sideways = dv * (dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw));
    if (!own)
      damageVehicle(
        b.root,
        Math.min(14, 2.4 * dv + 10 * k),
        dx,
        dz,
        b.x - dx * b.radius,
        b.z - dz * b.radius,
      );
    b.vx += dx * dv;
    b.vz += dz * dv;
    b.w += spin;
    if (b.mode === THROWN && b.hull) {
      const { rb } = b.hull;
      if (!rb.isEnabled()) rb.setEnabled(true);
      rb.linvel(lin);
      lin.x += dx * dv;
      lin.y += lift;
      lin.z += dz * dv;
      rb.setLinvel(lin, true);
      rb.angvel(ang);
      ang.x += dz * dv * 0.5;
      ang.y += spin;
      ang.z -= dx * dv * 0.5;
      rb.setAngvel(ang, true);
      loosen(b);
      sent(b);
      return null;
    }
    if (b.root.userData.bike) {
      if (b.kind === "player") return { x: b.vx - was.x, z: b.vz - was.z };
      if (dv > 0.6) knockOver(b, sideways, dv, b.vx, b.vz);
      return null;
    }
    if (own || lift > 1.4) {
      const side = (own ? Math.random() - 0.5 : sideways) < 0 ? -1 : 1;
      b.kick = {
        side,
        rate: own ? 1 + 1.6 * Math.random() : Math.abs(sideways) * 0.32,
        lift,
      };
      loosen(b, 0.6 * G, 0.6 * G);
      if (!b.root.userData.roll)
        b.root.userData.roll = { side, angle: 0, done: false };
      if (b.kind === "player") b.kind = "parked";
      return null;
    }
    if (b.kind === "player") return { x: b.vx - was.x, z: b.vz - was.z };
    if (dv > 0.15) loosen(b);
    return null;
  }

  function scatterLoose({ x, y, z, reach, power }: Blast) {
    for (const { body } of space.loose) {
      space.at(body, tra);
      const dx = tra.x - x,
        dy = tra.y - y,
        dz = tra.z - z,
        d = Math.hypot(dx, dy, dz) || 1,
        k = felt(d, reach);
      if (!k) continue;
      // Light things reach the speed of the air that carries them.
      const mass = body.mass() || 1,
        v = k * Math.min(16, power / (40 * mass + 300));
      body.applyImpulse(
        {
          x: (dx / d) * v * mass,
          y: ((dy / d) * 0.5 + 0.55) * v * mass,
          z: (dz / d) * v * mass,
        },
        true,
      );
      const turn = 0.02 * v * mass;
      body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * turn,
          y: (Math.random() - 0.5) * turn,
          z: (Math.random() - 0.5) * turn,
        },
        true,
      );
    }
  }

  function blowAway(
    { x, y, z, reach, power }: Blast,
    crowdApi: CrowdApi | null | undefined,
  ) {
    for (let i = 0; i < peopleUsed; i++) {
      const p = people[i],
        dx = p.x - x,
        dz = p.z - z,
        d = Math.hypot(dx, dz) || 1,
        k = felt(d - 0.5, reach);
      if (!k || Math.abs((p.y ?? y) - y) > reach) continue;
      const speed = Math.min(9, (k * power) / 1000);
      if (speed > 0.6) react(p, dx / d, dz / d, speed, crowdApi!);
    }
  }

  // A lamp post or a tree coming down on people, a wheel rolling into them.
  const spot = { x: 0, y: 0, z: 0 };
  function fellPeople(crowdApi: CrowdApi | null | undefined) {
    for (const { body, reach } of space.loose) {
      if (body.isSleeping()) continue;
      const mass = body.mass();
      if (mass < HEAVY) continue;
      body.linvel(lin);
      body.angvel(ang);
      const turn = Math.hypot(ang.x, ang.y, ang.z);
      if (Math.hypot(lin.x, lin.y, lin.z) + turn * reach < FELLING) continue;
      space.at(body, tra);
      for (let i = 0; i < body.numColliders(); i++) {
        const collider = body.collider(i),
          shape = collider.shape as Cuboid;
        if (!shape.halfExtents) continue; // a wheel's: too small to matter
        const { x: hx, y: hy, z: hz } = shape.halfExtents,
          longest = Math.max(hx, hy, hz),
          thick = Math.min(hx, hy, hz);
        // Its long axis, from the middle to one end.
        _axis
          .set(hx === longest ? 1 : 0, 0, 0)
          .setY(hx !== longest && hy === longest ? 1 : 0)
          .setZ(hx !== longest && hy !== longest ? 1 : 0)
          .applyQuaternion(_q.copy(collider.rotation()))
          .multiplyScalar(longest);
        const c = collider.translation(),
          cx = c.x + space.origin.x,
          cz = c.z + space.origin.z,
          pad = thick + PED_RADIUS;
        const wide = Math.abs(_axis.x) + pad,
          deep = Math.abs(_axis.z) + pad;
        grid.query(cx - wide, cz - deep, cx + wide, cz + deep, (p) => {
          const t =
            2 *
              closestT(
                p.x,
                p.z,
                cx - _axis.x,
                cz - _axis.z,
                cx + _axis.x,
                cz + _axis.z,
              ) -
            1;
          spot.x = cx + _axis.x * t;
          spot.y = c.y + _axis.y * t;
          spot.z = cz + _axis.z * t;
          const feet = p.y ?? 0;
          if (spot.y - thick > feet + 1.75 || spot.y + thick < feet) return;
          const dx = p.x - spot.x,
            dz = p.z - spot.z,
            d = Math.hypot(dx, dz);
          if (d > pad) return;
          const rx = spot.x - tra.x,
            ry = spot.y - tra.y,
            rz = spot.z - tra.z,
            vx = lin.x + ang.y * rz - ang.z * ry,
            vy = lin.y + ang.z * rx - ang.x * rz,
            vz = lin.z + ang.x * ry - ang.y * rx,
            speed = Math.hypot(vx, vy, vz);
          if (speed < FELLING) return;
          // Along with it, and out from under it.
          const nx = vx / speed + (d > 1e-3 ? (0.5 * dx) / d : 0.5),
            nz = vz / speed + (d > 1e-3 ? (0.5 * dz) / d : 0),
            l = Math.hypot(nx, nz) || 1;
          react(
            p,
            nx / l,
            nz / l,
            Math.min(8, (1.4 * speed * mass) / (mass + PED_MASS)),
            crowdApi ?? null,
          );
        });
      }
    }
  }

  const strikes = new Map<string, Strike>(); // pair key -> impulse and where it landed
  const near = { x: 0, y: 0, z: 0 },
    dir = { x: 0, y: 0, z: 0 };
  // Add up what each vehicle took from the others, and note hard knocks
  // against the road and walls.
  function readContacts(on: Placed[]) {
    for (const b of on) {
      const { thrown, driven, skirt } = b.hull;
      for (const col of b.mode === THROWN ? [thrown] : [driven, skirt])
        if (col) readPairs(b, col);
    }
  }
  function readPairs(b: Placed, col: Collider) {
    space.world.contactPairsWith(col, (other) => {
      const o = owners.get(other.handle);
      if (o && o.hull.rb.handle < b.hull.rb.handle) return; // seen from o
      space.world.contactPair(col, other, (manifold, flipped) => {
        let push = 0,
          deep = false;
        for (let i = 0; i < manifold.numContacts(); i++)
          push += manifold.contactImpulse(i);
        const n = manifold.numSolverContacts();
        for (let i = 0; i < n; i++)
          if (manifold.solverContactDist(i) < -0.005) deep = true;
        if (!(push > 0) && !deep) return;
        b.touched = true;
        if (o) o.touched = true;
        if (!(push > 0) || !n) return;
        // The road carrying its weight is not a blow.
        if (!o && push * b.invMass < JOLT) return;
        manifold.normal(dir);
        const s = flipped ? 1 : -1; // into b
        const key = b.hull.rb.handle + ":" + (o ? o.hull.rb.handle : "static");
        let hit = strikes.get(key);
        if (!hit)
          strikes.set(
            key,
            (hit = {
              a: b,
              b: o,
              push: 0,
              nx: 0,
              ny: 0,
              nz: 0,
              x: 0,
              y: 0,
              z: 0,
            }),
          );
        hit.push += push;
        hit.nx += s * dir.x * push;
        hit.ny += s * dir.y * push;
        hit.nz += s * dir.z * push;
        for (let i = 0; i < n; i++) {
          manifold.solverContactPoint(i, near);
          hit.x += (near.x * push) / n;
          hit.y += (near.y * push) / n;
          hit.z += (near.z * push) / n;
        }
      });
    });
  }

  // A car cannot steer out from behind a bike it has on its bumper, and would
  // push it along for as long as the throttle is down. Let it work its way to
  // the nearer side instead.
  function shed(dt: number) {
    for (const { a, b } of strikes.values()) {
      if (!b) continue;
      const [bike, car] = a.root.userData.tip ? [a, b] : [b, a];
      if (
        bike.mode !== THROWN ||
        !bike.root.userData.tip ||
        car.mode === THROWN ||
        car.free ||
        bike.caughtAt === clock
      )
        continue;
      // Contact comes and goes as it bounces along.
      const since = bike.caughtAt > clock - 0.25 ? bike.caught : 0;
      bike.caughtAt = clock;
      bike.caught = since + dt;
      const over = bike.caught - CAUGHT;
      if (over <= 0) continue;
      const c = Math.cos(car.yaw),
        s = Math.sin(car.yaw),
        { rb } = bike.hull;
      space.at(rb, tra);
      rb.linvel(lin);
      // Its own left or right, along the car's, and where it is going already.
      const aside = (tra.x - car.x) * c - (tra.z - car.z) * s,
        drift = (lin.x - car.vx) * c - (lin.z - car.vz) * s,
        side = aside + 0.3 * drift < 0 ? -1 : 1,
        push = side * SHED * Math.min(1, over / 0.3) * dt;
      lin.x += c * push;
      lin.z -= s * push;
      rb.setLinvel(lin, true);
    }
  }

  function chargeDamage() {
    for (const { a, b, push, nx, ny, nz, x, y, z } of strikes.values()) {
      const px = x / push + space.origin.x,
        py = y / push,
        pz = z / push + space.origin.z,
        flat = Math.hypot(nx, nz),
        l = flat || 1;
      const loss = push * a.invMass;
      if (b) {
        damageVehicle(a.root, loss, nx / l, nz / l, px, pz);
        damageVehicle(b.root, push * b.invMass, -nx / l, -nz / l, px, pz);
        continue;
      }
      if (a.root.userData.bike) continue;
      if (flat > Math.abs(ny)) {
        const at = { wall: true };
        damageVehicle(a.root, loss, nx / l, nz / l, px, pz, at);
        continue;
      }
      // Something lying on a car is a blow once, not for as long as it stays.
      if (a.mode !== THROWN) {
        if (clock - a.loaded < LOADED) {
          a.loaded = clock;
          continue;
        }
        a.loaded = clock;
      }
      // Came down on the road: crush that side, or the roof.
      a.hull.rb.rotation(rot);
      _q.copy(rot).invert();
      space.at(a.hull.rb, _pos);
      _com.set(px, py, pz).sub(_pos).applyQuaternion(_q);
      const { H, w } = rollShape(a.root),
        roof = _com.y > 0.7 * H,
        side = _com.x < 0 ? 1 : -1,
        across = Math.min(1, Math.abs(_com.x) / w) * w * -side;
      damageVehicle(
        a.root,
        1.8 + 1.5 * loss,
        side * Math.cos(a.yaw),
        -side * Math.sin(a.yaw),
        a.x + Math.cos(a.yaw) * across + Math.sin(a.yaw) * _com.z,
        a.z - Math.sin(a.yaw) * across + Math.cos(a.yaw) * _com.z,
        { y: roof ? H : 0.5, roof, ground: true },
      );
    }
  }

  // Run this frame for whatever is near a driven or loose vehicle, and read
  // the outcome back into b.vx, b.vz and b.w.
  const on: Placed[] = [];
  function simulate(dt: number) {
    on.length = 0;
    const actors = list.filter((b) => b.kind === "player" || b.free);
    const close = (b: Body) => {
      const reach = b.half + b.radius + NEAR;
      for (const a of actors) {
        const lim = reach + a.half + a.radius + a.travel;
        if (
          a !== b &&
          a.travel + b.travel > STILL &&
          Math.abs(a.root.position.y - b.root.position.y) < 6 &&
          (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < lim * lim
        )
          return true;
      }
      const lim = reach + b.travel;
      return space.eachLoose(
        (x, z, moving) =>
          (moving || b.travel >= STILL) &&
          (x - b.x) ** 2 + (z - b.z) ** 2 < lim * lim,
      );
    };
    for (const b of list) {
      b.dt = dt;
      b.travel =
        Math.hypot(b.x - b.px, b.z - b.pz) + Math.hypot(b.vx, b.vz) * dt;
      if (b.hitV) b.travel += Math.hypot(b.hitV.x, b.hitV.z) * dt;
      b.was = null;
    }
    let driver: Body | null = null;
    for (const b of list)
      if (b.free || close(b)) on.push(b as Placed);
      else if (b.kind === "player") driver = b;
      else if (b.hull?.rb.isEnabled()) b.hull.rb.setEnabled(false);
    if (driver && on.length) on.push(driver as Placed);
    else if (driver?.hull) driver.hull.rb.setEnabled(false);
    for (const [root, b] of bodies)
      if (b.seen !== frame) {
        if (b.hull?.rb.isEnabled()) b.hull.rb.setEnabled(false);
        if (!root.parent && b.seen < frame - 600) forget(b);
      }
    if (!on.length && !space.restless) return;

    for (const b of on) {
      if (b.free || b.mode === THROWN) plough(b, dt);
      enter(b);
      b.was = { vx: b.vx, vz: b.vz, w: b.w };
      // Walls for whatever may be pushed into one.
      if (b.mode === THROWN || b.free || b.kind === "player") {
        const reach = b.half + b.radius + 0.4 + b.travel;
        if (b.kind !== "player" || b.shoved > clock - 0.5)
          space.terrain.cover(b.x, b.z, reach);
      }
    }
    strikes.clear();
    space.step(dt, {
      before(h: number) {
        for (const b of on) {
          if (b.mode === THROWN) {
            if (!b.free) continue;
            flotation?.hold(b.root, b.hull, b, h, space.origin);
            const { afloat, tip, parts } = b.root.userData;
            // None are missing once it has been repaired.
            bare(b.hull.wheels, parts?.wheels ?? []);
            b.wheels = tyres(
              b.hull,
              b.mass,
              h,
              b.roll,
              b.slide,
              ground,
              space.origin,
            );
            // Panels crumple and dig in: a tumble soon dies down.
            b.hull.rb.setAngularDamping(
              b.wheels || afloat ? 0.2 : tip?.down ? 2 * DIG : DIG,
            );
            if (b.root === lastActive && afloat) paddle(b, h);
            continue;
          }
          if (!b.free) continue;
          // An upright two-wheeler rolling on by itself.
          const { rb } = b.hull;
          rb.linvel(lin);
          rb.angvel(ang);
          rb.rotation(rot);
          b.vx = lin.x;
          b.vz = lin.z;
          b.w = ang.y;
          tyreFriction(b, 2 * Math.atan2(rot.y, rot.w), h, b.roll, b.slide);
          lin.x = b.vx;
          lin.z = b.vz;
          ang.y = b.w;
          rb.setLinvel(lin, true);
          rb.setAngvel(ang, true);
        }
      },
      after: () => readContacts(on),
    });
    shed(dt);
    for (const b of on) {
      if (!b.touched && !b.free && b.mode !== THROWN) continue;
      const { rb } = b.hull;
      rb.linvel(lin);
      rb.angvel(ang);
      b.vx = lin.x;
      b.vz = lin.z;
      b.vy = lin.y;
      b.w = ang.y;
      b.wt = Math.hypot(ang.x, ang.z);
      if (
        !b.free &&
        b.mode === THROWN &&
        Math.hypot(b.vx, b.vz, b.vy) + b.wt + Math.abs(b.w) > 0.12
      )
        loosen(b); // a wreck that was hit again
    }
    chargeDamage();
  }

  // What the driver can still do in the water: wheels that touch something
  // pull, and spinning ones paddle a little.
  let pedal = 0, // -1 reverse .. 1 forward
    flotation: Flotation | null = null;
  function paddle(b: Placed, h: number) {
    if (!pedal || stalled(b.root.userData)) return;
    const { rb } = b.hull,
      push = pedal * b.mass * h * (b.wheels ? 3.2 : 0.35);
    rb.rotation(rot);
    _fwd.set(0, 0, -1).applyQuaternion(_q.copy(rot));
    lin.x = _fwd.x * push;
    lin.y = _fwd.y * push;
    lin.z = _fwd.z * push;
    rb.applyImpulse(lin, true);
  }

  // The vehicle is gone for good: give its bodies back.
  function forget(b: Body) {
    if (b.hull) {
      owners.delete(b.hull.driven.handle);
      owners.delete(b.hull.thrown.handle);
      if (b.hull.skirt) owners.delete(b.hull.skirt.handle);
      space.world.removeRigidBody(b.hull.rb);
    }
    bodies.delete(b.root);
  }

  // Where Rapier left an upright body that was pushed.
  function follow(b: Placed) {
    const { rb } = b.hull;
    space.at(rb, tra);
    rb.rotation(rot);
    const yaw = 2 * Math.atan2(rot.y, rot.w);
    for (const k of [1, 0.5, 0]) {
      const x = b.x + (tra.x - b.x) * k,
        z = b.z + (tra.z - b.z) * k,
        y = b.yaw + wrap(yaw - b.yaw) * k;
      if (k && !poseClear(b, x, z, y)) continue;
      if (k || poseClear(b, x, z, y)) place(b, x, z, y);
      settle(b.root);
      return;
    }
  }

  // Back out of a wall it was driven through, should one ever give way.
  function contain(b: Placed) {
    if (!clear || b.mode !== THROWN) return;
    const { rb } = b.hull,
      { x, y, z } = rb.worldCom(tra),
      wx = x + space.origin.x,
      wz = z + space.origin.z;
    if (clear(wx, wz, 0, y) || wet?.(wx, wz, 0, y)) {
      b.good = { x: wx, z: wz };
      return;
    }
    if (!b.good) return;
    space.at(rb, tra);
    space.place(rb, tra.x + b.good.x - wx, tra.y, tra.z + b.good.z - wz);
    rb.linvel(lin);
    b.vx = lin.x *= -0.2;
    b.vz = lin.z *= -0.2;
    rb.setLinvel(lin, true);
  }

  // ----------------------------------------------------------- pedestrians

  const people: Person[] = []; // pooled {kind, ref, x, z, vx, vz, r}
  let peopleUsed = 0;
  function person(
    kind: Person["kind"],
    ref: Person["ref"],
    x: number,
    z: number,
  ) {
    const p = (people[peopleUsed++] ??= {} as Person);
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
  function personPos(p: Person) {
    if (p.kind === "agent") return p.ref;
    return p.ref.position;
  }
  function movePerson(p: Person, x: number, z: number) {
    const o = personPos(p);
    // Up on a footbridge the ground below does not matter.
    const deck = p.kind === "agent" && p.ref.site?.deck ? p.ref.site : null;
    if (deck) {
      if (!deck.clear(x, z, PED_RADIUS)) return false;
    } else if (
      p.kind === "player" &&
      footClear &&
      !footClear({ x, y: o.y, z })
    ) {
      // Still get out of a car body: accept if the static world allows it.
      if (!pedClear(x, z, p.ref)) return false;
    } else if (!pedClear(x, z, p.kind === "agent" ? null : p.ref)) return false;
    o.x = p.x = x;
    o.z = p.z = z;
    return true;
  }

  function react(
    p: Person,
    nx: number,
    nz: number,
    speed: number,
    crowdApi: CrowdApi | null,
  ) {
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
  function personVelocity(p: Person) {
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

  function gatherPeople(
    fx: number,
    fz: number,
    foot: Walking | null,
    crowdApi: CrowdApi | null,
  ) {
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
      const root = (h as { root: Object3D }).root ?? (h as Object3D);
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
      if (p.kind === "agent" && p.ref.site?.deck) continue;
      roadPeople.push(p);
    }
  }

  // Sweep a vehicle body from its previous pose to its current one against
  // the people grid; resolve each first touch.
  function sweepPeople(b: Body, crowdApi: CrowdApi | null) {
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
        if (
          (p.ref as Agent).bike === b.root &&
          (p.ref as Agent).mode === "fallen"
        )
          return;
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
        if (react(p, lx / speed, lz / speed, speed, crowdApi))
          struck({ x: p.x, y: b.root.position.y, z: p.z }, speed);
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
        b.root.userData.physics!.spin = 0;
      }
      if (!b.root.userData.tip) settle(b.root);
    }
  }

  // The player on foot against residents and walkers: shoulder through.
  function footPeople(foot: Walking | null, crowdApi: CrowdApi | null) {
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
        seated ||
        (p.ref as Agent).role === "vendor" ||
        (p.ref as Agent).role === "seller";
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
  function footVelocity(foot: Foot | null, dt: number): Walking | null {
    if (!foot?.root) {
      footPrev = null;
      return foot as Walking;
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

  const list: Body[] = [];
  function step(
    dt: number,
    {
      active = null,
      speed = 0,
      foot = null,
      focus = active?.position ?? foot?.root?.position ?? { x: 0, z: 0 },
      gas = 0,
    }: {
      active?: Vehicle | null;
      speed?: number;
      foot?: Foot | null;
      focus?: { x: number; z: number };
      /** Throttle, -1 reverse .. 1, for a car that is afloat. */
      gas?: number;
    } = {},
  ) {
    if (!(dt > 0)) return speed;
    dt = Math.min(dt, 0.1);
    clock += dt;
    frame++;
    pedal = gas;
    const crowdApi = crowd?.() ?? null;
    foot = footVelocity(foot, dt);
    space.follow(focus.x, focus.z);

    // 1. Bodies and their velocities going into this frame.
    list.length = 0;
    const visit = (root: Vehicle, entry: TrafficEntry | null) => {
      if (!root || (root.visible === false && !entry?.knocked)) return;
      const p = root.position;
      if (
        Math.abs(p.x - focus.x) > RANGE ||
        Math.abs(p.z - focus.z) > RANGE ||
        p.y < -100 // street-traffic.ts hides pooled cars far below
      ) {
        // Left behind in the water: it has gone down by the time one returns.
        if (root.userData.afloat) {
          delete root.userData.afloat;
          root.userData.flood = 1;
          if (p.y > -100) p.y = ground(p.x, p.z, p.y) + 0.015;
        }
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
        b.mode = null;
      }
      b.x = p.x;
      b.z = p.z;
      b.yaw = root.rotation.y;
      // Not seen last frame (out of range, hidden) or moved implausibly far:
      // start its history afresh.
      const stale = b.seen !== frame - 1;
      b.seen = frame;
      const jump = Math.hypot(b.x - b.px, b.z - b.pz);
      b.fresh = stale || jump > TELEPORT;
      if (b.fresh) {
        b.px = b.x;
        b.pz = b.z;
        b.pyaw = b.yaw;
        b.vx = b.vz = b.w = 0;
        b.free = false;
        b.rest = 0;
        if (entry) entry.knocked = false;
      }
      // Stood back up by a repair or by its rider.
      if (b.mode === THROWN && !thrown(b)) b.mode = null;
      // Toppled by something other than a collision.
      const { tip } = root.userData;
      if (tip && !tip.down && !b.free && root !== active) loosen(b, 5, 6);
      b.hitV = null;
      // Over the edge of a quay, or the water has lifted it: off its wheels.
      if (root.userData.afloat && !b.free) {
        const st = root.userData.physics,
          v = root === active ? speed : (st?.speed ?? 0),
          lat = st?.lat ?? 0;
        loosen(b, 1.2);
        b.vx = -Math.sin(b.yaw) * v + Math.cos(b.yaw) * lat;
        b.vz = -Math.cos(b.yaw) * v - Math.sin(b.yaw) * lat;
      }
      // The player's car is driven, unless it is rolling over or lies on
      // its side or roof: then it is a free body like any other.
      if (root === active && !rolled(root) && !root.userData.afloat) {
        b.kind = "player";
        b.free = false;
        const st = root.userData.physics ?? ({} as DriveState);
        const lat = st.lat ?? 0;
        b.vx = -Math.sin(b.yaw) * speed + Math.cos(b.yaw) * lat;
        b.vz = -Math.cos(b.yaw) * speed - Math.sin(b.yaw) * lat;
        b.w = wrap(b.yaw - b.pyaw) / dt;
        b.hitV = st.hitV ?? null;
      } else if (entry && !entry.knocked) {
        b.kind = "ai";
        b.free = false;
        b.vx = (b.x - b.px) / dt;
        b.vz = (b.z - b.pz) / dt;
        b.w = wrap(b.yaw - b.pyaw) / dt;
        // Patrol SUVs are driven like the player's car.
        const st = root.userData.physics;
        if (st?.hitV) {
          b.hitV = st.hitV;
          st.hitV = null;
        }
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
        if (!b.free && !entry) b.vx = b.vz = b.w = 0;
      }
      list.push(b);
    };
    for (const root of cars) visit(root, null);
    for (const t of movers) if (t && t.live !== false) visit(t.root, t);
    lastActive = active;

    // 2. Play the frame through Rapier.
    simulate(dt);

    // 3. Struck traffic either takes the kick along its lane or is thrown
    // out of it; struck parked cars come loose.
    let out = speed;
    for (const b of on) {
      const { was } = b;
      if (b.mode === THROWN) continue;
      if (!b.touched) {
        if (b.kind === "player" && b.hitV) {
          // Stopped just short of a car: arrive next frame.
          out = setVelocity(b.root, b.hitV.x, b.hitV.z);
          b.root.userData.physics!.impact = 0;
        } else if (b.kind === "player") {
          const st = b.root.userData.physics ?? ({} as DriveState),
            lat = st.lat ?? 0;
          b.vx = -Math.sin(b.yaw) * speed + Math.cos(b.yaw) * lat;
          b.vz = -Math.cos(b.yaw) * speed - Math.sin(b.yaw) * lat;
        } else if (b.free) follow(b);
        continue;
      }
      const dvx = b.vx - was!.vx,
        dvz = b.vz - was!.vz,
        dw = b.w - was!.w,
        dv = Math.hypot(dvx, dvz);
      const sideways = dvx * Math.cos(b.yaw) - dvz * Math.sin(b.yaw);
      // A hard sideways blow trips a car over its far wheels.
      const kick = rollKick(b.root, sideways);
      if (kick) {
        follow(b);
        b.kick = kick;
        loosen(b, 0.6 * G, 0.6 * G); // tyres scrubbing on their shoulders
        // Out of the driver's hands from here.
        b.root.userData.roll = { side: kick.side, angle: 0, done: false };
        if (b.kind === "player") {
          b.kind = "parked";
          out = 0;
        }
        continue;
      }
      if (b.kind === "player") {
        follow(b);
        b.shoved = clock;
        // drive() swings the car about its rear axle by itself. Handed back
        // as speed, that would be added again every frame it is touched.
        b.vx -= b.swing.x;
        b.vz -= b.swing.z;
        // drive() bounced it off what stopped it: the speed to go on with is
        // what the contact left, even if that was all settled a step ago.
        if (dv > 1e-4 || Math.abs(dw) > 1e-4 || b.hitV) {
          out = setVelocity(b.root, b.vx, b.vz, dw);
          const st = b.root.userData.physics!;
          // And what a bicycle takes off a car is not the speed it came at.
          st.impact = b.hitV ? dv : Math.max(st.impact ?? 0, dv);
          // The world velocity change, so a rider can tell a sideways
          // blow (traffic ploughing into them) from a head-on stop.
          st.shove = { x: dvx, z: dvz };
        }
        continue;
      }
      if (b.root.userData.bike) {
        const ridden = b.kind === "ai" && !b.free;
        if (
          Math.abs(sideways) > (ridden ? RIDDEN_SIDE : TIP_SIDE) ||
          dv > (ridden ? RIDDEN_ANY : TIP_ANY)
        ) {
          follow(b);
          // The rider keeps going as the bike is stopped or shoved from
          // under them, and takes part of the blow.
          knockOver(b, sideways, dv, was!.vx + 0.6 * dvx, was!.vz + 0.6 * dvz);
          continue;
        }
      }
      if (b.free) {
        follow(b);
        continue;
      }
      if (b.kind === "ai") {
        const along = -dvx * Math.sin(b.yaw) - dvz * Math.cos(b.yaw);
        const v = (b.entry!.v ?? 0) + along;
        const { fire, flood } = b.root.userData;
        if (
          // Nobody drives a wreck on along its lane.
          ((b.entry!.wreck || fire || flood) && dv > 0.15) ||
          Math.abs(sideways) > KNOCK_SIDE ||
          Math.abs(dw) > KNOCK_SPIN ||
          v < -1
        ) {
          // Thrown out of lane: a loose body from here, carrying its lane
          // speed plus the kick. The driver stands on the brakes.
          follow(b);
          loosen(b, 0.75 * G, 0.85 * G);
        } else if (Math.abs(along) > 1e-4) b.entry!.v = Math.max(0, v);
      } else {
        follow(b);
        // Handbrake on.
        if (Math.hypot(b.vx, b.vz) > 0.02 || Math.abs(b.w) > 0.02)
          loosen(
            b,
            b.root.userData.bike ? 5 : 0.55 * G,
            b.root.userData.bike ? 6 : 0.85 * G,
          );
        else b.vx = b.vz = b.w = 0;
      }
    }

    const booms = blasts;
    blasts = [];
    for (const boom of booms) {
      scatterLoose(boom);
      for (const b of list) {
        const dv = heave(b, boom);
        if (b.kind !== "player") {
          if (b.root === active) out = 0;
          continue;
        }
        if (!dv) continue;
        out = setVelocity(b.root, b.vx, b.vz, 0);
        const st = b.root.userData.physics!;
        st.impact = Math.max(st.impact ?? 0, Math.hypot(dv.x, dv.z));
        st.shove = dv;
      }
    }

    // 4. Loose bodies: draw them where they got to, and let them rest.
    for (const b of on) {
      if (b.mode === THROWN && b.free) {
        contain(b);
        show(b);
        // Landed on its wheels with someone at the wheel: drive on.
        if (
          b.root === active &&
          b.wheels > 2 &&
          !((b.root.userData.afloat?.lift ?? 0) > 0.6) &&
          b.tilt < LANDED &&
          Math.abs(b.vy) < 0.6 &&
          b.wt < 0.5
        ) {
          upright(b);
          delete b.root.userData.afloat;
          b.free = false;
          b.kind = "player";
          out = setVelocity(b.root, b.vx, b.vz, b.w);
          continue;
        }
        // Carried along: what the camera and the dials go by.
        if (b.root === active && b.root.userData.afloat)
          out = -Math.sin(b.yaw) * b.vx - Math.cos(b.yaw) * b.vz;
      }
      if (b.free) {
        comeToRest(b, dt);
        sent(b);
      }
    }

    // 5. People. The player's car pays for whoever it strikes.
    const me = list.find((b) => b.kind === "player"),
      had = me && { vx: me.vx, vz: me.vz, w: me.w };
    gatherPeople(focus.x, focus.z, foot as Walking | null, crowdApi);
    for (const boom of booms) blowAway(boom, crowdApi);
    if (grid.size)
      for (const b of list) {
        if (b.kind === "ai" && !b.free && Math.hypot(b.vx, b.vz) < 0.3)
          continue;
        sweepPeople(b, crowdApi);
      }
    if (grid.size) fellPeople(crowdApi);
    footPeople(foot as Walking | null, crowdApi);
    if (footPrev) {
      footPrev.x = foot!.root.position.x;
      footPrev.z = foot!.root.position.z;
    }
    knocks.update(dt, (root, q) =>
      foot?.root === root && footClear
        ? footClear({ x: q.x, y: root.position.y, z: q.z })
        : pedClear(q.x, q.z, root),
    );

    if (me && (me.vx !== had!.vx || me.vz !== had!.vz)) {
      const st = me.root.userData.physics ?? ({} as DriveState),
        stopped = !me.vx && !me.vz;
      out = setVelocity(me.root, me.vx, me.vz, stopped ? 0 : me.w - had!.w);
      st.shove = { x: me.vx - had!.vx, z: me.vz - had!.vz };
      st.impact = Math.max(st.impact ?? 0, Math.hypot(st.shove.x, st.shove.z));
    }

    for (const b of list) if (b.kind !== "parked" && !b.free) level(b, dt);

    // 6. Remember poses for next frame's velocities and sweeps.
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

  return {
    step,
    space,
    knocks,
    furnish(breakables: Breakables | null) {
      furniture = breakables;
    },
    /** What water does to the vehicles in it (flotation.ts). */
    immerse(water: Flotation) {
      flotation = water;
    },
    blast(boom: Blast) {
      blasts.push(boom);
    },
    // Knock a two-wheeler over (also one the player just came off).
    topple,
    bodies,
    // People near the player, for traffic to yield to (refreshed each step).
    get people() {
      return roadPeople;
    },
    // Is this person (walker root / player root) off their feet?
    busy: (root: Object3D) => knocks.busy(root),
    reset() {
      for (const b of bodies.values()) {
        b.vx = b.vz = b.w = 0;
        b.free = false;
        b.rest = 0;
        b.seen = -Infinity; // it may be put somewhere else now
        if (b.entry) b.entry.knocked = false;
      }
      knocks.reset();
      blasts.length = 0;
      roadPeople.length = 0;
      lastActive = null;
      footPrev = null;
    },
  };
}
