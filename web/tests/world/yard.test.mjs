import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { ownInstances, ownersOf } from "../../src/physics/props.ts";
import { hideBroken, lift, lower } from "../../src/render/owned.ts";
import { splitBatches } from "../../src/render/culling.js";
import { marketStreet } from "../../src/world/market.js";
import { createYard } from "../../src/world/yard.ts";
import {
  furnitureHeight,
  ledgeTop,
  solidAt,
  tieSolids,
} from "../../src/world/grounding.js";

test("a cart takes its posts and drawing with it, but not the fruit", () => {
  const posts = [],
    yard = createYard(posts),
    owned = new Map();
  const note = (geo) => {
    const list = owned.get(geo) ?? [];
    list.push(yard.owner);
    owned.set(geo, list);
  };
  marketStreet({
    box: () => note("box"),
    beam: () => note("beam"),
    put: (geo) => note(geo),
    posts,
    art: { posters: [] },
    declare: yard.declare,
  });
  const carts = yard.props.filter((p) => p.kind === "cart");
  assert.equal(carts.length, yard.props.length);
  assert.ok(carts.length > 10);
  for (const cart of carts)
    assert.equal(posts.filter((p) => p[4] === cart).length, 10);
  // Trees and cable poles belong to nobody.
  assert.ok(posts.some((p) => !p[4]));
  const fruit = [...owned.keys()].find((g) => g?.userData?.prop === "fruit");
  assert.ok(owned.get(fruit).every((o) => o === null));
  assert.deepEqual(
    fruit.userData.beds.map((b) => b.prop),
    carts,
  );
});

test("props keep their instances when a batch is split for culling", () => {
  const yard = createYard([]),
    list = [];
  for (let i = 0; i < 200; i++)
    list.push(yard.declare("bin", i * 5, 0, { w: 1, d: 1, h: 1 }, () => {}));
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(0.5, 32, 24),
    new T.MeshStandardMaterial(),
    200,
  );
  list.forEach((p, i) =>
    mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(p.x, 0, 0)),
  );
  ownInstances(mesh, list);
  const scene = new T.Scene();
  scene.add(mesh);
  splitBatches([scene]);
  assert.ok(mesh.userData.split, "was split");
  yard.gather(scene);
  for (const prop of [list[0], list[120], list[199]]) {
    const parts = yard.take(prop);
    assert.equal(parts.length, 1);
    assert.equal(parts[0].matrix.elements[12], prop.x);
    assert.equal(yard.take(prop).length, 0, "only once");
    yard.mend(prop);
    assert.equal(yard.take(prop).length, 1);
  }
});

test("a batch built later leaves out what is broken", () => {
  const props = [0, 1].map((x) => ({ kind: "bin", x, broken: x === 1 }));
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(),
    2,
  );
  for (const i of [0, 1])
    mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(i, 0, 0));
  ownInstances(mesh, props);
  hideBroken(mesh);
  const size = (i) => mesh.instanceMatrix.array[i * 16];
  assert.deepEqual([size(0), size(1)], [1, 0]);
  lower(mesh, 1);
  assert.deepEqual([size(0), size(1)], [1, 1]);
  assert.equal(ownersOf(mesh)[1], props[1]);
  assert.ok(lift(mesh, 0));
});

test("a broken bench is neither in the way nor anything to stand on", () => {
  // The bench of grounding.js at the first bay of the promenade.
  const x = -11.789,
    z = 17,
    bench = { kind: "bench", x, z };
  tieSolids([bench]);
  assert.ok(solidAt(x, z, 0.2));
  assert.ok(furnitureHeight(x, z, 0.2, 2) > 1);
  assert.ok(ledgeTop(x, z) > 1);
  bench.broken = true;
  assert.ok(!solidAt(x, z, 0.2));
  assert.equal(furnitureHeight(x, z, 0.2, 2), 0);
  assert.equal(ledgeTop(x, z), 0);
  bench.broken = false;
  assert.ok(solidAt(x, z, 0.2));
  tieSolids([]);
});
