import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { SIGHTS, FOOTPATH, isOpen } from "../../src/world/open/geo.js";
import { createOpenWorld } from "../../src/world/open/index.js";
import { createKit } from "../../src/world/open/mesh.js";
import { scatter } from "../../src/world/open/scatter.js";
import { createStreets } from "../../src/world/open/streets.js";
import { groundPatches } from "../../src/world/open/groundcover.js";
import { decodeTile, groundAt } from "../../src/world/open/tile.js";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const streets = createStreets(map);
function readTile(key) {
  const b = readFileSync(new URL("tiles/" + key + ".bin", dir));
  return decodeTile(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    ...key.split("_").map(Number),
  );
}
const free = () => false;

test("street furniture faces traffic and leaves a continuous walking lane", () => {
  const kinds = new Set(),
    carts = [0, 0, 0];
  for (const key of map.tiles) {
    const tile = readTile(key);
    for (const p of scatter(tile, streets, key, free).furniture) {
      kinds.add(p.kind);
      if (p.kind === "cart") carts[Math.floor(p.variant * 3)]++;
      assert.ok(isOpen(p.x, p.z));
      for (const u of [-p.w / 2, 0, p.w / 2]) {
        for (const v of [-p.d / 2, 0, p.d / 2]) {
          const x = p.x + u * p.cos + v * p.sin,
            z = p.z - u * p.sin + v * p.cos;
          const on = streets.surfaceAt(x, z);
          assert.ok(on?.kerb, key);
          assert.ok(on.edge <= FOOTPATH - 1.55, key);
          assert.ok(Math.abs(on.y - p.y) < 0.1, key);
        }
      }
      assert.ok(streets.paved(p.x + p.sin * 3, p.z + p.cos * 3), key);
    }
  }
  assert.ok(
    carts.every((n) => n > 50),
    carts.join(", "),
  );
  assert.deepEqual(
    kinds,
    new Set(["shelter", "kiosk", "cart", "bench", "bins", "cabinet"]),
  );
});

test("fine blocks build once on approach, hide at distance and retire with the tile", () => {
  const key = "0_-9",
    tile = readTile(key);
  Object.assign(tile, scatter(tile, streets, key, free));
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const details = (group) =>
    group.children.filter((m) => m.material === kit.materials.detail);
  const coarse = kit.build(tile, 1, key);
  kit.focus(tile.ox, tile.oz);
  assert.equal(details(coarse).length, 0);
  kit.retire(coarse);
  const group = kit.build(tile, 2, key);
  assert.equal(details(group).length, 0);
  const { x, z } = tile.buildings[0];
  kit.focus(x, z);
  const first = details(group);
  assert.ok(first.length > 0);
  const shapes = new Set();
  for (const m of first) {
    assert.ok(m.isInstancedMesh && m.visible);
    assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    assert.equal(m.count, m.instanceColor.count);
    shapes.add(m.geometry.type);
  }
  for (const shape of ["BoxGeometry", "CylinderGeometry", "ConeGeometry"])
    assert.ok(shapes.has(shape), shape);
  kit.focus(x + 1000, z + 1000);
  assert.ok(first.every((m) => !m.visible));
  kit.focus(x, z);
  assert.ok(first.every((m, i) => m.visible && details(group)[i] === m));
  let disposed = 0;
  for (const m of first) m.addEventListener("dispose", () => disposed++);
  kit.retire(group);
  assert.equal(disposed, first.length);
  kit.focus(tile.ox + 256, tile.oz + 256);
  assert.equal(details(group).length, first.length);
});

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

test("furniture blocks movement while all ten street destinations stay clear", async (t) => {
  const open = await loadMap(t);
  let checked = 0;
  for (const sight of SIGHTS) {
    const p = open.kerbside(sight.x, sight.z);
    await open.prime(p.x, p.z);
    // Build the tiles touching the destination before checking collisions.
    for (let k = 0; k < 4; k++) open.update(p.x, p.z);
    assert.ok(open.clear(p, 0.4), sight.name);
    const tile = open.streamer.tileAt(p.x, p.z);
    for (const item of tile.furniture) {
      assert.equal(open.clear(item, 0.3), false, item.kind);
      assert.equal(
        open.clear({ ...item, y: item.y + item.h + 0.1 }, 0.3),
        true,
        item.kind,
      );
      checked++;
    }
  }
  assert.ok(checked > 100);
});

