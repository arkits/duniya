// Turns the stepped banks that the bake cuts along its 8 m grid into curves.
// From web/, after a bake, infill.mjs and rail-net.mjs:
//   node scripts/mumbai/shores.mjs [--preview=file.png]
// Works on the baked tiles. It traces every shoreline, eases it into a curve
// and gives the bank and the bed beside it such heights that the ground, which
// is drawn as straight slopes between the corners of the grid, meets the water
// along that curve. Streets, buildings, railways and the places built by hand
// keep the ground they stand on. Run it once per bake: it cannot tell a curve it
// drew from a bank of the bake, so a second run moves the shores a little more.
import fs from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import {
  BOUNDS,
  CELL,
  CELLS,
  COVER,
  FOOTPATH,
  RANGE,
  isOpen,
} from "../../src/world/open/geo.ts";
import {
  coverAt,
  decodeTile,
  encodeTile,
  heightAt,
} from "../../src/world/open/tile.ts";
import { airportDistance } from "../../src/world/open/airport-layout.ts";
import { inDistrict } from "../../src/world/open/district-layout.ts";
import { inGrounds, LANDMARKS } from "../../src/world/open/landmarks.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { corridors } from "../../src/world/open/transmission.ts";

const SEA = -1.55; // SEA_LEVEL, without the renderer that comes with it
const SPACING = 4, // m between the points of a shoreline
  EASE = 17, // m along it over which steps are evened out
  STRAY = 7.5, // m that a point may move from where the grid had it
  REACH = 40, // m from a shoreline that the ground is looked at
  BANK = 0.34, // rise per metre of new banks
  STEEP = 0.55; // and the most of the old ones beside the water
const preview = process.argv.find((a) => a.startsWith("--preview="))?.slice(10);

const root = new URL("../../public/mumbai/", import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root));
const map = JSON.parse(read("map.json"));
const streets = createStreets(map);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const step = (v, a, b) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// --- The map as one grid ----------------------------------------------------
const NX = (BOUNDS.x1 - BOUNDS.x0) / CELL + 1,
  NZ = (BOUNDS.z1 - BOUNDS.z0) / CELL + 1,
  N = NX * NZ;
const xOf = (at) => BOUNDS.x0 + (at % NX) * CELL,
  zOf = (at) => BOUNDS.z0 + Math.floor(at / NX) * CELL;
const height = new Float32Array(N).fill(-11),
  cover = new Uint8Array(N).fill(COVER.sea),
  /** Level of the lake that a corner lies in or beside. */
  lake = new Float32Array(N).fill(NaN),
  known = new Uint8Array(N),
  tiles = new Map();
const originOf = (key) => {
  const [tx, tz] = key.split("_").map(Number);
  return [(tx - RANGE.x0) * CELLS, (tz - RANGE.z0) * CELLS, tx, tz];
};
for (const key of map.tiles) {
  const [i0, j0, tx, tz] = originOf(key),
    tile = decodeTile(
      new Uint8Array(read("tiles/" + key + ".bin")).buffer,
      tx,
      tz,
    );
  tiles.set(key, tile);
  for (let j = -1; j <= CELLS + 1; j++)
    for (let i = -1; i <= CELLS + 1; i++) {
      if (i0 + i < 0 || j0 + j < 0 || i0 + i >= NX || j0 + j >= NZ) continue;
      const at = (j0 + j) * NX + i0 + i;
      height[at] = tile.heights[heightAt(i, j)];
      if (i < 0 || j < 0 || i > CELLS || j > CELLS) continue;
      known[at] = 1;
      cover[at] = tile.cover[coverAt(i, j)];
    }
  for (const l of tile.lakes)
    for (let z = l.z0; z <= l.z1; z += CELL)
      for (let x = l.x0; x <= l.x1; x += CELL)
        lake[((z - BOUNDS.z0) / CELL) * NX + (x - BOUNDS.x0) / CELL] = l.y;
}
const around = (at) => [
  at - 1,
  at + 1,
  at - NX,
  at + NX,
  at - NX - 1,
  at - NX + 1,
  at + NX - 1,
  at + NX + 1,
];
/** Every corner off the rim of the map, which is all open sea. */
const each = (fn) => {
  for (let j = 2; j < NZ - 2; j++)
    for (let i = 2; i < NX - 2; i++) fn(j * NX + i, i, j);
};
const wet = new Uint8Array(N).fill(1);
each((at) => {
  // The ground is dug out under the places that bring their own.
  wet[at] = isOpen(xOf(at), zOf(at))
    ? height[at] < (lake[at] === lake[at] ? lake[at] : SEA)
      ? 1
      : 0
    : cover[at] === COVER.sea
      ? 1
      : 0;
});

