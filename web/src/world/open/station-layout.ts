// The market yard beside the Borivali footbridge: vacant ground in the baked
// map, levelled here and shared by the mesh, the walls and the people.
import { districts } from "./district-layout.ts";
import { CELL, CELLS, COVER, STYLE } from "./geo.ts";
import { coverAt, heightAt, type decodeTile } from "./tile.ts";

export const station = districts.find((s) => s.id === "borivali")!;
export const yard = { left: -40, right: -14, back: -40, front: 46 };
/** Ground height in the yard, relative to the pin. Falls with the road. */
export const yardLevel = (v: number) => -0.06 + 0.006 * v;

export type Stall = { u: number; v: number; side: number; i: number };
export const STALL = { w: 3.5, d: 1.5 };
/** `side` is the way the counter faces across the aisle. */
export const marketStalls: Stall[] = [
  ...[37.6, 32.8, 28, 23.2, 18.4, 13.6, 8.8, 4, -0.8, -5.6].map((v, i) => ({
    u: -28,
    v,
    side: 1,
    i,
  })),
  ...[35.4, 30.6, 25.8, 21].map((v, i) => ({ u: -17, v, side: -1, i: i + 10 })),
];
export const blocks = [-31, -15, 1, 17, 33].map((v, i) => ({
  u: -46.6,
  v,
  w: 15.4,
  d: 11,
  h: [15, 21, 12, 24, 17][i],
  style: [
    STYLE.flats,
    STYLE.heritage,
    STYLE.flats,
    STYLE.flats,
    STYLE.heritage,
  ][i],
  tint: [38, 141, 90, 203, 66][i],
}));
export const buses = [
  { u: -24.2, v: -25 },
  { u: -28.6, v: -27.5 },
];
// Autos wait nose out to the road beyond the stairs.
export const autoRank = [-9.5, -13, -16.5, -20, -23.5, -27, -30.5].map((v) => ({
  x: station.x - 17.2,
  z: station.z + v,
  y: station.y + yardLevel(v),
  yaw: -Math.PI / 2 - 0.2,
  pitch: 0,
}));

export function prepareYard(tile: ReturnType<typeof decodeTile>) {
  for (let j = 1; j < CELLS; j++)
    for (let i = 1; i < CELLS; i++) {
      const u = tile.ox + i * CELL - station.x,
        v = tile.oz + j * CELL - station.z;
      if (u < yard.left - 9 || u > -10) continue;
      if (v < yard.back - 9 || v > yard.front + 9) continue;
      tile.heights[heightAt(i, j)] = station.y + yardLevel(v);
      tile.cover[coverAt(i, j)] = COVER.urban;
    }
  // Real plots on the far side, so they get the city's windows, shopfronts
  // and balconies. Local +Z of a plot is its street front.
  for (const b of blocks) {
    const yaw = Math.PI / 2;
    tile.buildings.push({
      x: station.x + b.u,
      z: station.z + b.v,
      y: station.y + yardLevel(b.v),
      w: b.w,
      d: b.d,
      h: b.h,
      yaw,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      style: b.style,
      tint: b.tint,
    });
  }
}

type Walls = (u: number, v: number, w: number, d: number, top: number) => void;
export function yardWalls(box: Walls) {
  for (const s of marketStalls) box(s.u, s.v, STALL.d, STALL.w, 1.2);
}
