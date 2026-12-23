import type * as T from "three";
import type { shops } from "./architecture.ts";
import type { createFronts } from "./storefronts.ts";
import { HOOD } from "./fort-fronts.ts";
import { baySide } from "./street-layout.ts";
import type { Lot } from "./street-layout.ts";
import type { BoxPut, Face } from "../types/dressing.ts";
import { FORT, FRONT, HALF, KERB, WALK } from "./fort-plan.ts";

// Streets run through to the edge of the grid, with a footpath either side of
// the carriageway. West of Marine Drive that is the promenade instead.
const along = (exits: Exits, width: number, at: number, from: number) =>
  exits.flatMap(([x0, x1, z0, z1]) => {
    if (x1 === FORT.x1)
      return [-1, 1].map((s) => [
        (KERB.x + from + x1) / 2,
        (z0 + z1) / 2 + s * at,
        x1 - KERB.x - from,
        width,
      ]);
    const sides = x0 === FORT.x0 ? [1] : [-1, 1],
      x = x1 - HALF - WALK,
      end = z0 < 0 ? z0 : z1,
      start = KERB.z + from;
    return sides.map((s) => [
      x + s * at,
      (end + Math.sign(end) * start) / 2,
      width,
      Math.abs(end) - start,
    ]);
  });
/** Only the carriageway of each exit, which is where a kerb must stop. */
const openings = (exits: Exits) =>
  exits.map(([x0, x1, z0, z1]) =>
    x1 === FORT.x1
      ? [x0, x1, z0 + WALK, z1 - WALK]
      : [x1 - WALK - 2 * HALF, x1 - WALK, z0, z1],
  );

/**
 * The pavement round the outside, as centred [x, z, width, depth] slabs. It
 * meets the seafront walk at x = -8. Keep the corners on the east strip so
 * adjacent slabs never share a top face.
 */
export const pavements = (exits: Exits = []) => [
  ...cutStrips(
    [
      [KERB.x + WALK / 2, 0, WALK, 2 * FRONT.z],
      ...[-1, 1].map((s) => [
        (KERB.x - HALF) / 2,
        s * (KERB.z + WALK / 2),
        KERB.x + HALF,
        WALK,
      ]),
    ],
    openings(exits),
  ),
  ...along(exits, WALK, HALF + WALK / 2, WALK),
];
export const kerbs = (exits: Exits = []) => [
  ...cutStrips(
    [
      [KERB.x, 0, 0.29, 2 * KERB.z],
      ...[-1, 1].map((s) => [
        (KERB.x - HALF) / 2,
        s * KERB.z,
        KERB.x + HALF,
        0.29,
      ]),
    ],
    openings(exits),
  ),
  ...along(exits, 0.29, HALF, 0),
];

// The inward faces are also the collision limits and camera stops. Each
// street has a mix of shops and residential buildings behind garden walls.
export const outerBlocks = [
  [FRONT.x, -FRONT.z - 60, 60, 2 * FRONT.z + 120],
  [-12, -FRONT.z - 60, FRONT.x + 12, 60],
  [-12, FRONT.z, FRONT.x + 12, 60],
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
    [FRONT.x, z0, x1 - FRONT.x, z1 - z0],
    [-12, z0, FRONT.x + 12, -FRONT.z - z0],
    [-12, FRONT.z, FRONT.x + 12, z1 - FRONT.z],
  ].map(([x, z, w, d]) => [x + w / 2, z + d / 2, w, d]);
  return cutStrips(walls, exits).map(([x, z, w, d]) => [
    x - w / 2,
    z - d / 2,
    w,
    d,
  ]);
}

/** A building behind the outer pavement. */
interface Outer {
  /** The middle of its side of the pavement, and the way it faces. */
  x: number;
  z: number;
  yaw: number;
  index: number;
  /** Set back behind railings. */
  garden: boolean;
  /** Where its walls are centred. */
  a: number;
  b: number;
}
/** The lots round the outside, leaving out those the streets run through. */
export function outerLots(exits: Exits = []) {
  const list: Outer[] = [];
  function lot(x: number, z: number, yaw: number, index: number) {
    const nx = Math.round(Math.sin(yaw)),
      nz = Math.round(Math.cos(yaw));
    if (exits.some((e) => inside(e, x - nx, z - nz))) return;
    const garden = index % 7 < 2 || index % 11 === 4,
      depth = garden ? 14 : 6.12;
    const a = x - nx * depth,
      b = z - nz * depth;
    list.push({ x, z, yaw, index, garden, a, b });
  }
  const deep = FRONT.z / 6,
    wide = (FRONT.x + 12) / 12;
  for (let i = 0; i < deep; i++)
    lot(FRONT.x, 6 - FRONT.z + 12 * i, -Math.PI / 2, i);
  for (let i = 0; i < wide; i++) {
    lot(-6 + 12 * i, -FRONT.z, 0, deep + i);
    lot(-6 + 12 * i, FRONT.z, Math.PI, deep + wide + i);
  }
  // Close the view diagonally behind the last courtyard at each corner.
  lot(FRONT.x + 6, -FRONT.z, 0, deep + 2 * wide);
  lot(FRONT.x + 6, FRONT.z, Math.PI, deep + 2 * wide + 1);
  return list;
}

