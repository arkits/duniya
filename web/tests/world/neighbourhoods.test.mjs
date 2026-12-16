// The planting, animals, market yard and lakefront around the map pins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { districtFolk } from "../../src/crowd/district-folk.ts";
import {
  createStreetParking,
  parkingBays,
} from "../../src/vehicles/street-parking.ts";
import { districts } from "../../src/world/open/district-layout.ts";
import { HARBOUR } from "../../src/world/open/district-layout.ts";
import { ships } from "../../src/world/open/docks.ts";
import { moodAt } from "../../src/world/open/moods.ts";
import { plumes } from "../../src/world/open/plumes.ts";
import { flocks } from "../../src/world/open/gulls.ts";
import { SEA_LEVEL } from "../../src/render/atmosphere.ts";
import { animals } from "../../src/world/open/fauna.ts";
import { prepareLandmarks } from "../../src/world/open/landmarks.ts";
import { createKit } from "../../src/world/open/mesh.ts";
import { lakeSeats, lakeWalk, pier } from "../../src/world/open/pier-layout.ts";
import { forestDepth, planting } from "../../src/world/open/planting.ts";
import { scatter } from "../../src/world/open/scatter.ts";
import {
  autoRank,
  marketStalls,
  station,
  yardLevel,
} from "../../src/world/open/station-layout.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile, groundAt } from "../../src/world/open/tile.ts";
import { createOpenWorld } from "../../src/world/open/index.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const streets = createStreets(map);
const keyAt = (p) => Math.floor(p.x / 512) + "_" + Math.floor(p.z / 512);
function readTile(key) {
  const b = readFileSync(new URL("tiles/" + key + ".bin", dir));
  return prepareLandmarks(
    decodeTile(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      ...key.split("_").map(Number),
    ),
  );
}
function loadMap(t) {
  t.mock.method(T.TextureLoader.prototype, "loadAsync", async (url) => {
    assert.ok(readFileSync(new URL(".." + url, dir)).length > 0, url);
    return new T.Texture();
  });
  t.mock.method(T.ImageLoader.prototype, "loadAsync", async () => ({}));
  t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response(readFileSync(new URL(url.slice("/mumbai/".length), dir))),
  );
  return createOpenWorld(new T.Scene(), {
    quality: "low",
    seaMaterial: new T.MeshBasicMaterial(),
  });
}
async function visit(open, p) {
  await open.prime(p.x, p.z);
  for (let i = 0; i < 7; i++) open.update(p.x, p.z);
}
const find = (id) =>
  id === pier.id ? pier : districts.find((s) => s.id === id);
function at(s, u, v) {
  const cos = Math.cos(s.yaw),
    sin = Math.sin(s.yaw);
  return { x: s.x + u * cos + v * sin, z: s.z - u * sin + v * cos };
}

test("planting stays off the carriageway and fills the woods at Aarey", () => {
  const count = {};
  for (const key of map.tiles)
    for (const p of planting(readTile(key))) {
      count[p.kind] = (count[p.kind] ?? 0) + 1;
      assert.ok(Number.isFinite(p.y));
      if (p.kind === "shaft") continue;
      const on = streets.surfaceAt(p.x, p.z);
      assert.ok(!on || on.kerb, `${p.kind} at ${p.x},${p.z}`);
    }
  assert.ok(count.bamboo > 12 && count.fern > 150 && count.shaft > 4);
  const { x, z } = find("aarey");
  assert.equal(forestDepth(x, z), 1);
  assert.equal(forestDepth(x + 280, z), 0);
});