// --- Shorelines -------------------------------------------------------------
// Halfway between wet and dry corners, with the water to the left. Where two
// ponds touch at a corner they are one, so that creeks stay open.
const lines = [];
{
  const next = new Map(); // by the edge of the grid that a piece starts on
  const across = (at) => at * 2, // from a corner to the one east of it
    down = (at) => at * 2 + 1;
  for (let j = 0; j < NZ - 1; j++)
    for (let i = 0; i < NX - 1; i++) {
      const at = j * NX + i,
        a = wet[at],
        b = wet[at + 1],
        c = wet[at + NX + 1],
        d = wet[at + NX],
        sum = a + b + c + d;
      if (!sum || sum === 4) continue;
      // The corners clockwise, and the edge that follows each.
      const ring = [a, b, c, d],
        edges = [across(at), down(at + 1), across(at + NX), down(at)];
      const enter = [],
        leave = [];
      for (let k = 0; k < 4; k++) {
        const to = ring[(k + 1) % 4];
        if (ring[k] && !to) enter.push(k);
        if (!ring[k] && to) leave.push(k);
      }
      for (const k of enter) {
        // Round the dry corners that come next.
        let q = (k + 1) % 4;
        while (!leave.includes(q)) q = (q + 1) % 4;
        next.set(edges[k], edges[q]);
      }
    }
  const place = (edge) => {
    const at = edge >> 1;
    return [
      xOf(at) + (edge & 1 ? 0 : CELL / 2),
      zOf(at) + (edge & 1 ? CELL / 2 : 0),
    ];
  };
  while (next.size) {
    const [start] = next.keys(),
      line = [];
    for (let e = start; next.has(e);) {
      line.push(place(e));
      const to = next.get(e);
      next.delete(e);
      e = to;
    }
    lines.push(line);
  }
}
/** The same loop with a point every few metres. */
function resample(line) {
  const out = [];
  let left = 0;
  for (let k = 0; k < line.length; k++) {
    const [ax, az] = line[k],
      [bx, bz] = line[(k + 1) % line.length],
      l = Math.hypot(bx - ax, bz - az);
    for (; left < l; left += SPACING)
      out.push([ax + ((bx - ax) * left) / l, az + ((bz - az) * left) / l]);
    left -= l;
  }
  return out;
}
function blur(line, reach) {
  const n = line.length,
    r = Math.min(Math.ceil((2.5 * reach) / SPACING), n >> 1),
    weights = Array.from({ length: r + 1 }, (_, k) =>
      Math.exp(-0.5 * ((k * SPACING) / reach) ** 2),
    );
  return line.map((_, i) => {
    let x = 0,
      z = 0,
      sum = 0;
    for (let k = -r; k <= r; k++) {
      const [u, v] = line[(i + k + n * 2) % n],
        w = weights[Math.abs(k)];
      x += u * w;
      z += v * w;
      sum += w;
    }
    return [x / sum, z / sum];
  });
}
const curves = lines.map((line) => {
  const from = resample(line),
    // An islet keeps its size.
    reach = Math.min(EASE, (from.length * SPACING) / 14),
    once = blur(from, reach),
    // What that took off the headlands and out of the coves goes back.
    lost = blur(
      from.map(([x, z], i) => [x - once[i][0], z - once[i][1]]),
      reach,
    );
  return from.map(([x, z], i) => {
    const dx = once[i][0] + lost[i][0] - x,
      dz = once[i][1] + lost[i][1] - z,
      l = Math.hypot(dx, dz),
      k = l > STRAY ? STRAY / l : 1;
    return [x + dx * k, z + dz * k];
  });
});

