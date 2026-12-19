// Bake the streamed map of Mumbai from open map data. From web/:
//   node scripts/mumbai/fetch.mjs && node scripts/mumbai/bake.mjs
// Writes public/mumbai: map.json (streets and place names), overview.bin (the
// whole city at 64 m), one tiles/<x>_<z>.bin per 512 m tile, and chart.webp
// (the city map). src/world/open/tile.ts documents the tile layout.
//
// Buildings are planted at random, so a change anywhere moves them all. To
// rework one part of the city and keep the rest as it was last baked, name it:
//   node scripts/mumbai/bake.mjs --only=x0,z0,x1,z1 [--only=...]
import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  BOUNDS,
  CELL,
  CELLS,
  COVER,
  EXITS,
  FOOTPATH,
  FORT,
  RANGE,
  RELIEF,
  ROAD_HALF,
  STYLE,
  isOpen,
  tileKey,
  toGeo,
  toWorld,
} from "../../src/world/open/geo.ts";
import { HALF, STREETS, WALK } from "../../src/world/fort-plan.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile, encodeTile, heightAt } from "../../src/world/open/tile.ts";
import {
  CHOWPATTY,
  CHOWPATTY_LAND,
  GATEWAY,
  GATEWAY_LAND,
  SEA_LINK,
  siteAt,
  gapTo,
  toMapX,
  toMapZ,
  toSiteX,
  toSiteZ,
} from "../../src/world/sites.ts";
import { sandY } from "../../src/districts/chowpatty.ts";
import {
  DECK,
  ROAD_HALF as DECK_HALF,
  deckHeight,
} from "../../src/districts/sealink.ts";
import { corridors } from "../../src/world/open/transmission.ts";
import { inDistrict } from "../../src/world/open/district-layout.ts";
import { excludesRoad } from "../../src/world/open/landmarks.ts";
import {
  airportDistance,
  airportLevel,
} from "../../src/world/open/airport-layout.ts";
import { airportRoads } from "./airport.mjs";
import { ACCESS } from "./access-roads.mjs";
import { FLYOVERS } from "./flyovers.mjs";
import { deckLevels, layFlyover } from "./overpass.mjs";
import { length, smooth, thin, tidy, trace } from "./graph.mjs";
import { sideStreets } from "./side-streets.mjs";

const args = process.argv.slice(2);
const source = args.find((a) => !a.startsWith("--")) ?? "scripts/source/mumbai";
const only = args
  .filter((a) => a.startsWith("--only="))
  .map((a) => a.slice(7).split(",").map(Number));
const redone = (x, z) =>
  !only.length ||
  only.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
const out = "public/mumbai";
const REACH = 130; // m a street may be carried on to meet the next one
const ROAD_LIFT = 0.07; // asphalt above the ground it is laid on
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(source, name + ".json"))).elements;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const step = (v, a, b) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
let seed = 20261;
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

// Everything is worked out on the corners of the 8 m grid.
const NX = (BOUNDS.x1 - BOUNDS.x0) / CELL + 1,
  NZ = (BOUNDS.z1 - BOUNDS.z0) / CELL + 1,
  N = NX * NZ;
const xOf = (i) => BOUNDS.x0 + i * CELL,
  zOf = (j) => BOUNDS.z0 + j * CELL,
  iOf = (x) => (x - BOUNDS.x0) / CELL,
  jOf = (z) => (z - BOUNDS.z0) / CELL;
const each = (fn) => {
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) fn(j * NX + i, i, j);
};
const points = (geometry) =>
  (geometry ?? []).filter(Boolean).map((g) => {
    const { x, z } = toWorld(g.lat, g.lon);
    return [x, z];
  });
const timer = (label) => {
  const t = process.memoryUsage().heapUsed / 1e6;
  console.log(
    `${(performance.now() / 1000).toFixed(1)}s ${label} (${t | 0} MB)`,
  );
};

// --- Raster helpers -------------------------------------------------------
function drawLine(p, radius, visit) {
  for (let k = 1; k < p.length; k++) {
    const [ax, az] = p[k - 1],
      [bx, bz] = p[k],
      n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL / 2)));
    for (let s = 0; s <= n; s++) {
      const ci = iOf(ax + ((bx - ax) * s) / n),
        cj = jOf(az + ((bz - az) * s) / n);
      const r = radius / CELL;
      for (let j = Math.ceil(cj - r); j <= cj + r; j++)
        for (let i = Math.ceil(ci - r); i <= ci + r; i++)
          if (
            i >= 0 &&
            j >= 0 &&
            i < NX &&
            j < NZ &&
            (i - ci) ** 2 + (j - cj) ** 2 <= r * r
          )
            visit(j * NX + i);
    }
  }
}
/** Even-odd fill, so a relation's holes need no special care. */
function fill(rings, visit) {
  const edges = [];
  let top = Infinity,
    bottom = -Infinity;
  for (const p of rings)
    for (let k = 1; k < p.length; k++) {
      const a = [iOf(p[k - 1][0]), jOf(p[k - 1][1])],
        b = [iOf(p[k][0]), jOf(p[k][1])];
      if (a[1] === b[1]) continue;
      edges.push(a[1] < b[1] ? [a, b] : [b, a]);
      top = Math.min(top, a[1], b[1]);
      bottom = Math.max(bottom, a[1], b[1]);
    }
  for (
    let j = Math.max(0, Math.ceil(top));
    j <= Math.min(NZ - 1, bottom);
    j++
  ) {
    const xs = [];
    for (const [a, b] of edges)
      if (j >= a[1] && j < b[1])
        xs.push(a[0] + ((b[0] - a[0]) * (j - a[1])) / (b[1] - a[1]));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (
        let i = Math.max(0, Math.ceil(xs[k]));
        i <= Math.min(NX - 1, xs[k + 1]);
        i++
      )
        visit(j * NX + i);
  }
}
const ringsOf = (e) =>
  e.type === "relation"
    ? (e.members ?? []).filter((m) => m.geometry).map((m) => points(m.geometry))
    : [points(e.geometry)];
/** Connected groups of cells that pass `test`. */
function groups(test) {
  const label = new Int32Array(N).fill(-1),
    list = [];
  for (let s = 0; s < N; s++) {
    if (label[s] >= 0 || !test(s)) continue;
    const id = list.length,
      cells = [s];
    label[s] = id;
    for (let k = 0; k < cells.length; k++) {
      const at = cells[k],
        i = at % NX;
      for (const q of [
        i > 0 ? at - 1 : -1,
        i < NX - 1 ? at + 1 : -1,
        at - NX,
        at + NX,
      ])
        if (q >= 0 && q < N && label[q] < 0 && test(q)) {
          label[q] = id;
          cells.push(q);
        }
    }
    list.push(cells);
  }
  return { label, list };
}
/** Distance in metres from every cell to the nearest one that passes. */
function distances(test) {
  const d = new Float32Array(N).fill(1e6),
    D = CELL * Math.SQRT2;
  each((at) => test(at) && (d[at] = 0));
  const relax = (at, q, w) =>
    q >= 0 && q < N && d[q] + w < d[at] && (d[at] = d[q] + w);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const at = j * NX + i;
      if (i) relax(at, at - 1, CELL);
      relax(at, at - NX, CELL);
      if (i) relax(at, at - NX - 1, D);
      if (i < NX - 1) relax(at, at - NX + 1, D);
    }
  for (let j = NZ - 1; j >= 0; j--)
    for (let i = NX - 1; i >= 0; i--) {
      const at = j * NX + i;
      if (i < NX - 1) relax(at, at + 1, CELL);
      relax(at, at + NX, CELL);
      if (i < NX - 1) relax(at, at + NX + 1, D);
      if (i) relax(at, at + NX - 1, D);
    }
  return d;
}
/** Separable filter along rows then columns. */
function filter(data, radius, fold) {
  let a = data;
  for (const [stride, count, other, jump] of [
    [1, NX, NZ, NX],
    [NX, NZ, NX, 1],
  ]) {
    const b = new Float32Array(N),
      line = new Float32Array(count);
    for (let o = 0; o < other; o++) {
      for (let k = 0; k < count; k++) line[k] = a[o * jump + k * stride];
      for (let k = 0; k < count; k++)
        b[o * jump + k * stride] = fold(
          line,
          Math.max(0, k - radius),
          Math.min(count - 1, k + radius),
        );
    }
    a = b;
  }
  return a;
}
const least = (l, a, b) => {
  let v = Infinity;
  for (let k = a; k <= b; k++) v = Math.min(v, l[k]);
  return v;
};
const most = (l, a, b) => {
  let v = -Infinity;
  for (let k = a; k <= b; k++) v = Math.max(v, l[k]);
  return v;
};
const mean = (l, a, b) => {
  let v = 0;
  for (let k = a; k <= b; k++) v += l[k];
  return v / (b - a + 1);
};

