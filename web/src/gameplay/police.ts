// The wanted level and how the police drive. Nobody appears out of nowhere to
// chase the player: patrols who see them give chase, units sent to the scene
// take a while to get there, and whoever loses sight of the player keeps a
// look-out round the place they were last seen (police-force.ts runs all that).
//
// No three.js import. Vehicles face -z at yaw 0; the SUVs are driven by
// vehicles/physics.ts drive() with synthetic key sets, exactly like the
// player's car, so they skid, scrape walls and take damage the same way.
//
//   const wanted = createWanted()
//   wanted.raise(weight)                   a crime; stars follow STARS_AT
//   wanted.update(dt, seen)                -> "escaped" | null
//   wanted.spotted                         they know where the player is
//   respond(level)                         the units sent at a level
//
//   const pursuit = createPursuit(cops, { drive, roadClear, settle, aim })
//   pursuit.update(dt, target)             steer every live SUV at target
//
//   steerKeys(state, car, aim, final, dt)  Set of key codes for drive()

import { jolted } from "../vehicles/suspension.ts";
import type { Aim, Cop, Force, Stance } from "../types/people.ts";
import type { drive as driveVehicle } from "../vehicles/physics.ts";
import type { RoadClear, Vehicle, XZ } from "../types/vehicles.ts";

interface PursuitOptions {
  drive: typeof driveVehicle;
  roadClear: RoadClear;
  settle?: (car: Vehicle, dt: number) => void;
  /** The way to the player (pursuit-route.ts). */
  aim: (cop: Cop, target: XZ, dt: number) => Aim;
}

export const MAX_STARS = 5;
/** Crimes, by weight, for each star. */
export const STARS_AT = [0, 1, 2, 4, 7, 11];
/** s out of sight before they call it off. */
export const LOSE_TIME = [0, 70, 85, 100, 115, 140];
export const GRACE = 3; // s they can still guess where the player went
export const FINE = 500; // ₹ taken when busted

/** Vehicles sent at each level: [fewest, most] of each force. */
export const RESPONSE: Partial<Record<Force, [number, number]>>[] = [
  {},
  { police: [1, 1] },
  { police: [2, 3] },
  { police: [3, 5], cid: [1, 1] },
  { police: [5, 5], cid: [3, 3] },
  { police: [2, 2], cid: [3, 3], army: [4, 4] },
];
/** Who gets out of one of them: [fewest, most]. */
export const CREW: Record<Force, [number, number]> = {
  police: [2, 2],
  cid: [2, 2],
  army: [2, 2],
};
/** The one SUV of the first star brings more of them. */
export const FIRST_CREW: [number, number] = [2, 4];

const between = ([least, most]: [number, number], roll: number) =>
  Math.min(most, least + Math.floor(roll * (most - least + 1)));

export function respond(level: number, rnd = Math.random) {
  const out: Record<Force, number> = { police: 0, cid: 0, army: 0 };
  for (const [force, range] of Object.entries(RESPONSE[level]))
    out[force as Force] = between(range, rnd());
  return out;
}
export const crewSize = (force: Force, level: number, rnd = Math.random) =>
  between(level === 1 && force === "police" ? FIRST_CREW : CREW[force], rnd());

/** s before the first unit is on its way, then between one and the next. */
export const CALL = [14, 20];
export const GAP = [0, 14, 10, 7, 5, 4];

export function createWanted() {
  const state = {
    level: 0,
    heat: 0, // crimes so far, by weight
    lost: 0, // s since anyone saw the player
    get spotted() {
      return state.level > 0 && state.lost < GRACE;
    },
    raise(weight = 1) {
      // Reported, not seen: the clock starts again but nothing is given away.
      state.lost = state.level ? Math.min(state.lost, GRACE) : GRACE;
      state.heat += weight;
      while (state.level < MAX_STARS && state.heat >= STARS_AT[state.level + 1])
        state.level++;
    },
    clear() {
      state.level = state.heat = state.lost = 0;
    },
    /** seen: one of them has the player in view. */
    update(dt: number, seen: boolean) {
      if (!state.level) return null;
      if (seen) state.lost = 0;
      else if ((state.lost += dt) >= LOSE_TIME[state.level]) {
        state.clear();
        return "escaped" as const;
      }
      return null;
    },
  };
  return state;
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
 * a corner. `cap` is as fast as they care to go, `standoff` how far short of
 * the player they pull up.
 */
export function steerKeys(
  state: Pick<Cop, "speed" | "stuck" | "back"> &
    Partial<Pick<Cop, "cap" | "standoff">>,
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
  const top = state.cap ?? TOP;
  let target = final
    ? Math.min(
        top,
        Math.sqrt(2 * EASY * Math.max(0, d - (state.standoff ?? 4.5))),
      )
    : Math.min(top, aim.speed ?? TURN_SPEED + Math.max(0, d - 14) * 0.6);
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
 *   settle(root, dt)                                   ramps, decks and bumps
 *   aim(cop, target, dt) -> { x, z, final, speed }     the way to the player
 */
const HALT: Set<string> = new Set(["Space"]);
export function createPursuit(
  cops: Cop[],
  { drive, roadClear, settle = (_car, _dt) => {}, aim: aimFor }: PursuitOptions,
) {
  for (const c of cops)
    Object.assign(c, { speed: 0, stuck: 0, back: 0, lastSpeed: 0 });
  function update(dt: number, goal: XZ | ((cop: Cop) => XZ)) {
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
        settle(c.root, dt);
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
      const aim = aimFor(c, typeof goal === "function" ? goal(c) : goal, dt);
      const keys = steerKeys(c, c.root, aim, aim.final, dt);
      c.speed = drive(c.root, c.speed, dt, keys, roadClear);
      settle(c.root, dt);
      c.speed = jolted(c.root, c.speed);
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
