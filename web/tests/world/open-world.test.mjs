import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  BOUNDS,
  CELL,
  CELLS,
  COVER,
  EXITS,
  FOOTPATH,
  FORT,
  distanceOut,
  RANGE,
  SIGHTS,
  TILE,
  isOpen,
  tileKey,
  toGeo,
  toWorld,
} from "../../src/world/open/geo.ts";
import {
  coverAt,
  decodeTile,
  encodeTile,
  groundAt,
  heightAt,
} from "../../src/world/open/tile.ts";
import { prepareLandmarks } from "../../src/world/open/landmarks.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createStreamer, tileDistance } from "../../src/world/open/streamer.ts";
import { scatter } from "../../src/world/open/scatter.ts";
import { box, overlap } from "../vehicles/overlap.mjs";
import {
  createStreetTraffic,
  roadBand,
} from "../../src/vehicles/street-traffic.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(fs.readFileSync(new URL("map.json", dir)));
const streets = createStreets(map);
const known = new Set(map.tiles);
const cache = new Map();
function tileOf(tx, tz) {
  const key = tileKey(tx, tz);
  if (!known.has(key)) return null;
  if (!cache.has(key)) {
    const b = fs.readFileSync(new URL(`tiles/${key}.bin`, dir));
    cache.set(
      key,
      decodeTile(
        b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
        tx,
        tz,
      ),
    );
  }
  return cache.get(key);
}
const tileUnder = (x, z) => tileOf(Math.floor(x / TILE), Math.floor(z / TILE));

test("the projection round-trips and puts known places where they belong", () => {
  const { lat, lon } = toGeo(1234, -5678),
    back = toWorld(lat, lon);
  assert.ok(Math.abs(back.x - 1234) < 1e-6 && Math.abs(back.z + 5678) < 1e-6);
  const at = Object.fromEntries(SIGHTS.map((s) => [s.name, s]));
  assert.ok(at.Borivali.z < at.Bandra.z && at.Bandra.z < at["Malabar Hill"].z);
  assert.ok(at["Trombay Hill"].x > at.Bandra.x);
  for (const s of SIGHTS) assert.ok(isOpen(s.x, s.z), s.name);
});

test("a tile survives encoding within its precision", () => {
  const heights = Float32Array.from(
      { length: 67 * 67 },
      (_, k) => Math.sin(k) * 200,
    ),
    cover = Uint8Array.from({ length: 65 * 65 }, (_, k) => k % 9),
    building = {
      x: 300.4,
      z: 12.3,
      y: 45.6,
      w: 21.5,
      d: 12,
      h: 70,
      yaw: 1.5,
      style: 2,
      tint: 99,
    },
    lake = { x0: 3, z0: 4, x1: 20, z1: 30, y: 12.34 };
  const tile = decodeTile(
    encodeTile({ heights, cover, buildings: [building], lakes: [lake] }),
    -2,
    -7,
  );
  for (let k = 0; k < heights.length; k++)
    assert.ok(Math.abs(tile.heights[k] - heights[k]) <= 0.0051);
  assert.deepEqual([...tile.cover], [...cover]);
  const [b] = tile.buildings;
  assert.ok(Math.abs(b.x - (-2 * TILE + 300.4)) < 0.06);
  assert.ok(Math.abs(b.yaw - 1.5) < 0.013);
  assert.deepEqual([b.w, b.d, b.h, b.style, b.tint], [21.5, 12, 70, 2, 99]);
  assert.equal(tile.lakes[0].x1, -2 * TILE + 160);
});

test("every baked tile is present, in range, and meets its neighbours", () => {
  let summit = 0;
  for (const key of map.tiles) {
    const [tx, tz] = key.split("_").map(Number);
    assert.ok(
      tx >= RANGE.x0 && tx < RANGE.x1 && tz >= RANGE.z0 && tz < RANGE.z1,
    );
    const tile = tileOf(tx, tz),
      east = tileOf(tx + 1, tz),
      south = tileOf(tx, tz + 1);
    for (const h of tile.heights) summit = Math.max(summit, h);
    for (let k = 0; k <= CELLS; k++) {
      if (east)
        assert.equal(
          tile.heights[heightAt(CELLS, k)],
          east.heights[heightAt(0, k)],
          `${key} east edge`,
        );
      if (south)
        assert.equal(
          tile.heights[heightAt(k, CELLS)],
          south.heights[heightAt(k, 0)],
          `${key} south edge`,
        );
    }
  }
  // Kanheri's hills at half their height.
  assert.ok(summit > 180 && summit < 260, `summit ${summit}`);
});

