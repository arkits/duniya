// The boardwalk at the Thane Creek flamingos: a deck along the bank, a pier
// running out from it over the mud and two bird hides on the pier. Shared by
// the mesh, the walking surface and the walls. Distances are in the frame of
// the approach, whose `v` runs back from the water, and heights from the deck.
import { onApproach } from "./approaches.ts";
import { TILE } from "./geo.ts";
import { groundAt } from "./tile.ts";
import { solidBox } from "./solid-box.ts";
import type { Box, Tile } from "../../types/open-world.ts";

type Rect = [u0: number, u1: number, v0: number, v1: number];

const BANK = 16; // v: the deck is level with the ground here
export const FRONT = 13.12; // v: the rail over the water
export const deck: Rect = [-9.37, 4.87, 13.07, 17.9];
export const pier = { u: -8.35, west: -9.09, east: -7.61, end: -6.93 };
/** Each shelter opens onto the pier along its east side. */
export const HIDE = { u: -9.8, side: 2.19, deep: 1.53, sill: 1.09, top: 2.37 };
export const hides = [3.7, -7.98];
const [near, last] = hides;
const floors: Rect[] = [
  deck,
  [pier.u - 0.85, pier.u + 0.85, pier.end, deck[2]],
  ...hides.map((v): Rect => [HIDE.u - 2.3, HIDE.u + 2.3, v - 1.64, v + 1.64]),
];
/** Railings, from end to end. The middle of the deck keeps its open view. */
export const rails: [u0: number, v0: number, u1: number, v1: number][] = [
  [1.53, FRONT, 4.71, FRONT],
  [-4.71, FRONT, -1.53, FRONT],
  [pier.east, FRONT, -4.71, FRONT],
  [pier.east, last - HIDE.deep, pier.east, FRONT],
  [pier.west, near + HIDE.deep, pier.west, FRONT],
  [pier.west, last + HIDE.deep, pier.west, near - HIDE.deep],
];
/** The board walls of the hides, and how high each one goes. */
export const screens = hides.flatMap((v) => {
  const { u, side, deep, sill, top } = HIDE,
    west = u - side;
  return [
    // The last one closes the end of the pier.
    { u0: west, v0: v - deep, v1: v - deep, top, closed: v === last },
    { u0: west, v0: v + deep, v1: v + deep, top, closed: false },
  ]
    .map(({ u0, v0, v1, top, closed }) => ({
      u0,
      v0,
      u1: closed ? pier.east : pier.west,
      v1,
      top,
    }))
    .concat({ u0: west, v0: v - deep, u1: west, v1: v + deep, top: sill });
});

const origin = onApproach("creek", 0, 0),
  along = onApproach("creek", 1, 0),
  cos = along.x - origin.x,
  sin = origin.z - along.z;
/** Level of the deck. */
export function boardwalkLevel(tile: Tile) {
  const { x, z } = onApproach("creek", 0, BANK);
  return groundAt(tile, x, z);
}
/** The boards over a point, or null. */
export function boardwalk(tile: Tile | null, x: number, z: number) {
  const dx = x - origin.x,
    dz = z - origin.z;
  if (Math.abs(dx) > 20 || Math.abs(dz) > 20 || !tile) return null;
  const u = dx * cos - dz * sin,
    v = dx * sin + dz * cos;
  return floors.some(
    ([u0, u1, v0, v1]) => u >= u0 && u <= u1 && v >= v0 && v <= v1,
  )
    ? boardwalkLevel(tile)
    : null;
}

/** The railings, hides and roofs, for walking, the camera and shots. */
export function boardwalkWalls(tile: Tile) {
  const boxes: Box[] = [];
  if (
    Math.floor(origin.x / TILE) !== tile.tx ||
    Math.floor(origin.z / TILE) !== tile.tz
  )
    return boxes;
  const y = boardwalkLevel(tile);
  function solid(
    u: number,
    v: number,
    w: number,
    d: number,
    top: number,
    bottom = -1.5,
  ) {
    const { x, z, yaw } = onApproach("creek", u, v);
    const box = solidBox(x, y + bottom, z, w, top - bottom, d, yaw);
    boxes.push(box);
    return box;
  }
  const run = (u0: number, v0: number, u1: number, v1: number, top: number) =>
    solid(
      (u0 + u1) / 2,
      (v0 + v1) / 2,
      Math.abs(u1 - u0) + 0.13,
      Math.abs(v1 - v0) + 0.13,
      top,
    );
  for (const [u0, v0, u1, v1] of rails) run(u0, v0, u1, v1, 1);
  for (const { u0, v0, u1, v1, top } of screens) run(u0, v0, u1, v1, top);
  for (const v of hides) {
    for (const end of [-1, 1])
      solid(HIDE.u + HIDE.side, v + end * HIDE.deep, 0.18, 0.18, 2.6);
    solid(HIDE.u, v, 5.24, 3.95, 2.65, 2.3).overhead = true;
  }
  return boxes;
}
