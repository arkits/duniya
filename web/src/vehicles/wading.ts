// A driven car in water it can still stand in: the drag, the engine's intake,
// and the moment the water or the edge of a quay takes it off its wheels. From
// there physics/flotation.ts has it.
import { lifted, engineSpot, soakEngine } from "../physics/flotation.ts";
import type { Vehicle } from "../types/vehicles.ts";

const DROP = 0.35; // m the bed may fall away in one step before wheels hang
const FLOATS = 0.85; // share of its weight at which it goes adrift

interface Water {
  /** Still level, or null where there is none. */
  level(x: number, z: number): number | null;
  /** The moving surface, or null. */
  height(x: number, z: number): number | null;
}

/**
 * One step, before the car is set down on the ground at its new place. Returns
 * its speed, how deep it stands, and whether it has left the ground.
 */
export function wade(
  car: Vehicle,
  speed: number,
  dt: number,
  water: Water,
  bed: (x: number, z: number) => number,
) {
  const { x, y, z } = car.position,
    yaw = car.rotation.y,
    fx = -Math.sin(yaw),
    fz = -Math.cos(yaw),
    reach = (car.userData.wheelbase ?? 2.6) / 2,
    pitch = Math.sin(car.rotation.x);
  let depth = 0,
    hanging = false;
  for (const s of [1, -1]) {
    const wx = x + fx * reach * s,
      wz = z + fz * reach * s,
      floor = bed(wx, wz),
      top = water.height(wx, wz);
    if (top !== null) depth += Math.max(0, top - floor) / 2;
    if (y + pitch * reach * s - floor > DROP && water.level(wx, wz) !== null)
      hanging = true;
  }
  if (depth > 0) {
    const k = depth * (0.45 + 0.2 * Math.abs(speed));
    speed /= 1 + k * dt;
  }
  const e = engineSpot(car),
    ex = x - fx * e.z,
    ez = z - fz * e.z,
    surface = water.height(ex, ez);
  soakEngine(car, dt, surface !== null && surface - bed(ex, ez) > e.y);
  return {
    speed,
    depth,
    adrift: hanging || lifted(depth, car.userData) > FLOATS,
  };
}