// The waterfront places bring their own ground (src/world/sites.ts).
const SPREAD = 56; // m over which the beach runs out into the shore beside it
const gatewayGap = (x, z) => {
  const u = toSiteX(GATEWAY, x, z),
    v = toSiteZ(GATEWAY, x, z);
  return Math.min(...GATEWAY_LAND.map((r) => gapTo(r, u, v)));
};
const beachAxes = (x, z) => [
  toSiteX(CHOWPATTY, x, z),
  toSiteZ(CHOWPATTY, x, z),
];
/** The quay and the streets behind it are laid by hand. */
const nearGateway = (x, z) => x > 284 && x < 430 && z > 345 && z < 620;
/** Metres to the nearest hand-built paving, all of it at street level. */
const pavedGap = (x, z) =>
  Math.min(
    gatewayGap(x, z),
    gapTo([-13, 1, CHOWPATTY_LAND[2], CHOWPATTY_LAND[3]], ...beachAxes(x, z)),
  );

// --- Coastline ------------------------------------------------------------
const land = new Uint8Array(N);
{
  const wall = new Uint8Array(N),
    coast = read("coast").map((e) => points(e.geometry));
  for (const p of coast) drawLine(p, CELL * 0.75, (at) => (wall[at] = 1));
  const { label, list } = groups((at) => !wall[at]);
  // OpenStreetMap draws coastlines with the land on the left.
  const votes = list.map(() => 0);
  const vote = (x, z, v) => {
    const i = Math.round(iOf(x)),
      j = Math.round(jOf(z));
    if (i < 0 || j < 0 || i >= NX || j >= NZ) return;
    const id = label[j * NX + i];
    if (id >= 0) votes[id] += v;
  };
  for (const p of coast)
    for (let k = 1; k < p.length; k++) {
      const dx = p[k][0] - p[k - 1][0],
        dz = p[k][1] - p[k - 1][1],
        l = Math.hypot(dx, dz);
      if (!l) continue;
      const x = (p[k][0] + p[k - 1][0]) / 2,
        z = (p[k][1] + p[k - 1][1]) / 2,
        u = (14 / l) * dz,
        v = (-14 / l) * dx;
      vote(x + u, z + v, l);
      vote(x - u, z - v, -l);
    }
  each((at) => (land[at] = label[at] >= 0 && votes[label[at]] > 0 ? 1 : 0));
  for (let k = 0; k < 3; k++)
    each((at, i, j) => {
      if (!wall[at] || !i || !j || i === NX - 1 || j === NZ - 1) return;
      const n = land[at - 1] + land[at + 1] + land[at - NX] + land[at + NX];
      land[at] = n >= 2 ? 1 : 0;
    });
}
each((at, i, j) => {
  const x = xOf(i),
    z = zOf(j);
  // Beside the Fort the shore is its seawall, dead straight. Nariman Point
  // juts out to the south of it, and the bay begins a little to the north.
  if (z > FORT.z0 - 80 && z < 360)
    if (x > FORT.x0) land[at] ||= x < 300 ? 1 : 0;
    else if (z > FORT.z0 - 12 && z < FORT.z1 + 2) land[at] = 0;
    // Room for Madame Cama Road where it turns along the point.
    else if (z > 0 && z < 260 && x > -86) land[at] = 1;
  // Open harbour before the Gateway and its jetty.
  if (x > 330 && x < 660 && z > 336 && z < 660) {
    const quay = gatewayGap(x, z) < 5 || (z < 344 && x < 424);
    if (quay || x > 376 || (z > 496 && z < 566)) land[at] = quay ? 1 : 0;
  }
  // Sand and firm ground behind it, along the whole of Chowpatty.
  const [u, v] = beachAxes(x, z);
  if (v > CHOWPATTY_LAND[2] && v < CHOWPATTY_LAND[3] && u > -220 && u < 60)
    land[at] = u > -60 ? 1 : 0;
  const edge = Math.min(
    x - BOUNDS.x0,
    BOUNDS.x1 - x,
    z - BOUNDS.z0,
    BOUNDS.z1 - z,
  );
  if (edge < 120) land[at] = 0;
});
for (const test of [(at) => land[at], (at) => !land[at]])
  for (const cells of groups(test).list)
    if (cells.length < 60) for (const at of cells) land[at] ^= 1;
timer("coast");

// The Fort stands where the line into Churchgate and the streets beside it run.
// It takes their place from G Road down to Madame Cama Road, which slants away
// to the south-east, and its own streets carry on from there.
const FORT_ROADS = { north: -272, east: FORT.x1 + 20, slant: [232, 0.56] };
const overFort = (x, z) =>
  x > -70 &&
  x < FORT_ROADS.east &&
  z > FORT_ROADS.north &&
  z < FORT_ROADS.slant[0] + x * FORT_ROADS.slant[1] - 14;

// --- What covers the ground -----------------------------------------------
const cover = new Uint8Array(N).fill(COVER.urban);
{
  const kind = (t) =>
    t.natural === "water"
      ? COVER.lake
      : t.natural === "wetland"
        ? COVER.mangrove
        : t.natural === "beach"
          ? COVER.beach
          : t.natural === "wood" ||
              t.landuse === "forest" ||
              t.boundary ||
              t.leisure === "nature_reserve"
            ? COVER.forest
            : COVER.park;
  const layers = read("green").map((e) => [kind(e.tags), e]);
  for (const k of [
    COVER.forest,
    COVER.park,
    COVER.mangrove,
    COVER.beach,
    COVER.lake,
  ])
    for (const [c, e] of layers)
      if (c === k) fill(ringsOf(e), (at) => (cover[at] = k));
  for (const e of read("rail")) {
    const p = points(e.geometry);
    if (e.tags.aeroway) drawLine(p, 26, (at) => (cover[at] = COVER.runway));
    else if (e.tags.railway === "rail" && !e.tags.tunnel)
      drawLine(
        p,
        CELL * 0.8,
        (at) =>
          cover[at] === COVER.urban &&
          !overFort(xOf(at % NX), zOf(Math.floor(at / NX))) &&
          (cover[at] = COVER.rail),
      );
  }
}
timer("cover");

// --- Elevation ------------------------------------------------------------
const height = new Float32Array(N);
let summit = 0;
{
  const Z = 13,
    n = 2 ** Z,
    tiles = new Map();
  for (const file of fs.readdirSync(path.join(source, "dem"))) {
    const [, x, y] = file.match(/_(\d+)_(\d+)/);
    const image = await loadImage(path.join(source, "dem", file)),
      c = createCanvas(256, 256).getContext("2d");
    c.drawImage(image, 0, 0);
    const { data } = c.getImageData(0, 0, 256, 256),
      metres = new Float32Array(65536);
    for (let k = 0; k < 65536; k++)
      metres[k] =
        data[k * 4] * 256 + data[k * 4 + 1] + data[k * 4 + 2] / 256 - 32768;
    tiles.set(x + "_" + y, metres);
  }
  const pixel = (x, y) =>
    tiles.get((x >> 8) + "_" + (y >> 8))?.[(y & 255) * 256 + (x & 255)] ?? 0;
  const raw = new Float32Array(N);
  each((at, i, j) => {
    const { lat, lon } = toGeo(xOf(i), zOf(j)),
      r = (lat * Math.PI) / 180;
    const u = ((lon + 180) / 360) * n * 256 - 0.5,
      v = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n * 256 - 0.5,
      a = Math.floor(u),
      b = Math.floor(v),
      s = u - a,
      t = v - b;
    raw[at] =
      (pixel(a, b) * (1 - s) + pixel(a + 1, b) * s) * (1 - t) +
      (pixel(a, b + 1) * (1 - s) + pixel(a + 1, b + 1) * s) * t;
  });
  for (const v of raw) summit = Math.max(summit, v);
  // The radar saw rooftops. Take the lowest ground within a block or so of
  // the built-up flats, and keep the hills as surveyed.
  let bare = filter(filter(raw, 5, least), 5, most);
  for (let k = 0; k < 3; k++) bare = filter(bare, 4, mean);
  const hills = filter(filter(raw, 1, mean), 1, mean);
  each((at) => {
    const metres = bare[at] + (hills[at] - bare[at]) * step(bare[at], 40, 90);
    height[at] = 0.5 + Math.max(0, metres - 5) * RELIEF;
  });
}
timer(`elevation, summit ${summit.toFixed(0)} m`);

