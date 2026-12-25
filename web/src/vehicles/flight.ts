// The model faces local +Z. World yaw zero in the game looks north (-Z).
import { Euler, MathUtils, Vector3, type PerspectiveCamera } from "three";
import {
  aircraft,
  airportDistance,
  airportLevel,
} from "../world/open/airport-layout.ts";
import { BOUNDS } from "../world/open/geo.ts";
import type { Flight, Stand, Point } from "../types/vehicles.ts";
import type { Top } from "../world/roofs.ts";

export const performanceByType = {
  helicopter: { name: "Sagar Air helicopter", max: 65 },
  cessna: { name: "Cessna 172", rotate: 21, max: 65, acceleration: 5.6 },
  turboprop: { name: "Twin turboprop", rotate: 32, max: 88, acceleration: 6.4 },
  jet: { name: "Passenger jet", rotate: 41, max: 118, acceleration: 7.2 },
  widebody: { name: "Widebody", rotate: 46, max: 128, acceleration: 6.8 },
};
export function flightState(origin: Stand): Flight {
  return {
    ...origin,
    y: (origin.y ?? airportLevel) + 0.085,
    climb: 0,
    origin,
    speed: 0,
    braking: false,
    bank: 0,
    pitch: 0,
    altitude: 0,
    airborne: false,
    perched: false,
    gear: 1,
    power: 0,
  };
}
export interface Airspace {
  height: (x: number, z: number) => number;
  clear: (p: Point, r: number, drive: boolean) => boolean;
  ray: (o: Point, d: Point, reach: number, pad: number) => number;
  /** The top of whatever stands at a point, below `feet`. */
  roof?: (x: number, z: number, feet: number) => Top | null;
}
const { damp, clamp, smoothstep } = MathUtils;
const approach = (n: number, target: number, amount: number) =>
  n + clamp(target - n, -amount, amount);
const direction = new Vector3(),
  center = new Vector3(),
  cross = new Vector3();
export const heading = (f: Flight) => f.yaw - Math.PI;
export const stopped = (f: Flight) => !f.airborne && Math.abs(f.speed) < 0.8;
export function fly(
  f: Flight,
  dt: number,
  keys: ReadonlySet<string>,
  world: Airspace,
) {
  if (f.id === "helicopter") return hover(f, dt, keys, world);
  const { rotate, max, acceleration } = performanceByType[f.id];
  const { length, span, axis, radius } = aircraft[f.id];
  const thrust = keys.has("KeyW"),
    brake = keys.has("KeyS"),
    up = keys.has("Space") || keys.has("ArrowDown"),
    down = keys.has("KeyX") || keys.has("ArrowUp"),
    steer =
      Number(keys.has("KeyA") || keys.has("ArrowLeft")) -
      Number(keys.has("KeyD") || keys.has("ArrowRight"));
  // Throttle holds its setting in flight. At idle on the apron the tyres
  // roll down to rest. Pressing S again at rest starts pushback.
  f.braking = brake && (f.speed > 0 || f.braking);
  if (brake)
    f.speed = approach(
      f.speed,
      f.airborne ? rotate * 0.62 : f.braking ? 0 : -9,
      dt * (f.airborne ? 8 : f.speed > 0 ? 13 : 3.8),
    );
  else if (thrust)
    f.speed = approach(
      f.speed,
      max,
      dt * acceleration * (1 - (0.55 * Math.max(0, f.speed)) / max),
    );
  else if (!f.airborne) f.speed = approach(f.speed, 0, dt * 2.9);
  f.power = damp(f.power, thrust ? 1 : Math.abs(f.speed) / max, 3, dt);
  if (!f.airborne && up && f.speed >= rotate) f.airborne = true;
  const lift = smoothstep(f.speed, rotate * 0.67, rotate);
  const bankLimit = 0.69 * smoothstep(f.altitude, 0, span * 0.35);
  f.bank = damp(f.bank, f.airborne ? steer * bankLimit : 0, 3.6, dt);
  const oldYaw = f.yaw;
  if (f.airborne) {
    // Coordinated turn, with reduced authority just above the runway.
    f.yaw +=
      dt * ((Math.tan(f.bank) * 20) / Math.max(25, f.speed) + 0.08 * steer);
  } else {
    f.yaw +=
      (steer * dt * clamp(f.speed / 5, -1, 1) * Math.min(1, 22 / length)) /
      (1 + Math.abs(f.speed) * 0.036);
  }
  const angle = Number(up) * 0.38 - Number(down) * 0.29;
  const target = lift * angle - (1 - lift) * 0.33;
  f.pitch = damp(
    f.pitch,
    f.airborne ? Math.min(target, (480 - f.y) / 40) : 0,
    3.9,
    dt,
  );
  const s = Math.sin(f.yaw),
    c = Math.cos(f.yaw),
    travel = dt * f.speed * Math.cos(f.pitch);
  const x = f.x + s * travel,
    z = f.z + c * travel;
  if (
    x < BOUNDS.x0 + 55 ||
    x > BOUNDS.x1 - 55 ||
    z < BOUNDS.z0 + 55 ||
    z > BOUNDS.z1 - 55
  ) {
    f.yaw += Math.PI;
    f.bank = 0;
    return "turn";
  }
  const ground =
    (airportDistance(x, z) > 0 ? airportLevel : world.height(x, z)) + 0.085;
  const y = f.airborne ? f.y + dt * f.speed * Math.sin(f.pitch) : ground;
  const height = y - ground;
  // Test a spine and the wings at their actual height, including the nose
  // of a long jet when turning on the ramp.
  direction.set(s, 0, c);
  center.set(x - s * length * 0.43, y + axis, z - c * length * 0.43);
  const fuselage = world.ray(center, direction, length * 0.88, radius * 0.83);
  const sweep =
    f.id === "cessna" ? -1 : f.id === "turboprop" ? 0.4 : length * 0.09;
  cross.set(c * Math.cos(f.bank), -Math.sin(f.bank), -s * Math.cos(f.bank));
  center
    .set(x - s * sweep, y + axis, z - c * sweep)
    .addScaledVector(cross, -span * 0.49);
  const wing = world.ray(center, cross, span * 0.98, radius * 0.27);
  const blocked = Number.isFinite(fuselage) || Number.isFinite(wing);
  const touchdown = f.airborne && height <= 0;
  if (
    blocked ||
    ((!f.airborne || touchdown) &&
      (!world.clear({ x, y: ground, z }, radius, true) ||
        Math.abs(f.y - ground) > 1))
  ) {
    if (f.airborne) return "crash";
    f.yaw = oldYaw;
    f.speed = 0;
    return "blocked";
  }
  if (touchdown) {
    if (f.speed * Math.sin(f.pitch) < -10 || Math.abs(f.bank) > 0.35)
      return "crash";
    f.gear = 1;
    f.airborne = false;
    f.bank = f.pitch = 0;
  }
  f.x = x;
  f.z = z;
  f.y = Math.max(ground, y);
  f.altitude = Math.max(0, height);
  f.gear = approach(f.gear, f.altitude > 18 ? 0 : 1, dt * 0.95);
  return touchdown ? "landed" : null;
}