test("animals keep clear of traffic, walls and one another", async (t) => {
  const open = await loadMap(t);
  for (const id of new Set(animals.map((a) => a.site))) {
    const s = find(id);
    await visit(open, s);
    const herd = animals.filter((a) => a.site === id);
    for (const [i, a] of herd.entries()) {
      const p = at(s, a.u, a.v),
        on = open.streets.surfaceAt(p.x, p.z);
      const label = `${a.kind} ${id} ${a.u},${a.v}`;
      assert.ok(!on || on.kerb, label);
      if (a.lift == null)
        assert.ok(open.clear({ ...p, y: open.height(p.x, p.z) }, 0.25), label);
      for (const b of herd.slice(i + 1))
        assert.ok(Math.hypot(a.u - b.u, a.v - b.v) > 0.5, label);
      for (const f of districtFolk())
        assert.ok(
          a.lift != null || Math.hypot(f.x - p.x, f.z - p.z) > 0.9,
          label + " meets a person",
        );
    }
  }
});

test("stallholders, friends and the watchman stand on clear ground", async (t) => {
  const open = await loadMap(t),
    folk = districtFolk();
  let here = null;
  for (const [i, f] of folk.entries()) {
    const key = keyAt(f);
    if (key !== here) await visit(open, f);
    here = key;
    const label = `${f.role} ${i} at ${f.x.toFixed(1)},${f.z.toFixed(1)}`;
    assert.ok(open.clear({ ...f, y: open.height(f.x, f.z) }, 0.25), label);
    const on = open.streets.surfaceAt(f.x, f.z);
    assert.ok(!on || on.kerb, label);
    if (f.server == null) continue;
    const s = folk[f.server];
    assert.equal(s.role, "vendor");
    const toward =
      (s.x - f.x) * Math.sin(f.yaw) + (s.z - f.z) * Math.cos(f.yaw);
    assert.ok(toward > 1.5 && toward < 4, label);
  }
  assert.equal(
    folk.filter((f) => f.role === "vendor").length,
    marketStalls.length,
  );
});

test("the Borivali market can be walked from end to end", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  let y = open.height(station.x - 22.5, station.z + 44);
  for (let v = 44; v > -36; v -= 0.2) {
    const p = { x: station.x - 22.5, z: station.z + v, y };
    const h = open.height(p.x, p.z);
    assert.ok(open.clear(p, 0.4), "blocked at " + v);
    assert.ok(Math.abs(h - y) < 0.1, "step at " + v);
    assert.ok(Math.abs(h - station.y - yardLevel(v)) < 0.12, "level at " + v);
    y = h;
  }
  for (const s of marketStalls)
    assert.ok(
      !open.clear(
        { x: station.x + s.u, z: station.z + s.v, y: station.y + 0.2 },
        0.3,
      ),
    );
});

test("autos wait in their rank without parking on one another", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  const cars = [],
    autos = [];
  const parking = createStreetParking(
    open,
    [],
    cars,
    (i, rank) => {
      const car = new T.Group();
      if (rank) autos.push(car);
      return car;
    },
    false,
    autoRank,
  );
  parking.update({ x: station.x - 20, z: station.z }, null, []);
  assert.equal(autos.length, autoRank.length);
  for (const a of autos)
    for (const b of cars)
      if (a !== b) assert.ok(a.position.distanceTo(b.position) > 2.9);
  assert.ok(parkingBays(open.streets, []).every((b) => !b.rank));
});

test("the Powai lakefront is level from the bank to the railing", async (t) => {
  const open = await loadMap(t);
  await visit(open, pier);
  const z = pier.z - 4;
  for (let u = lakeWalk.west + 1; u < lakeWalk.east - 1; u += 0.25) {
    const p = { x: pier.x + u, z, y: pier.y };
    assert.equal(open.height(p.x, p.z), pier.y);
    assert.ok(open.clear(p, 0.4), "blocked at " + u);
  }
  const rail = (u) => ({
    x: pier.x + u,
    y: pier.y,
    z: pier.z - lakeWalk.depth - 0.4,
  });
  assert.ok(!open.clear(rail(-30), 0.36), "the lake is fenced off");
  for (const u of lakeSeats)
    assert.ok(!open.clear({ x: pier.x + u, y: pier.y, z: pier.z - 1.2 }, 0.2));
});