test("landmark pins face clear walks, solid exteriors and a flock over water", async (t) => {
  const open = await loadMap(t);
  assert.equal(open.landmarks.length, 5);
  for (const site of open.landmarks) {
    const { sight: p, name, approach } = site;
    await open.prime(p.x, p.z);
    // The basilica and pagoda walks cross tile boundaries.
    for (let k = 0; k < 6; k++) open.update(p.x, p.z);
    assert.ok(open.clear(p, 0.4), name);
    assert.equal(open.place(p.x, p.z), name);
    const tile = open.streamer.tileAt(site.x, site.z);
    assert.equal(tile.landmarks.length, 1, name);
    const models = open.root.getObjectsByProperty("name", name);
    for (const model of models)
      assert.ok(
        model.geometry.attributes.position.array.every(Number.isFinite),
        name,
      );
    if (site.wetland) {
      assert.equal(models.length, 2);
      const matrix = new T.Matrix4();
      let count = 0;
      for (const group of models) {
        for (let i = 0; i < group.count; i++) {
          group.getMatrixAt(i, matrix);
          const [x, y, z] = matrix.elements.slice(12, 15);
          assert.ok(open.height(tile.ox + x, tile.oz + z) < y);
          count++;
        }
      }
      assert.ok(count > 20);
      continue;
    }
    assert.equal(models.length, 1, name);
    const dir = { x: -Math.sin(p.yaw), y: 0, z: -Math.cos(p.yaw) };
    for (let d = 0; d < approach - site.yard; d++) {
      assert.ok(
        open.clear({ x: p.x + d * dir.x, z: p.z + d * dir.z }, 0.4),
        name + " at " + d,
      );
    }
    assert.equal(open.clear(site, 0.3), false, name);
    const hit = open.ray(
      { ...p, y: open.height(p.x, p.z) + 1.65 },
      dir,
      approach,
    );
    assert.ok(
      hit >= approach - site.yard && hit < approach,
      name + " at " + hit,
    );
  }
});

test("shore and hill plants follow terrain and keep off pavements at both detail levels", () => {
  // Juhu, Powai and Aarey. Cover the four quadrants of the atlas.
  const kinds = new Set();
  for (const [key, x, z] of [
    ["0_-12", 65, -6078],
    ["5_-14", 2953, -6909],
    ["4_-16", 2048, -7928],
  ]) {
    const tile = readTile(key);
    const patch = (low) =>
      groundPatches(
        tile,
        streets,
        Math.floor(x / 128) * 128,
        Math.floor(z / 128) * 128,
        128,
        low,
      );
    const high = patch(false),
      low = patch(true);
    assert.ok(low.plants.length > 0 && high.plants.length > low.plants.length);
    const positions = new Set(high.plants.map((p) => p.x + "," + p.z));
    for (const p of low.plants) assert.ok(positions.has(p.x + "," + p.z));
    for (const p of [...high.plants, ...high.stones]) {
      if (p.type != null) kinds.add(p.type);
      assert.equal(p.y, groundAt(tile, p.x, p.z));
      assert.ok(!streets.paved(p.x, p.z, null, FOOTPATH + p.width / 2));
      for (const lake of tile.lakes) {
        if (p.x >= lake.x0 && p.x < lake.x1 && p.z >= lake.z0 && p.z < lake.z1)
          assert.ok(p.y >= lake.y - 0.38);
      }
    }
  }
  assert.deepEqual(kinds, new Set([0, 1, 2, 3]));
});

test("ground plants stream in a forest block with no buildings and retire with it", () => {
  const key = "4_-16",
    tile = readTile(key);
  const atlas = new T.Texture();
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: atlas },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  Object.assign(tile, { buildings: [], posts: [], trees: [], furniture: [] });
  const group = kit.build(tile, 2, key);
  const plants = () => group.children.filter((m) => m.material.map === atlas);
  assert.equal(plants().length, 0);
  kit.focus(tile.ox + 64, tile.oz + 64);
  const first = plants();
  assert.ok(first.length > 0);
  let retired = 0;
  for (const m of first) {
    assert.ok(m.isInstancedMesh && m.visible);
    assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    assert.ok(m.geometry.attributes.flex.array.includes(0));
    m.addEventListener("dispose", () => retired++);
  }
  kit.focus(tile.ox + 1024, tile.oz);
  assert.ok(first.every((m) => !m.visible));
  kit.retire(group);
  assert.equal(retired, first.length);
});
