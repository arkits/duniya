// Which gear a vehicle is in. The engine pauses for each change up
// (physics.ts), the dashboard shows it (instruments.ts) and the engine sound
// follows the revs (gameplay/city-audio.ts).

import type { Spec } from "./handling.ts";

// Share of the top speed each gear runs out at.
const RATIOS: Record<number, number[]> = {
  0: [1],
  1: [1],
  4: [0.26, 0.49, 0.74, 1],
  5: [0.21, 0.39, 0.59, 0.79, 1],
};

/**
 * The gear, from 0, for `speed` m/s coming from `gear`. It changes down later
 * than up, so a steady speed never hunts between two.
 */
export function shiftGear(spec: Spec, gear: number, speed: number) {
  const ratios = RATIOS[spec.gears],
    share = Math.abs(speed) / spec.top;
  gear = Math.min(gear, ratios.length - 1);
  while (gear < ratios.length - 1 && share > 0.92 * ratios[gear]) gear++;
  while (gear > 0 && share < 0.81 * ratios[gear - 1]) gear--;
  return gear;
}

/** 0 ticking over, 1 at the end of the gear. */
export const revs = (spec: Spec, gear: number, speed: number) =>
  Math.min(1.1, Math.abs(speed) / (spec.top * RATIOS[spec.gears][gear]));
