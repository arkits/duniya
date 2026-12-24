// Which engine recordings a vehicle has, and whether it runs. Its gears are in
// vehicles/gearbox.ts.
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
    u.truck ||
    u.model === "Punjab" ||
    u.model === "Konkan" ||
    u.model === "WaterTanker"
    ? "truck"
    : "car";
}

/** Not burnt out, wrecked or drowned. */
export function runs({ userData: u }: Pick<Vehicle, "userData">) {
  return !u.fire && !(u.soaked! > 0) && !((u.parts?.engine ?? 0) >= 1);
}
