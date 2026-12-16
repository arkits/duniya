// What comes out of a wall when something drives into it: brick and plaster,
// or whatever the shop behind it sells.
//
//   rubbleOf(force)          pieces of plain wall
//   goodsOf(front, force)    a shop's stock and what it stood on
//
// force is 0..1. Both give a list of lumps for breakables.spill().

import { Color } from "three";
import type { Lump } from "../physics/breakables.ts";
import type { Front, Trade } from "../world/storefronts.ts";

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <X>(list: X[]) => list[Math.floor(Math.random() * list.length)];
const shaded = (hex: number) => new Color(hex).multiplyScalar(rand(0.6, 0.95));

const PLASTER = 0x9c907f,
  BRICK = 0x6b483a;

export function rubbleOf(force: number): Lump[] {
  const tint = Math.random() < 0.5 ? BRICK : PLASTER,
    size = 0.1 + 0.16 * force;
  return Array.from({ length: Math.round(3 + 9 * force) }, () => {
    const big = size * rand(0.35, 1);
    return {
      shape: "chunk",
      size: [big, big, big],
      mass: 1100 * big ** 3,
      tint: shaded(tint),
      stuff: "stone",
    };
  });
}

/** One kind of thing on the shelves. */
type Ware = [
  share: number,
  shape: Lump["shape"],
  size: [number, number, number],
  kilos: number,
  stuff: Lump["stuff"],
  tints: number[],
];
const BRIGHT = [0xc22f5a, 0x12807c, 0xe07a24, 0xe3b83c, 0x7a9c3c, 0xece0bd];
const WARES: Record<Exclude<Trade, "shutter">, Ware[]> = {
  chai: [
    [5, "tin", [0.11, 0.19, 0.11], 0.5, "metal", [0xb9bcbb, 0x9fa3a3]],
    [4, "tin", [0.15, 0.24, 0.15], 0.9, "plastic", [0xb8742c, 0xc98f45]],
    [1, "ball", [0.28, 0.25, 0.28], 1.6, "metal", [0xa75f35]],
    [2, "box", [0.3, 0.03, 0.22], 0.6, "metal", [0xaeb2b1]],
  ],
  fruit: [
    [
      9,
      "ball",
      [0.1, 0.085, 0.085],
      0.3,
      "plastic",
      [0xe89a24, 0xd9701c, 0x9ba02f],
    ],
    [3, "ball", [0.28, 0.23, 0.23], 4, "plastic", [0x2c5425, 0x3c6b2d]],
    [4, "ball", [0.13, 0.12, 0.12], 0.7, "wood", [0x5d4029, 0x4a3120]],
    [
      1,
      "box",
      [0.5, 0.26, 0.34],
      1.8,
      "plastic",
      [0x285f92, 0xa64334, 0x2c7a4c],
    ],
  ],
  chemist: [
    [
      10,
      "box",
      [0.14, 0.06, 0.08],
      0.08,
      "plastic",
      [0xe9ecec, 0xe9ecec, 0x3b9a96, 0xd08aa0, 0x5d7fb4],
    ],
    [3, "tin", [0.06, 0.13, 0.06], 0.2, "plastic", [0x6d3a1c, 0xe4e6e2]],
  ],
  repair: [
    [
      6,
      "box",
      [0.08, 0.014, 0.16],
      0.18,
      "plastic",
      [0x17181a, 0x2b2d33, 0x7d2230, 0xc9ccd0],
    ],
    [
      4,
      "box",
      [0.17, 0.1, 0.12],
      0.4,
      "plastic",
      [0xc7b894, 0x35506f, 0x8c3a30],
    ],
    [2, "box", [0.36, 0.22, 0.16], 2.4, "plastic", [0x4a3626, 0x202224]],
  ],
  cloth: [[10, "box", [0.62, 0.07, 0.24], 1.1, "wood", BRIGHT]],
  books: [[12, "box", [0.17, 0.035, 0.24], 0.4, "wood", BRIGHT]],
  grocer: [
    [7, "tin", [0.1, 0.13, 0.1], 0.5, "metal", BRIGHT],
    [5, "box", [0.13, 0.2, 0.07], 0.4, "wood", BRIGHT],
  ],
  flowers: [
    [
      12,
      "ball",
      [0.085, 0.07, 0.085],
      0.04,
      "plastic",
      [0xf0a818, 0xf4c92e, 0xe9700f, 0xb3203c],
    ],
    [2, "box", [0.17, 0.035, 0.24], 0.4, "wood", BRIGHT],
  ],
  glass: [
    [
      10,
      "shard",
      [0.3, 0.012, 0.3],
      0.9,
      "glass",
      [0x9fc3c6, 0x7ba5ab, 0xb9d6d6],
    ],
  ],
};
const COUNTER = 0x5a3b28;

export function goodsOf({ trade, paint }: Front, force: number): Lump[] {
  const out: Lump[] = [];
  if (trade === "shutter") {
    // Slats pulled out of their rails.
    for (let i = 0; i < 2 + 5 * force; i++)
      out.push({
        shape: "slat",
        size: [rand(0.5, 1.7), 0.1, 0.1],
        mass: 1.6,
        tint: paint!.clone().multiplyScalar(rand(0.7, 1.1)),
        stuff: "metal",
      });
    return out;
  }
  const wares = WARES[trade],
    shares = wares.reduce((sum, [share]) => sum + share, 0);
  for (let i = 0; i < 6 + 16 * force; i++) {
    let at = Math.random() * shares;
    const [, shape, size, mass, stuff, tints] = wares.find(
      ([share]) => (at -= share) < 0,
    )!;
    const k = shape === "shard" ? rand(0.4, 1.3) : rand(0.85, 1.12);
    out.push({
      shape,
      size: [k * size[0], size[1], k * size[2]],
      mass: mass * k,
      tint: shaded(pick(tints)),
      stuff,
    });
  }
  if (trade !== "glass")
    for (let i = 0; i < 1 + 3 * force; i++)
      out.push({
        shape: "box",
        size: [rand(0.4, 1.1), 0.03, rand(0.08, 0.16)],
        mass: 1.5,
        tint: shaded(COUNTER),
        stuff: "wood",
      });
  return out;
}
