// The binary layout of one 512 m tile of the streamed map. No three.js, so the
// bake and the tests use the same code as the game.
//
//   Int16  67 x 67   ground height in centimetres, rows running south, with
//                    one row of the neighbouring tiles on every side
//   Uint8  65 x 65   COVER of each grid corner
//   Uint8            padding
//   Uint16 x 2       number of buildings, number of lake rectangles
//   12 bytes each    building: Int16 x, z, y (dm), Uint8 w, d (half metres),
//                    h (metres), yaw (1/256 turn), style, tint
//   Int16 x 5 each   lake: x0, z0, x1, z1 (cells), y (cm)
import { CELL, CELLS } from "./geo.ts";
import type { Box } from "../../types/open-world.ts";

/** Enough of a tile to ask its height. */
type TileGround = { ox: number; oz: number; heights: ArrayLike<number> };

/** What the bake hands over for one tile. Lakes are in cells. */
interface TileData {
  heights: ArrayLike<number>;
  cover: ArrayLike<number>;
  buildings: (Pick<Box, "x" | "y" | "z" | "w" | "d" | "h" | "yaw"> & {
    style: number;
    tint: number;
  })[];
  lakes: { x0: number; z0: number; x1: number; z1: number; y: number }[];
}

const SIDE = CELLS + 1,
  GRID = SIDE * SIDE,
  SPAN = SIDE + 2,
  REACH = SPAN * SPAN,
  HEAD = REACH * 2 + GRID + 1,
  TURN = Math.PI * 2;

/** Index of grid corner (i, j) in `heights`; -1 and 65 reach the neighbours. */
export const heightAt = (i: number, j: number) => (j + 1) * SPAN + i + 1;
export const coverAt = (i: number, j: number) => j * SIDE + i;

export function encodeTile({ heights, cover, buildings, lakes }: TileData) {
  const buffer = new ArrayBuffer(
    HEAD + 4 + buildings.length * 12 + lakes.length * 10,
  );
  const view = new DataView(buffer);
  for (let k = 0; k < REACH; k++)
    view.setInt16(k * 2, Math.round(heights[k] * 100), true);
  new Uint8Array(buffer, REACH * 2, GRID).set(cover);
  view.setUint16(HEAD, buildings.length, true);
  view.setUint16(HEAD + 2, lakes.length, true);
  let at = HEAD + 4;
  for (const b of buildings) {
    view.setInt16(at, Math.round(b.x * 10), true);
    view.setInt16(at + 2, Math.round(b.z * 10), true);
    view.setInt16(at + 4, Math.round(b.y * 10), true);
    view.setUint8(at + 6, Math.round(b.w * 2));
    view.setUint8(at + 7, Math.round(b.d * 2));
    view.setUint8(at + 8, Math.min(255, Math.round(b.h)));
    view.setUint8(at + 9, Math.round((b.yaw / TURN) * 256) & 255);
    view.setUint8(at + 10, b.style);
    view.setUint8(at + 11, b.tint);
    at += 12;
  }
  for (const l of lakes) {
    [l.x0, l.z0, l.x1, l.z1, Math.round(l.y * 100)].forEach((v, k) =>
      view.setInt16(at + k * 2, v, true),
    );
    at += 10;
  }
  return buffer;
}

/**
 * Ground height at a world position inside a decoded tile, on the same two
 * triangles per cell that mesh.ts draws. A tile also knows one row of cells
 * `past` its edges, for streets that overhang them.
 */
export function groundAt(tile: TileGround, x: number, z: number, past = 0) {
  const u = Math.min(CELLS + past, Math.max(-past, (x - tile.ox) / CELL)),
    v = Math.min(CELLS + past, Math.max(-past, (z - tile.oz) / CELL)),
    i = Math.min(CELLS - 1 + past, Math.floor(u)),
    j = Math.min(CELLS - 1 + past, Math.floor(v)),
    s = u - i,
    t = v - j,
    h = tile.heights,
    at = heightAt(i, j),
    a = h[at],
    b = h[at + 1],
    c = h[at + SPAN],
    d = h[at + SPAN + 1];
  return s + t <= 1
    ? a + (b - a) * s + (c - a) * t
    : d + (c - d) * (1 - s) + (b - d) * (1 - t);
}

/** Positions come back in world metres for the tile at (tx, tz). */
export function decodeTile(buffer: ArrayBuffer, tx: number, tz: number) {
  const view = new DataView(buffer),
    ox = tx * CELL * CELLS,
    oz = tz * CELL * CELLS,
    heights = new Float32Array(REACH);
  for (let k = 0; k < REACH; k++) heights[k] = view.getInt16(k * 2, true) / 100;
  const cover = new Uint8Array(buffer, REACH * 2, GRID);
  const nb = view.getUint16(HEAD, true),
    nl = view.getUint16(HEAD + 2, true);
  let at = HEAD + 4;
  const buildings = Array.from({ length: nb }, () => {
    const yaw = (view.getUint8(at + 9) / 256) * TURN;
    const b = {
      x: ox + view.getInt16(at, true) / 10,
      z: oz + view.getInt16(at + 2, true) / 10,
      y: view.getInt16(at + 4, true) / 10,
      w: view.getUint8(at + 6) / 2,
      d: view.getUint8(at + 7) / 2,
      h: view.getUint8(at + 8),
      yaw,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      style: view.getUint8(at + 10),
      tint: view.getUint8(at + 11),
    };
    at += 12;
    return b;
  });
  const lakes = Array.from({ length: nl }, () => {
    const [x0, z0, x1, z1, y] = [0, 2, 4, 6, 8].map((k) =>
      view.getInt16(at + k, true),
    );
    at += 10;
    return {
      x0: ox + x0 * CELL,
      z0: oz + z0 * CELL,
      x1: ox + x1 * CELL,
      z1: oz + z1 * CELL,
      y: y / 100,
    };
  });
  return { tx, tz, ox, oz, heights, cover, buildings, lakes };
}
