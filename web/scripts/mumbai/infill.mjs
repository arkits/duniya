// Puts the ground that the bake left over to use. From web/, after a bake:
//   node scripts/mumbai/infill.mjs && node scripts/mumbai/rail-net.mjs
// Works on the baked tiles, so it needs none of the map data and moves nothing
// that already stands:
//  - patches of town shut in by a railway yard become part of the yard,
//  - empty ground in town gets buildings, by the rules of the bake (plots.mjs),
//  - and paved scraps out in the marshes and woods go back to nature.
// To do one area and leave the rest, name its corners with
// --only=x0,z0,x1,z1, which can be repeated.
import fs from "node:fs";
import {
  BOUNDS,
  CELL,
  CELLS,
  COVER,
  FOOTPATH,
  RANGE,
  TILE,
  isOpen,
  tileKey,
} from "../../src/world/open/geo.ts";
import {
  coverAt,
  decodeTile,
  encodeTile,
  groundAt,
} from "../../src/world/open/tile.ts";
import { inDistrict } from "../../src/world/open/district-layout.ts";
import { inGrounds } from "../../src/world/open/landmarks.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createPlots, seafront } from "./plots.mjs";

const EMPTY = 13, // m from anything for ground to count as left over
  REMOTE = 18, // and from a building for paving to have no business there
  YARD = 90; // cells in the largest patch a yard swallows
const areas = process.argv
  .filter((a) => a.startsWith("--only="))
  .map((a) => a.slice(7).split(",").map(Number));
const wanted = (x, z) =>
  !areas.length ||
  areas.some(([x0, z0, x1, z1]) => x >= x0 && x < x1 && z >= z0 && z < z1);
const root = new URL("../../public/mumbai/", import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root));
const map = JSON.parse(read("map.json"));
const streets = createStreets(map);
let seed = 5107;
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

const NX = (BOUNDS.x1 - BOUNDS.x0) / CELL + 1,
  NZ = (BOUNDS.z1 - BOUNDS.z0) / CELL + 1,
  N = NX * NZ;
const xOf = (at) => BOUNDS.x0 + (at % NX) * CELL,
  zOf = (at) => BOUNDS.z0 + Math.floor(at / NX) * CELL,
  cellOf = (x, z) =>
    Math.round((z - BOUNDS.z0) / CELL) * NX +
    Math.round((x - BOUNDS.x0) / CELL);
const beside = (at) => [at - 1, at + 1, at - NX, at + NX];

const cover = new Uint8Array(N).fill(COVER.sea),
  tiles = new Map(),
  standing = [];
const corner = (key, i, j) => {
  const [tx, tz] = key.split("_").map(Number);
  return ((tz - RANGE.z0) * CELLS + j) * NX + (tx - RANGE.x0) * CELLS + i;
};
for (const key of map.tiles) {
  const [tx, tz] = key.split("_").map(Number),
    tile = decodeTile(
      new Uint8Array(read("tiles/" + key + ".bin")).buffer,
      tx,
      tz,
    );
  tiles.set(key, tile);
  standing.push(...tile.buildings);
  for (let j = 0; j <= CELLS; j++)
    for (let i = 0; i <= CELLS; i++)
      cover[corner(key, i, j)] = tile.cover[coverAt(i, j)];
}
const before = cover.slice();
const tileAt = (x, z) =>
  tiles.get(tileKey(Math.floor(x / TILE), Math.floor(z / TILE)));
/** m from each cell to the nearest that passes, up to a point. */
function distances(test) {
  const d = new Float32Array(N).fill(1e6);
  for (let at = 0; at < N; at++) if (test(at)) d[at] = 0;
  const relax = (at, q, w) => {
    if (d[q] + w < d[at]) d[at] = d[q] + w;
  };
  const D = CELL * Math.SQRT2;
  for (let at = NX + 1; at < N; at++) {
    relax(at, at - 1, CELL);
    relax(at, at - NX, CELL);
    relax(at, at - NX - 1, D);
    relax(at, at - NX + 1, D);
  }
  for (let at = N - NX - 2; at >= 0; at--) {
    relax(at, at + 1, CELL);
    relax(at, at + NX, CELL);
    relax(at, at + NX + 1, D);
    relax(at, at + NX - 1, D);
  }
  return d;
}