// --- Metres to the nearest shore, positive on land --------------------------
/** To the nearest of a set of lines, as far as REACH. */
function distances(loops) {
  const d = new Float32Array(N).fill(REACH);
  for (const line of loops)
    for (let k = 0; k < line.length; k++) {
      const [ax, az] = line[k],
        [bx, bz] = line[(k + 1) % line.length],
        dx = bx - ax,
        dz = bz - az,
        l2 = dx * dx + dz * dz || 1;
      const i0 = Math.ceil((Math.min(ax, bx) - REACH - BOUNDS.x0) / CELL),
        i1 = Math.floor((Math.max(ax, bx) + REACH - BOUNDS.x0) / CELL),
        j0 = Math.ceil((Math.min(az, bz) - REACH - BOUNDS.z0) / CELL),
        j1 = Math.floor((Math.max(az, bz) + REACH - BOUNDS.z0) / CELL);
      for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
          const x = BOUNDS.x0 + i * CELL - ax,
            z = BOUNDS.z0 + j * CELL - az,
            t = clamp((x * dx + z * dz) / l2, 0, 1),
            at = j * NX + i,
            away = Math.hypot(x - t * dx, z - t * dz);
          if (away < d[at]) d[at] = away;
        }
    }
  return d;
}
/** Even-odd fill: which corners the curves leave dry. */
function dryInside(loops) {
  const rows = Array.from({ length: NZ }, () => []);
  for (const line of loops)
    for (let k = 0; k < line.length; k++) {
      const a = line[k],
        b = line[(k + 1) % line.length],
        [top, low] = a[1] < b[1] ? [a, b] : [b, a];
      const j0 = Math.ceil((top[1] - BOUNDS.z0) / CELL);
      for (let j = j0; BOUNDS.z0 + j * CELL < low[1]; j++) {
        const t = (BOUNDS.z0 + j * CELL - top[1]) / (low[1] - top[1]);
        rows[j].push(top[0] + (low[0] - top[0]) * t);
      }
    }
  const dry = new Uint8Array(N);
  rows.forEach((xs, j) => {
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (
        let i = Math.ceil((xs[k] - BOUNDS.x0) / CELL);
        BOUNDS.x0 + i * CELL < xs[k + 1];
        i++
      )
        dry[j * NX + i] = 1;
  });
  return dry;
}
const shore = distances(curves);
{
  const dry = dryInside(curves);
  for (let at = 0; at < N; at++) if (!dry[at]) shore[at] = -shore[at];
}
const old = distances(lines);
for (let at = 0; at < N; at++) if (wet[at]) old[at] = -old[at];

// --- What has to stay -------------------------------------------------------
// The ground beside a street, unless it is a bridge there.
const paved = new Float32Array(N).fill(REACH);
for (const street of streets.streets)
  for (let s = 0; s <= street.length; s += 3) {
    const { x, z } = streets.along(street, s),
      i = Math.round((x - BOUNDS.x0) / CELL),
      j = Math.round((z - BOUNDS.z0) / CELL);
    if (wet[j * NX + i]) continue;
    const half = street.half + FOOTPATH,
      r = Math.ceil((half + REACH / 2) / CELL);
    for (let v = -r; v <= r; v++)
      for (let u = -r; u <= r; u++) {
        const at = (j + v) * NX + i + u;
        if (at < 0 || at >= N) continue;
        paved[at] = Math.min(
          paved[at],
          Math.hypot(xOf(at) - x, zOf(at) - z) - half,
        );
      }
  }
