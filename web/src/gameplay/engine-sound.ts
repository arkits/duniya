// What a vehicle's engine is doing, as its sound needs it. Vehicles have no
// gearbox (vehicles/physics.ts), so the sound has one of its own.
import type { Vehicle } from "../types/vehicles.ts";

export type Engine = "car" | "auto" | "bike" | "truck";

/** The engine under the bonnet, or null for bicycles and bullocks. */
export function engineOf({ userData: u }: Pick<Vehicle, "userData">) {
  if (u.bicycle || u.riderPose === "cart") return null;
  if (u.auto) return "auto";
  if (u.bike) return "bike";
  return u.riderPose === "tractor" ||
    u.parkedBus ||
    u.cabin === "Tempo" ||
    u.model === "Punjab" ||
    u.model === "Konkan"
    ? "truck"
    : "car";
}

/** Not burnt out, wrecked or drowned. */
export function runs({ userData: u }: Pick<Vehicle, "userData">) {
  return !u.fire && !(u.soaked! > 0) && !((u.parts?.engine ?? 0) >= 1);
}

// The speed each gear runs out at, m/s.
const GEARS: Record<Engine, number[]> = {
  car: [5, 10, 16, 24, 37],
  auto: [4, 8, 13, 20],
  bike: [6, 12, 19, 28, 41],
  truck: [3.5, 7, 11.5, 17, 26],
};

/**
 * The gear for `speed` m/s, coming from `gear`. It changes down later than
 * up, so a steady speed never hunts between two.
 */
export function shift(engine: Engine, gear: number, speed: number) {
  const tops = GEARS[engine];
  while (gear < tops.length - 1 && speed > tops[gear]) gear++;
  while (gear > 0 && speed < 0.8 * tops[gear - 1]) gear--;
  return gear;
}

/** 0 ticking over, 1 where the next gear is due. */
export const revs = (engine: Engine, gear: number, speed: number) =>
  Math.min(1.1, speed / GEARS[engine][gear]);
