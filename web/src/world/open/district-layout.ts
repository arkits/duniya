// Measured on the compressed map. Each site has its own local frame, with
// -Z down the view. A clearing removes only the plots around the new work.
import { cafeWalls } from "./cafe-layout.ts";
import { CELL, CELLS, COVER, TILE } from "./geo.ts";
import { coverAt, groundAt, heightAt, type decodeTile } from "./tile.ts";
import type { Tile, Tree } from "../../types/open-world.ts";

/** The Trombay docks in their own frame. Water starts at the quay. */
export const HARBOUR = { width: 165, quay: -60, far: -340, reach: 400 };
export const stacks = [13, 39, 65];
// The banyan stands inside the wall and shades the gate, as in the concept.
export const banyan = { u: 15.3, v: 6.8, trunk: 1.1 };
const strand = (k: number) => {
  const n = Math.sin(k * 37.7) * 43758.5453;
  return n - Math.floor(n);
};
/** Its aerial roots, from the trunk. Some have reached the ground. */
export const aerialRoots = Array.from({ length: 64 }, (_, i) => {
  const a = i * 2.4,
    r = 1.1 + 2.7 * strand(i + 60),
    x = Math.sin(a) * r,
    z = Math.cos(a) * r;
  return { x, z, down: i % 7 === 0 && x > -1.6 };
});
export const flare = { u: 104, v: 30, h: 42 };

type Rect = [x: number, z: number, halfWidth: number, halfDepth: number];
type View = [x: number, z: number, turn?: number, pitch?: number];
function site(
  id: string,
  name: string,
  x: number,
  y: number,
  z: number,
  yaw: number,
  clearings: Rect[],
  view?: View,
) {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const sight = view && {
    x: x + view[0] * cos + view[1] * sin,
    z: z - view[0] * sin + view[1] * cos,
    yaw: yaw + (view[2] ?? 0),
    pitch: view[3] ?? 0.07,
  };
  return { id, name, x, y, z, yaw, cos, sin, clearings, sight };
}

export const shores = [
  {
    ...site(
      "worli",
      "Worli",
      -270.96,
      3.06,
      -2808.63,
      -0.379,
      [[-21, 0, 11, 50]],
      [-14, 29, 0.06],
    ),
    edge: 11,
    grade: -0.0158,
  },
  {
    ...site(
      "carter",
      "Bandra",
      -46.27,
      0.925,
      -5005.64,
      0.344,
      [
        [-19, 0, 11, 50],
        [16.5, -4.7, 7.6, 13.8],
      ],
      [-12, -33, Math.PI + 0.13],
    ),
    edge: 9,
    grade: 0,
  },
];
export const juhu = site(
  "juhu",
  "Juhu",
  72,
  0.62,
  -6080,
  0.31,
  [[0, 0, 22, 58]],
  [-4.5, 25, 0.065, 0.085],
);
const hill = site(
  "trombay",
  "Trombay Hill",
  3328,
  118,
  -3240,
  -2.356,
  [[0, -11, 30, 31]],
  [0, -4.7, 0.084, 0.22],
);
const dharavi = site(
  "dharavi",
  "Dharavi",
  919,
  0.61,
  -3882.5,
  2.229,
  [[0, 0, 13, 26]],
  [0, 21.8],
);
export const districts = [
  ...shores,
  juhu,
  hill,
  site("works", "Trombay Tank Farm", 3510, 9, -3060, 0, [[0, 0, 70, 52]]),
  site("harbour", "Trombay Harbour", 3685, 0.3, -2940, -2.356, [
    [0, 4, HARBOUR.width, 66],
  ]),
  dharavi,
  site(
    "malabar",
    "Malabar Hill",
    -781.88,
    5.98,
    -956.83,
    -0.544,
    [[27, 0, 17, 23]],
    [7.2, 11, -0.47],
  ),
  site(
    "aarey",
    "Aarey Hills",
    1847.9,
    24.28,
    -7898.48,
    0.259,
    [
      [16, 4, 7, 13],
      [-11, 0, 2, 39],
      [11, -20, 2, 12],
    ],
    [7.25, 19, -0.12],
  ),
  site(
    "borivali",
    "Borivali",
    1392,
    7.37,
    -11012,
    0,
    [
      [-34, 3, 20, 46],
      [19, 7, 5, 14],
    ],
    [-22.5, 32.1, -0.067, 0.078],
  ),
  // Across Powai Lake, right and left of the pier. No pins of their own.
  site("hiranandani", "Hiranandani Gardens", 2865, 14.6, -7285, 0, [
    [0, 0, 44, 24],
  ]),
  site("lakeHomes", "Hiranandani Gardens", 2670, 15.6, -7300, 0.16, [
    [0, 0, 44, 24],
  ]),
];
function local(s: ReturnType<typeof site>, x: number, z: number) {
  const dx = x - s.x,
    dz = z - s.z;
  return { u: dx * s.cos - dz * s.sin, v: dx * s.sin + dz * s.cos };
}
export function inDistrict(x: number, z: number, r = 0) {
  for (const s of districts) {
    if (Math.abs(x - s.x) > 180 + r || Math.abs(z - s.z) > 180 + r) continue;
    const { u, v } = local(s, x, z);
    for (const [a, b, w, d] of s.clearings)
      if (Math.abs(u - a) < w + r && Math.abs(v - b) < d + r) return true;
  }
  return false;
}
export function promenade(x: number, z: number) {
  for (const s of shores) {
    if (Math.abs(x - s.x) > 60 || Math.abs(z - s.z) > 60) continue;
    const { u, v } = local(s, x, z);
    if (u <= -s.edge + 0.75 && u >= -s.edge - 7 && Math.abs(v) <= 40)
      return s.y + s.grade * v;
  }
  return null;
}