/** How a plastered lot is finished. */
export interface PlasterLot {
  material: T.Material;
  tint: number;
  /** Storeys above the last whole panel of three. */
  extra: number;
  /** Under a tiled roof instead of a flat one. */
  pitched: boolean;
  /** Which bays project from its fronts; none for 4. */
  plan: number;
}
/** Puts up plastered buildings: see world.ts. */
interface Plasterer {
  lot(n: number, levels: number): PlasterLot;
  front(
    a: number,
    b: number,
    yaw: number,
    levels: number,
    lot: PlasterLot,
    bays: number,
  ): void;
  shell(
    a: number,
    b: number,
    top: number,
    tint: number,
    streets: number[],
    wide?: number,
  ): void;
  roof(
    a: number,
    b: number,
    top: number,
    n: number,
    tint: number,
    pitched?: boolean,
  ): void;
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
  plaster,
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
  plaster: Plasterer;
}) {
  const trees: Tree[] = [];
  for (const { x, z, yaw, index, garden, a, b } of outerLots(exits)) {
    const nx = Math.round(Math.sin(yaw)),
      nz = Math.round(Math.cos(yaw));
    const style = (index * 3 + Math.floor(index / 5)) % 4;
    const heritage = style === 2;
    const levels = 1 + ((index + style) % 3);
    const plastered =
      (style % 2 === 1 || index % 3 === 0) &&
      !heritage &&
      plaster.lot(index + 400, levels);
    const finish = plastered
      ? plastered.tint
      : [0xbcb09a, 0xa9b1ae, 0xa9967b, 0xc0a68f][style];
    const wall = plastered
      ? plastered.material
      : heritage && art
        ? art.fort
        : surfaces[style];
    const height = 3.65 + levels * 9 + (plastered ? plastered.extra * 3 : 0);
    const place = {
      yaw,
      i: Math.floor(x / 72),
      j: Math.floor(z / 84),
      k: nx ? 0 : Math.floor((x % 72) / 12) - 1,
      l: nx ? Math.floor(((z + 840) % 84) / 12) - 1 : z < 0 ? 4 : 0,
    };
    const bays = plastered ? baySide(place) : 0;
    // Close the full street width of the lot, recessing the front by 1 cm
    // behind its window panels.
    if (plastered) plaster.shell(a, b, height, finish, [yaw], 12);
    else
      box(a, height / 2, b, nx ? 11.98 : 12, height, nx ? 12 : 11.98, finish);
    box(a, height, b, 12.16, 0.32, 12.16, 0xd0c4b0);
    plaster.roof(a, b, height, index, finish, plastered && plastered.pitched);
    if (plastered) plaster.front(a, b, yaw, levels, plastered, bays);
    // The returns are visible above lower neighbours and across courtyards.
    for (const angle of [yaw, yaw - Math.PI / 2, yaw + Math.PI / 2]) {
      const face = faceAt(a, b, angle);
      for (let level = 0; level < levels; level++) {
        if (!plastered || angle !== yaw)
          face(
            0,
            8.15 + 9 * level,
            6.01,
            11.98,
            9,
            1,
            plastered ? finish : 0xffffff,
            wall,
          );
        // A hair higher on every other lot, as the neighbours' overlap.
        const ledge = 3.68 + 9 * level + 0.004 * (index % 2);
        face(0, ledge, 6.08, 11.99, 0.22, 0.37, finish);
      }
      if (angle !== yaw) {
        // The side walls behind garden railings continue the arcade.
        for (const u of [-3, 3]) shopfront(face, u, 0, 0, true);
        continue;
      }
      for (const u of [-3, 3]) {
        const shop = (2 * index + (u > 0 ? 1 : 0)) % 8;
        shopfront(face, u, shop, index >> 1, garden || heritage);
        if (!garden && !heritage) fronts.add(a, b, yaw, u, shop);
      }
      for (const u of [-5.86, 5.86])
        face(u, height / 2, 6, 0.24, height, 0.22, finish);
    }
    // Use the same shop signs and wall-side props as the inner blocks.
    // Keep the corner bays clear where two pavements meet.
    if (
      !garden &&
      !heritage &&
      (nx ? Math.abs(z) < FRONT.z - 24 : x > 12 && x < FRONT.x - 24)
    ) {
      frontage.push({
        ...place,
        a,
        b,
        height,
        levels,
        style,
        bays: plastered && plastered.plan < 4 ? bays : 0,
        relief: plastered ? HOOD : 0,
        pitched: plastered && plastered.pitched,
      });
    }
    if (!garden) continue;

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
  // The promenade ends at a low wall when Marine Drive goes no further.
  for (const s of [-1, 1])
    if (!exits.some((e) => inside(e, -12.5, s * (FRONT.z + 0.25))))
      box(-12.5, 0.49, s * (FRONT.z + 0.25), 1, 0.98, 0.5, 0x94877a);
  return trees;
}
