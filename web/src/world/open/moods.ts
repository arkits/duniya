// Light and air around the map pins. Each amount runs 0..1 and eases out over
// a few blocks, so a drive along the coast passes from one to the next.
import { districts, shores } from "./district-layout.ts";
import { approaches } from "./approaches.ts";
import { lakeLight } from "./ekta-layout.ts";
import { pier } from "./pier-layout.ts";
import { forestDepth } from "./planting.ts";

export type Mood = {
  /** Damp air held under the trees at Aarey, and left below in the climb. */
  forest: number;
  /** Low sun over the sea, on the west coast and over the airport and Powai Lake. */
  golden: number;
  /** The sun already behind the hills: an even, rosy light at Powai and the airport. */
  dusk: number;
  /** Clear air above the haze, at Trombay and Vihar Lake. */
  lookout: number;
};

const [worli, carter] = shores;
const airport = approaches.get("tower")!;
const coast: [site: { x: number; z: number }, amount: number][] = [
  [worli, 0.82],
  [carter, 0.9],
  [districts.find((s) => s.id === "juhu")!, 1],
  [pier, 1],
  [airport, 1],
  [approaches.get("hajiAli")!, 0.74],
  [approaches.get("pagoda")!, 0.52],
];
const hill = districts.find((s) => s.id === "trombay")!;
const woods = districts.find((s) => s.id === "aarey")!;
const CANOPY = 16; // m from the ground to the tops of the trees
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
    forest: forestDepth(x, z) * ease((woods.y + 3 * CANOPY - y) / (2 * CANOPY)),
    golden,
    dusk: ease(
      (560 -
        Math.min(
          Math.hypot(x - pier.x, z - pier.z),
          Math.hypot(x - airport.x, z - airport.z),
        )) /
        400,
    ),
    lookout: Math.max(
      lakeLight(x, z),
      ease((420 - Math.hypot(x - hill.x, z - hill.z)) / 300) *
        ease((y - 45) / 55),
    ),
  };
}
