// Walking routes on the pavements of the hand-built Fort. One goes round each
// block, so nobody on it ever crosses a road, and the others run up and down
// the outer pavements and the sea front. Plain data and functions.
import { AVENUES, BLOCKS, HALF, KERB, STREETS, WALK } from "./fort-plan.ts";
import type { XZ } from "../types/vehicles.ts";

/** One straight side: from (x, z) along (dx, dz), the buildings at (nx, nz). */
interface Side extends XZ {
  dx: number;
  dz: number;
  nx: number;
  nz: number;
  length: number;
}
export interface Beat {
  sides: Side[];
  /** Goes round a block. The others are walked up and down. */
  closed: boolean;
}
/** `t` metres along side `k`, `off` from the kerb, going `dir`: +1 or -1. */
export interface BeatRoute {
  beat: Beat;
  k: number;
  t: number;
  off: number;
  dir: number;
}

/** Off the kerb and its poles, and clear of the stalls along the shops. */
export const STRIP = [1.6, 2.5] as const;
const STEP = 8; // m between waypoints

function beat(corners: [number, number][], closed: boolean): Beat {
  const sides = corners.flatMap(([x, z], i) => {
    const end = corners[i + 1] ?? (closed ? corners[0] : null);
    if (!end) return [];
    const length = Math.hypot(end[0] - x, end[1] - z),
      dx = (end[0] - x) / length,
      dz = (end[1] - z) / length;
    return { x, z, dx, dz, nx: -dz, nz: dx, length };
  });
  return { sides, closed };
}

const inner = HALF + WALK; // the fronts, from the middle of a street
export const beats: readonly Beat[] = [
  ...BLOCKS.map(([i, j]) => {
    const x0 = 72 * i + HALF,
      x1 = 72 * (i + 1) - HALF,
      z0 = 84 * j + HALF,
      z1 = 84 * (j + 1) - HALF;
    return beat(
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
      true,
    );
  }),
  // The promenade, with the sea on its far side.
  beat(
    [
      [-HALF, -KERB.z],
      [-HALF, KERB.z],
    ],
    false,
  ),
  // Between the exits, along the outermost kerb.
  ...STREETS.slice(1).map((z, j) =>
    beat(
      [
        [KERB.x, z - inner],
        [KERB.x, STREETS[j] + inner],
      ],
      false,
    ),
  ),
  ...AVENUES.slice(1).flatMap((x, i) => [
    beat(
      [
        [x - inner, -KERB.z],
        [AVENUES[i] + inner, -KERB.z],
      ],
      false,
    ),
    beat(
      [
        [AVENUES[i] + inner, KERB.z],
        [x - inner, KERB.z],
      ],
      false,
    ),
  ]),
];

// Round a block the path turns where the pavements cross.
const ends = ({ beat: b, k, off }: BeatRoute) =>
  b.closed ? [off, b.sides[k].length - off] : [0, b.sides[k].length];

export function beatPoint(r: BeatRoute): XZ {
  const e = r.beat.sides[r.k],
    [from, to] = ends(r),
    t = Math.max(from, Math.min(to, r.t));
  return { x: e.x + e.dx * t + e.nx * r.off, z: e.z + e.dz * t + e.nz * r.off };
}

/** The next point to walk to. Advances the route, stopping at each corner. */
export function followBeat(r: BeatRoute): XZ {
  let [from, to] = ends(r);
  if (r.dir > 0 ? r.t >= to - 0.5 : r.t <= from + 0.5) {
    if (r.beat.closed) {
      const { length: n } = r.beat.sides;
      r.k = (r.k + r.dir + n) % n;
      [from, to] = ends(r);
      r.t = r.dir > 0 ? from : to;
    } else r.dir = -r.dir;
  }
  r.t = Math.max(from, Math.min(to, r.t + r.dir * STEP));
  return beatPoint(r);
}

/** Pieces of pavement within `reach` of a point, about 12 m each. */
export function beatsNear(x: number, z: number, reach: number) {
  const found: { beat: Beat; k: number; from: number; to: number }[] = [];
  for (const b of beats)
    for (const [k, e] of b.sides.entries()) {
      const n = Math.ceil(e.length / 12),
        step = e.length / n;
      for (let i = 0; i < n; i++) {
        const mid = (i + 0.5) * step;
        if (Math.hypot(e.x + e.dx * mid - x, e.z + e.dz * mid - z) < reach)
          found.push({ beat: b, k, from: i * step, to: (i + 1) * step });
      }
    }
  return found;
}
