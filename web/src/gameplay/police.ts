// Police pursuit after a carjacking: a wanted level, patrol vans that hunt
// the player through the Fort street grid, and the busted / escaped rules.
//
// No three.js import. Vehicles face -z at yaw 0; the vans are driven by
// vehicles/physics.ts drive() with synthetic key sets, exactly like the
// player's car, so they skid, scrape walls and take damage the same way.
//
//   const wanted = createWanted()
//   wanted.raise()                         a crime was seen: one more star
//   wanted.update(dt, { near, close, still, onFoot }) -> "busted" | "escaped" | null
//
//   const pursuit = createPursuit(cops, { drive, roadClear, settle, spawnAt })
//   pursuit.update(dt, target)             steer every live van at target
//
//   waypoint(from, to)                     next point to aim for on the grid
//   steerKeys(state, car, aim, final, dt)  Set of key codes for drive()

import { AVENUES, STREETS } from "../world/fort-plan.ts";
import type { Aim, Cop, Stance } from "../types/people.ts";
import type { drive as driveVehicle } from "../vehicles/physics.ts";
import type { RoadClear, Vehicle, XZ } from "../types/vehicles.ts";

interface PursuitOptions {
  drive: typeof driveVehicle;
  roadClear: RoadClear;
  settle?: (car: Vehicle) => void;
  /** The way to the player. */
  aim?: (cop: Cop, target: XZ, dt: number) => Aim;
}

export const MAX_STARS = 3;
export const COPS_FOR = [0, 1, 2, 3]; // SUVs hunting at each wanted level: one a star
export const SEEN = 85; // m: a van this close keeps the heat on
export const LOSE_TIME = [0, 9, 13, 17]; // s out of sight to lose each level
export const BUST_TIME = 2.6; // s pinned (slow, a van alongside) to be busted
export const BUST_FOOT = 1.4; // s on foot with a van stopped beside you
export const BUST_RANGE = 6.5; // m centre to centre
export const FINE = 500; // ₹ taken when busted
export const HEAT = 8; // s after a crime before hiding starts to count

export function createWanted() {
  const state = {
    level: 0,
    lost: 0, // s with no van in sight
    pinned: 0, // s held by a van
    raise() {
      state.level = Math.min(MAX_STARS, state.level + 1);
      // The police know where the crime was: no hiding while they close in.
      state.lost = -HEAT;
    },
    clear() {
      state.level = 0;
      state.lost = state.pinned = 0;
    },
    /**
     * near: distance (m) to the closest live van, Infinity for none.
     * close: a van within BUST_RANGE that is itself nearly stopped.
     * still: the player (or the player's vehicle) is barely moving.
     */
    update(
      dt: number,
      { near = Infinity, close = false, still = false, onFoot = false },
    ) {
      if (!state.level) return null;
      if (close && still) {
        state.pinned += dt;
        if (state.pinned >= (onFoot ? BUST_FOOT : BUST_TIME)) {
          state.clear();
          return "busted";
        }
      } else state.pinned = Math.max(0, state.pinned - dt * 2);
      if (near < SEEN) state.lost = Math.min(state.lost, 0);
      else {
        state.lost += dt;
        if (state.lost >= LOSE_TIME[state.level]) {
          state.clear();
          return "escaped";
        }
      }
      return null;
    },
  };
  return state;
}

// ---- Routing on the Fort grid (world.ts roads) ----
export const GRID = {
  avenues: AVENUES,
  streets: STREETS,
  half: 7, // half the carriageway width
};

const nearestOf = (v: number, list: number[]) =>
  list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const dist = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);

/** Inside the grid's outer roads (with a carriageway of slack)? */
export function onGrid(p: XZ, grid = GRID) {
  const { avenues: X, streets: Z, half } = grid;
  return (
    p.x > X[0] - half &&
    p.x < X[X.length - 1] + half &&
    p.z > Z[0] - half &&
    p.z < Z[Z.length - 1] + half
  );
}

// Crossing street between two points on avenues (or avenue between two
// points on streets): the shortest dog-leg, nearest the start on a tie.
function via(from: number, to: number, list: number[]) {
  let best = list[0],
    cost = Infinity;
  for (const s of list) {
    const c = Math.abs(from - s) + Math.abs(s - to) + Math.abs(from - s) * 1e-3;
    if (c < cost) {
      cost = c;
      best = s;
    }
  }
  return best;
}

