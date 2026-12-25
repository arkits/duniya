// The western frontage faces D.N. Road. In the station frame u runs south
// along it and v west. The four representative tracks fan out from Carnac
// Road to two island platforms, suburban on the west, main line on the east.
import { CELL, CELLS, toWorld } from "./geo.ts";
import type { Footprint } from "./rail-track.ts";
import { heightAt, type decodeTile } from "./tile.ts";
import type { Profile } from "../../types/open-world.ts";

const location = { lat: 18.94137144, lon: 72.83589026 };
export const csmt = {
  ...location,
  ...toWorld(location.lat, location.lon),
  level: 2.1,
  yaw: -Math.PI / 2,
};
export const bays = { first: -116, pitch: 6.5, count: 12, v: 26.25 };
export const taxiRank = [0, 1, 3, 6, 7, 10].map((i) => ({
  x: csmt.x - bays.v,
  y: csmt.level,
  z: csmt.z + bays.first + (i + 0.5) * bays.pitch,
  yaw: 0,
  pitch: 0,
}));
export const lines = [14, 2, -13, -25];
export const islands = [8, -19];
/** Those that only stand there. The two tracks between them are for service. */
export const trains = [
  { u: -85, v: lines[0], stripe: 0x894c88 },
  { u: -91, v: lines[3], stripe: 0x27518b },
];
export const posts = [-44, -60, -76, -92, -108, -124];
export const porch = [-116, -100, -84, -68, -52, -36];
// On a row of the terrain's samples: past it the line's own ballast takes over
// (rail-net.ts), and the ground may step down to that.
export const end = -245;
export const bend = -141;
export const platformTop = 0.92;
export const platformStart = -131;
export const platformEnd = -32;
export const ramp = 5;

export function trackAt(i: number, u: number) {
  const t = Math.min(1, Math.max(0, (u - bend) / (end - bend)));
  return lines[i] + (-49 - 7 * i - lines[i]) * t * t * (3 - 2 * t);
}

export function inTerminus(x: number, z: number, r = 0) {
  if (x < 395 - r || x > 503 + r || z < csmt.z + end - r || z > csmt.z + 31 + r)
    return false;
  const u = z - csmt.z,
    v = csmt.x - x;
  if (u >= bend) return v >= -32 - r;
  // Include the sweep of the tracks across a plot, not just its centre.
  return v <= trackAt(0, u + r) + 5 + r && v >= trackAt(3, u - r) - 5 - r;
}

// A wide warehouse on Carnac Road can straddle the bounding circle of
// the bend without reaching any track. Check the rotated footprint itself.
export function overlapsTerminus(b: Footprint, radius: number) {
  if (!inTerminus(b.x, b.z, radius)) return false;
  const cols = Math.ceil(b.w / 4),
    rows = Math.ceil(b.d / 4);
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j <= rows; j++) {
      const u = b.w * (i / cols - 0.5),
        v = b.d * (j / rows - 0.5);
      if (
        inTerminus(b.x + u * b.cos + v * b.sin, b.z - u * b.sin + v * b.cos, 1)
      )
        return true;
    }
  return false;
}

export function gradeTerminus(tile: ReturnType<typeof decodeTile>) {
  // Keep the perimeter samples (in particular the road and the pylon
  // bases) at their surveyed heights. The last track stops short of x=504.
  for (let j = 1; j < CELLS; j++)
    for (let i = 1; i < CELLS; i++) {
      const x = tile.ox + i * CELL,
        z = tile.oz + j * CELL;
      if (x < 400 || z > -200 || z < -496) continue;
      const u = z - csmt.z,
        v = csmt.x - x;
      if (
        u >= bend
          ? x <= (z >= -256 ? 456 : 464)
          : v <= trackAt(0, u + 8) + 12 && v >= trackAt(3, u - 8) - 12
      )
        tile.heights[heightAt(i, j)] = csmt.level;
    }
}

export function csmtFloor(x: number, z: number, margin = 0) {
  if (x < csmt.x - 12 - margin || x > csmt.x + 23 + margin) return null;
  const u = z - csmt.z;
  if (u < platformStart - margin || u > platformEnd + margin) return null;
  if (!islands.some((v) => Math.abs(csmt.x - x - v) <= 4 + margin)) return null;
  return (
    csmt.level + platformTop * Math.min(1, Math.max(0, platformEnd - u) / ramp)
  );
}

type Wall = (
  u: number,
  v: number,
  w: number,
  d: number,
  h: number,
  yaw?: number,
) => void;
/** The tiles over the main hall as csmt.ts draws them: ridge, and pitch. */
const tiles = { v: -8, ridge: 16.78, pitch: 0.245 };
/** Louvred lanterns along that ridge, one each side of the dome, leaded flat. */
export const lanterns = [-20, 20].map((u) => ({
  u,
  v: tiles.v,
  w: 18,
  d: 7.2,
  top: 17.15,
}));
export const portals = [-143, -166, -188, -210, -232, -248].map((u) => ({
  u,
  west: trackAt(0, u) + 4.6,
  east: trackAt(3, u) - 4.6,
}));

export function terminusWalls(
  box: Wall,
  ceiling: Wall,
  flat: (profile?: Profile) => void,
) {
  // Turned a quarter, so that its width runs across the ridge.
  const eaves = 14 * Math.tan(tiles.pitch);
  box(0, tiles.v, 28, 60, tiles.ridge, csmt.yaw + Math.PI / 2);
  flat([
    [-14, eaves],
    [0, 0],
    [14, eaves],
  ]);
  for (const { u, v, w, d, top } of lanterns) {
    box(u, v, w, d, top);
    flat();
  }
  box(0, 7.5, 13, 3, 21);
  box(0, 0, 13, 13, 30);
  for (const side of [-1, 1]) {
    box(side * 24, 10, 12, 8, 18);
    for (const x of [19, 29]) box(side * x, 14, 2.6, 2.6, 22);
    box(side * 14, 12, 3.5, 0.65, 0.93);
    box(side * 5.6, 10.2, 0.44, 0.44, 3.9);
  }
  for (const { u, west, east } of portals)
    for (const v of [west, east]) box(u, v, 0.55, 0.55, 7.43);
  for (const i of lines.keys()) box(-34, trackAt(i, -34), 0.32, 2.42, 1.17);
  for (const { u, v } of trains) box(u, v, 97, 3.14, 4.34);
  for (const v of islands) {
    for (const u of posts) box(u, v, 0.34, 0.34, 6.5);
    ceiling(-82, v, 94, 10, 5.95);
  }
  for (const u of porch) box(u, 21, 0.32, 0.32, 4.4);
  ceiling(-76, 21, 88, 5, 4.1);
  for (const u of [-56, -88, -112]) box(u, 21, 3.5, 0.65, 0.93);
}
