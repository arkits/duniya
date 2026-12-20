import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  ekta,
  gate,
  dropOff,
  steps,
} from "../../src/world/open/ekta-layout.ts";
import { loadMap } from "./load-map.mjs";

test("Ekta Marg connects Aarey Colony Road to the lake loop and the gallery stairs", async (t) => {
  const open = await loadMap(t);
  const { streets } = open;
  await open.prime(dropOff.x, dropOff.z);
  open.update(dropOff.x, dropOff.z, 0, 0, 1000);
  const route = streets.streets.filter((s) => s.name === "Ekta Marg");
  const access = route.find((s) => s.a !== s.b);
  const loop = route.find((s) => s.a === s.b);
  assert.equal(access.b, loop.a);
  assert.ok(streets.at(access.a).some((s) => s.name === "Aarey Colony Road"));
  for (const road of route) {
    for (let i = 0; i < road.length; i++) {
      const p = streets.along(road, i);
      assert.ok(open.clear(p, 1.2, true), "car blocked at " + i);
      assert.ok(
        Math.abs(open.height(p.x, p.z) - p.y) < 0.25,
        "road level at " + i,
      );
    }
  }
  const x = ekta.x;
  let last = open.height(x, dropOff.z);
  for (let z = dropOff.z; z > ekta.z + 33; z -= 0.25) {
    const y = open.height(x, z);
    assert.ok(open.clear({ x, y, z }, 0.4), "walk blocked at " + z);
    assert.ok(Math.abs(y - last) < 0.2, "step at " + z);
    last = y;
  }
  assert.equal(last, ekta.y + steps.rise);
  assert.equal(open.clear({ x, z: gate.z }, 1, true), false);
  assert.equal(open.clear({ x: x + 14, z: gate.z }, 0.4), false);
  assert.equal(open.clear({ x: x + 6.65, z: ekta.z + 128 }, 0.4), false);
  assert.ok(open.lake(x, ekta.z + 128) > 0);
  assert.ok(open.lake(x, ekta.z + 128) < open.height(x, ekta.z + 128));
});

test("the bronze stands 182 m tall on a 58 m plinth from both sides of the tile boundary", async (t) => {
  const open = await loadMap(t);
  const { x, z, y, sight } = ekta;
  await open.prime(sight.x, sight.z);
  for (const v of [sight.z, z + 61, sight.z]) {
    open.update(x, v, 0, 0, 1000);
    const figures = open.root.getObjectsByProperty("name", "Statesman");
    assert.equal(figures.length, 1);
    const figure = figures[0];
    figure.updateWorldMatrix(true, false);
    const bounds = new T.Box3().setFromObject(figure);
    assert.ok(Math.abs(bounds.min.y - y - 58) < 0.01);
    assert.ok(Math.abs(bounds.max.y - bounds.min.y - 182) < 0.01);
    assert.equal(
      open.root.getObjectsByProperty("name", "Inscription").length,
      2,
    );
    assert.ok(figure.material.map);
    assert.ok(figure.geometry.attributes.color);
  }
});