// Open the tidal flat in front of the Trombay docks to the creek, with a
// ship channel through the far bank. The sea already runs below the map.
// Depends only on world position, so neighbouring tiles agree at the seam.
const docks = districts.find((s) => s.id === "harbour")!;
const inChannel = (u: number, v: number) =>
  Math.abs(u - 40) < 62 && v < -150 && v > -520;
function dredge(tile: ReturnType<typeof decodeTile>) {
  if (Math.hypot(tile.ox + 256 - docks.x, tile.oz + 256 - docks.z) > 950)
    return;
  const { quay, far, reach } = HARBOUR,
    cover = tile.cover.slice();
  // Heights carry one extra row on every side for the slopes at the seams.
  for (let j = -1; j <= CELLS + 1; j++)
    for (let i = -1; i <= CELLS + 1; i++) {
      const { u, v } = local(docks, tile.ox + i * CELL, tile.oz + j * CELL);
      const k = heightAt(i, j);
      // A cell in the margin takes the cover of its nearest neighbour.
      const c = coverAt(
        Math.min(CELLS, Math.max(0, i)),
        Math.min(CELLS, Math.max(0, j)),
      );
      const flat =
        v < quay &&
        v > far &&
        Math.abs(u) < reach &&
        (cover[c] === COVER.mangrove || tile.heights[k] < 0.2);
      if (!flat && !inChannel(u, v)) continue;
      if (tile.heights[k] > 3) continue;
      const edge = Math.min(1, (quay - v) / 9, (reach - Math.abs(u)) / 30);
      tile.heights[k] = Math.min(tile.heights[k], -1.2 - 4.6 * edge);
      tile.cover[c] = COVER.sea;
    }
  tile.buildings = tile.buildings.filter((b) => {
    const { u, v } = local(docks, b.x, b.z);
    return !inChannel(u, v) && groundAt(tile, b.x, b.z) > -1;
  });
}

