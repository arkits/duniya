// The market yard beside the Borivali footbridge: vacant ground in the baked
// map, levelled here and shared by the mesh, the walls and the people.
import { districts } from "./district-layout.ts";
import { CELL, CELLS, COVER, STYLE } from "./geo.ts";
import { coverAt, heightAt, type decodeTile } from "./tile.ts";

export const station = districts.find((s) => s.id === "borivali")!;
// The covered bridge reaches the shops on the west side of the market.
export const stationSpan = { x: -10.75, length: 60.5, height: 6.86 };
export const crossing = { u: -22.7, v: 17.8, width: 4.8, depth: 6 };
export const yard = { left: -40, right: -14, back: -40, front: 46 };
/** Ground height in the yard, relative to the pin. Falls with the road. */
// It climbs with the highway, a kerb's height below the footpath beside it.
export const yardLevel = (v: number) => 0.17 + 0.0102 * v;

/** Poles that carry the cables, and the one with a street light. */
export const poles = [40, 14.35, -12, -38];
export const mast = { u: -14.8, v: 22.3 };

export type Stall = { u: number; v: number; side: number; i: number };
export const STALL = { w: 3.5, d: 1.5 };
/** `side` is the way the counter faces across the aisle. */
/** Most have a sheet hanging behind the seller. */
export const backdrop = (i: number) => i % 3 !== 1;
export const marketStalls: Stall[] = [
  ...[42.4, 37.6, 32.8, 28, 23.2].map((v, i) => ({ u: -28, v, side: 1, i })),
  // Beyond the crossing the stalls back onto the shops, leaving room
  // for the bus and the front rank of autos.
  ...[12, 7.2, 2.4, -2.4, -7.2].map((v, i) => ({
    u: -37,
    v,
    side: 1,
    i: i + 5,
  })),
  ...[40.2, 35.4, 30.6, 25.8].map((v, i) => ({
    u: -17,
    v,
    side: -1,
    i: i + 10,
  })),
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
  { u: -31.5, v: 8.1 },
  { u: -28.6, v: -27.5 },
];
// One rank beside the bus, the other behind the stairs.
export const ranks = [
  { u: -27.65, stops: [11, 7.5, 4, 0.5], turn: 0.46 },
  { u: -17.2, stops: [-9.5, -13, -16.5, -20, -23.5, -27, -30.5], turn: 0.2 },
];
/** The yellow railing between the second rank and the market. */
export const barrier = { u: -20.3, from: -33, to: -7, bays: 10 };
export const autoRank = ranks.flatMap(({ u, stops, turn }) =>
  stops.map((v) => ({
    x: station.x + u,
    z: station.z + v,
    y: station.y + yardLevel(v),
    yaw: -Math.PI / 2 - turn,
    pitch: 0,
  })),
);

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
  box(stationSpan.x - stationSpan.length / 2 + 0.6, 0, 1.2, 2.6, 6.6);
  for (const s of marketStalls) {
    const y = yardLevel(s.v);
    box(s.u, s.v, STALL.d, STALL.w, y + 1.2);
    // Crates behind the seller, and the posts of the awning.
    box(s.u - s.side * 2.15, s.v + 0.05, 0.5, 1.75, y + 0.9);
    if (backdrop(s.i))
      box(s.u - s.side * 1.9, s.v, 0.08, STALL.w + 0.4, y + 2.6);
    for (const end of [-1, 1])
      for (const off of [-1.9, 1.6])
        box(s.u + s.side * off, s.v + end * 1.95, 0.12, 0.12, y + 2.6);
  }
  for (const v of poles) box(-31.6, v, 0.3, 0.3, yardLevel(v) + 9);
  const { u, from, to } = barrier;
  box(u, (from + to) / 2, 0.07, to - from + 0.07, yardLevel(to) + 0.95);
  box(mast.u, mast.v, 0.26, 0.26, yardLevel(mast.v) + 8.9);
}
