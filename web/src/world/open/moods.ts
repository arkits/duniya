// Light and air around the map pins. Each amount runs 0..1 and eases out over
// a few blocks, so a drive along the coast passes from one to the next.
import { districts, shores } from "./district-layout.ts";
import { pier } from "./pier-layout.ts";
import { forestDepth } from "./planting.ts";

export type Mood = {
  /** Damp air held under the trees at Aarey. */
  forest: number;
  /** Low sun over the sea, on the west coast and at Powai Lake. */
  golden: number;
  /** Clear air above the haze, at the Trombay lookout. */
  lookout: number;
};

const [worli, carter] = shores;
const coast: [site: { x: number; z: number }, amount: number][] = [
  [worli, 0.82],
  [carter, 0.9],
  [districts.find((s) => s.id === "juhu")!, 1],
  [pier, 0.74],
];
const hill = districts.find((s) => s.id === "trombay")!;
const ease = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

export function moodAt(x: number, y: number, z: number): Mood {
  let golden = 0;
  for (const [s, amount] of coast)
    golden = Math.max(
      golden,
      amount * ease((560 - Math.hypot(x - s.x, z - s.z)) / 400),
    );
  return {
    forest: forestDepth(x, z),
    golden,
    lookout:
      ease((420 - Math.hypot(x - hill.x, z - hill.z)) / 300) *
      ease((y - 45) / 55),
  };
}
