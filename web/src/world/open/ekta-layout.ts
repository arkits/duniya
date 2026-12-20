import type { Tile } from "../../types/open-world.ts";
import { CELL, CELLS, TILE } from "./geo.ts";
import { heightAt } from "./tile.ts";

// South shore of Vihar Lake. Local +Z runs from the island to the bus loop.
export const ekta = {
  id: "ekta",
  name: "Ekta Smarak",
  x: 2900,
  z: -7900,
  y: 25.5,
  yaw: 0,
  yard: 56,
  approach: 316,
  wetland: 0,
  lift: 0,
  sight: { x: 2900, z: -7584, yaw: 0, pitch: -0.2 },
};
export const dropOff = { x: ekta.x, z: ekta.z + 370, radius: 16, half: 5 };

export const gate = {
  id: "ektaGate",
  name: "Ekta Smarak · Lake Gate",
  x: ekta.x,
  y: ekta.y,
  z: ekta.z + 340,
  yaw: 0,
};
// The lake crossing is split where the two tiles meet.
export const seam = Math.floor(gate.z / TILE) * TILE - ekta.z;
export const baseHeight = 58;
export const steps = { top: 40, foot: 56, rise: 7.2, count: 40 };
export function memorialFloor(x: number, z: number, margin = 0) {
  const u = Math.abs(x - ekta.x),
    v = z - ekta.z;
  if (u > 66 - margin || v < -66 + margin || v > 362 + Math.max(0, -margin))
    return null;
  if (v <= 70 - margin && u <= 66 - margin && v >= -66 + margin) {
    if (u <= 9 && v >= 32 && v < steps.foot)
      return (
        ekta.y +
        steps.rise * Math.min(1, (steps.foot - v) / (steps.foot - steps.top))
      );
    return ekta.y;
  }
  if (u <= 7 - margin && v < 292 + margin) return ekta.y;
  if (u <= 32 - margin && v >= 292 + margin) return ekta.y;
  return null;
}

// Preserve the baked water level. Trim the humps on the bank under the
// plaza, blending back to the terrain outside the sandstone retaining wall.
export function prepareGate(tile: Tile) {
  if (
    tile.tx !== Math.floor(gate.x / TILE) ||
    tile.tz !== Math.floor(gate.z / TILE)
  )
    return;
  tile.landmarks.push(gate);
  for (let j = 1; j < CELLS; j++)
    for (let i = 1; i < CELLS; i++) {
      const x = Math.abs(tile.ox + i * CELL - gate.x),
        z = tile.oz + j * CELL - gate.z;
      const d = Math.max(x - 40, -z - 56, z - 18, 0);
      if (d >= 12) continue;
      const k = heightAt(i, j),
        h = tile.heights[k];
      tile.heights[k] = h - Math.max(0, h - gate.y + 0.2) * (1 - d / 12);
    }
}
type Wall = (
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  yaw?: number,
  bottom?: number,
  overhead?: boolean,
) => void;
export function memorialWalls(box: Wall) {
  box(0, 0, 64, 64, baseHeight);
  box(0, 0, 42, 33, 151, 0, baseHeight);
  box(0, 0, 58, 32, 207, 0, 151);
  box(0, 3, 19, 22, 240, 0, 207);
  box(0, 35.9, 18, 7.8, steps.rise, 0, -4, true);
  for (const s of [-1, 1]) {
    box(s * 20, 36, 21, 8, 17);
    box(s * 9.5, 44, 1, 24, 8.2);
    box(s * 8, 36, 1, 1, 14);
    box(s * 6.83, (70 + seam) / 2, 0.34, seam - 70, 1.18);
    box(s * 37, 0, 10, 56, 19);
    box(s * 36.5, 69.8, 59, 0.4, 1.15);
    box(s * 65.8, 2, 0.4, 136, 1.15);
    for (const v of [-44, 49]) box(s * 44, v, 23, 7, 0.9);
  }
  box(0, -65.8, 132, 0.4, 1.15);
  box(0, 35, 21, 9, 15, 0, 12);
}
export function gateWalls(box: Wall) {
  for (const s of [-1, 1]) {
    box(s * 6.83, (seam - 340 - 48) / 2, 0.34, 292 - seam, 1.18);
    box(s * 19.5, -47.8, 25, 0.4, 1.15);
    box(s * 31.8, -13, 0.4, 70, 1.15);
    box(s * 7.6, 0, 1.8, 3, 8);
    box(s * 14, 0, 8, 5, 4.4);
    box(s * 21, -25, 12, 5, 0.92);
    box(s * 11, 13, 11, 3, 0.9);
    for (const x of [2, 4, 6]) box(s * x, 5, 0.32, 0.32, 1);
  }
  box(0, 0, 20, 4, 8, 0, 5);
}

// Clear afternoon light over the lake, easing back to city haze on the drive out.
export function lakeLight(x: number, z: number) {
  const t = Math.max(
    0,
    Math.min(1, (520 - Math.hypot(x - ekta.x, z - ekta.z - 165)) / 280),
  );
  return t * t * (3 - 2 * t);
}