const RAMP = 4; // m in from the edge, up to the level of the quay
/** The made ground of the docks over a point, or null. */
export function quayside(x: number, z: number) {
  if (Math.hypot(x - docks.x, z - docks.z) > 190) return null;
  const { u, v } = local(docks, x, z),
    inland = Math.min(HARBOUR.width - Math.abs(u), 70 - v);
  if (inland < 0 || v < HARBOUR.quay) return null;
  return docks.y + 0.35 - 0.55 * Math.max(0, 1 - inland / RAMP);
}

export function prepareDistricts(tile: ReturnType<typeof decodeTile>) {
  const sites = districts.filter(
    (s) =>
      Math.floor(s.x / TILE) === tile.tx && Math.floor(s.z / TILE) === tile.tz,
  );
  dredge(tile);
  // Extend the sand to the stalls and level a small shelf at the lookout.
  // Both transitions finish before the edge of the owning tile.
  for (const s of sites) {
    if (s !== juhu && s !== hill) continue;
    for (let j = 1; j < CELLS; j++)
      for (let i = 1; i < CELLS; i++) {
        const { u, v } = local(s, tile.ox + i * CELL, tile.oz + j * CELL);
        const k = heightAt(i, j),
          c = coverAt(i, j);
        if (s === juhu) {
          // Grade out the eight-metre steps in the original shoreline.
          const weight = Math.min(
            1,
            (51 - Math.abs(v)) / 11,
            (u + 29) / 9,
            (18 - u) / 9,
          );
          if (weight > 0) {
            const sand = Math.min(
              0.8,
              0.37 + u * 0.058 - 0.045 * Math.max(0, -u - 5),
            );
            tile.heights[k] += weight * (sand - tile.heights[k]);
            if (tile.heights[k] > -1.55) tile.cover[c] = COVER.beach;
          }
        } else {
          const fade = Math.min(
            1,
            Math.max(0, Math.abs(u) - 17, Math.abs(v) - 8) / 15,
          );
          if (fade < 1)
            tile.heights[k] = hill.y + fade * (tile.heights[k] - hill.y);
          // Trodden earth where people stop for the view.
          if (fade < 0.2) tile.cover[c] = COVER.beach;
        }
      }
  }
  return sites;
}