/**
 * The next point a van should drive at to reach `to` from `from` along
 * the grid: straight at the target when they share a road or are close,
 * otherwise the junction where the van must turn. Targets off the grid
 * (Sea Link, the coast road) are reached through the nearest junction on
 * the western avenue.
 */
export function waypoint(from: XZ, to: XZ, grid = GRID): Aim {
  const { avenues: X, streets: Z, half } = grid;
  if (dist(from, to) < 22) return { x: to.x, z: to.z, final: true };
  const inFrom = onGrid(from, grid),
    inTo = onGrid(to, grid);
  if (inFrom !== inTo) {
    // Leave or join the grid through the junction nearest the outside end.
    const out = inTo ? from : to,
      gate = { x: nearestOf(out.x, X), z: nearestOf(out.z, Z) };
    if (dist(from, gate) < 12) return { x: to.x, z: to.z, final: !inTo };
    return inFrom
      ? { ...waypoint(from, gate, grid), final: false }
      : { x: gate.x, z: gate.z, final: false };
  }
  if (!inTo) return { x: to.x, z: to.z, final: true };
  const av = nearestOf(from.x, X),
    st = nearestOf(from.z, Z),
    tav = nearestOf(to.x, X),
    tst = nearestOf(to.z, Z);
  const fromAv = Math.abs(from.x - av) < half,
    fromSt = Math.abs(from.z - st) < half,
    // A player on the footpath still counts as on that road.
    toAv = Math.abs(to.x - tav) < half + 5,
    toSt = Math.abs(to.z - tst) < half + 5;
  if ((fromAv && toAv && av === tav) || (fromSt && toSt && st === tst))
    return { x: to.x, z: to.z, final: true };
  if (!fromAv && !fromSt) return { x: to.x, z: to.z, final: true };
  if (fromAv && (!fromSt || !toAv)) {
    // Along this avenue to the street the target is on (or a crossing one).
    const z = toSt ? tst : via(from.z, to.z, Z);
    if (Math.abs(from.z - z) < half)
      return { x: toAv ? tav : to.x, z, final: false };
    return { x: av, z, final: false };
  }
  // On a street: along it to the target's avenue (or a crossing one).
  const x = toAv ? tav : via(from.x, to.x, X);
  if (Math.abs(from.x - x) < half)
    return { x, z: toSt ? tst : to.z, final: false };
  return { x, z: st, final: false };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Signed heading error (rad, + means turn left) from car to aim. */
export function headingError(
  car: Pick<Vehicle, "position" | "rotation">,
  aim: XZ,
) {
  const want = Math.atan2(-(aim.x - car.position.x), -(aim.z - car.position.z));
  return wrap(want - car.rotation.y);
}

export const TOP = 24; // m/s on a clear run (~86 km/h)
const TURN_SPEED = 9; // m/s through a junction
const EASY = 6; // m/s² of braking to stop beside the player
const STUCK = 1.1; // s pushing without moving before backing out
const BACK = 1.3; // s of reversing

/**
 * Keys for drive(): W/S throttle and brake, A/D steer. `state` holds
 * { speed, stuck, back } between frames. `final` means the aim is the
 * player, so the van closes in and stops alongside instead of slowing for
 * a corner.
 */
export function steerKeys(
  state: Pick<Cop, "speed" | "stuck" | "back">,
  car: Pick<Vehicle, "position" | "rotation">,
  aim: XZ & { speed?: number },
  final: boolean,
  dt: number,
) {
  const keys = new Set<string>(),
    err = headingError(car, aim),
    d = Math.hypot(aim.x - car.position.x, aim.z - car.position.z),
    v = state.speed;
  if (state.back > 0) {
    // Back out of a wall or a jam, steering the tail away from the aim.
    state.back -= dt;
    keys.add("KeyS");
    keys.add(err > 0 ? "KeyD" : "KeyA");
    return keys;
  }
  // Facing well away at low speed: reverse round (a three-point turn).
  if (Math.abs(err) > 2 && Math.abs(v) < 4 && d > 6) {
    keys.add("KeyS");
    keys.add(err > 0 ? "KeyD" : "KeyA");
    return keys;
  }
  if (err > 0.05) keys.add("KeyA");
  else if (err < -0.05) keys.add("KeyD");
  // A planned route (pursuit-route.ts) says how fast this stretch may be taken.
  let target = final
    ? Math.min(TOP, Math.sqrt(2 * EASY * Math.max(0, d - 4.5)))
    : (aim.speed ?? Math.min(TOP, TURN_SPEED + Math.max(0, d - 14) * 0.6));
  if (Math.abs(err) > 0.5) target = Math.min(target, 7);
  if (v > target + (final ? 0.5 : 1.5)) keys.add("KeyS");
  else if (v < target) keys.add("KeyW");
  // Pushing against something without moving: back out.
  if (keys.has("KeyW") && Math.abs(v) < 0.6 && target > 2) {
    state.stuck += dt;
    if (state.stuck > STUCK) {
      state.stuck = 0;
      state.back = BACK;
    }
  } else state.stuck = 0;
  return keys;
}

/**
 * Drives the police vans. cops are traffic-style entries
 * { root, v, live, knocked, rejoin, half } shared with the contact solver,
 * which may knock a van off course (knocked) and hand it back (rejoin).
 * A van with `parked` set has let its crew out (arrest.ts) and stays put.
 *   drive(root, speed, dt, keys, roadClear) -> speed   (vehicles/physics.ts)
 *   settle(root)                                       ramps and decks
 *   aim(cop, target, dt) -> { x, z, final, speed }     the way to the player
 */
const HALT: Set<string> = new Set(["Space"]);
export function createPursuit(
  cops: Cop[],
  {
    drive,
    roadClear,
    settle = (_car) => {},
    aim: aimFor = (c, target, _dt) => waypoint(c.root.position, target),
  }: PursuitOptions,
) {
  for (const c of cops)
    Object.assign(c, { speed: 0, stuck: 0, back: 0, lastSpeed: 0 });
  function update(dt: number, target: XZ) {
    for (const c of cops) {
      if (!c.live) continue;
      c.lastSpeed = c.v;
      // Knocked about, or overturned for good.
      const { roll, fire, flood } = c.root.userData;
      if (c.knocked || roll || fire || flood) {
        c.v = c.speed = 0;
        continue;
      }
      // Stopped with the crew out on foot: hold the brakes.
      if (c.parked) {
        c.speed = drive(c.root, c.speed, dt, HALT, roadClear);
        settle(c.root);
        c.v = Math.abs(c.speed);
        continue;
      }
      if (c.rejoin) {
        c.rejoin = false;
        delete c.root.userData.physics;
        c.speed = 0;
      }
      // Pick up any change the contact solver made to the van's speed.
      c.speed = Math.sign(c.speed) * Math.min(Math.abs(c.speed), c.v ?? 0);
      const aim = aimFor(c, target, dt);
      const keys = steerKeys(c, c.root, aim, aim.final, dt);
      c.speed = drive(c.root, c.speed, dt, keys, roadClear);
      settle(c.root);
      c.v = Math.abs(c.speed);
    }
  }
  return { update };
}

/**
 * Picks a spawn for a van from road points [{x, z, yaw}]: out of sight
 * behind the camera where possible, between min and max metres from the
 * player, and not on top of anything (free(x, z)).
 */
export function pickSpawn(
  points: Stance[],
  player: XZ,
  view: XZ | null,
  free: (x: number, z: number) => boolean = (_x, _z) => true,
  min = 55,
  max = 140,
) {
  let best: Stance | null = null,
    score = Infinity;
  for (const p of points) {
    const dx = p.x - player.x,
      dz = p.z - player.z,
      d = Math.hypot(dx, dz);
    if (d < min) continue;
    // Prefer points behind the camera (view: unit forward on the ground).
    const ahead = view ? (dx * view.x + dz * view.z) / (d || 1) : 0;
    const s =
      (d > max ? d - max : 0) * 4 +
      ahead * 40 +
      Math.abs(d - (min + max) / 2) * 0.1;
    if (s < score && free(p.x, p.z)) {
      best = p;
      score = s;
    }
  }
  return best;
}
