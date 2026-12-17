import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  fitJunctions,
  greenLight,
  signalAspect,
} from "../../src/world/fort-junctions.ts";
import { ownInstances, ownersOf } from "../../src/physics/props.ts";
import { createTraffic } from "../../src/vehicles/traffic.ts";

test("all forty approaches have paired heads in step with traffic permissions", () => {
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
      for (const d of [axis, axis + 2]) {
        assert.equal(greenLight(72, 0, d, t), expected === 2);
        assert.equal(greenLight(0, 0, d, t), true);
      }
    }
  }
});

test("an older red queue does not block green traffic, and both approaches advance", () => {
  let seconds = 0;
  const simulation = createTraffic(() => new T.Group(), {
    count: 26,
    avenues: [0, 72, 144],
    streets: [-84, 0, 84],
    seed: 1911,
    greenLight,
    updateLights: (t) => (seconds = t),
    stuckTime: 40,
  });
  const entered = [0, 0];
  const last = new Map();
  for (let k = 0; k < 60 * 35; k++) {
    simulation.update(1 / 60, { x: 66, z: 22 });
    for (const car of simulation.traffic) {
      const t = car.turn;
      if (t && t.node === "1,1" && last.get(car) !== t) {
        assert.ok(greenLight(72, 0, t.din, seconds));
        entered[t.din % 2]++;
      }
      last.set(car, t);
    }
  }
  assert.ok(
    entered.every((n) => n > 0),
    String(entered),
  );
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