export function flightReadout(f: Flight) {
  if (f.id === "helicopter") {
    const status =
      f.power < 1
        ? "Starting · " + Math.floor(100 * f.power) + "%"
        : !f.airborne
          ? "Ready to climb"
          : Math.round(f.altitude) + " m · " + f.climb.toFixed(1) + " m/s";
    return "Sagar Air · " + status;
  }
  const { name, rotate } = performanceByType[f.id];
  let status;
  if (f.airborne) {
    status = Math.round(f.altitude) + " m above ground";
    if (f.speed < rotate * 0.84) status += " · Low speed";
  } else if (
    f.id !== "cessna" &&
    Math.hypot(f.x - f.origin.x, f.z - f.origin.z) < 12
  ) {
    status = "Reverse out of the gate";
  } else {
    status =
      f.speed >= rotate
        ? "Climb for takeoff"
        : "Takeoff at " + Math.ceil(rotate * 3.6) + " km/h";
  }
  return name + " · " + status;
}

const CLOSE = 5.5; // m, just outside the cabin
const focus = new Vector3();
export function flightCamera(
  camera: PerspectiveCamera,
  f: Flight,
  yaw: number,
  pitch: number,
  ray?: Airspace["ray"],
) {
  const { axis, span, length } = aircraft[f.id];
  const distance = Math.max(
    length * (f.id === "helicopter" ? 1.55 : 1.19),
    span * 0.96,
    span / (camera.aspect * 0.78),
  );
  const elevation = clamp(pitch, 0.04, 1.14);
  focus.set(f.x, f.y + axis + 0.078 * span, f.z);
  camera.position.set(
    Math.sin(yaw) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(yaw) * Math.cos(elevation),
  );
  // Among the roofs a taller building can get in between.
  const sight =
    f.id === "helicopter" && ray
      ? ray(focus, camera.position, distance, 0.3)
      : Infinity;
  camera.position
    .multiplyScalar(Math.min(distance, Math.max(CLOSE, sight)))
    .add(focus);
  camera.lookAt(focus);
  camera.rotateZ(0.14 * f.bank);
}

const attitude = new Euler(),
  hub = new Vector3();