// Hills nobody tagged are scrub, except the built-up ones in the island city.
each((at, i, j) => {
  if (cover[at] === COVER.urban && height[at] > 24 && zOf(j) < -2600)
    cover[at] = COVER.forest;
  if (!land[at]) cover[at] = COVER.sea;
  const x = xOf(i),
    z = zOf(j),
    [u, v] = beachAxes(x, z);
  if (!land[at] || u > 64 || u < -220) return;
  // Sand, paving, then a strip of garden up to the road.
  if (v > CHOWPATTY_LAND[2] - 20 && v < CHOWPATTY_LAND[3] + 44)
    cover[at] = u < -22 ? COVER.beach : u < 1 ? COVER.urban : COVER.park;
});
// Ponds too small to read are left out; tidal ones open to the creeks.
const water = []; // { cells, level }
for (const cells of groups((at) => cover[at] === COVER.lake).list) {
  let shore = Infinity;
  for (const at of cells)
    for (const q of [at - 1, at + 1, at - NX, at + NX])
      if (cover[q] !== COVER.lake && land[q])
        shore = Math.min(shore, height[q]);
  if (cells.length < 40) for (const at of cells) cover[at] = COVER.park;
  else if (!(shore > 1.4 && shore < Infinity))
    for (const at of cells) {
      land[at] = 0;
      cover[at] = COVER.sea;
    }
  else water.push({ cells, level: shore - 0.4 });
}
const toLand = distances((at) => land[at]),
  toSea = distances((at) => !land[at]);
const fortGap = (x, z) =>
  Math.hypot(
    Math.max(FORT.x0 - x, 0, x - FORT.x1),
    Math.max(FORT.z0 - z, 0, z - FORT.z1),
  );
const natural = (at, i, j) => {
  if (!land[at]) return -1.9 - Math.min(9, toLand[at] * 0.09);
  let y = Math.min(height[at], 0.35 + toSea[at] * 0.4);
  if (cover[at] === COVER.mangrove) y = Math.min(y, 0.1);
  if (cover[at] === COVER.beach) y = Math.min(y, -1.2 + toSea[at] * 0.06);
  const x = xOf(i),
    z = zOf(j),
    flat = Math.min(
      step(fortGap(x, z), 30, 320),
      step(pavedGap(x, z), 16, 120),
    );
  return -ROAD_LIFT + (y + ROAD_LIFT) * flat;
};
each((at, i, j) => {
  height[at] = natural(at, i, j);
  // Carry the sand at Chowpatty on past its ends, into the shore beside it.
  const [u, v] = beachAxes(xOf(i), zOf(j)),
    [x0, , z0, z1] = CHOWPATTY_LAND,
    past = Math.max(z0 - v, v - z1);
  if (u < x0 || u > -18 || past <= 0 || past > SPREAD) return;
  height[at] +=
    (sandY(u, clamp(v, z0, z1)) - height[at]) * (1 - step(past, 10, SPREAD));
  if (land[at]) cover[at] = COVER.beach;
});
for (const { cells, level } of water)
  for (const at of cells) height[at] = level - 2.2;
timer(`shore, ${water.length} lakes`);

// --- Streets --------------------------------------------------------------
const names = [],
  nodes = [], // [x, y, z]
  roads = []; // { a, b, c: class, n: name, p: [[x, y, z]...] }
