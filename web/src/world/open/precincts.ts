// Layout shared by the visible colonnades and the walking/camera collision
// boxes. Local +Z points out of each entrance.
import { BRIDGE } from "./bandra-bridges.ts";
import { CELL, CELLS } from "./geo.ts";
import { heightAt, type decodeTile } from "./tile.ts";

export const stationPosts = [-21, -17, -13, -9, -5, 5, 9, 13, 17, 21];
export const hallRows = [-6.4, -4, -1.6, 0.8, 3.2, 5.6, 8];
export const galleryPosts = [8.9, 11.5, 14.1, 16.7];
export const porchPosts = [-5.7, -2.8, 2.8, 5.7];

type Box = (
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
) => void;
export function stationWalls(box: Box, ceiling: Box) {
  ceiling(0, 5.53, 43.2, 3.22, 3.99);
  ceiling(0, 8.4, 10.25, 3.05, 4.18);
  box(0, -1.5, 44.2, 11.7, 12.6);
  box(0, 0, 5.4, 6, 21);
  for (const x of stationPosts) box(x, 6.9, 0.38, 0.38, 6.5);
  for (const side of [-1, 1]) {
    box(side * 13, 8.35, 2.85, 0.69, 1.25);
    box(side * 7.93, 8.31, 2.28, 0.67, 1.22);
  }
  for (const x of [-4.3, 4.3]) box(x, 9.3, 0.61, 0.61, 5);
}
export function caveWalls(box: Box, ceiling: Box) {
  ceiling(0, 0, 13.2, 17.2, 9);
  ceiling(0, 9.5, 5.2, 2.18, 4.675);
  ceiling(0, 12.1, 15.6, 3.26, 8.15);
  box(0, -11.5, 38, 6, 16);
  for (const side of [-1, 1]) {
    ceiling(4.98 * side, 0, 3.26, 17.2, 6.4);
    box(12.8 * side, 0.9, 12.4, 19.2, 16);
    // The rock above the side galleries is continuous with the cliff.
    ceiling(12.8 * side, 12.65, 10.6, 4.7, 3.45);
    box(12.8 * side, 11, 10.6, 1.35, 4);
    box(17.91 * side, 13.32, 1.47, 4.02, 5);
    for (const u of galleryPosts) box(u * side, 14.32, 0.58, 0.62, 3.54);
    box(12.8 * side, 12.28, 1.68, 1.64, 2.6);
    box(19.7 * side, -0.4, 1.8, 24, 12);
    box(4.6 * side, 9.5, 4, 1.8, 11);
    for (const z of hallRows) box(side * 4.8, z, 0.94, 0.94, 8);
  }
  for (const x of porchPosts) box(x, 12.5, 1.2, 1.2, 8);
  box(0, 0, 4.4, 4.4, 5.3);
}

// The whole graded pad and its transition fit inside the owning tile. Work
// on its height grid so the terrain, footsteps and shadow all meet the floor.
export function gradeCourt(
  tile: ReturnType<typeof decodeTile>,
  site: { id: string; x: number; z: number; y: number; yaw: number },
) {
  const station = site.id === "bandraStation";
  if (!station && site.id !== "kanheri") return;
  const cos = Math.cos(site.yaw),
    sin = Math.sin(site.yaw);
  for (let j = 1; j < CELLS; j++)
    for (let i = 1; i < CELLS; i++) {
      const x = tile.ox + i * CELL - site.x,
        z = tile.oz + j * CELL - site.z;
      // Carry the level pad out to the grid corners beyond the gallery posts.
      let dx = Math.max(0, Math.abs(x) - 24),
        dz = Math.max(0, Math.abs(z) - 20),
        fade = 15,
        level = site.y;
      if (station) {
        // Level with the hall in front, and with the tracks behind it.
        const u = Math.abs(x * cos - z * sin),
          v = x * sin + z * cos,
          front = v >= -1;
        dx = Math.max(0, u - (front ? 28 : 60));
        dz = Math.max(0, v - 14, -44 - v);
        fade = front ? 6 : 10;
        if (!front) level += BRIDGE.beyond;
      }
      const t = Math.min(1, Math.hypot(dx, dz) / fade);
      if (t === 1) continue;
      const k = heightAt(i, j);
      tile.heights[k] = level + (tile.heights[k] - level) * t;
    }
}