const built = new Uint8Array(N);
for (const { buildings } of tiles.values())
  for (const b of buildings) {
    const r = Math.hypot(b.w, b.d) / 2 + 2,
      i = (b.x - BOUNDS.x0) / CELL,
      j = (b.z - BOUNDS.z0) / CELL;
    for (let v = Math.ceil(j - r / CELL); v <= j + r / CELL; v++)
      for (let u = Math.ceil(i - r / CELL); u <= i + r / CELL; u++)
        built[v * NX + u] = 1;
  }
const pylons = corridors.flat();
const byHand = (x, z, r) =>
  inDistrict(x, z, r) ||
  pylons.some((p) => Math.hypot(x - p[0], z - p[2]) < r + 6) ||
  airportDistance(x, z) > -r - 10 ||
  [-r, r].some((q) => !isOpen(x + q, z) || !isOpen(x, z + q)) ||
  LANDMARKS.some(
    (s) => s.id !== "ekta" && Math.hypot(x - s.x, z - s.z) < s.yard + r,
  );
const kept = new Uint8Array(N);
each((at) => {
  if (Math.abs(shore[at]) >= REACH && Math.abs(old[at]) >= REACH) return;
  const x = xOf(at),
    z = zOf(at);
  if (!known[at] || byHand(x, z, 12)) {
    kept[at] = 1;
    shore[at] = old[at];
    return;
  }
  // Up to the footpath and a little of the verge.
  shore[at] = Math.max(shore[at], Math.min(3 - paved[at], old[at] + 4));
  if (!wet[at] && (built[at] || inGrounds(x, z, 2)))
    shore[at] = Math.max(shore[at], 4);
});
const now = (at) => (shore[at] > 0 ? 0 : 1);
// A creek may be a single corner wide. One that is all that joins the water on
// either side of it stays wet, or the creek would fall apart into ponds.
{
  const water = wet.map((w, at) => w | now(at));
  each((at) => {
    if (kept[at] || !wet[at] || now(at)) return;
    const apart = around(at).filter((q) => water[q]),
      joined = apart.splice(0, 1);
    for (const p of joined)
      for (let k = apart.length - 1; k >= 0; k--)
        if (around(p).includes(apart[k])) joined.push(...apart.splice(k, 1));
    if (apart.length) shore[at] = -2;
    else water[at] = 0;
  });
}

// --- Heights ----------------------------------------------------------------
// The water that a corner belongs to: its own, or the nearest within a few.
const level = new Float32Array(N).fill(NaN);
each((at) => {
  if (wet[at]) level[at] = lake[at] === lake[at] ? lake[at] : SEA;
});
for (let pass = 0; pass < 6; pass++) {
  const found = [];
  each((at) => {
    if (level[at] === level[at]) return;
    const q = around(at).find((k) => level[k] === level[k]);
    if (q !== undefined) found.push([at, level[q]]);
  });
  for (const [at, y] of found) level[at] = y;
}
const before = { height: height.slice(), cover: cover.slice() };
/** The commonest cover next to a corner that passes. */
function beside(at, test) {
  const votes = new Map();
  for (const q of around(at))
    if (test(before.cover[q]))
      votes.set(before.cover[q], (votes.get(before.cover[q]) ?? 0) + 1);
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
}
const isWater = (c) => c === COVER.sea || c === COVER.lake;
let gained = 0,
  lostLand = 0;
each((at) => {
  if (kept[at] || !(level[at] === level[at]) || now(at)) return;
  const up = shore[at],
    y = level[at];
  if (wet[at]) {
    height[at] = y + Math.max(0.08, up * BANK);
    cover[at] = beside(at, (c) => !isWater(c)) ?? COVER.park;
    gained++;
  } else if (paved[at] > 1 && !built[at] && up < REACH)
    height[at] = Math.min(height[at], y + 0.12 + up * STEEP);
});
each((at) => {
  if (kept[at] || !(level[at] === level[at]) || !now(at)) return;
  // As steep as the bank above it, so that the water ends where it should.
  let slope = 0,
    count = 0;
  for (const q of around(at))
    if (!now(q)) {
      slope += clamp((height[q] - level[at]) / shore[q], 0.08, 1.4);
      count++;
    }
  slope = count ? slope / count : BANK;
  const out = -shore[at],
    bank = Math.max(0.06, out * slope),
    bed = wet[at] ? level[at] - before.height[at] : bank;
  height[at] = level[at] - (bank + (bed - bank) * step(out, 8, 26));
  if (!wet[at]) {
    cover[at] =
      beside(at, isWater) ?? (level[at] === SEA ? COVER.sea : COVER.lake);
    lostLand++;
  }
});

