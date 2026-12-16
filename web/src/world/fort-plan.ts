// The plan of the hand-built Fort: two columns of four blocks between Marine
// Drive and Maharshi Karve Road. Every street runs on past the last block into
// a street of the streamed map (open/geo.ts), so whatever lays the Fort out,
// drives round it or draws it takes the measurements from here. Plain data in
// metres: x points east and z south.

/** x of the streets that run north to south. The first is Marine Drive. */
export const AVENUES = [0, 72, 144];
/** z of the streets that cross them. */
export const STREETS = [-168, -84, 0, 84, 168];
/** Half a carriageway, kerb to kerb. */
export const HALF = 8;
/** Block (i, j) is centred on (72 i + 36, 84 j + 42). */
export const COLUMNS = [0, 1];
export const ROWS = [-2, -1, 0, 1];
export const BLOCKS = COLUMNS.flatMap((i) => ROWS.map((j) => [i, j]));

/** A footprint as [x, z, width, depth], from its north-west corner. */
export type Plot = [x: number, z: number, w: number, d: number];
const LOT = 12;
// Five rows of four lots to a block. A letter is one building, several of them
// on the double corner lots that world.ts gives the larger models.
const LOTS = {
  corner: ["aabb", "aacd", "efcd", "gfhh", "giij"],
  tower: ["aabb", "aabb", "cdde", "cfgg", "hfii"],
  plain: ["abbc", "adec", "fdeg", "fhhg", "iijj"],
};
/** What stands on a block, as the maps draw it. */
export function blockPlots(i: number, j: number): Plot[] {
  const rows =
    j % 2 ? (i ? LOTS.plain : LOTS.corner) : LOTS[i ? "tower" : "corner"];
  return [...new Set(rows.join(""))].map((letter) => {
    const cols = rows.flatMap((r) =>
        [...r].flatMap((c, k) => (c === letter ? k : [])),
      ),
      lines = rows.flatMap((r, l) => (r.includes(letter) ? l : []));
    const k = Math.min(...cols),
      l = lines[0];
    return [
      72 * i + LOT * (k + 1),
      84 * j + LOT * (l + 1),
      LOT * (Math.max(...cols) - k + 1),
      LOT * (lines.at(-1)! - l + 1),
    ];
  });
}

/** Width of the pavement round the outside of the grid. */
export const WALK = 4;
const east = AVENUES.at(-1)! + HALF,
  south = STREETS.at(-1)! + HALF;
/** The outermost kerb, and the buildings behind that pavement. */
export const KERB = Object.freeze({ x: east, z: south });
export const FRONT = Object.freeze({ x: east + WALK, z: south + WALK });
/** The whole of it, from the seawall to the backs of the outer buildings. */
export const FORT = Object.freeze({
  x0: -13,
  x1: FRONT.x + 20,
  z0: -FRONT.z - 24,
  z1: FRONT.z + 24,
});

type Gap = readonly [x0: number, x1: number, z0: number, z1: number];
// Each gap takes in the footpaths and starts inside the kerb, clear of the
// player's radius. Marine Drive's reaches across the promenade.
const gap = HALF + WALK,
  inside = KERB.z - 0.6;
/** Where the streets leave between the outer buildings. */
export const EXITS: readonly Gap[] = Object.freeze([
  ...[-1, 1].flatMap((side) =>
    AVENUES.map((x): Gap => {
      const x0 = x ? x - gap : FORT.x0;
      return side < 0
        ? [x0, x + gap, FORT.z0, -inside]
        : [x0, x + gap, inside, FORT.z1];
    }),
  ),
  ...STREETS.map((z): Gap => [KERB.x - 0.6, FORT.x1, z - gap, z + gap]),
]);