test("distant woods trade leaf cards for solid crowns", () => {
  const aarey = find("aarey"),
    key = keyAt(aarey),
    tile = readTile(key);
  Object.assign(
    tile,
    scatter(tile, streets, key, () => false),
  );
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const group = kit.build(tile, 2, key);
  const shown = (material) =>
    group.children
      .filter((m) => m.isInstancedMesh && m.material === material && m.visible)
      .reduce((n, m) => n + m.count, 0);
  kit.focus(aarey.x, aarey.z);
  const near = shown(kit.materials.leaves);
  assert.ok(near > 0);
  kit.focus(aarey.x + 2000, aarey.z);
  assert.ok(shown(kit.materials.leaves) > near);
  const names = new Set(group.children.map((m) => m.name));
  for (const n of ["planting-bamboo", "planting-fern", "animal-cow"])
    assert.ok(names.has(n), n);
  kit.retire(group);
});

test("the low sun belongs to the west coast and Powai, and fades before Fort", () => {
  const mood = (id, y = 2) => moodAt(find(id).x, y, find(id).z);
  for (const id of ["juhu", "carter", "worli", "powai"])
    assert.ok(mood(id).golden > 0.7, id);
  for (const id of ["dharavi", "aarey", "borivali", "malabar", "trombay"])
    assert.equal(mood(id).golden, 0, id);
  assert.deepEqual(moodAt(0, 0, 0), { forest: 0, golden: 0, lookout: 0 });
  assert.equal(mood("trombay", 118).lookout, 1);
  assert.equal(mood("trombay", 20).lookout, 0);
  // No visible jump anywhere on the way out.
  const { x, z } = find("juhu");
  for (let d = 0; d < 600; d += 4)
    assert.ok(
      Math.abs(moodAt(x + d, 2, z).golden - moodAt(x + d + 4, 2, z).golden) <
        0.02,
    );
});

test("the Trombay docks open onto deep water without a tear between tiles", () => {
  const docks = find("harbour"),
    tiles = new Map();
  const load = (x, z) => {
    const key = keyAt({ x, z });
    if (!tiles.has(key)) tiles.set(key, readTile(key));
    return tiles.get(key);
  };
  for (let u = -140; u <= 140; u += 20)
    for (let v = HARBOUR.quay - 18; v > -210; v -= 20) {
      const p = at(docks, u, v),
        tile = load(p.x, p.z);
      assert.ok(groundAt(tile, p.x, p.z) < SEA_LEVEL - 1.5, `${u},${v}`);
      assert.ok(!streets.paved(p.x, p.z));
    }
  for (const s of ships)
    for (let d = -0.5; d <= 0.5; d += 0.1) {
      const p = at(
        docks,
        s.u + d * s.length * Math.cos(s.turn),
        s.v - d * s.length * Math.sin(s.turn),
      );
      assert.ok(
        groundAt(load(p.x, p.z), p.x, p.z) < SEA_LEVEL - 1,
        `ship at ${s.u},${s.v}`,
      );
    }
  // The apron behind the quay stays dry.
  const apron = at(docks, 0, -40);
  assert.ok(groundAt(load(apron.x, apron.z), apron.x, apron.z) > -0.3);
  const [a, b] = [load(3583, -2900), load(3585, -2900)];
  assert.notEqual(a, b);
  for (let z = -3060; z < -2570; z += 8)
    if (keyAt({ x: 3583, z }) === a.tx + "_" + a.tz)
      assert.ok(
        Math.abs(groundAt(a, 3584 - 1e-4, z) - groundAt(b, 3584, z)) < 0.02,
        "seam at " + z,
      );
});

test("spray breaks outside the sea walls and gulls keep to the shore", async (t) => {
  const open = await loadMap(t);
  const spray = plumes.filter((p) => p.kind === "spray");
  assert.equal(spray.length, 12);
  for (const p of spray) {
    await visit(open, p);
    assert.ok(!open.streets.surfaceAt(p.x, p.z));
    assert.ok(open.height(p.x, p.z) < p.y + 1.6, `${p.x},${p.z}`);
  }
  for (const f of flocks) assert.ok(find(f.site) && f.y > 6);
  assert.ok(plumes.some((p) => p.kind === "steam"));
});
