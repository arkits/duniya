import type * as T from "three";
import type { shops } from "./architecture.ts";
import type { createFronts } from "./storefronts.ts";
import type { Lot } from "./street-layout.ts";
import type { BoxPut, Face } from "../types/dressing.ts";

// Outer pavements meet the seafront walk at x = -8. Keep the corners
// on the east strip so adjacent slabs never share a top face.
export const pavements = [
  [226, 0, 4, 528],
  [108, -262, 232, 4],
  [108, 262, 232, 4],
];
export const kerbs = [
  [224, 0, 0.29, 520],
  [108, -260, 232, 0.29],
  [108, 260, 232, 0.29],
];

// The inward faces are also the collision limits and camera stops. Each
// street has a mix of shops and residential buildings behind garden walls.
export const outerBlocks = [
  [228, -324, 60, 648],
  [-12, -324, 240, 60],
  [-12, 264, 240, 60],
];

const inside = ([x0, x1, z0, z1]: readonly number[], x: number, z: number) =>
  x > x0 && x < x1 && z > z0 && z < z1;

/** Gaps in the perimeter: [x0, x1, z0, z1]. */
export type Exits = readonly (readonly number[])[];

/** Split strips ([x, z, width, depth], centred) where the exits cross them. */
export function cutStrips(strips: number[][], exits: Exits) {
  let list = strips;
  for (const [x0, x1, z0, z1] of exits)
    list = list.flatMap((strip) => {
      const [x, z, w, d] = strip,
        long = w > d,
        a = long ? x - w / 2 : z - d / 2,
        b = long ? x + w / 2 : z + d / 2,
        [from, to] = long ? [x0, x1] : [z0, z1];
      if (
        x + w / 2 <= x0 ||
        x - w / 2 >= x1 ||
        z + d / 2 <= z0 ||
        z - d / 2 >= z1
      )
        return [strip];
      return [
        [a, from],
        [to, b],
      ]
        .filter(([p, q]) => q > p)
        .map(([p, q]) =>
          long ? [(p + q) / 2, z, q - p, d] : [x, (p + q) / 2, w, q - p],
        );
    });
  return list;
}

/** The perimeter footprints inside `bounds`, with the exits left open. */
export function openBlocks(
  { x1, z0, z1 }: { x1: number; z0: number; z1: number },
  exits: Exits,
) {
  const walls = [
    [228, z0, x1 - 228, z1 - z0],
    [-12, z0, 240, -264 - z0],
    [-12, 264, 240, z1 - 264],
  ].map(([x, z, w, d]) => [x + w / 2, z + d / 2, w, d]);
  return cutStrips(walls, exits).map(([x, z, w, d]) => [
    x - w / 2,
    z - d / 2,
    w,
    d,
  ]);
}

interface Tree {
  x: number;
  z: number;
  kind: string;
  size: number;
  height: number;
  yaw: number;
}

