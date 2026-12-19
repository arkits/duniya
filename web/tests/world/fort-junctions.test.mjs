import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { fitJunctions, signalAspect } from "../../src/world/fort-junctions.ts";
import { ownInstances, ownersOf } from "../../src/physics/props.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createSignals } from "../../src/world/open/signals.ts";

const streets = createStreets(
  JSON.parse(
    readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
  ),
);

test("all forty approaches have paired heads in step with what traffic stops for", () => {
  const scene = new T.Scene(),
    posts = [];
  const makeCanvas = () => ({
    getContext: () => ({
      fillRect() {},
      strokeRect() {},
      fillText() {},
    }),
  });
  const lights = fitJunctions(scene, posts, makeCanvas, true);
  assert.equal(posts.length, 40);
  const signals = createSignals(streets),
    ahead = streets.fort.flatMap((street) =>
      [1, -1].flatMap((dir) => signals.ahead(street, dir) ?? []),
    );
  assert.equal(ahead.length, 40);
  // Each line is painted across the lane on the left, as the post stands.
  for (const light of ahead) {
    const [x, , z] = streets.nodes[light.node];
    assert.ok(Math.abs(Math.hypot(light.x - x, light.z - z) - 10.99) < 1e-3);
  }
  const color = new T.Color();
  for (const [t, ns, ew] of [
    [0, 0, 2],
    [12, 0, 1],
    [15, 0, 0],
    [16, 2, 0],
    [28, 1, 0],
    [31, 0, 0],
    [32, 0, 2],
  ]) {
    lights(t);
    signals.clock.value = t;
    for (const axis of [0, 1]) {
      const expected = axis ? ew : ns;
      const head = scene.children.find(
        (o) => o.material.name === (axis ? "SignalEast" : "SignalNorth"),
      );
      assert.equal(signalAspect(axis, t), expected);
      assert.equal(head.count, 120);
      for (let i = 0; i < head.count; i++) {
        head.getColorAt(i, color);
        assert.equal(
          Math.max(color.r, color.g, color.b) > 1,
          i % 3 === expected,
        );
      }
      for (const light of ahead)
        if (light.axis === axis) assert.equal(signals.aspect(light), expected);
    }
  }
});

test("taking the kerbs out of a batch leaves the other boxes to their owners", () => {
  const scene = new T.Scene(),
    batch = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({ roughness: 0.93 }),
      5,
    ),
    cart = { kind: "cart" },
    lamp = { kind: "fortLamp" },
    m = new T.Matrix4();
  const kerb = (x) => m.makeScale(1, 0.2, 0.29).setPosition(x, 0.1, 0),
    part = (x) => m.makeScale(1, 2, 1).setPosition(x, 1, 0);
  for (const [i, place] of [
    () => kerb(0),
    () => part(10),
    () => kerb(1),
    () => part(20),
    () => part(30),
  ].entries()) {
    batch.setMatrixAt(i, place());
    batch.setColorAt(i, new T.Color());
  }
  ownInstances(batch, [null, cart, null, null, lamp]);
  scene.add(batch);
  fitJunctions(
    scene,
    [],
    () => ({
      getContext: () => ({ fillRect() {}, strokeRect() {}, fillText() {} }),
    }),
    true,
  );
  assert.equal(batch.count, 3);
  assert.deepEqual(ownersOf(batch), [cart, null, lamp]);
  batch.getMatrixAt(2, m);
  assert.equal(m.elements[12], 30);
});