// Both ends of each skid, and between them.
const SKIDS = [
  [-1, -1.5],
  [-1, 1.9],
  [1, -1.5],
  [1, 1.9],
  [0, 0],
];
const LEVEL = 0.2; // m, how uneven a roof may be under the skids
/** What the skids would come down on: the ground, or a roof above it. */
function beneath(f: Flight, x: number, z: number, world: Airspace) {
  const ground = airportDistance(x, z) > 0 ? airportLevel : world.height(x, z),
    s = Math.sin(f.yaw),
    c = Math.cos(f.yaw);
  const tops = SKIDS.map(
    ([u, v]) =>
      world.roof?.(x + u * c + v * s, z - u * s + v * c, f.y + 0.3) ?? null,
  );
  const y = Math.max(ground, ...tops.map((top) => top?.y ?? -Infinity)),
    roof = y > ground + LEVEL;
  return {
    y: y + 0.085,
    roof,
    sound: () =>
      roof
        ? tops.every((top) => top?.flat && y - top.y < LEVEL)
        : world.clear({ x, y: y + 0.085, z }, 1, true),
  };
}
// Collective holds vertical speed. Below ten metres ease into a flare so
// holding descend all the way to a flat pad or roof is a safe landing. Coming
// up slowly against something only stops it; the rotor forgives nothing.
function hover(
  f: Flight,
  dt: number,
  keys: ReadonlySet<string>,
  world: Airspace,
) {
  f.power = approach(f.power, 1, dt / 2.4);
  const up = keys.has("Space") || keys.has("ArrowDown"),
    down = keys.has("KeyX") || keys.has("ArrowUp");
  if (!f.airborne && (!up || f.power < 1)) return null;
  const steer =
    Number(keys.has("KeyA") || keys.has("ArrowLeft")) -
    Number(keys.has("KeyD") || keys.has("ArrowRight"));
  const target = keys.has("KeyW")
    ? performanceByType.helicopter.max
    : keys.has("KeyS")
      ? -17
      : 0;
  f.speed = approach(f.speed, target, dt * (target ? 9 : 15));
  const forward = f.speed / performanceByType.helicopter.max;
  const authority = smoothstep(f.altitude, 0, 4);
  const oldYaw = f.yaw;
  f.yaw += dt * steer * (1.32 - 0.94 * Math.abs(forward));
  f.bank = damp(f.bank, steer * forward * 0.58 * authority, 4, dt);
  f.pitch = damp(
    f.pitch,
    authority *
      (-0.16 * forward + clamp((f.speed - target) * 0.006, -0.12, 0.13)),
    4,
    dt,
  );
  f.climb = damp(
    f.climb,
    up
      ? clamp((480 - f.y) * 1.2, 0, 14)
      : down
        ? -clamp(f.altitude, 1.6, 11)
        : 0,
    4,
    dt,
  );
  const s = Math.sin(f.yaw),
    c = Math.cos(f.yaw),
    x = f.x + s * f.speed * dt,
    z = f.z + c * f.speed * dt;
  if (
    x < BOUNDS.x0 + 55 ||
    x > BOUNDS.x1 - 55 ||
    z < BOUNDS.z0 + 55 ||
    z > BOUNDS.z1 - 55
  ) {
    f.yaw += Math.PI;
    f.bank = 0;
    return "turn";
  }
  const under = beneath(f, x, z, world),
    ground = under.y;
  const y = f.y + dt * f.climb;
  function touch() {
    if (f.climb < -5 || Math.abs(f.speed) > 3) return "crash";
    f.yaw = oldYaw;
    f.speed = f.climb = 0;
    return "held";
  }
  attitude.set(-f.pitch, f.yaw, -f.bank, "YXZ");
  direction.set(0, 0, 1).applyEuler(attitude);
  hub.set(x, y, z);
  center.set(0, 1.4, -1.8).applyEuler(attitude).add(hub);
  if (Number.isFinite(world.ray(center, direction, 4, 0.88))) return touch();
  center.set(0, 2.12, -7.65).applyEuler(attitude).add(hub);
  if (Number.isFinite(world.ray(center, direction, 6, 0.47))) return touch();
  // Overlapping chords cover the swept disc, including its low edge in a bank.
  const r = aircraft.helicopter.span / 2;
  cross.set(1, 0, 0).applyEuler(attitude);
  hub.add(center.set(0, 3.18, 0).applyEuler(attitude));
  for (let i = -5; i <= 5; i++) {
    const half = Math.sqrt(r * r - i * i);
    center
      .copy(hub)
      .addScaledVector(direction, i)
      .addScaledVector(cross, -half);
    if (Number.isFinite(world.ray(center, cross, 2 * half, 0.54)))
      return "crash";
  }
  const landed = y <= ground;
  if (landed) {
    if (f.climb < -5 || Math.abs(f.speed) > 8 || ground - y > 0.6)
      return "crash";
    if (!under.sound()) return touch();
    f.perched = under.roof;
    f.speed = f.climb = f.pitch = f.bank = 0;
  }
  f.x = x;
  f.z = z;
  f.y = Math.max(ground, y);
  f.altitude = f.y - ground;
  f.airborne = !landed;
  return landed ? "landed" : null;
}