// --- Yards ------------------------------------------------------------------
let swallowed = 0;
{
  const seen = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (seen[s] || cover[s] === COVER.rail) continue;
    const cells = [s];
    seen[s] = 1;
    for (let k = 0; k < cells.length; k++)
      for (const q of beside(cells[k]))
        if (q >= 0 && q < N && !seen[q] && cover[q] !== COVER.rail) {
          seen[q] = 1;
          cells.push(q);
        }
    if (cells.length > YARD || !wanted(xOf(s), zOf(s))) continue;
    for (const at of cells) cover[at] = COVER.rail;
    swallowed += cells.length;
  }
}

// --- Buildings --------------------------------------------------------------
const toSea = distances((at) => cover[at] === COVER.sea);
/** m from a point to the nearest wall or footpath, looking 24 m around. */
const near = new Map();
const bin = (x, z) => Math.floor(x / 48) + "_" + Math.floor(z / 48);
const gap = (b, x, z) => {
  const dx = x - b.x,
    dz = z - b.z,
    u = Math.abs(dx * b.cos - dz * b.sin) - b.w / 2,
    v = Math.abs(dx * b.sin + dz * b.cos) - b.d / 2;
  return Math.hypot(Math.max(0, u), Math.max(0, v));
};
const note = (b) => {
  const k = bin(b.x, b.z);
  if (!near.has(k)) near.set(k, []);
  near.get(k).push(b);
};
function toHouse(x, z) {
  let least = 48;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const b of near.get(bin(x + i * 48, z + j * 48)) ?? [])
        least = Math.min(least, gap(b, x, z));
  return least;
}
const drive = streets.streets
  .filter((s) => s.name === "Marine Drive")
  .flatMap((s) =>
    s.segments.map(({ k }) => [k, k + 1].map((i) => [s.x[i], s.y[i], s.z[i]])),
  );
const atSea = seafront(drive);
// What the yards swallowed goes, and what a tile cannot say is kept as it is.
const kept = standing.filter(
  (b) =>
    before[cellOf(b.x, b.z)] === COVER.rail ||
    cover[cellOf(b.x, b.z)] !== COVER.rail,
);
const buildings = [];
const { claim, plan, place } = createPlots({
  rand,
  buildings,
  vacant: (x, z) =>
    isOpen(x, z) &&
    cover[cellOf(x, z)] === COVER.urban &&
    toSea[cellOf(x, z)] >= 16 &&
    !atSea(x, z) &&
    !inGrounds(x, z, 3) &&
    !inDistrict(x, z, 3) &&
    !streets.paved(x, z, null, FOOTPATH + 0.9),
  level: (x, z) => groundAt(tileAt(x, z), x, z),
});
for (const b of kept) {
  claim(b);
  note(b);
}
const old = buildings.length;
const bare = (x, z) =>
  wanted(x, z) &&
  cover[cellOf(x, z)] === COVER.urban &&
  tileAt(x, z) &&
  toHouse(x, z) > EMPTY - 4;
// Along the streets, then in rows behind them, like the rest of the city.
for (const street of streets.streets)
  for (const side of [-1, 1])
    for (let edge = 4; edge + 8 < street.length;) {
      const b = plan(...Object.values(pointOn(street, edge))),
        p = streets.along(street, edge + b.w / 2),
        off = street.half + FOOTPATH + 1.6 + b.d / 2;
      b.x = p.x - p.dz * side * off;
      b.z = p.z + p.dx * side * off;
      b.yaw = Math.atan2(p.dz * side, -p.dx * side);
      if (bare(b.x, b.z) && place(b)) {
        note(b);
        edge += b.w + 1.6 + rand() * 6;
      } else edge += 4;
    }