test("streets are gentle, joined up, and never buried by the terrain", () => {
  let steepest = 0,
    buried = 0,
    points = 0;
  for (const s of streets.streets)
    for (let k = 0; k < s.n; k++) {
      if (k)
        steepest = Math.max(
          steepest,
          Math.abs(s.y[k] - s.y[k - 1]) / Math.max(1, s.s[k] - s.s[k - 1]),
        );
      const tile = tileUnder(s.x[k], s.z[k]);
      if (!tile || !isOpen(s.x[k], s.z[k])) continue;
      points++;
      if (groundAt(tile, s.x[k], s.z[k]) > s.y[k] + 0.02) buried++;
    }
  assert.ok(steepest < 0.1, `steepest ${steepest}`);
  assert.ok(buried / points < 0.002, `${buried} of ${points} buried`);

  // Every street can be driven to from the first.
  const seen = new Set([0]),
    queue = [0];
  while (queue.length)
    for (const s of streets.at(queue.pop()))
      for (const n of [s.a, s.b])
        if (!seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
  const used = new Set(streets.streets.flatMap((s) => [s.a, s.b]));
  assert.equal(seen.size, used.size);
});

test("urban blocks approach Fort density and leave the pavements clear", () => {
  let urban = 0,
    built = 0;
  for (const key of map.tiles) {
    const tile = tileOf(...key.split("_").map(Number));
    for (let j = 0; j < CELLS; j++)
      for (let i = 0; i < CELLS; i++)
        if (
          tile.cover[coverAt(i, j)] === COVER.urban &&
          isOpen(tile.ox + i * CELL, tile.oz + j * CELL)
        )
          urban += CELL * CELL;
    for (const b of tile.buildings) {
      built += b.w * b.d;
      for (const u of [-1, 0, 1])
        for (const v of [-1, 0, 1]) {
          const x = b.x + (u * b.w * b.cos + v * b.d * b.sin) / 2,
            z = b.z + (-u * b.w * b.sin + v * b.d * b.cos) / 2;
          assert.ok(isOpen(x, z), `${key} building at ${x}, ${z}`);
          assert.ok(
            !streets.surfaceAt(x, z),
            `${key} building on a street or pavement`,
          );
        }
    }
  }
  // Fort has a 48 by 60 m building block every 72 by 84 m.
  assert.ok(
    built / urban > 0.42,
    `built on ${(100 * built) / urban}% of urban land`,
  );
});

test("the streets outside Fort have shop rows, shade and street furniture", () => {
  // The east exit sits on the seam between the two tiles.
  const buildings = [],
    furniture = [],
    trees = [];
  for (const tz of [-1, 0]) {
    const tile = prepareLandmarks(structuredClone(tileOf(0, tz)));
    const props = scatter(tile, streets, tileKey(0, tz), () => false);
    buildings.push(...tile.buildings);
    furniture.push(...props.furniture);
    trees.push(...props.trees);
  }
  // Every street that leaves the Fort runs through these.
  const nearFort = (p) => distanceOut(p.x, p.z) < 60;
  assert.ok(furniture.filter(nearFort).length > 40);
  assert.ok(trees.filter(nearFort).length > 15);
  let samples = 0,
    fronts = 0;
  for (const street of streets.streets) {
    for (let s = 12; s < street.length - 12; s += 4) {
      const p = streets.along(street, s);
      for (const side of [-1, 1]) {
        const off = (street.half + FOOTPATH) * side;
        const x = p.x - p.dz * off,
          z = p.z + p.dx * off;
        if (!isOpen(x, z) || !nearFort({ x, z }) || x < 0) continue;
        samples++;
        if (
          buildings.some((b) => {
            const dx = x - b.x,
              dz = z - b.z;
            return (
              Math.hypot(
                Math.max(0, Math.abs(dx * b.cos - dz * b.sin) - b.w / 2),
                Math.max(0, Math.abs(dx * b.sin + dz * b.cos) - b.d / 2),
              ) < 5
            );
          })
        )
          fronts++;
      }
    }
  }
  assert.ok(
    fronts > samples * 0.7,
    `${fronts} of ${samples} kerb samples near buildings`,
  );
});

test("each gap in the Fort's perimeter opens onto a street at its level", () => {
  for (const [, x1, z0, z1] of EXITS) {
    const x = x1 === FORT.x1 ? x1 + 1 : x1 - 12,
      z = x1 === FORT.x1 ? (z0 + z1) / 2 : z0 < 0 ? z0 - 1 : z1 + 1;
    const at = streets.surfaceAt(x, z);
    assert.ok(at && !at.kerb, `asphalt at ${x}, ${z}`);
    assert.ok(Math.abs(at.y) < 0.15, `height ${at.y}`);
  }
});

test("lamps stand on both kerbs, close enough for their light to meet", () => {
  const tile = tileUnder(900, -1400),
    key = tileKey(tile.tx, tile.tz);
  const { posts, trees } = scatter(tile, streets, key, () => false);
  let metres = 0,
    dark = 0;
  for (const { street, k } of streets.inTile(key)) {
    if (street.span) continue;
    for (let s = street.s[k]; s < street.s[k + 1]; s += 4) {
      const { x, z } = streets.along(street, s);
      // Lamps past the seam belong to the next tile.
      if (tileDistance(tile.tx, tile.tz, x, z) > 0) continue;
      const inside =
        Math.min(x - tile.ox, z - tile.oz, tile.ox + TILE - x) > 40 &&
        tile.oz + TILE - z > 40;
      if (!inside) continue;
      metres += 4;
      if (!posts.some((p) => Math.hypot(p.x - x, p.z - z) < 26)) dark += 4;
    }
  }
  assert.ok(metres > 1000, `${metres} m of streets`);
  assert.ok(dark < metres * 0.03, `${dark} of ${metres} m without a lamp`);
  for (const p of posts) {
    assert.ok(!streets.paved(p.x, p.z), "off the asphalt");
    assert.ok(Math.abs(p.rise) < 0.3);
    for (const q of posts)
      assert.ok(p === q || Math.hypot(p.x - q.x, p.z - q.z) >= 7);
    for (const t of trees) assert.ok(Math.hypot(p.x - t.x, p.z - t.z) > 1);
  }
});

test("trees and lamps repeat, and keep off the asphalt", () => {
  const [x, z] = [SIGHTS[7].x, SIGHTS[7].z],
    tile = tileUnder(x, z),
    key = tileKey(tile.tx, tile.tz),
    make = () => scatter(tile, streets, key, () => false);
  const a = make();
  assert.deepEqual(a, make());
  assert.ok(a.trees.length > 200 && a.posts.length > 2);
  for (const t of [...a.trees, ...a.posts]) assert.ok(!streets.paved(t.x, t.z));
  assert.ok(tile.cover.includes(COVER.forest));
  assert.equal(coverAt(64, 64), tile.cover.length - 1);
});

// --- Streaming ------------------------------------------------------------
const settle = () => new Promise((r) => setImmediate(r));
function rig(options = {}) {
  const live = new Set(),
    asked = [],
    keys = [];
  for (let x = -10; x < 30; x++)
    for (let z = -10; z < 10; z++) keys.push(tileKey(x, z));
  let time = 0;
  const streamer = createStreamer({
    keys,
    near: 200,
    far: 1000,
    slack: 100,
    fetchTile: async (key) => {
      asked.push(key);
      if (options.fail?.(key, asked)) throw new Error("offline");
      return { key };
    },
    build: (tile, level) => {
      const handle = { key: tile.key, level };
      live.add(handle);
      return handle;
    },
    drop: (handle) => assert.ok(live.delete(handle), "dropped twice"),
    now: () => time,
    pause: async () => {},
    ...options,
  });
  const run = async (x, z, frames = 200, vx = 0) => {
    for (let k = 0; k < frames; k++) {
      streamer.update(x, z, vx, 0);
      await settle();
    }
  };
  return { streamer, live, asked, run, wait: (ms) => (time += ms) };
}

test("tiles near the player are fine, further ones coarse, the rest absent", async () => {
  const { live, run } = rig();
  await run(256, 256);
  const seen = new Map([...live].map((h) => [h.key, h.level]));
  assert.equal(seen.size, live.size, "one mesh per tile");
  assert.equal(seen.get("0_0"), 2);
  assert.equal(seen.get("2_0"), 1);
  assert.equal(seen.get("4_0"), undefined);
  for (const h of live) {
    const d = tileDistance(...h.key.split("_").map(Number), 256, 256);
    assert.ok(d <= 1100);
  }
});

test("a long drive keeps the ground loaded and holds a bounded set", async () => {
  const { streamer, live, run } = rig();
  await run(256, 256);
  let most = 0;
  for (let x = 256; x < 10000; x += 60 / 30) {
    streamer.update(x, 256, 60, 0);
    if (x % 8 === 0) await settle();
    most = Math.max(most, live.size);
    const entry = streamer.held.get(tileKey(Math.floor(x / TILE), 0));
    assert.equal(entry?.level, 2, `fine ground at ${x}`);
  }
  assert.ok(most < 40, `${most} tiles held`);
});

test("a tile is built over several frames, and replaced once it can be drawn", async () => {
  let time = 0,
    open = false;
  const steps = [],
    shown = [],
    { streamer, live, run } = rig({
      now: () => time,
      budget: 3,
      build: function* (tile, level) {
        for (let i = 0; i < 8; i++) {
          time += 1;
          steps.push(tile.key);
          yield;
        }
        const handle = { key: tile.key, level };
        live.add(handle);
        return handle;
      },
      ready: () => open,
      show: (handle) => shown.push(handle),
    });
  await streamer.prime(256, 256);
  // Nobody stands on nothing: what is underfoot comes at once.
  streamer.update(256, 256);
  assert.ok(steps.filter((k) => k === "0_0").length === 8);
  await run(256, 256, 5);
  const before = steps.length;
  streamer.update(256, 256);
  assert.ok(steps.length - before <= 4, "no more than fits in the budget");
  assert.equal(shown.length, 0);
  open = true;
  await run(256, 256, 400);
  assert.ok(shown.length >= live.size);
  assert.equal(streamer.held.get("0_0").level, 2);
});

test("moving to and fro across a limit does not reload tiles", async () => {
  const { asked, live, run } = rig();
  await run(256, 256);
  const before = asked.length,
    meshes = [...live];
  for (let k = 0; k < 30; k++) await run(256 + (k % 2) * 40, 256, 2);
  const after = asked.length;
  for (let k = 0; k < 30; k++) await run(256 + (k % 2) * 40, 256, 2);
  assert.equal(asked.length, after);
  assert.ok(after - before < 12);
  assert.ok(meshes.filter((m) => live.has(m)).length > meshes.length * 0.7);
});

test("a failed tile is retried after a pause, not every frame", async () => {
  let down = true;
  const { streamer, asked, run, wait } = rig({
    fail: (key) => down && key === "0_0",
  });
  const tries = () => asked.filter((k) => k === "0_0").length;
  await run(256, 256, 100);
  assert.equal(tries(), 1);
  wait(2500);
  await run(256, 256, 5);
  assert.equal(tries(), 2);
  down = false;
  wait(10000);
  await run(256, 256, 60);
  assert.ok(streamer.tileAt(256, 256));
});

test("prime loads the ground at a destination before it resolves", async () => {
  const { streamer } = rig();
  await streamer.prime(5000, 300);
  assert.ok(streamer.tileAt(5000, 300));
  assert.equal(streamer.tileAt(BOUNDS.x0 * 9, 0), null);
});

test("prime asks again for a tile that failed, and gives up in the end", async () => {
  let faults = 2;
  const { streamer, asked } = rig({
    fail: (key) => key === "9_0" && faults-- > 0,
  });
  await streamer.prime(5000, 300);
  assert.ok(streamer.tileAt(5000, 300));
  assert.equal(asked.filter((k) => k === "9_0").length, 3);
  const cut = rig({ fail: () => true });
  await cut.streamer.prime(5000, 300);
  assert.equal(cut.streamer.tileAt(5000, 300), null);
});

test("however long the connection was gone, tiles come within seconds of it", async () => {
  let down = true;
  const { streamer, run, wait } = rig({ fail: () => down });
  for (let k = 0; k < 20; k++) {
    await run(256, 256, 3);
    wait(10000);
  }
  await run(256, 256, 3);
  down = false;
  wait(8000);
  await run(256, 256, 10);
  assert.ok(streamer.tileAt(256, 256));
});

test("priming survives updates from where the player still is", async () => {
  const arrived = [];
  const { streamer } = rig({
    fetchTile: (key, signal) =>
      new Promise((done, fail) => {
        arrived.push(() => done({ key }));
        signal.addEventListener("abort", () => fail(new Error("aborted")));
      }),
  });
  const primed = streamer.prime(5000, 300);
  streamer.update(0, 0);
  for (const arrive of arrived) arrive();
  await primed;
  assert.ok(streamer.tileAt(5000, 300));
  // Nobody went there after all.
  streamer.update(0, 0);
  assert.equal(streamer.tileAt(5000, 300), null);
});

// --- Traffic --------------------------------------------------------------
const make = () => ({
  position: {
    x: 0,
    y: 0,
    z: 0,
    set(x, y, z) {
      Object.assign(this, { x, y, z });
    },
  },
  rotation: {
    x: 0,
    y: 0,
    z: 0,
    set(x, y, z) {
      Object.assign(this, { x, y, z });
    },
  },
  userData: { half: 2 },
  visible: true,
});

const open = {
  streets,
  covers: isOpen,
  streamer: { tileAt: () => ({ ready: true }) },
  height: (x, z) => streets.surfaceAt(x, z)?.y ?? 0,
  clear: () => true,
};

test("street traffic keeps left, on the asphalt, and never overlaps", () => {
  const t = createStreetTraffic(open, make, { count: 20 }),
    { x, z } = SIGHTS[3];
  let off = 0,
    samples = 0,
    moved = 0,
    touching = 0;
  for (let k = 0; k < 3000; k++) {
    t.update(1 / 30, { x, y: 0, z }, [], { x: 0, z: -1 });
    if (k % 30) continue;
    const live = t.traffic.filter((c) => c.live);
    for (const [i, c] of live.entries()) {
      const q = c.root.position;
      samples++;
      moved += c.v > 1;
      if (!streets.paved(q.x, q.z)) off++;
      for (const d of live.slice(i + 1))
        if (overlap(box(c.root), box(d.root)) > 0.15) touching++;
    }
  }
  assert.ok(samples > 800, `${samples} samples`);
  assert.ok(moved / samples > 0.6, `${moved} of ${samples} moving`);
  assert.ok(off / samples < 0.01, `${off} of ${samples} off the road`);
  assert.ok(touching / samples < 0.01, `${touching} overlaps`);
  // Whatever its width, it has room between the middle and the kerb.
  for (const street of streets.streets)
    for (const wide of [0.39, 0.85, 1.2]) {
      const [from, to] = roadBand(street, wide);
      assert.ok(from > 0 && to >= from && to + wide < street.half);
    }
});

test("no vehicle appears in plain view before it is out of sight", () => {
  const t = createStreetTraffic(open, make, { count: 20, hidden: () => false }),
    { x, z } = SIGHTS[3],
    was = new Map();
  let appeared = 0;
  // Driving north fast enough to leave vehicles behind all the time.
  for (let k = 0; k < 2400; k++) {
    const pos = { x, y: 0, z: z - k };
    t.update(1 / 30, pos, [], { x: 0, z: -1 });
    for (const c of t.traffic) {
      const p = c.root.position,
        old = was.get(c),
        away = Math.hypot(p.x - pos.x, p.z - pos.z),
        jumped = !old || Math.hypot(p.x - old.x, p.z - old.z) > 20;
      was.set(c, c.live ? { x: p.x, z: p.z } : null);
      if (!c.live || !jumped || k < 60) continue;
      appeared++;
      if (pos.z - p.z > away * 0.55)
        assert.ok(away > 415, `appeared ${Math.round(away)} m ahead`);
    }
  }
  assert.ok(appeared > 20, `${appeared} appeared`);
});

test("the streets outside Fort are busy before the player drives out", () => {
  // Along the middle of each street that leaves Fort, at 40 km/h.
  for (const [x, z, dx, dz] of [
    [100, 0, 1, 0],
    [100, -84, 1, 0],
    [144, 100, 0, 1],
    [72, -100, 0, -1],
  ]) {
    const t = createStreetTraffic(open, make, { count: 26 }),
      was = new Map(),
      look = { x: dx, z: dz };
    let met = 0;
    for (let k = 0; k < 900; k++) {
      const far = Math.max(0, k - 60) * 0.37,
        pos = { x: x + dx * far, y: 0, z: z + dz * far };
      t.update(1 / 30, pos, [], look);
      for (const c of t.traffic) {
        const p = c.root.position,
          old = was.get(c),
          away = Math.hypot(p.x - pos.x, p.z - pos.z),
          ahead = (p.x - pos.x) * dx + (p.z - pos.z) * dz;
        was.set(c, c.live ? { x: p.x, z: p.z } : null);
        if (!c.live) continue;
        if (k > 600 && away < 250) met++;
        if (!old && k > 1 && ahead > away * 0.55)
          assert.ok(away > 415, `appeared ${Math.round(away)} m ahead`);
      }
    }
    assert.ok(met > 300, `${met} near the street from ${x}, ${z}`);
  }
});