const bilinear = (data, x, z) => {
  const u = clamp(iOf(x), 0, NX - 1.001),
    v = clamp(jOf(z), 0, NZ - 1.001),
    i = Math.floor(u),
    j = Math.floor(v),
    s = u - i,
    t = v - j,
    at = j * NX + i;
  return (
    (data[at] * (1 - s) + data[at + 1] * s) * (1 - t) +
    (data[at + NX] * (1 - s) + data[at + NX + 1] * s) * t
  );
};
// The junction nearest a point, cutting the street there in two if need be.
const meet = (x, z, among) => {
  let best = null,
    nearest = Infinity;
  for (const r of among)
    r.p.forEach((q, k) => {
      const d = Math.hypot(q[0] - x, q[2] - z);
      // Join a junction rather than make another one beside it.
      const end = k === 0 || k === r.p.length - 1;
      if (d - (end ? 18 : 0) < nearest)
        [nearest, best] = [d - (end ? 18 : 0), [r, k]];
    });
  const [r, k] = best;
  let joint = k === 0 ? r.a : k === r.p.length - 1 ? r.b : -1;
  if (joint < 0) {
    joint = nodes.push(r.p[k].slice()) - 1;
    const rest = { ...r, a: joint, p: r.p.slice(k).map((q) => q.slice()) };
    roads.push(rest);
    if (among !== roads) among.push(rest);
    r.b = joint;
    r.p = r.p.slice(0, k + 1);
    r.level = undefined; // that of the far end
  }
  return { r, joint };
};
{
  const CLASS = {
    tertiary: 1,
    secondary: 1,
    primary: 2,
    trunk: 3,
    motorway: 3,
  };
  const tidyName = (t) => {
    let n = t["name:en"] ?? t.name ?? "";
    if (/sea link/i.test(n)) return "Bandra–Worli Sea Link";
    n = n.replace(/\s*\(.*\)/, "").replace(/[,\s]+$/, "");
    return /^[\x20-\x7e–]+$/.test(n) ? n : "";
  };
  const grid = new Uint8Array(N),
    rank = new Uint8Array(N),
    called = new Int16Array(N).fill(-1);
  const draw = (p, c, name) => {
    let id = -1;
    if (name) {
      id = names.indexOf(name);
      if (id < 0) id = names.push(name) - 1;
    }
    drawLine(p, 15, (at) => {
      const x = xOf(at % NX),
        z = zOf(Math.floor(at / NX));
      if (!isOpen(x, z)) return;
      grid[at] = 1;
      if (c >= rank[at]) {
        rank[at] = c;
        if (id >= 0) called[at] = id;
      }
    });
  };
  // The old city round the Fort has too few larger streets to read as one, so
  // all of its lesser ones are drawn.
  const inOldCity = ({ lat, lon }) =>
      lat > 18.895 && lat < 18.958 && lon > 72.805 && lon < 72.86,
    lesser = read("tertiary"),
    old = lesser.filter((e) => e.geometry.some(inOldCity)),
    roadway = (e) => !e.tags.tunnel && !e.tags.area;
  for (const { p, name } of sideStreets(
    lesser
      .filter((e) => roadway(e) && !old.includes(e) && !e.tags.access)
      .map((e) => ({ p: points(e.geometry), name: tidyName(e.tags) })),
    [
      ...[...old, ...read("roads")]
        .filter(roadway)
        .map((e) => points(e.geometry)),
      ...ACCESS.map((r) => r.p),
    ],
    (x, z, dx, dz) =>
      Math.abs(
        bilinear(height, x + 12 * dx, z + 12 * dz) -
          bilinear(height, x - 12 * dx, z - 12 * dz),
      ) / 24,
  ))
    draw(p, 1, name);
  for (const e of [...old, ...read("roads")]) {
    if (!roadway(e)) continue;
    // Its southern end is a ramp beside Marine Drive.
    const ramp = /coastal road/i.test(e.tags["name:en"] ?? e.tags.name ?? "");
    const c = CLASS[e.tags.highway],
      p = points(e.geometry);
    let run = [];
    const flush = () => {
      if (run.length > 1) draw(run, c, tidyName(e.tags));
      run = [];
    };
    // Cut the streets the Fort grid replaces, in short steps.
    for (let k = 1; k < p.length; k++) {
      const [ax, az] = p[k - 1],
        [bx, bz] = p[k],
        n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      for (let s = k > 1 ? 1 : 0; s <= n; s++) {
        const x = ax + ((bx - ax) * s) / n,
          z = az + ((bz - az) * s) / n;
        if (
          isOpen(x, z) &&
          !overFort(x, z) &&
          !(ramp && z > -760 && z < 0) &&
          !(e.tags.highway === "tertiary" && nearGateway(x, z)) &&
          // Marine Drive south of G Road is the Fort's own.
          !(x < 14 && z > -286 && z < 214)
        )
          run.push([x, z]);
        else flush();
      }
    }
    flush();
  }
  // Apollo Bunder, from Colaba Causeway to the Gateway and along the sea wall.
  draw(
    [
      [300, 357],
      [312, 378],
      [314, 480],
      [308, 560],
      [284, 596],
      [194, 590],
    ],
    1,
    "Apollo Bunder",
  );
  for (const cells of groups((at) => !grid[at]).list)
    if (cells.length < 45) for (const at of cells) grid[at] = 1;
  thin(grid, NX, NZ);
  const graph = tidy(trace(grid, NX), { stub: 13, merge: 5 });
  const world = ([i, j]) => [xOf(i), zOf(j)];

  let id = 0;
  const ids = new Map();
  const node = (k, p) => {
    if (!ids.has(k)) {
      ids.set(k, id++);
      nodes.push([p[0], 0, p[1]]);
    }
    return ids.get(k);
  };
  for (const e of graph.edges) {
    const ranks = [0, 0, 0, 0],
      tally = new Map();
    for (const [i, j] of e.p)
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const at = (Math.round(j) + dj) * NX + Math.round(i) + di;
          ranks[rank[at]]++;
          if (called[at] >= 0)
            tally.set(called[at], (tally.get(called[at]) ?? 0) + 1);
        }
    const c =
      ranks[3] > ranks[2] + ranks[1]
        ? 3
        : ranks[2] + ranks[3] > ranks[1]
          ? 2
          : 1;
    const name = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    const p = smooth(e.p.map(world), 14);
    roads.push({
      a: node(e.a, p[0]),
      b: node(e.b, p[p.length - 1]),
      c: c - 1,
      n: name,
      p: p.map(([x, z]) => [x, 0, z]),
    });
  }
  // The cable-stayed spans of the sea link are a street of their own, straight
  // and with the rise of the hand-built deck (src/districts/sealink.ts).
  {
    const link = roads
        .filter((q) => names[q.n] === "Bandra–Worli Sea Link")
        .sort((p, q) => q.p.length - p.p.length)[0],
      along = ([x, , z]) => toSiteX(SEA_LINK, x, z),
      on = (x) => [
        toMapX(SEA_LINK, x, 0),
        deckHeight(x),
        toMapZ(SEA_LINK, x, 0),
      ];
    const off = Math.max(
      ...link.p
        .filter((q) => along(q) < DECK.x1 && along(q) > DECK.x0)
        .map((q) => Math.abs(toSiteZ(SEA_LINK, q[0], q[2]))),
    );
    if (off > 4 || along(link.p[0]) < along(link.p.at(-1)))
      throw Error(`The sea link is ${off.toFixed(1)} m off its deck`);
    const n = Math.round((DECK.x1 - DECK.x0) / 7.5),
      spans = Array.from({ length: n + 1 }, (_, k) =>
        on(DECK.x1 + ((DECK.x0 - DECK.x1) * k) / n),
      ),
      from = nodes.push(spans[0].slice()) - 1,
      to = nodes.push(spans[n].slice()) - 1;
    roads.push(
      { ...link, a: from, b: to, half: DECK_HALF, span: true, p: spans },
      {
        ...link,
        a: to,
        p: [spans[n].slice(), ...link.p.filter((q) => along(q) < DECK.x0 - 6)],
      },
    );
    // Only the near end bends back over the deck's line.
    const start = link.p.findIndex((q) => along(q) < DECK.x1 + 6);
    link.b = from;
    link.p = [...link.p.slice(0, start), spans[0].slice()];
  }
  // Carry the streets that stop short of another one through to it.
  {
    const count = nodes.map(() => 0);
    for (const r of roads) (count[r.a]++, count[r.b]++);
    const firm = (x, z) => {
      const at = Math.round(jOf(z)) * NX + Math.round(iOf(x));
      return (
        isOpen(x, z) &&
        land[at] &&
        cover[at] !== COVER.lake &&
        cover[at] !== COVER.runway &&
        !overFort(x, z) &&
        !excludesRoad(x, z, 12) &&
        !inDistrict(x, z, 14)
      );
    };
    let joined = 0;
    for (const r of roads.slice()) {
      if (r.c || r.span) continue;
      for (const first of [true, false]) {
        const node = first ? r.a : r.b;
        if (count[node] !== 1) continue;
        // `meet` may have cut the street meanwhile: look it up again.
        const own = roads.find((q) => q.a === node || q.b === node),
          line = own.a === node ? own.p.slice().reverse() : own.p,
          [x, , z] = line.at(-1),
          [bx, , bz] = line.at(-Math.min(3, line.length)),
          l = Math.hypot(x - bx, z - bz) || 1;
        let best = null,
          least = REACH;
        for (const q of roads) {
          if (q === own || q.span) continue;
          for (const [qx, , qz] of q.p) {
            const d = Math.hypot(qx - x, qz - z),
              dot = ((qx - x) * (x - bx) + (qz - z) * (z - bz)) / (d * l || 1);
            if (d > REACH || dot < 0.35) continue;
            const cost = d * (1.6 - 0.6 * dot);
            if (cost < least) [least, best] = [cost, [qx, qz]];
          }
        }
        if (!best) continue;
        const [qx, qz] = best,
          n = Math.ceil(Math.hypot(qx - x, qz - z) / 6);
        if (
          !Array.from({ length: n + 1 }, (_, k) =>
            firm(x + ((qx - x) * k) / n, z + ((qz - z) * k) / n),
          ).every(Boolean)
        )
          continue;
        const { joint } = meet(qx, qz, roads);
        count[joint] = (count[joint] ?? 0) + 2;
        if (joint === own.a || joint === own.b) continue;
        const [tx, , tz] = nodes[joint],
          p = smooth(
            smooth(
              [line.at(-Math.min(3, line.length)), [x, 0, z], [tx, 0, tz]].map(
                ([u, , v]) => [u, v],
              ),
              4,
              0,
            ),
            7,
            8,
          );
        // The end of the street becomes the bend into the last stretch.
        const kept = line.slice(0, line.length - Math.min(3, line.length) + 1);
        own.p = [...kept, ...p.slice(1).map(([u, v]) => [u, 0, v])];
        if (own.a === node) own.a = own.b;
        own.b = joint;
        count[node] = 0;
        joined++;
      }
    }
    console.log(`${joined} loose ends joined up`);
  }
  for (const { name, c, p, through, level, deck, half, turnaround } of ACCESS) {
    const end = p.at(-1),
      a = meet(...p[0], roads).joint,
      b = through
        ? meet(...end, roads).joint
        : nodes.push([end[0], 0, end[1]]) - 1,
      flat = (n) => [nodes[n][0], nodes[n][2]],
      // Close points first, so that only the corners are rounded.
      line = smooth(smooth([flat(a), ...p.slice(1, -1), flat(b)], 6, 0), 10);
    if (!names.includes(name)) names.push(name);
    roads.push({
      a,
      b,
      c,
      n: names.indexOf(name),
      level,
      deck,
      half,
      turnaround,
      p: line.map(([x, z]) => [x, 0, z]),
    });
    console.log(`${name}, ${length(line) | 0} m`);
  }
  // Carry the Fort's streets on into the ones outside: each leaves straight
  // and bends to meet its street at the point named here.
  const MEET = [
    [-14, -288], // Marine Drive
    [75, -300], // Maharshi Karve Road
    [150, -292], // Anandilal Podar Marg
    [0, 238],
    [72, 280],
    [150, 312], // Madame Cama Road, all three
    ...STREETS.map((z) => [FORT.x1 + 56, z]), // Karmaveer Bhaurao Patil Marg
  ];
  const ends = EXITS.map(([, x1, z0, z1]) =>
    x1 === FORT.x1
      ? { x: x1, z: (z0 + z1) / 2, u: 1, v: 0 }
      : z0 === FORT.z0
        ? { x: x1 - HALF - WALK, z: z0, u: 0, v: -1 }
        : { x: x1 - HALF - WALK, z: z1, u: 0, v: 1 },
  );
  const open = roads.slice();
  ends.forEach((from, n) => {
    const [mx, mz] = MEET[n];
    const { r, joint } = meet(mx, mz, open);
    const to = nodes[joint],
      a = nodes.push([from.x, 0, from.z]) - 1,
      far = Math.hypot(to[0] - from.x, to[2] - from.z),
      // The bend's control point, straight out from the gap.
      out = 0.6 * ((to[0] - from.x) * from.u + (to[2] - from.z) * from.v),
      cx = from.x + from.u * out,
      cz = from.z + from.v * out,
      steps = Math.max(2, Math.round(far / 6));
    console.log(
      `exit ${from.x},${from.z} joins ${names[r.n] ?? "a street"} at ${to[0] | 0},${to[2] | 0}, ${far | 0} m`,
    );
    roads.push({
      a,
      b: joint,
      // The Fort's carriageways are wide, even in its side streets.
      c: from.u ? 0 : 1,
      half: HALF,
      n: r.n,
      p: Array.from({ length: steps + 1 }, (_, s) => {
        const t = s / steps,
          w = 1 - t;
        return [
          w * w * from.x + 2 * w * t * cx + t * t * to[0],
          0,
          w * w * from.z + 2 * w * t * cz + t * t * to[2],
        ];
      }),
    });
  });
}
// Only streets that can be reached from Fort.
{
  const at = nodes.map(() => []);
  for (const r of roads) (at[r.a].push(r), at[r.b].push(r));
  const seen = new Set([roads.at(-1).a]);
  for (const n of seen) for (const r of at[n]) (seen.add(r.a), seen.add(r.b));
  const lost = roads.filter((r) => !seen.has(r.a));
  console.log(`dropped ${lost.length} unreachable streets`);
  for (const r of lost) roads.splice(roads.indexOf(r), 1);
}
// The flyovers, kept apart from the streets until the ground is graded.
const nameIndex = (name) =>
  names.includes(name) ? names.indexOf(name) : names.push(name) - 1;
