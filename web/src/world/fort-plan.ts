// The plan of the hand-built Fort: two columns of four blocks between Marine
// Drive and Maharshi Karve Road. Every street runs on past the last block into
// a street of the streamed map (open/geo.ts), so whatever lays the Fort out,
// drives round it or draws it takes the measurements from here. Plain data in
// metres: x points east and z south.

import type { MapData } from "../types/streets.ts";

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

/** m from the middle of a junction to the stop line painted there. */
export const STOP = 10.99;
// Half of what the rows of parked cars leave free: a lane each way.
const FREE = 5.75;
const STEP = 8; // m between the points of a road

/**
 * These streets as part of the network of the streamed map (open/streets.ts),
 * numbered on from its `nodes` and joined to the ones its streets into the
 * Fort end at. Each takes the name of the one it runs on into, the avenues to
 * the north and the rest to the east.
 */
export function fortRoads({
  nodes,
  roads: outside,
}: Pick<MapData, "nodes" | "roads">) {
  const added: number[][] = [],
    roads: MapData["roads"] = [];
  const crossing = (x: number, z: number) => {
    const at = AVENUES.indexOf(x) * STREETS.length + STREETS.indexOf(z);
    added[at] = [x, 0, z];
    return nodes.length + at;
  };
  /** Where a street of the map ends, or -1. */
  const end = (x: number, z: number) =>
    nodes.findIndex(
      (n) => Math.abs(n[0] - x) < 0.5 && Math.abs(n[2] - z) < 0.5,
    );
  /** The name of the street at such an end. */
  const name = (at: number) =>
    outside.find((r) => r.a === at || r.b === at)?.n ?? -1;
  function road(
    n: number,
    a: number,
    b: number,
    x: number,
    z: number,
    u: number,
    v: number,
  ) {
    if (a < 0 || b < 0) return;
    const steps = Math.ceil(Math.hypot(u - x, v - z) / STEP),
      p = Array.from({ length: steps + 1 }, (_, k) => [
        x + ((u - x) * k) / steps,
        0,
        z + ((v - z) * k) / steps,
      ]).flat();
    // Marine Drive and the other avenues are the wider streets outside.
    roads.push({ a, b, c: x === u ? 1 : 0, n, half: FREE, fort: true, p });
  }
  AVENUES.forEach((x, i) =>
    STREETS.forEach((z, j) => {
      const here = crossing(x, z),
        u = AVENUES[i + 1] ?? FORT.x1,
        v = STREETS[j + 1] ?? FORT.z1,
        north = end(x, FORT.z0);
      road(
        name(end(FORT.x1, z)),
        here,
        i < AVENUES.length - 1 ? crossing(u, z) : end(u, z),
        x,
        z,
        u,
        z,
      );
      road(
        name(north),
        here,
        j < STREETS.length - 1 ? crossing(x, v) : end(x, v),
        x,
        z,
        x,
        v,
      );
      if (!j) road(name(north), north, here, x, FORT.z0, x, z);
    }),
  );
  return { nodes: added, roads };
}
