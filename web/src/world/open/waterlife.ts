// A fixed grid keeps hulls clear of one another across tile seams. The water
// surface is a separate mesh from the bed, especially in the inland lakes.
import { CELL, CELLS, COVER, TILE, distanceOut, isOpen } from "./geo.ts";
import { coverAt, groundAt, type decodeTile } from "./tile.ts";
import { islandHeight, LANDMARKS } from "./landmarks.ts";
import { pier, onPier } from "./pier-layout.ts";
import { hash } from "./scatter.ts";
import type { createStreets } from "./streets.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";

export type WaterTile = ReturnType<typeof decodeTile>;
export type Streets = ReturnType<typeof createStreets>;
export type Kind = "launch" | "skiff" | "lilies" | "ducks";
export type Mooring = {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  tint: number;
};
const colour = [0x176a8a, 0xe15935, 0x138772, 0xe9ab34, 0x3669bf, 0xac3549];

const moorings = [
  [-13, -22, 0.91, 0x298c87],
  [14, -30, 1.82, 0x9a3929],
  [-23, -22, 1.34, 0x255983],
];
export function waterlife(tile: WaterTile, streets: Streets, low = false) {
  const list: Mooring[] = [];
  if (tile.cover.includes(COVER.sea)) {
    for (let u = 16; u < TILE; u += 32)
      for (let v = 16; v < TILE; v += 32) {
        const i = tile.ox + u,
          j = tile.oz + v;
        const seed = hash(i, j, 7784);
        if (seed > (low ? 0.12 : 0.21)) continue;
        const x = i + 14 * hash(i, j, 119) - 7,
          z = j + 14 * hash(i, j, 245) - 7;
        // Leave open water offshore, and keep out of the Sea Link, the Haji
        // Ali walkway, flamingo feeding grounds and bridge spans.
        const depth = SEA_LEVEL - groundAt(tile, x, z);
        if (
          depth < 1.65 ||
          depth > 7.9 ||
          !isOpen(x, z) ||
          distanceOut(x, z) < 55 ||
          streets.paved(x, z, null, 15) ||
          islandHeight(x, z, -10) !== null ||
          LANDMARKS.some(
            (s) => s.wetland && Math.hypot(x - s.x, z - s.z) < s.wetland,
          )
        )
          continue;
        if (
          [-7, 0, 7].some((dx) =>
            [-7, 0, 7].some(
              (dz) => groundAt(tile, x + dx, z + dz) > SEA_LEVEL - 0.95,
            ),
          )
        )
          continue;
        const kind = depth > 3.55 && hash(i, j, 46) < 0.52 ? "launch" : "skiff";
        const yaw = hash(i, j, 38) * Math.PI * 2;
        list.push({
          kind,
          x,
          z,
          y: SEA_LEVEL,
          yaw,
          size: 0.86 + hash(i, j, 44) * 0.27,
          tint: colour[Math.floor(hash(i, j, 0x605951bd) * colour.length)],
        });
      }
  }
  for (const lake of tile.lakes) {
    for (const [u, v, yaw, tint] of moorings) {
      const x = pier.x + u,
        z = pier.z + v;
      if (x >= lake.x0 && x < lake.x1 && z >= lake.z0 && z < lake.z1)
        list.push({ kind: "skiff", x, z, y: lake.y, yaw, tint, size: 0.91 });
    }
    for (let x = lake.x0 + CELL / 2; x < lake.x1; x += CELL)
      for (let z = lake.z0 + CELL / 2; z < lake.z1; z += CELL) {
        // Keep the beds flanking the Powai walk and the ducks just beyond
        // the lookout visible even at low quality.
        const besidePier = onPier(x, z, -12);
        const seed = hash(x, z, 345);
        if (
          seed > (besidePier ? 0.6 : low ? 0.2 : 0.32) ||
          !isOpen(x, z) ||
          onPier(x, z, -4) ||
          (x > pier.x - 29 &&
            x < pier.x - 7 &&
            z > pier.z - 40 &&
            z < pier.z - 11) ||
          Math.hypot(x - pier.x - 14, z - pier.z + 30) < 8 ||
          streets.paved(x, z, null, 6)
        )
          continue;
        const i = (x - tile.ox) / CELL - 0.5,
          j = (z - tile.oz) / CELL - 0.5;
        // Marsh plants grow near the bank. Do not mistake the edge of a
        // lake rectangle (or the end of a tile) for the shoreline.
        let bank = Infinity;
        for (const d of [1, 2, 4, 6]) {
          if (
            [
              [-d, 0],
              [d, 0],
              [0, -d],
              [0, d],
            ].some(
              ([a, b]) =>
                i + a >= 0 &&
                i + a < CELLS &&
                j + b >= 0 &&
                j + b < CELLS &&
                tile.cover[coverAt(i + a, j + b)] !== COVER.lake,
            )
          ) {
            bank = d;
            break;
          }
        }
        if (bank === Infinity) continue;
        const kind = bank <= 2 ? "lilies" : "ducks";
        if (
          kind === "ducks" &&
          seed > (besidePier ? 0.12 : low ? 0.035 : 0.065)
        )
          continue;
        const px = x + hash(x, z, 90) - 0.5,
          pz = z + hash(x, z, 91) - 0.5;
        if (
          [-3.4, 0, 3.4].some((dx) =>
            [-3.4, 0, 3.4].some(
              (dz) => groundAt(tile, px + dx, pz + dz) > lake.y - 0.15,
            ),
          )
        )
          continue;
        list.push({
          kind,
          x: px,
          z: pz,
          y: lake.y,
          yaw: hash(x, z, 149) * Math.PI * 2,
          size: 0.84 + hash(x, z, 217) * 0.23,
          tint: hash(x, z, 75) < 0.5 ? 0xf689ac : 0xffedca,
        });
      }
  }
  return list;
}
