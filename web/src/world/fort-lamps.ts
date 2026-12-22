// Where the street lamps of the Fort stand: every 28 m along both kerbs of
// the avenues, and in pairs along the streets that cross them.
import { AVENUES, COLUMNS, HALF, KERB, STREETS } from "./fort-plan.ts";

export interface FortLamp {
  x: number;
  z: number;
  /** Which way the arm points, as [x, z]. */
  arm: [number, number];
}

const OFF = HALF + 0.32; // m from the middle of the street
const PITCH = 28;
const CLEAR = 1.3; // m from whatever else stands at the kerb
const NUDGES = [0, 1, -1, 2, -2, 3, -3, 4, -4];

/** The first ones, by turns on either side of an avenue. */
export function avenueLamps(): FortLamp[] {
  const lamps: FortLamp[] = [];
  for (const x of AVENUES)
    for (let z = -154; z < KERB.z - 9; z += PITCH) {
      const side = (z + 238) % (2 * PITCH) === 0 ? 1 : -1;
      lamps.push({ x: x + side * OFF, z, arm: [-side, 0] });
    }
  return lamps;
}

/**
 * The rest, once the streets are dressed. Each shifts along its kerb to a gap
 * between the trees, stalls and poles, or is left out where there is none.
 */
export function moreLamps(
  posts: readonly (readonly [x: number, z: number, ...rest: unknown[]])[],
): FortLamp[] {
  const lamps: FortLamp[] = [];
  function stand(x: number, z: number, arm: [number, number]) {
    for (const by of NUDGES) {
      const a = x + by * Math.abs(arm[1]),
        b = z + by * Math.abs(arm[0]);
      if (posts.some((p) => Math.hypot(p[0] - a, p[1] - b) < CLEAR)) continue;
      lamps.push({ x: a, z: b, arm });
      return;
    }
  }
  for (const { x, z, arm } of avenueLamps())
    stand(x + arm[0] * 2 * OFF, z, [-arm[0], 0]);
  for (const z of STREETS)
    for (const i of COLUMNS)
      for (const u of [22, 50])
        for (const side of [-1, 1])
          stand(72 * i + u, z + side * OFF, [0, -side]);
  return lamps;
}