// The canopies sit between the palms, inland of the mobile food carts.
export const beachShops = [-26, -16, -5, 5, 15].map((z) => ({ x: 10.5, z }));
export const beachCarts = [
  [5, -32],
  [6, -21],
  [7, -12],
  [5, 1],
  [6, 8],
  [4.65, 14.5],
  [5, 31],
].map(([x, z], i) => ({
  site: juhu,
  x,
  z,
  i,
  beach: true,
  y: (x - 5) * 0.046,
}));
export const stalls = [-18, -10, -2, 6, 14];
// In the alley the seller stands at the narrow end of the cart.
// On the beach the counter faces the sea. Use the same local frame for
// the people and the cart, including the turn of each district.
export const handcarts = [
  ...beachCarts,
  ...[-1, 1].flatMap((side) =>
    stalls.map((z, i) => ({
      site: dharavi,
      x: side * 3.53,
      z,
      i: i + (side === 1 ? 3 : 0),
      beach: false,
    })),
  ),
];
export function cartVisitors({
  site,
  x,
  z,
  i,
  beach,
}: (typeof handcarts)[number]) {
  const side = Math.sign(x);
  function at(u: number, v: number, yaw: number) {
    return {
      x: site.x + u * site.cos + v * site.sin,
      z: site.z - u * site.sin + v * site.cos,
      yaw: site.yaw + yaw,
    };
  }
  const end = i % 2 ? 1 : -1;
  return beach
    ? {
        vendor: at(x + 1.13, z + 0.37 * end, -Math.PI / 2),
        customer: at(x - 1.24, z + 0.08 * end, Math.PI / 2 - 0.15 * end),
      }
    : {
        vendor: at(
          x - 0.6 * side,
          z + 2.37 * end,
          (end > 0 ? Math.PI : 0) - side * end * 0.12,
        ),
        customer: at(
          2.34 * side,
          z + end * 0.88,
          Math.atan2(side * 1.1, end * 0.46),
        ),
      };
}
export const windows = [-20, -12, -4, 4, 12, 20];
export const lamps = [-36, -18, 0, 18, 36];
export const tanks = [-70, -44, -18];
/** Containers in blocks behind the crane rails: the low corner of each block. */
export const containers = Array.from({ length: 7 }, (_, i) => ({
  u: -150 + i * 22,
  v: -46,
  du: 6.6,
  dv: 3,
}));
/** Boulders on the slope under the Trombay lookout. */
export const ledge = Array.from({ length: 44 }, (_, i) => ({
  x: (i % 2 ? 1 : -1) * (6 + 9 * Math.abs(Math.sin(i * 7.32))),
  z: -7.2 - (i % 4) * 0.62,
  tall: 0.49 + 0.37 * Math.sin(i),
}));
type Box = (
  x: number,
  z: number,
  width: number,
  depth: number,
  top: number,
  seat?: boolean,
) => void;
export function districtWalls(id: string, box: Box) {
  const shore = shores.find((s) => s.id === id);
  if (shore) {
    const x = -shore.edge;
    box(x - 6.7, 0, 0.56, 80, 1.53);
    if (id === "carter") cafeWalls(box);
    for (const side of [-1, 1]) box(x - 5, side * 39.72, 3.5, 0.46, 1.6);
    for (const z of lamps) {
      box(x - 6, z, 0.43, 0.43, 5.4);
      if (z < 36) box(x - 1.2, z + 7, 0.72, 2.42, 1.67);
    }
    return;
  }
  switch (id) {
    case "dharavi":
      for (const side of [-1, 1]) {
        // Out to the edge of the shop shelves.
        box(7.84 * side, 0, 9.12, 48, 10);
        for (const z of stalls) box(side * 3.64, z, 1.59, 3.95, 1.38);
      }
      break;
    case "juhu":
      for (const { x, z } of beachCarts) box(x, z, 1.47, 2.57, 1.6);
      for (const { x, z } of beachShops) box(x, z, 1.8, 4.4, 2.65);
      break;
    case "aarey":
      box(17, 0, 7.5, 9, 4.5);
      box(-10.2, 0, 0.38, 74, 1.91);
      box(10.2, -22, 0.38, 24, 1.35);
      box(12, 5, 0.24, 2, 3.35);
      for (let i = 0; i < 4; i++) box(-10.78, -36 + i * 21, 0.29, 0.29, 8);
      break;
    case "malabar":
      box(12, 0, 0.72, 42, 3.5);
      box(28, 0, 16, 28.9, 12);
      box(banyan.u, banyan.v, 2.6, 3, 6);
      for (const { x, z, down } of aerialRoots)
        if (down) box(banyan.u + x + 0.06, banyan.v + z, 0.28, 0.28, 6);
      for (let j = -3; j <= 3; j++) box(19.28, j * 3.87 + 1.6, 0.5, 0.5, 10);
      break;
    case "borivali":
      for (const side of [-1, 1]) box(17.4 * side, 7, 4.1, 18, 9.9);
      break;
    case "trombay":
      box(-12, -1, 5, 6, 28);
      box(-12, 5, 6, 5, 4);
      box(0, -6, 31, 0.65, 0.75);
      box(-6.9, -4.9, 5.4, 0.1, 2.3);
      for (const { x, z, tall } of ledge)
        box(x, z, 1.8, 1.9, 0.85 * tall - 0.28);
      break;
    case "works":
      for (const x of [-48, -14, 20, 54])
        for (const z of [-30, 7]) box(x, z, 30, 30, 22);
      box(0, 33, 124, 8, 12);
      break;
    case "harbour":
      for (const x of tanks)
        for (const z of [-20, 12, 43]) box(x, z, 22, 22, 15);
      for (const x of [13, 39, 65]) box(x, 18, 21, 52, 48);
      for (const x of [14, 55]) box(x, -32, 21, 17, 42);
      for (const { u, v, du, dv } of containers)
        for (let i = 0; i < 3; i++)
          box(u + i * du, v + 1.5 * dv, 6.2, 3 * dv + 2.5, 3);
      // The transit sheds, the columns and spheres of the refinery, the
      // trestles of the pipe racks, the flare and the legs of the gantries.
      for (const z of [-18, 12, 42]) box(-124, z, 58, 22, 10);
      for (let i = 0; i < 9; i++)
        box(84 + (i % 3) * 11, -22 + Math.floor(i / 3) * 15, 3.6, 3.6, 17);
      for (let i = 0; i < 4; i++)
        for (let k = 0; k < 6; k++)
          box(
            128 + (i % 2) * 17 + 5.6 * Math.sin((k * Math.PI) / 3),
            8 + Math.floor(i / 2) * 18 + 5.6 * Math.cos((k * Math.PI) / 3),
            0.65,
            0.65,
            8,
          );
      for (const z of [-30, 33])
        for (let x = 16; x <= 140; x += 12) box(x, z, 0.6, 3.4, 6.9);
      box(flare.u, flare.v, 2, 2, flare.h);
      for (const x of [-96, -40])
        for (const side of [-1, 1])
          for (const z of [5, 19])
            box(x + side * 7, HARBOUR.quay + z, 1.3, 1.3, 31);
      break;
  }
}

