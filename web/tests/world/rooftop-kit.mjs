// Bringing a helicopter down on a roof, for the tests.
import { fly, flightState } from "../../src/vehicles/flight.ts";

const at = (b, u, v) => ({
  x: b.x + u * b.w * b.cos + v * b.d * b.sin,
  z: b.z - u * b.w * b.sin + v * b.d * b.cos,
});
const STEPS = [0, 0.25, -0.25];
/** Points spread over a roof. */
export const spots = (b) =>
  STEPS.flatMap((u) => STEPS.map((v) => at(b, u * 1.2, v * 1.2)));
/** The same on a lot of the Fort, from its middle in metres. */
export const TERRACE_LOT = [-4.4, -1, 1.3, 4.6].flatMap((u) =>
  [-4.7, -2.9, 0.9, 4.4].map((v) => [u, v]),
);

/** Descends from twelve metres up, trying a few places and headings. */
export function landOn(b, y, world) {
  for (const p of STEPS.flatMap((u) => STEPS.map((v) => at(b, u, v))))
    for (let turn = 0; turn < 4; turn++) {
      const yaw = b.yaw + (turn * Math.PI) / 2,
        f = flightState({ id: "helicopter", ...p, yaw, y: y + 12 });
      Object.assign(f, { power: 1, airborne: true, altitude: 12 });
      let result = null;
      for (let i = 0; i < 900 && !result; i++)
        result = fly(f, 1 / 60, new Set(["KeyX"]), world);
      if (result === "landed" && f.perched) return f;
    }
  return null;
}