function pointOn(street, s) {
  const { x, z } = streets.along(street, s);
  return { x, z };
}
const SPAN = 240;
for (let x0 = BOUNDS.x0; x0 < BOUNDS.x1; x0 += SPAN)
  for (let z0 = BOUNDS.z0; z0 < BOUNDS.z1; z0 += SPAN) {
    const yaw = Math.sin(x0 * 12.9 + z0 * 78.2) * 0.7,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      reach = (SPAN * (Math.abs(c) + Math.abs(s))) / 2;
    for (let row = 0; row * 21 < 2 * reach; row++)
      for (let u = -reach; u <= reach;) {
        const v = row * 21 - reach,
          x = x0 + SPAN / 2 + u * c + v * s,
          z = z0 + SPAN / 2 - u * s + v * c;
        if (
          x < x0 ||
          z < z0 ||
          x >= x0 + SPAN ||
          z >= z0 + SPAN ||
          !bare(x, z)
        ) {
          u += 5;
          continue;
        }
        const b = plan(x, z);
        b.x = x;
        b.z = z;
        b.yaw = yaw + (row % 2) * Math.PI;
        if (place(b)) {
          note(b);
          u += b.w + 2;
        } else u += 4;
      }
  }
const added = buildings.slice(old);

// --- Scraps -----------------------------------------------------------------
const WILD = [COVER.mangrove, COVER.forest, COVER.park, COVER.beach];
let restored = 0;
{
  const nature = Int32Array.from(cover, (c) => (WILD.includes(c) ? c : -1));
  let edge = [];
  for (let at = 0; at < N; at++) if (nature[at] >= 0) edge.push(at);
  // The nearest kind of nature to every cell, as far as 120 m.
  for (let k = 0; k < 15; k++) {
    const next = [];
    for (const at of edge)
      for (const q of beside(at))
        if (q >= 0 && q < N && nature[q] < 0 && cover[q] !== COVER.sea) {
          nature[q] = nature[at];
          next.push(q);
        }
    edge = next;
  }
  for (let at = 0; at < N; at++) {
    if (cover[at] !== COVER.urban) continue;
    const x = xOf(at),
      z = zOf(at);
    if (
      !wanted(x, z) ||
      nature[at] < 0 ||
      !isOpen(x, z) ||
      toHouse(x, z) < REMOTE ||
      streets.paved(x, z, null, REMOTE) ||
      inGrounds(x, z, 6) ||
      inDistrict(x, z, 6)
    )
      continue;
    cover[at] = nature[at] === COVER.beach ? COVER.park : nature[at];
    restored++;
  }
}

// --- Write ------------------------------------------------------------------
const perTile = new Map();
for (const b of buildings) {
  const key = tileKey(Math.floor(b.x / TILE), Math.floor(b.z / TILE));
  if (!perTile.has(key)) perTile.set(key, []);
  perTile.get(key).push(b);
}
let written = 0;
for (const [key, tile] of tiles) {
  const list = perTile.get(key) ?? [];
  let same = list.length === tile.buildings.length;
  for (let j = 0; j <= CELLS; j++)
    for (let i = 0; i <= CELLS; i++) {
      const c = cover[corner(key, i, j)];
      if (c !== tile.cover[coverAt(i, j)]) same = false;
      tile.cover[coverAt(i, j)] = c;
    }
  if (same) continue;
  written++;
  fs.writeFileSync(
    new URL("tiles/" + key + ".bin", root),
    Buffer.from(
      encodeTile({
        ...tile,
        buildings: list.map((b) => ({
          ...b,
          x: b.x - tile.ox,
          z: b.z - tile.oz,
          tint: b.tint ?? Math.floor(rand() * 256),
        })),
        lakes: tile.lakes.map((l) => ({
          x0: (l.x0 - tile.ox) / CELL,
          z0: (l.z0 - tile.oz) / CELL,
          x1: (l.x1 - tile.ox) / CELL,
          z1: (l.z1 - tile.oz) / CELL,
          y: l.y,
        })),
      }),
    ),
  );
}
{
  const every = 8,
    nx = (NX - 1) / every + 1,
    nz = (NZ - 1) / every + 1,
    data = read("overview.bin");
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const at = j * every * NX + i * every;
      if (cover[at] !== before[at]) data[nx * nz * 2 + j * nx + i] = cover[at];
    }
  fs.writeFileSync(new URL("overview.bin", root), data);
}
console.log(
  `${added.length} buildings added, ${standing.length - kept.length} cleared from yards of ${swallowed} cells, ${restored} cells back to nature, ${written} tiles written`,
);