// Use the city's shared fronds, leaf sprays and shrub batches. Trunks on
// the seawall stand at paving level even where the bank falls away below.
export function districtTrees(tile: Tile): Tree[] {
  const trees: {
    x: number;
    z: number;
    y: number;
    size: number;
    tone: number;
    wild: boolean;
    palm?: boolean;
    bedYaw?: number | null;
    mangrove?: boolean;
  }[] = [];
  for (const s of districts) {
    if (
      Math.floor(s.x / TILE) !== tile.tx ||
      Math.floor(s.z / TILE) !== tile.tz
    )
      continue;
    const plant = (
      u: number,
      v: number,
      palm: boolean,
      size: number,
      y?: number,
    ) => {
      const x = s.x + u * s.cos + v * s.sin,
        z = s.z - u * s.sin + v * s.cos;
      const tone = 0.5 + 0.46 * Math.sin(v * 25 + u);
      trees.push({
        x,
        z,
        y: y ?? groundAt(tile, x, z),
        size: size + tone,
        tone,
        wild: !palm,
        palm,
      });
    };
    if (s.id === "aarey") {
      for (const side of [-1, 1])
        for (let i = -6; i <= 6; i++) {
          const v = i * 8 + side * 2;
          if (side > 0 && v > -10 && v < 24) continue;
          plant(
            side * (12.6 + Math.cos(i * 4)),
            v,
            false,
            8.3 + Math.sin(i * 3.8),
          );
          plant(side * 16.8, v + 2, false, 4.7);
        }
    } else if (s.id === "borivali") {
      // Shade the back of the queue and frame the station roof.
      for (const [u, v, size] of [
        [-32.5, 23.1, 4.3],
        [-32.4, -10, 5.1],
        [-25.6, -8, 5.4],
        [17.7, -6.5, 5.3],
        [17, 21, 4.2],
      ])
        plant(u, v, false, size);
    } else if (s.id === "juhu") {
      for (let i = -4; i <= 4; i++)
        plant(12 + 2 * Math.sin(i * 7), 10 * i, true, 4.2);
    } else if (s.id === "malabar") {
      for (const v of [-18, -10, 18]) plant(16.1, v, true, 4.85);
    } else if (s.id === "carter") {
      for (let i = -3; i <= 3; i++) plant(-10.18, 9 * i + 2.5, true, 4.4, s.y);
    }
  }
  return trees;
}
