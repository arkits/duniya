// The Western line as it runs past Bandra station: where the double track is,
// how high, and what keeps off it. rail-line.ts has the surveyed points and
// railway.ts the mesh.
import { CELL, CELLS } from "./geo.ts";
import { FIRST, STEP, points } from "./rail-line.ts";
import { railNet } from "./rail-net.ts";
import { heightAt } from "./tile.ts";
import type { Box, Tile } from "../../types/open-world.ts";

export const GAUGE = 1.676; // m, Indian broad gauge
export const TRACKS = [-2.35, 2.35]; // m from the middle of the line
/** The ballast: half its width on top, its shoulder, and m below the rails. */
export const BED = { half: 4, toe: 5, top: 0.17, foot: 0.62 };
const CUT = 15; // m either side where the land may not stand above the bed

export const LAST = FIRST + STEP * (points.length - 1);
export type Footprint = Pick<Box, "x" | "z" | "w" | "d" | "cos" | "sin">;

/** A point of the line. It never doubles back, so z is enough to find it. */
export function lineAt(z: number) {
  if (!(z >= FIRST && z <= LAST)) return null; // NaN too, from a street of no length
  const k = (z - FIRST) / STEP,
    i = Math.min(points.length - 2, Math.floor(k)),
    t = k - i,
    [a, b] = [points[i], points[i + 1]];
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    slope: (b[0] - a[0]) / STEP,
  };
}
/**
 * Metres from the middle of the line, to the side of larger x, and the height
 * of the rails there. Null further than `reach` away.
 */
function across(x: number, z: number, reach: number) {
  const at = lineAt(z);
  if (!at) return null;
  const off = (x - at.x) / Math.hypot(1, at.slope);
  return Math.abs(off) <= reach ? { off, y: at.y } : null;
}
/** The ballast under a point, or null. */
export function railAt(x: number, z: number) {
  const at = across(x, z, BED.toe);
  if (!at) return null;
  const down = Math.max(0, Math.abs(at.off) - BED.half) / (BED.toe - BED.half);
  return { ...at, bed: at.y - BED.top - down * (BED.foot - BED.top) };
}
/** How much of a footpath's kerb is left here: none where it meets the line. */
export function kerbLeft(x: number, z: number) {
  const at = across(x, z, BED.toe + 2),
    other = railNet.bedAt(x, z, 2);
  return Math.min(
    at
      ? Math.max(0, Math.abs(at.off) - BED.half) / (BED.toe + 2 - BED.half)
      : 1,
    other ? other.out / 2 : 1,
  );
}
/** Is a disc, or the footprint of a building, on the line? */
export function onRails(
  x: number,
  z: number,
  r: number,
  building: Footprint | null = null,
) {
  if (z < FIRST - r || z > LAST + r) return false;
  if (!building) return across(x, z, BED.toe + r) !== null;
  for (let at = Math.max(FIRST, z - r); at <= Math.min(LAST, z + r); at += 2) {
    const dx = lineAt(at)!.x - building.x,
      dz = at - building.z;
    const u = Math.abs(dx * building.cos - dz * building.sin) - building.w / 2,
      v = Math.abs(dx * building.sin + dz * building.cos) - building.d / 2;
    if (Math.hypot(Math.max(0, u), Math.max(0, v)) < BED.toe + 0.6) return true;
  }
  return false;
}
/** Cut the land down where it would bury the ballast. */
export function layRails(tile: Pick<Tile, "ox" | "oz" | "heights">) {
  for (let j = -1; j <= CELLS + 1; j++)
    for (let i = -1; i <= CELLS + 1; i++) {
      const at = across(tile.ox + i * CELL, tile.oz + j * CELL, CUT);
      if (!at) continue;
      const k = heightAt(i, j);
      tile.heights[k] = Math.min(tile.heights[k], at.y - 0.36);
    }
}
