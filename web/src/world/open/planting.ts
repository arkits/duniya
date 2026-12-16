// Garden and woodland planting around the district pins. Plain data, no
// three.js: flora.ts turns it into instances and the tests check it in Node.
// Positions are in each site's own frame, like district-layout.ts.
import { banyan, districts } from "./district-layout.ts";
import { pier } from "./pier-layout.ts";
import { TILE } from "./geo.ts";
import { groundAt, type decodeTile } from "./tile.ts";
import { solidBox } from "./solid-box.ts";
import type { Box, Tree } from "../../types/open-world.ts";

export type Plant = {
  kind: "fern" | "bamboo" | "bloom" | "hedge" | "shaft";
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  tone: number;
};
type GroundTile = ReturnType<typeof decodeTile>;
type Frame = { x: number; z: number; cos: number; sin: number; yaw: number };

const noise = (k: number) => {
  const v = Math.sin(k * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const find = (id: string) => districts.find((s) => s.id === id)!;
const aarey = find("aarey"),
  malabar = find("malabar");
const lake: Frame = { x: pier.x, z: pier.z, yaw: 0, cos: 1, sin: 0 };

const here = (tile: GroundTile, x: number, z: number) =>
  Math.floor(x / TILE) === tile.tx && Math.floor(z / TILE) === tile.tz;

/** 1 in the thick of the Aarey woods, easing to 0 at their edge. */
export function forestDepth(x: number, z: number) {
  const d = Math.hypot(x - aarey.x, z - aarey.z);
  const t = Math.min(1, Math.max(0, (270 - d) / 170));
  return t * t * (3 - 2 * t);
}

// The dairy yard and the roadside around its signs stay open.
const yard = (u: number, v: number) => u > 8 && u < 24 && v > -12 && v < 19;

export function planting(tile: GroundTile): Plant[] {
  const plants: Plant[] = [];
  function plant(
    s: Frame,
    kind: Plant["kind"],
    u: number,
    v: number,
    size: number,
    lift = 0,
    yaw?: number,
  ) {
    const x = s.x + u * s.cos + v * s.sin,
      z = s.z - u * s.sin + v * s.cos;
    if (!here(tile, x, z)) return;
    const tone = noise(u * 3.1 + v * 7.7);
    plants.push({
      kind,
      x,
      z,
      y: groundAt(tile, x, z) + lift,
      yaw: yaw ?? tone * Math.PI * 2,
      size,
      tone,
    });
  }
  // Aarey: bamboo thickets against the road, ferns between the trunks.
  for (const side of [-1, 1])
    for (let i = 0; i < 19; i++) {
      const v = -78 + i * 7.1 + 3 * noise(i * side + 3);
      const u = side * (14.2 + 5.4 * noise(i * 5 + side));
      if (i % 3 !== 1 && !yard(u, v))
        plant(aarey, "bamboo", u, v, 0.8 + 0.42 * noise(i + side * 9));
      for (let k = 0; k < 9; k++) {
        const a = side * (11.1 + 10 * noise(k * 31 + i * 7 + side) ** 1.6);
        const b = v + (noise(k * 17 + i * 3 + side) - 0.5) * 8.4;
        if (!yard(a, b))
          plant(aarey, "fern", a, b, 0.66 + 0.75 * noise(k * 5 + i + side));
      }
    }
  for (let i = 0; i < 9; i++)
    plant(
      aarey,
      "shaft",
      (i % 2 ? 1 : -1) * (5 + 7 * noise(i * 4)),
      -64 + i * 10.4,
      0.85 + 0.5 * noise(i * 9),
    );

  // Malabar Hill: a clipped hedge inside the railings with bougainvillea
  // tumbling over the wall. The gate in the middle stays clear.
  for (let i = 0; i < 38; i++) {
    const v = -20.2 + i * 1.09;
    if (v > -4.8 && v < 4.8) continue;
    plant(malabar, "hedge", 13.35, v, 1.04 + 0.1 * noise(i), 0.36);
  }
  for (const v of [-19.2, -14.6, -13.4, -8.2, 7.4, 8.8, 13.6, 18.4, 19.6])
    plant(malabar, "bloom", 12.9 + 0.3 * noise(v), v, 1.5 + noise(v * 3), 1.55);
  for (let i = 0; i < 16; i++)
    plant(
      malabar,
      "fern",
      14.9 + 2.4 * noise(i * 3),
      (i % 2 ? 1 : -1) * (5.6 + 15 * noise(i)),
      0.6 + 0.4 * noise(i * 7),
    );

  // Powai: beds between the lakeside walk and the road.
  for (let i = 0; i < 40; i++) {
    const u = -57 + i * 1.5;
    if (u > -4.4 && u < 4.4) continue;
    plant(lake, "hedge", u, 0.75, 0.82 + 0.12 * noise(i), -0.12);
    if (i % 5 === 2) plant(lake, "bloom", u, 0.9, 0.9 + 0.4 * noise(i), 0.1);
    if (i % 4 === 1) plant(lake, "fern", u, 0.5, 0.72 + 0.3 * noise(i));
  }
  return plants;
}

/** The clipped hedges and the culms of the bamboo. Ferns give way. */
export function plantingWalls(tile: GroundTile) {
  const boxes: Box[] = [];
  for (const { kind, x, y, z, size } of planting(tile))
    if (kind === "hedge") {
      const yaw = Math.abs(x - malabar.x) < 60 ? malabar.yaw : lake.yaw;
      boxes.push(solidBox(x, y - 1, z, 1.5 * size, 2, 1.5 * size, yaw));
    } else if (kind === "bamboo")
      for (const yaw of [0, Math.PI / 4])
        boxes.push(
          solidBox(x, y - 1, z, 1.7 * size, 6, 0.95 * size, yaw),
          solidBox(x, y - 1, z, 0.95 * size, 6, 1.7 * size, yaw),
        );
  return boxes;
}

/** Canopies that belong to the same planting. Trunks block like any tree. */
export function plantedTrees(tile: GroundTile): Tree[] {
  const trees: Tree[] = [];
  function tree(s: Frame, u: number, v: number, size: number, palm = false) {
    const x = s.x + u * s.cos + v * s.sin,
      z = s.z - u * s.sin + v * s.cos;
    if (!here(tile, x, z)) return;
    const tone = 0.1 + 0.55 * noise(u + v * 3);
    trees.push({
      x,
      z,
      y: groundAt(tile, x, z),
      size,
      tone,
      palm,
      wild: false,
    });
  }
  // Four overlapping crowns spread over the road from one mass of roots.
  for (const [du, dv, size] of [
    [0, 0, 6],
    [-1.2, 2.2, 5.2],
    [0.4, -4.2, 5.2],
    [-0.5, 5.2, 5],
  ])
    tree(malabar, banyan.u + du, banyan.v + dv, size);
  for (const u of [-50, -39, -28, -17, 19]) tree(lake, u, 1.3, 4.1, true);
  return trees;
}