const flyovers = FLYOVERS.map((plan) => {
  const deck = layFlyover(plan, roads, nodes, meet);
  deck.n = nameIndex(deck.name);
  for (const r of deck.below) r.n = nameIndex(r.under);
  return deck;
});
// Cutting a street where it was already cut leaves a piece of no length.
for (const r of roads.slice())
  if (length(r.p.map((q) => [q[0], q[2]])) < 0.5) {
    if (r.a !== r.b) throw Error(`${names[r.n]} has a piece of no length`);
    roads.splice(roads.indexOf(r), 1);
  }
// What is left on the ground of the names of the others goes by the street
// that it belongs to.
const flying = (r) => / flyover\b/i.test(names[r.n] ?? "");
for (let pass = 0; pass < 3; pass++)
  for (const r of roads)
    if (flying(r)) {
      const next = roads
        .filter(
          (q) => !flying(q) && [q.a, q.b].some((k) => k === r.a || k === r.b),
        )
        .sort((p, q) => q.c - p.c || q.p.length - p.p.length)[0];
      if (next) r.n = next.n;
    }
const isLand = (x, z) =>
  land[Math.round(jOf(z)) * NX + Math.round(iOf(x))] === 1;
// Street levels: follow the ground, cross water on a deck, and ease the grade.
{
  // One entry per point; junctions are shared between their streets.
  const list = nodes.map(() => null);
  const links = [];
  const add = (q, span, deck) => {
    if (span) return { y: q[1], ground: q[1], fixed: true, floor: q[1] };
    const dry = isLand(q[0], q[2]) && bilinear(height, q[0], q[2]) > -0.6;
    const ground = dry
      ? bilinear(height, q[0], q[2]) + ROAD_LIFT
      : (deck ?? 6.5);
    const fort = fortGap(q[0], q[2]) < 3;
    return {
      y: fort ? 0 : ground,
      ground,
      fixed: fort,
      floor: dry ? -1 : (deck ?? 4.5),
    };
  };
  for (const r of roads)
    if (r.span) {
      list[r.a] = add(nodes[r.a], true);
      list[r.b] = add(nodes[r.b], true);
    } else if (r.level)
      list[r.b] = { y: r.level, ground: r.level, fixed: true, floor: -1 };
  for (const r of roads) {
    r.i = r.p.map((q, k) => {
      const end = k === 0 ? r.a : k === r.p.length - 1 ? r.b : -1;
      if (end < 0) return list.push(add(q, r.span, r.deck)) - 1;
      list[end] ??= add(nodes[end]);
      return end;
    });
    for (let k = 1; k < r.p.length; k++) {
      const l = Math.hypot(
        r.p[k][0] - r.p[k - 1][0],
        r.p[k][2] - r.p[k - 1][2],
      );
      links.push([r.i[k - 1], r.i[k], Math.max(1, l)]);
    }
  }
  const sum = new Float32Array(list.length),
    count = new Float32Array(list.length);
  for (let pass = 0; pass < 400; pass++) {
    sum.fill(0);
    count.fill(0);
    for (const [a, b] of links) {
      sum[a] += list[b].y;
      sum[b] += list[a].y;
      count[a]++;
      count[b]++;
    }
    list.forEach((n, k) => {
      if (!n || n.fixed || !count[k]) return;
      const own = pass < 250 ? 0.12 : 0;
      n.y = Math.max(
        n.floor,
        (1 - own) * (0.4 * n.y + (0.6 * sum[k]) / count[k]) + own * n.ground,
      );
      if (pass >= 250) n.y = clamp(n.y, n.ground - 6, n.ground + 6);
    });
    // Nothing steeper than 9%.
    for (const [a, b, l] of links) {
      const A = list[a],
        B = list[b],
        over = Math.abs(A.y - B.y) - 0.09 * l;
      if (over <= 0) continue;
      const s = Math.sign(A.y - B.y) * over;
      if (A.fixed && B.fixed) continue;
      if (A.fixed) B.y += s;
      else if (B.fixed) A.y -= s;
      else ((A.y -= s / 2), (B.y += s / 2));
    }
  }
  for (const r of roads) {
    if (r.turnaround) {
      // Ease the last bend into the flat junction. The height solver's limit
      // on cut and fill can otherwise leave a steep pitch just before the top.
      let distance = 0;
      for (let i = r.p.length - 2; i > 0; i--) {
        const a = r.p[i],
          next = r.p[i + 1];
        distance += Math.hypot(a[0] - next[0], a[2] - next[2]);
        const rise = distance < 20 ? distance ** 2 / 40 : distance - 10;
        const point = list[r.i[i]];
        point.y = Math.max(point.y, r.level - 0.09 * rise);
      }
    }
    r.i.forEach((k, s) => (r.p[s][1] = list[k].y));
    delete r.i;
  }
  nodes.forEach((n, k) => list[k] && (n[1] = list[k].y));
  for (const deck of flyovers) {
    // The level of the highest street that a car down there could be on.
    const room = deckLevels(deck, (x, z) => {
      let top = -Infinity,
        near = Infinity,
        own = 0;
      for (const r of roads)
        for (let k = 1; k < r.p.length; k++) {
          const [ax, ay, az] = r.p[k - 1],
            [bx, by, bz] = r.p[k],
            dx = bx - ax,
            dz = bz - az,
            t = clamp(
              ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1),
              0,
              1,
            ),
            d = Math.hypot(x - ax - dx * t, z - az - dz * t),
            y = ay + (by - ay) * t;
          if (deck.below.includes(r) && d < near) [near, own] = [d, y];
          if (d < (r.half ?? ROAD_HALF[r.c]) && !deck.below.includes(r))
            top = Math.max(top, y);
        }
      return top > own + 0.5 ? top : own;
    });
    const l = length(deck.p.map(([x, , z]) => [x, z]));
    console.log(
      `${deck.name}, ${l | 0} m, ${room.toFixed(1)} m over ${names[deck.below[0].n]}, ${deck.tight} side streets at the ramps, ${deck.lead.map(Math.round)} m before them`,
    );
  }
  let steep = 0;
  for (const [a, b, l] of links)
    steep = Math.max(steep, Math.abs(list[a].y - list[b].y) / l);
  console.log(
    `${roads.length} streets, ${(roads.reduce((a, r) => a + length(r.p.map((q) => [q[0], q[2]])), 0) / 1000).toFixed(0)} km, steepest ${(steep * 100).toFixed(1)}%`,
  );
}
// Leave the Mithi and the approach roads at their surveyed levels.
each((at, i, j) => {
  const d = airportDistance(xOf(i), zOf(j));
  if (d <= -16 || cover[at] === COVER.lake) return;
  height[at] += (airportLevel - height[at]) * step(d, -16, 10);
  if (d >= 0) cover[at] = COVER.park;
});
const departures = airportRoads(roads, nodes, nameIndex);
// Close the loop on the same node as the climb. Hold the entire circle
// level and grade the terrain under it along with the other streets.
for (const { b, c, n, half, turnaround: radius } of roads) {
  if (!radius) continue;
  const [x, y, z] = nodes[b];
  const p = Array.from({ length: 41 }, (_, i) => {
    const a = (i * Math.PI) / 20;
    return [x + radius * Math.sin(a), y, z + radius * (1 - Math.cos(a))];
  });
  roads.push({ a: b, b, c, n, half, p });
}
// Grade the ground under and beside every street.
const curb = new Float32Array(N).fill(1e6); // metres beyond the carriageway
{
  const level = new Float32Array(N);
  for (const r of roads) {
    const half = r.half ?? ROAD_HALF[r.c],
      reach = half + FOOTPATH + 50;
    for (let k = 1; k < r.p.length; k++) {
      const [ax, ay, az] = r.p[k - 1],
        [bx, by, bz] = r.p[k],
        dx = bx - ax,
        dz = bz - az,
        l2 = dx * dx + dz * dz || 1;
      const i0 = Math.max(0, Math.ceil(iOf(Math.min(ax, bx) - reach))),
        i1 = Math.min(NX - 1, iOf(Math.max(ax, bx) + reach)),
        j0 = Math.max(0, Math.ceil(jOf(Math.min(az, bz) - reach))),
        j1 = Math.min(NZ - 1, jOf(Math.max(az, bz) + reach));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = xOf(i),
            z = zOf(j),
            t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1),
            d = Math.hypot(x - ax - t * dx, z - az - t * dz) - half,
            at = j * NX + i;
          if (d < curb[at]) {
            curb[at] = d;
            level[at] = ay + (by - ay) * t;
          }
        }
    }
  }
  each((at, i, j) => {
    const x = xOf(i),
      z = zOf(j);
    if (!land[at] || fortGap(x, z) === 0) return;
    // Do not carry the grade of the perimeter road onto a runway.
    const spread = step(airportDistance(x, z), -4, 8);
    const w =
      1 -
      step(curb[at], FOOTPATH + 11 - 9 * spread, FOOTPATH + 48 - 38 * spread);
    if (w > 0) {
      const y = level[at] - ROAD_LIFT;
      // Water beside a causeway keeps its bed.
      if (cover[at] === COVER.lake && curb[at] > FOOTPATH + 11) return;
      height[at] += (Math.max(y, -0.4) - height[at]) * w;
      if (cover[at] === COVER.lake) cover[at] = COVER.park;
    }
  });
  // Nothing shows beneath the hand-built ground.
  each((at, i, j) => {
    const x = xOf(i),
      z = zOf(j);
    if (x > FORT.x0 - 8 && x < FORT.x1 && z > FORT.z0 && z < FORT.z1)
      height[at] = -2.5;
    const place = siteAt(x, z);
    if (!place) return;
    const [u, v] = beachAxes(x, z);
    if (place === "gateway") {
      if (land[at]) height[at] = toSea[at] < 18 ? -2.5 : -0.4;
    } else height[at] = u > -22 ? -0.4 : sandY(u, v) - 0.35;
  });
}
timer("streets");

