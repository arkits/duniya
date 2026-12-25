// Carjacking: take a vehicle out of traffic and send its driver running.
//
// Plain functions with no three.js import. Vehicles are { position: {x, z},
// rotation: {y}, userData } roots; traffic entries are
// street-traffic.ts entries ({ root, v, live, knocked, wreck }).
//
//   pickJack(movers, pos, reach)     nearest entry the player can take, or null
//                                    (what the police do about theirs is in
//                                    police-force.ts seize())
//   doorSpot(root, clear)            where the driver gets out, or null
//   createFugitive(x, z, from)       driver state; stepFugitive moves it
//
// Vehicles face -z at yaw 0 and Mumbai cars are right-hand drive, so the
// driver's door is on the vehicle's local +x side.

import type { Fugitive } from "../types/people.ts";
import type { TrafficEntry, Vehicle, XZ } from "../types/vehicles.ts";

export const JACK_SPEED = 4.5; // m/s: faster than this and the door stays shut
export const JACK_REACH = 4.7; // m: matches the parked-vehicle reach in main.ts
export const RUN = 4.6; // m/s while fleeing
export const PANIC = 5.5; // s of running before slowing to a walk
export const WALK = 1.5;
export const GONE = 26; // s after which a fugitive is put away

const OPEN_END = 1.5; // m of a long vehicle's half that counts as its middle
/**
 * Square of the distance someone at `pos` has to go to get in. One stands
 * beside a car, but a lorry or a bus may be boarded from anywhere along it.
 */
export function boardingDistance(
  { position, rotation, userData }: Vehicle,
  pos: XZ & { y?: number },
) {
  const extra = Math.max(0, (userData?.half ?? 1.19) - OPEN_END);
  let dx = pos.x - position.x,
    dz = pos.z - position.z;
  if (extra) {
    const s = Math.sin(rotation.y),
      c = Math.cos(rotation.y),
      slide = Math.max(-extra, Math.min(extra, dx * s + dz * c));
    dx -= slide * s;
    dz -= slide * c;
  }
  return dx * dx + dz * dz;
}

/** The nearest live, slow traffic entry within reach of pos, or null. */
export function pickJack(
  movers: TrafficEntry[],
  pos: XZ & { y?: number },
  reach: number = JACK_REACH,
) {
  let best: TrafficEntry | null = null,
    bestD = reach * reach;
  for (const t of movers) {
    if (!t || t.live === false || t.knocked || t.wreck) continue;
    const root = t.root;
    if (!root || root.visible === false) continue;
    if (root.userData?.roll || root.userData?.fire?.blown) continue;
    if (Math.abs(t.v ?? 0) > JACK_SPEED) continue;
    // Not one up on a flyover, nor one under it.
    if (pos.y !== undefined && Math.abs(root.position.y - pos.y) > 3) continue;
    const d = boardingDistance(root, pos);
    if (d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** World point at local (x, z) of a vehicle root. */
export function local(
  root: Pick<Vehicle, "position" | "rotation">,
  x: number,
  z: number,
) {
  const a = root.rotation.y,
    c = Math.cos(a),
    s = Math.sin(a);
  return {
    x: root.position.x + c * x + s * z,
    z: root.position.z - s * x + c * z,
  };
}

/** Driver's door first, then the far door, then behind and ahead. */
export function doorSpot(
  root: Vehicle,
  clear: (x: number, z: number) => boolean = (_x, _z) => true,
) {
  const door = root.userData?.doorZ ?? 0;
  const w = root.userData?.bike ? 0.9 : root.userData?.half! < 1 ? 1.2 : 1.6,
    l = (root.userData?.half ?? 1.19) + 1.7;
  for (const [x, z] of [
    [w, door],
    [-w, door],
    [0, l],
    [0, -l],
  ]) {
    const p = local(root, x, z);
    if (clear(p.x, p.z)) return p;
  }
  return null;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A pulled-out driver: stumbles a moment, then runs away from `from`. */
export function createFugitive(x: number, z: number, from: XZ, seed = 0) {
  const away = Math.atan2(x - from.x, z - from.z);
  return {
    x,
    z,
    yaw: away,
    // Glance back at the vehicle while stumbling out.
    heading: away + (((seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.9,
    t: 0,
    speed: 0,
    gait: 0, // 0 idle, 1 walk, 2 run
    done: false,
  };
}

const STUMBLE = 0.45;
const TRIES = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI];

/**
 * Moves a fugitive for dt seconds. clear(x, z) says whether a point is
 * walkable; threat is the stolen vehicle's position (or null), which the
 * driver keeps clear of. Returns the fugitive.
 */
export function stepFugitive(
  f: Fugitive,
  dt: number,
  clear: (x: number, z: number) => boolean = (_x, _z) => true,
  threat: XZ | null = null,
) {
  f.t += dt;
  if (f.t > GONE) f.done = true;
  if (f.done) return f;
  if (f.t < STUMBLE) {
    f.speed = 0;
    f.gait = 0;
    return f;
  }
  const target = f.t < PANIC ? RUN : WALK;
  f.speed +=
    Math.sign(target - f.speed) * Math.min(Math.abs(target - f.speed), 9 * dt);
  f.gait = f.speed > 2.6 ? 2 : f.speed > 0.2 ? 1 : 0;
  // Bend the path away from the vehicle while it is close.
  if (threat) {
    const dx = f.x - threat.x,
      dz = f.z - threat.z;
    if (dx * dx + dz * dz < 64)
      f.heading += wrap(Math.atan2(dx, dz) - f.heading) * Math.min(1, 2 * dt);
  }
  const step = f.speed * dt;
  let moved = false;
  for (const turn of TRIES) {
    const h = f.heading + turn,
      x = f.x + Math.sin(h) * step,
      z = f.z + Math.cos(h) * step;
    if (!clear(x, z)) continue;
    f.x = x;
    f.z = z;
    // Keep the detour so the fugitive follows walls instead of re-hitting them.
    if (turn) f.heading = wrap(f.heading + turn * 0.35);
    moved = true;
    break;
  }
  if (!moved) {
    f.speed = 0;
    f.gait = 0;
  }
  f.yaw += wrap(f.heading - f.yaw) * Math.min(1, 10 * dt);
  return f;
}
