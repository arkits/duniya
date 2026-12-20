// The model faces local +Z. World yaw zero in the game looks north (-Z).
import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import {
  aircraft,
  airportDistance,
  airportLevel,
} from "../world/open/airport-layout.ts";
import { BOUNDS } from "../world/open/geo.ts";
import type { Flight, Stand, Point } from "../types/vehicles.ts";

export const performanceByType = {
  cessna: { name: "Cessna 172", rotate: 21, max: 65, acceleration: 5.6 },
  turboprop: { name: "Twin turboprop", rotate: 32, max: 88, acceleration: 6.4 },
  jet: { name: "Passenger jet", rotate: 41, max: 118, acceleration: 7.2 },
  widebody: { name: "Widebody", rotate: 46, max: 128, acceleration: 6.8 },
};
export function flightState(origin: Stand): Flight {
  return {
    ...origin,
    y: airportLevel + 0.085,
    origin,
    speed: 0,
    braking: false,
    bank: 0,
    pitch: 0,
    altitude: 0,
    airborne: false,
    gear: 1,
    power: 0,
  };
}
interface Airspace {
  height: (x: number, z: number) => number;
  clear: (p: Point, r: number, drive: boolean) => boolean;
  ray: (o: Point, d: Point, reach: number, pad: number) => number;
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

const focus = new Vector3();
export function flightCamera(
  camera: PerspectiveCamera,
  f: Flight,
  yaw: number,
  pitch: number,
) {
  const { axis, span, length } = aircraft[f.id];
  const distance = Math.max(
    length * 1.19,
    span * 0.96,
    span / (camera.aspect * 0.78),
  );
  const elevation = clamp(pitch, 0.04, 1.14);
  focus.set(f.x, f.y + axis + 0.078 * span, f.z);
  camera.position
    .set(
      Math.sin(yaw) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(yaw) * Math.cos(elevation),
    )
    .multiplyScalar(distance)
    .add(focus);
  camera.lookAt(focus);
  camera.rotateZ(0.14 * f.bank);
}