roads.push(...flyovers, departures);

// --- Buildings ------------------------------------------------------------
// Measure setbacks against the same rounded streets as the game.
const deci = (v) => Math.round(v * 10) / 10,
  centi = (v) => Math.round(v * 100) / 100;
const usedNames = [...new Set(roads.map((r) => r.n).filter((n) => n >= 0))];
const network = {
  names: usedNames.map((n) => names[n]),
  nodes: nodes.map(([x, y, z]) => [deci(x), centi(y), deci(z)]),
  roads: roads.map((r) => ({
    a: r.a,
    b: r.b,
    c: r.c,
    n: usedNames.indexOf(r.n),
    ...(r.half && { half: r.half }),
    ...(r.span && { span: true }),
    ...(r.fly && { deck: true }),
    ...(r.core && { core: r.core }),
    p: r.p.flatMap(([x, y, z]) => [deci(x), centi(y), deci(z)]),
  })),
};
const streets = createStreets(network);

// [lat, lon, radius in km, { style: share }, low, high] in game metres.
const { heritage, flats, tower, shanty, shed, bungalow } = STYLE;
const DISTRICTS = [
  [18.915, 72.829, 2.1, { [heritage]: 6, [flats]: 2 }, 9, 21],
  [18.945, 72.841, 1.4, { [shed]: 4, [heritage]: 3 }, 8, 18],
  [18.957, 72.828, 1.5, { [heritage]: 9, [tower]: 0.5 }, 9, 22],
  [18.963, 72.807, 1.9, { [tower]: 5, [flats]: 3, [bungalow]: 2 }, 20, 88],
  [18.975, 72.838, 1.5, { [heritage]: 6, [flats]: 3, [tower]: 1 }, 9, 26],
  [19.0, 72.822, 2.4, { [tower]: 6, [flats]: 3, [shed]: 1 }, 24, 150],
  [18.995, 72.858, 1.6, { [shed]: 7, [shanty]: 2 }, 6, 13],
  [19.02, 72.843, 1.8, { [flats]: 7, [heritage]: 3, [tower]: 1 }, 10, 34],
  [19.042, 72.854, 0.95, { [shanty]: 14, [flats]: 1 }, 4, 9],
  [19.065, 72.866, 1.1, { [tower]: 9, [flats]: 1 }, 30, 74],
  [19.062, 72.828, 2.2, { [flats]: 6, [bungalow]: 3, [tower]: 0.6 }, 9, 30],
  [19.1, 72.828, 2.2, { [flats]: 7, [bungalow]: 3 }, 9, 27],
  [19.08, 72.885, 1.5, { [shanty]: 5, [flats]: 4, [shed]: 1 }, 5, 24],
  [19.06, 72.926, 1.5, { [shanty]: 10, [flats]: 1 }, 4, 9],
  [19.01, 72.895, 2.2, { [shed]: 8, [flats]: 1 }, 7, 18],
  [19.12, 72.872, 2, { [flats]: 5, [shed]: 3, [tower]: 1 }, 12, 42],
  [19.117, 72.912, 1.1, { [tower]: 8, [flats]: 1 }, 34, 84],
  [19.19, 72.817, 1.1, { [shanty]: 8, [flats]: 2 }, 4, 12],
  [19.18, 72.848, 4.4, { [flats]: 6, [tower]: 2.4, [bungalow]: 0.6 }, 14, 92],
  [19.2, 72.965, 4, { [flats]: 6, [tower]: 2.2, [shed]: 1 }, 12, 78],
  [19.23, 72.79, 4, { [bungalow]: 8, [flats]: 1 }, 4, 12],
].map(([lat, lon, r, mix, low, high]) => ({
  ...toWorld(lat, lon),
  r: (r * 1000) / 3,
  mix,
  low,
  high,
}));
const COMMON = {
  mix: { [flats]: 7, [heritage]: 1, [tower]: 0.8, [shanty]: 0.8 },
  low: 9,
  high: 34,
};
// Carry the shop rows through the exits into the streets outside.
const fortShops = { mix: { [heritage]: 4, [flats]: 1 }, low: 13, high: 31 };
function districtAt(x, z) {
  if (fortGap(x, z) < 110) return fortShops;
  let best = COMMON,
    nearest = 1;
  for (const d of DISTRICTS) {
    const q = Math.hypot(x - d.x, z - d.z) / d.r;
    if (q < nearest) [nearest, best] = [q, d];
  }
  return best;
}
// [width, depth] ranges per style, and the share of the district's range.
const PLOT = {
  [heritage]: [13, 24, 12, 18],
  [flats]: [14, 26, 12, 20],
  [tower]: [20, 34, 20, 30],
  [shanty]: [6, 12, 6, 10],
  [shed]: [22, 48, 18, 34],
  [bungalow]: [9, 15, 9, 14],
};
const buildings = [];
{
  const plots = new Map(),
    P = 64; // wider than the largest plot diagonal, including the alley
  // Project both footprints onto each wall normal. Keep an alley between
  // distinct buildings even when they face different streets.
  function apart(a, b) {
    const dx = a.x - b.x,
      dz = a.z - b.z;
    const c = Math.abs(a.cos * b.cos + a.sin * b.sin),
      s = Math.abs(a.cos * b.sin - a.sin * b.cos);
    const clear = (p, q) =>
      Math.abs(dx * p.cos - dz * p.sin) > (p.w + q.w * c + q.d * s) / 2 + 1.2 ||
      Math.abs(dx * p.sin + dz * p.cos) > (p.d + q.w * s + q.d * c) / 2 + 1.2;
    return clear(a, b) || clear(b, a);
  }
  // Nothing stands between Marine Drive and the sea.
  const drive = roads
    .filter((q) => names[q.n] === "Marine Drive")
    .flatMap((q) => q.p.slice(1).map((to, k) => [q.p[k], to]));
  const seafront = (x, z) =>
    z > -700 &&
    z < FORT.z0 - 20 &&
    drive.some(
      ([a, b]) =>
        (a[2] - z) * (b[2] - z) <= 0 &&
        x < a[0] + ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2] || 1),
    );
  const claim = (b) => {
    const k = Math.floor(b.x / P) + "_" + Math.floor(b.z / P);
    if (!plots.has(k)) plots.set(k, []);
    plots.get(k).push(b);
    buildings.push(b);
  };
  const pick = (mix) => {
    let t = rand() * Object.values(mix).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(mix))
      if ((t -= w) < 0) return Number(k);
    return flats;
  };
  function plan(x, z) {
    const d = districtAt(x, z),
      style = pick(d.mix),
      [w0, w1, d0, d1] = PLOT[style];
    const t = rand() ** 1.7;
    const h =
      style === shanty
        ? 2.8 + rand() * 5
        : style === bungalow
          ? 4 + rand() * 5
          : style === shed
            ? 6 + rand() * 7
            : style === tower
              ? Math.max(30, d.low + (d.high - d.low) * (0.3 + 0.7 * t))
              : d.low + (Math.min(d.high, 34) - d.low) * t;
    return { style, w: w0 + rand() * (w1 - w0), d: d0 + rand() * (d1 - d0), h };
  }
  const pylons = corridors.flat();
  function place(b) {
    // Test the footprint that survives the tile encoding, especially on bends.
    b.x = deci(b.x);
    b.z = deci(b.z);
    b.w = Math.round(b.w * 2) / 2;
    b.d = Math.round(b.d * 2) / 2;
    b.yaw = (Math.round((b.yaw * 128) / Math.PI) * Math.PI) / 128;
    b.cos = Math.cos(b.yaw);
    b.sin = Math.sin(b.yaw);
    // A wall may not stand in the plane of a tile's edge.
    if (Math.abs(Math.sin(2 * b.yaw)) < 1e-6) {
      const turned = Math.abs(b.sin) > 0.5,
        seam = (at, size) =>
          [-1, 1].some(
            (s) => Math.abs((at + (s * size) / 2) % (CELL * CELLS)) < 0.02,
          );
      if (seam(b.x, turned ? b.d : b.w) || seam(b.z, turned ? b.w : b.d))
        return false;
    }
    const i = Math.floor(b.x / P),
      j = Math.floor(b.z / P);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++)
        for (const o of plots.get(i + di + "_" + (j + dj)) ?? [])
          if (!apart(b, o)) return false;
    for (const [x, , z] of pylons) {
      const dx = x - b.x,
        dz = z - b.z;
      if (
        Math.abs(dx * b.cos - dz * b.sin) < b.w / 2 + 6 &&
        Math.abs(dx * b.sin + dz * b.cos) < b.d / 2 + 6
      )
        return false;
    }
    // Sample across the lot as well as at its corners. A curved footpath
    // or a narrow rail corridor can otherwise disappear under a long wall.
    let low = Infinity,
      high = -Infinity;
    const cols = Math.ceil(b.w / 6),
      rows = Math.ceil(b.d / 6);
    for (let row = 0; row <= rows; row++)
      for (let col = 0; col <= cols; col++) {
        const u = (col / cols - 0.5) * b.w,
          v = (row / rows - 0.5) * b.d;
        const x = b.x + u * b.cos + v * b.sin,
          z = b.z - u * b.sin + v * b.cos;
        const at = Math.round(jOf(z)) * NX + Math.round(iOf(x));
        if (
          !isOpen(x, z) ||
          cover[at] !== COVER.urban ||
          toSea[at] < 12 ||
          seafront(x, z)
        )
          return false;
        if (streets.paved(x, z, null, FOOTPATH + 0.9)) return false;
        const y = bilinear(height, x, z);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    if (high - low > 5) return false;
    b.y = low;
    b.h += high - low;
    claim(b);
    return true;
  }
  // A street that moved may run through what stood there.
  const stands = (b) =>
    [-1, 0, 1].every((u) =>
      [-1, 0, 1].every((v) => {
        const x = b.x + (u * b.w * b.cos + v * b.d * b.sin) / 2,
          z = b.z + (-u * b.w * b.sin + v * b.d * b.cos) / 2;
        return isOpen(x, z) && !streets.surfaceAt(x, z);
      }),
    );
  if (only.length)
    for (const file of fs.readdirSync(path.join(out, "tiles"))) {
      const [tx, tz] = file.slice(0, -4).split("_").map(Number),
        { buffer } = new Uint8Array(
          fs.readFileSync(path.join(out, "tiles", file)),
        );
      for (const b of decodeTile(buffer, tx, tz).buildings)
        if (
          !redone(b.x, b.z) &&
          airportDistance(b.x, b.z) < -Math.hypot(b.w, b.d) / 2 &&
          stands(b)
        )
          claim(b);
    }
  // Claim both sides of every street before working inland. Measure from the
  // previous lot's edge so a wider neighbour doesn't lose its whole frontage.
  const byWidth = streets.streets.slice().sort((a, b) => b.half - a.half);
  for (const compact of [false, true])
    for (const street of byWidth)
      for (const side of [-1, 1]) {
        let edge = 1;
        while (edge + 6 < street.length) {
          const start = streets.along(street, edge);
          if (!redone(start.x, start.z)) {
            edge += 3;
            continue;
          }
          const b = plan(start.x, start.z);
          // Narrow shops fit around junctions and the inside of bends.
          if (compact) {
            b.w = Math.min(b.w, 9 + rand() * 3);
            b.d = Math.min(b.d, 9 + rand() * 3);
            if (b.style === tower) {
              b.style = flats;
              b.h = 12 + rand() * 10;
            }
          }
          const p = streets.along(street, edge + b.w / 2);
          const off = street.half + FOOTPATH + (compact ? 2.5 : 1.6) + b.d / 2;
          b.x = p.x - p.dz * side * off;
          b.z = p.z + p.dx * side * off;
          b.yaw = Math.atan2(p.dz * side, -p.dx * side);
          if (place(b)) edge += b.w + 1.6 + rand() * 1.5;
          else edge += compact ? 2 : 3;
        }
      }
  const front = buildings.length;
  // Arrange the interiors in parallel rows. Face each pair across a lane
  // and leave occasional breaks along it for paths between the rows.
  const span = 240;
  for (let x0 = BOUNDS.x0; x0 < BOUNDS.x1; x0 += span)
    for (let z0 = BOUNDS.z0; z0 < BOUNDS.z1; z0 += span) {
      const yaw = Math.sin(x0 * 12.9 + z0 * 78.2) * 0.7;
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      const reach = (span * (Math.abs(c) + Math.abs(s))) / 2;
      // Shorter back-to-back rows in the low-rise settlements.
      const { mix } = districtAt(x0 + span / 2, z0 + span / 2);
      const pitch = (mix[shanty] ?? 0) >= 8 ? 14 : 21;
      for (let row = 0; row * pitch < 2 * reach; row++) {
        const v = row * pitch - reach;
        for (let u = -reach; u <= reach;) {
          const x = x0 + span / 2 + u * c + v * s,
            z = z0 + span / 2 - u * s + v * c;
          if (
            x < x0 ||
            z < z0 ||
            x >= x0 + span ||
            z >= z0 + span ||
            !redone(x, z) ||
            cover[Math.round(jOf(z)) * NX + Math.round(iOf(x))] !== COVER.urban
          ) {
            u += 6;
            continue;
          }
          const b = plan(x, z);
          b.x = x + (c * b.w) / 2;
          b.z = z - (s * b.w) / 2;
          b.yaw = yaw + (row % 2) * Math.PI;
          u += place(b) ? b.w + (rand() < 0.2 ? 6 : 1.7) : 5;
        }
      }
    }
  console.log(`${buildings.length} buildings, ${front} on a street`);
}
timer("buildings");