if (preview) {
  const canvas = createCanvas(NX, NZ),
    c = canvas.getContext("2d"),
    image = c.createImageData(NX, NZ);
  for (let at = 0; at < N; at++) {
    const was = wet[at],
      is = kept[at] ? was : now(at);
    image.data.set(
      is && was
        ? [40, 90, 130, 255]
        : is
          ? [70, 200, 255, 255]
          : was
            ? [255, 170, 60, 255]
            : kept[at]
              ? [120, 80, 120, 255]
              : [70, 80, 60, 255],
      at * 4,
    );
  }
  c.putImageData(image, 0, 0);
  fs.writeFileSync(preview, await canvas.encode("png"));
}

// --- Write ------------------------------------------------------------------
/** Lake surfaces as runs of cells, stacked where the rows match (bake.mjs). */
function lakesOf(i0, j0) {
  const lakes = [];
  let above = new Map();
  const surface = (at) =>
    [at, at + 1, at + NX, at + NX + 1]
      .filter((q) => (kept[q] ? wet[q] : now(q)))
      .map((q) => level[q])
      .find((y) => y > SEA + 0.5);
  for (let j = 0; j < CELLS; j++) {
    const row = new Map();
    for (let i = 0; i < CELLS; i++) {
      const y = surface((j0 + j) * NX + i0 + i);
      if (y === undefined) continue;
      let e = i + 1;
      while (e < CELLS && surface((j0 + j) * NX + i0 + e) === y) e++;
      const k = i + "_" + e + "_" + y,
        over = above.get(k);
      if (over) over.z1 = j + 1;
      else lakes.push({ x0: i, z0: j, x1: e, z1: j + 1, y });
      row.set(k, over ?? lakes.at(-1));
      i = e - 1;
    }
    above = row;
  }
  return lakes;
}
let written = 0;
for (const [key, tile] of tiles) {
  const [i0, j0] = originOf(key);
  let same = true;
  for (let j = -1; j <= CELLS + 1; j++)
    for (let i = -1; i <= CELLS + 1; i++) {
      if (i0 + i < 0 || j0 + j < 0 || i0 + i >= NX || j0 + j >= NZ) continue;
      const at = (j0 + j) * NX + i0 + i,
        k = heightAt(i, j);
      if (Math.abs(tile.heights[k] - height[at]) > 0.005) same = false;
      tile.heights[k] = height[at];
      if (i < 0 || j < 0 || i > CELLS || j > CELLS) continue;
      if (tile.cover[coverAt(i, j)] !== cover[at]) same = false;
      tile.cover[coverAt(i, j)] = cover[at];
    }
  if (same) continue;
  written++;
  fs.writeFileSync(
    new URL("tiles/" + key + ".bin", root),
    Buffer.from(
      encodeTile({
        ...tile,
        buildings: tile.buildings.map((b) => ({
          ...b,
          x: b.x - tile.ox,
          z: b.z - tile.oz,
        })),
        lakes: lakesOf(i0, j0),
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
      const at = j * every * NX + i * every,
        k = j * nx + i;
      if (height[at] !== before.height[at])
        data.writeInt16LE(Math.round(height[at] * 100), k * 2);
      if (cover[at] !== before.cover[at]) data[nx * nz * 2 + k] = cover[at];
    }
  fs.writeFileSync(new URL("overview.bin", root), data);
}
console.log(
  `${curves.length} shorelines, ${gained} corners gained and ${lostLand} lost to the water, ${written} tiles written`,
);
