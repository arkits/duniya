// The two runways of the flying club at Juhu: where the tarmac lies and how
// high, and the light aircraft parked on it. juhu-mesh.ts draws them. The
// airport at Santacruz is in airport-layout.ts.
import { CELL, CELLS, TILE } from "./geo.ts";
import { solidBox } from "./solid-box.ts";
import { heightAt } from "./tile.ts";
import type { Box, Tile } from "../../types/open-world.ts";

/** m: half the tarmac, and how far it stands above the grass beside it. */
export const HALF = 18,
  RISE = 0.12;
const LEVEL = 0.56;
export interface Strip {
  x: number;
  z: number;
  /** The way it runs. */
  dx: number;
  dz: number;
  long: number;
  /** Painted on either end, to be read by whoever lands there. */
  names: [string, string];
  /** m along, left and right, between which a longer one crosses it. */
  gap: { from: [number, number]; to: [number, number] } | null;
}
type End = [x: number, z: number];
/** Surveyed ends, and the part between them that is level and clear. */
function strip(
  [ax, az]: End,
  [bx, bz]: End,
  from: number,
  to: number,
  names: [string, string],
): Strip {
  const l = Math.hypot(bx - ax, bz - az),
    dx = (bx - ax) / l,
    dz = (bz - az) / l;
  return {
    x: ax + dx * from,
    z: az + dz * from,
    dx,
    dz,
    long: to - from,
    names,
    gap: null,
  };
}
const juhu = strip([127.1, -5981], [544, -6056], 70, 370, ["08", "26"]),
  juhuCross = strip([327.6, -6107.2], [438.2, -5842.6], 30, 262, ["16", "34"]);
export const STRIPS = [juhu, juhuCross];

/** Metres along a strip and to its right. */
const within = (s: Strip, x: number, z: number) => ({
  along: (x - s.x) * s.dx + (z - s.z) * s.dz,
  off: (z - s.z) * s.dx - (x - s.x) * s.dz,
});
/** A point of a strip in the world. */
export function pointOn(s: Strip, along: number, off: number) {
  return {
    x: s.x + s.dx * along - s.dz * off,
    y: LEVEL,
    z: s.z + s.dz * along + s.dx * off,
  };
}

{
  // Where an edge of the shorter one meets an edge of the other.
  const [over, s] = STRIPS;
  const meet = (off: number, edge: number) => {
    const a = within(over, s.x - s.dz * off, s.z + s.dx * off),
      turn = s.dz * over.dx - s.dx * over.dz;
    return (edge - a.off) / turn;
  };
  const [near, far] = [-HALF, HALF].sort((p, q) => meet(0, p) - meet(0, q));
  s.gap = {
    from: [meet(-HALF, near), meet(HALF, near)],
    to: [meet(-HALF, far), meet(HALF, far)],
  };
}

/** The tarmac under a point, or null. */
export function tarmacUnder(x: number, z: number, margin = 0) {
  for (const s of STRIPS) {
    const { along, off } = within(s, x, z);
    if (Math.abs(off) > HALF + margin) continue;
    if (along < -margin || along > s.long + margin) continue;
    return LEVEL;
  }
  return null;
}
/** Level the ground under the tarmac, and cut down what would stand over it. */
export function layTarmac(tile: Pick<Tile, "ox" | "oz" | "heights">) {
  for (let j = -1; j <= CELLS + 1; j++)
    for (let i = -1; i <= CELLS + 1; i++) {
      const x = tile.ox + i * CELL,
        z = tile.oz + j * CELL,
        k = heightAt(i, j),
        under = tarmacUnder(x, z, 1),
        beside = under ?? tarmacUnder(x, z, CELL * 1.5);
      if (beside === null) continue;
      tile.heights[k] =
        under === null
          ? Math.min(tile.heights[k], beside - RISE)
          : under - RISE;
    }
}

// --- What is parked there ---------------------------------------------------
export type Craft = "propeller" | "helicopter" | "tug";
export interface Parked {
  kind: Craft;
  x: number;
  y: number;
  z: number;
  /** Its nose points along x before it is turned. */
  yaw: number;
  /** Which paint it wears. */
  paint: number;
}
const at = (
  s: Strip,
  kind: Craft,
  along: number,
  off: number,
  turn: number,
  paint = 0,
): Parked => ({
  ...pointOn(s, along, off),
  kind,
  yaw: Math.atan2(-s.dz, s.dx) + turn,
  paint,
});
const chopper = at(juhuCross, "helicopter", 22, 0, 0.6);
export const juhuHelicopter = {
  id: "helicopter",
  x: chopper.x,
  y: chopper.y,
  z: chopper.z,
  yaw: chopper.yaw + Math.PI / 2,
} as const;
/** The longer runway stays clear. */
export const PARKED: Parked[] = [
  at(juhuCross, "helicopter", 146, -8, 1.2, 1),
  at(juhuCross, "helicopter", 166, 8, 0.9, 2),
  at(juhuCross, "propeller", 184, -9, 1.3, 0),
  at(juhuCross, "propeller", 199, -9, 1.3, 1),
  at(juhuCross, "propeller", 214, -9, 1.3, 2),
  at(juhuCross, "helicopter", 208, 9, -1.9, 0),
  at(juhuCross, "tug", 186, 12, 1.6, 1),
];
/** Windsocks, on the grass beside the thresholds. */
export const SOCKS = [
  pointOn(juhu, 24, 22),
  pointOn(juhu, juhu.long - 24, -22),
];
/** x, height, z, length, height and width of what is solid, nose along x. */
const SOLID: Record<Craft, number[][]> = {
  propeller: [[-0.2, 0, 0, 7.6, 2.4, 1.2]],
  helicopter: [
    [0.6, 0, 0, 5.4, 2.8, 2.3],
    [-5, 1, 0, 6, 1.4, 0.5],
  ],
  tug: [[0, 0, 0, 3.4, 1.6, 1.7]],
};
const inTile = (tile: Pick<Tile, "ox" | "oz">, p: { x: number; z: number }) =>
  p.x >= tile.ox &&
  p.x < tile.ox + TILE &&
  p.z >= tile.oz &&
  p.z < tile.oz + TILE;
export const parkedIn = (tile: Pick<Tile, "ox" | "oz">) =>
  PARKED.filter((p) => inTile(tile, p));
export const socksIn = (tile: Pick<Tile, "ox" | "oz">) =>
  SOCKS.filter((p) => inTile(tile, p));
export const airfieldWalls = (tile: Pick<Tile, "ox" | "oz">): Box[] => [
  ...parkedIn(tile).flatMap(({ kind, x, y, z, yaw }) =>
    SOLID[kind].map(([u, v, w, long, high, wide]) => {
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      return solidBox(
        x + u * c + w * s,
        y + v,
        z - u * s + w * c,
        long,
        high,
        wide,
        yaw,
      );
    }),
  ),
  ...socksIn(tile).map((p) => solidBox(p.x, p.y - 1, p.z, 0.2, 7, 0.2, 0)),
];