export function perimeter({
  box,
  faceAt,
  shopfront,
  fronts,
  surfaces,
  art,
  frontage,
  exits = [],
}: {
  box: BoxPut;
  /** A wall of the building at (a, b), facing yaw r. */
  faceAt: (a: number, b: number, r: number) => Face;
  shopfront: Awaited<ReturnType<typeof shops>>;
  fronts: Pick<ReturnType<typeof createFronts>, "add">;
  surfaces: T.Material[];
  art?: any;
  frontage: Lot[];
  exits?: Exits;
}) {
  const trees: Tree[] = [];
  function lot(x: number, z: number, yaw: number, index: number) {
    // Streets run on through these lots.
    const behind: Vec2 = [x - Math.sin(yaw), z - Math.cos(yaw)];
    if (exits.some((e) => inside(e, ...behind))) return;
    const nx = Math.round(Math.sin(yaw)),
      nz = Math.round(Math.cos(yaw));
    const garden = index % 7 < 2 || index % 11 === 4;
    const depth = garden ? 14 : 6.12;
    const a = x - nx * depth,
      b = z - nz * depth;
    const style = (index * 3 + Math.floor(index / 5)) % 4;
    const heritage = style === 2;
    const finish = [0xc4b393, 0xb5c1ba, 0xb59973, 0xdfb18a][style];
    const wall = heritage && art ? art.fort : surfaces[style];
    const levels = 1 + ((index + style) % 3);
    const height = 3.65 + levels * 9;
    // Close the full street width of the lot, recessing the front by 1 cm
    // behind its window panels.
    box(a, height / 2, b, nx ? 11.98 : 12, height, nx ? 12 : 11.98, finish);
    box(a, height, b, 12.16, 0.32, 12.16, 0xd0c4b0);
    box(a, height + 0.8, b, 4.5, 1.6, 5, 0x928779);
    // The returns are visible above lower neighbours and across courtyards.
    for (const angle of [yaw, yaw - Math.PI / 2, yaw + Math.PI / 2]) {
      const face = faceAt(a, b, angle);
      for (let level = 0; level < levels; level++) {
        face(0, 8.15 + 9 * level, 6.01, 11.98, 9, 1, 0xffffff, wall);
        face(0, 3.68 + 9 * level, 6.08, 11.99, 0.22, 0.37, finish);
      }
      if (angle !== yaw) {
        // The side walls behind garden railings continue the arcade.
        for (const u of [-3, 3]) shopfront(face, u, 0, 0, true);
        continue;
      }
      for (const u of [-3, 3]) {
        const shop = (2 * index + (u > 0 ? 1 : 0)) % 4;
        shopfront(face, u, shop, index >> 1, garden || heritage);
        if (!garden && !heritage) fronts.add(a, b, yaw, u, shop);
      }
      for (const u of [-5.86, 5.86])
        face(u, height / 2, 6, 0.24, height, 0.22, finish);
    }
    // Use the same shop signs and wall-side props as the inner blocks.
    // Keep the corner bays clear where two pavements meet.
    if (!garden && !heritage && (nx ? Math.abs(z) < 240 : x > 12 && x < 204)) {
      frontage.push({
        a,
        b,
        yaw,
        height,
        levels,
        style,
        i: Math.floor(x / 72),
        j: Math.floor(z / 84),
        k: nx ? 0 : Math.floor((x % 72) / 12) - 1,
        l: nx ? Math.floor(((z + 252) % 84) / 12) - 1 : z < 0 ? 4 : 0,
      });
    }
    if (!garden) return;

    const front = faceAt(x, z, yaw);
    front(0, 0.055, -4.1, 12, 0.11, 8.2, 0x877b62);
    front(0, 0.39, -0.3, 12, 0.78, 0.36, 0x9e896c);
    front(0, 0.81, -0.3, 12, 0.12, 0.48, 0xd5c6ac);
    for (const u of [-5.76, -2, 2, 5.76]) {
      front(u, 0.92, -0.3, 0.41, 1.84, 0.45, 0xb69e7d);
      front(u, 1.86, -0.3, 0.48, 0.13, 0.56, 0xdecdb0);
    }
    for (const h of [0.98, 1.59])
      front(0, h, -0.3, 11.5, 0.055, 0.07, 0x343832);
    for (let i = -23; i <= 23; i++)
      front(i * 0.24, 1.27, -0.3, 0.032, 0.8, 0.032, 0x343832);
    trees.push({
      x: x - nx * 4 + nz * (style - 1.5),
      z: z - nz * 4 - nx * (style - 1.5),
      kind: ["rain", "badam", "gulmohar", "copperpod"][style],
      size: 10 + (index % 4),
      height: 1.16 + (index % 3) * 0.09,
      yaw: index * 2.4,
    });
  }
  for (let i = 0; i < 44; i++) lot(228, -258 + 12 * i, -Math.PI / 2, i);
  for (let i = 0; i < 20; i++) {
    lot(-6 + 12 * i, -264, 0, 44 + i);
    lot(-6 + 12 * i, 264, Math.PI, 64 + i);
  }
  // Close the view diagonally behind the last courtyard at each corner.
  lot(234, -264, 0, 84);
  lot(234, 264, Math.PI, 85);
  for (const s of [-1, 1]) box(-12.5, 0.49, s * 264.25, 1, 0.98, 0.5, 0x94877a);
  return trees;
}