// --- Write ----------------------------------------------------------------
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "tiles"), { recursive: true });
const perTile = new Map();
for (const b of buildings) {
  const k = tileKey(
    Math.floor(b.x / (CELL * CELLS)),
    Math.floor(b.z / (CELL * CELLS)),
  );
  if (!perTile.has(k)) perTile.set(k, []);
  perTile.get(k).push(b);
}
const surface = new Float32Array(N).fill(NaN);
for (const { cells, level } of water)
  for (const at of cells) surface[at] = level;
// A bridge needs its tile even where there is nothing but water below.
const crossed = new Set(
  roads.flatMap((r) =>
    r.p.map(([x, , z]) =>
      tileKey(Math.floor(x / (CELL * CELLS)), Math.floor(z / (CELL * CELLS))),
    ),
  ),
);
const tiles = [];
let bytes = 0;
for (let tz = RANGE.z0; tz < RANGE.z1; tz++)
  for (let tx = RANGE.x0; tx < RANGE.x1; tx++) {
    const i0 = (tx - RANGE.x0) * CELLS,
      j0 = (tz - RANGE.z0) * CELLS,
      n = CELLS + 1,
      h = new Float32Array((n + 2) ** 2),
      c = new Uint8Array(n * n);
    for (let j = -1; j <= n; j++)
      for (let i = -1; i <= n; i++)
        h[heightAt(i, j)] =
          height[clamp(j0 + j, 0, NZ - 1) * NX + clamp(i0 + i, 0, NX - 1)];
    let dry = crossed.has(tileKey(tx, tz));
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const at = (j0 + j) * NX + i0 + i;
        c[j * n + i] = cover[at];
        if (land[at] && isOpen(xOf(i0 + i), zOf(j0 + j))) dry = true;
      }
    if (!dry) continue;
    // Lake surfaces as runs of cells, stacked where the rows match.
    const lakes = [];
    let open = new Map();
    for (let j = 0; j < CELLS; j++) {
      const now = new Map();
      for (let i = 0; i < CELLS; i++) {
        const wet = (a) => {
          const at = (j0 + j) * NX + i0 + a;
          return [at, at + 1, at + NX, at + NX + 1]
            .map((q) => surface[q])
            .find((y) => y === y);
        };
        const y = wet(i);
        if (y === undefined) continue;
        let e = i + 1;
        while (e < CELLS && wet(e) === y) e++;
        const k = i + "_" + e + "_" + y,
          above = open.get(k);
        if (above) above.z1 = j + 1;
        else lakes.push({ x0: i, z0: j, x1: e, z1: j + 1, y });
        now.set(k, above ?? lakes.at(-1));
        i = e - 1;
      }
      open = now;
    }
    const key = tileKey(tx, tz),
      ox = tx * CELL * CELLS,
      oz = tz * CELL * CELLS;
    const data = encodeTile({
      heights: h,
      cover: c,
      buildings: (perTile.get(key) ?? []).map((b) => ({
        ...b,
        x: b.x - ox,
        z: b.z - oz,
        tint: b.tint ?? Math.floor(rand() * 256),
      })),
      lakes,
    });
    fs.writeFileSync(path.join(out, "tiles", key + ".bin"), Buffer.from(data));
    bytes += data.byteLength;
    tiles.push(key);
  }
{
  const every = 8,
    nx = (NX - 1) / every + 1,
    nz = (NZ - 1) / every + 1,
    data = new ArrayBuffer(nx * nz * 3),
    h = new Int16Array(data, 0, nx * nz),
    c = new Uint8Array(data, nx * nz * 2);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const at = j * every * NX + i * every;
      h[j * nx + i] = Math.round(height[at] * 100);
      c[j * nx + i] = cover[at];
    }
  fs.writeFileSync(path.join(out, "overview.bin"), Buffer.from(data));
}
const places = read("places")
  .filter((e) => /suburb|town|quarter/.test(e.tags.place))
  .map((e) => ({
    name: e.tags["name:en"] ?? e.tags.name ?? "",
    ...toWorld(e.lat, e.lon),
  }))
  .filter(
    (p) =>
      /^[A-Za-z .'-]+$/.test(p.name) && isOpen(p.x, p.z) && isLand(p.x, p.z),
  )
  .map((p) => ({ ...p, x: Math.round(p.x), z: Math.round(p.z) }));
fs.writeFileSync(
  path.join(out, "map.json"),
  JSON.stringify({
    source:
      "Streets, coast and land cover © OpenStreetMap contributors (ODbL). Elevation: Terrain Tiles on AWS, SRTM courtesy of the U.S. Geological Survey.",
    tiles,
    ...network,
    places,
  }),
);

// The printed map: relief shading, contours every 20 m (40 m real), streets.
{
  const canvas = createCanvas(NX - 1, NZ - 1),
    c = canvas.getContext("2d"),
    image = c.createImageData(NX - 1, NZ - 1);
  const INK = {
    [COVER.sea]: [39, 98, 121],
    [COVER.urban]: [58, 66, 70],
    [COVER.forest]: [52, 78, 58],
    [COVER.park]: [66, 92, 66],
    [COVER.mangrove]: [52, 84, 78],
    [COVER.lake]: [44, 108, 132],
    [COVER.beach]: [144, 134, 114],
    [COVER.runway]: [96, 102, 106],
    [COVER.rail]: [78, 74, 78],
  };
  each((at, i, j) => {
    if (i === NX - 1 || j === NZ - 1) return;
    const k = (j * (NX - 1) + i) * 4;
    let ink = INK[cover[at]];
    // The ground is dug out under the Fort, which is as flat as it looks.
    if (land[at] && cover[at] !== COVER.lake && fortGap(xOf(i), zOf(j)) > 16) {
      const dx = height[at + 1] - height[at],
        dz = height[at + NX] - height[at],
        shade = clamp(1 + (dx + dz) * 0.11 + height[at] * 0.0012, 0.55, 1.6),
        line =
          Math.floor(height[at] / 20) !== Math.floor(height[at + 1] / 20) ||
          Math.floor(height[at] / 20) !== Math.floor(height[at + NX] / 20);
      ink = ink.map((v) => v * shade + (line && height[at] > 15 ? 26 : 0));
    }
    image.data.set([...ink, 255], k);
  });
  c.putImageData(image, 0, 0);
  fs.writeFileSync(
    path.join(out, "chart.webp"),
    await canvas.encode("webp", 88),
  );
}
timer(`${tiles.length} tiles, ${(bytes / 1e6).toFixed(1)} MB`);
