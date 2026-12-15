import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { SIGHTS, FOOTPATH, isOpen } from "../../src/world/open/geo.js";
import { createOpenWorld } from "../../src/world/open/index.js";
import { createKit } from "../../src/world/open/mesh.js";
import { scatter } from "../../src/world/open/scatter.js";
import { createStreets } from "../../src/world/open/streets.js";
import { decodeTile } from "../../src/world/open/tile.js";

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
  const kinds = new Set();
  for (const key of map.tiles) {
    const tile = readTile(key);
    for (const p of scatter(tile, streets, key, free).furniture) {
      kinds.add(p.kind);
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
  assert.deepEqual(
    kinds,
    new Set(["shelter", "kiosk", "bench", "bins", "cabinet"]),
  );
});

test("fine blocks build once on approach, hide at distance and retire with the tile", () => {
  const key = "0_-9",
    tile = readTile(key);
  Object.assign(tile, scatter(tile, streets, key, free));
  const kit = createKit({
    textures: { sprays: new T.Texture() },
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

test("furniture blocks movement while all ten fast-travel spots stay clear", async (t) => {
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
  const open = await createOpenWorld(new T.Scene(), {
    quality: "low",
    seaMaterial: new T.MeshBasicMaterial(),
  });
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
