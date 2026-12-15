import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createPatrolLights } from "../../src/vehicles/patrol-lights.js";
import {
  PROGRAMMES,
  beaconLevels,
  dressBeacons,
  patrolTemplate,
} from "../../src/vehicles/patrol-suv.js";

test("the bar runs every programme and lights all three lamps", () => {
  for (const [length] of PROGRAMMES.flat()) assert.ok(length >= 0.05);
  const peak = [0, 0, 0],
    seen = new Set();
  for (let t = 0; t < 12; t += 1 / 60) {
    const levels = beaconLevels(t);
    seen.add(levels.join());
    levels.forEach((k, i) => (peak[i] = Math.max(peak[i], k)));
  }
  assert.deepEqual(peak, [1, 1, 1]);
  assert.ok(seen.size >= 5);
});

test("calm bars fade without strobing", () => {
  let last = beaconLevels(0, true);
  for (let t = 0; t < 8; t += 1 / 60) {
    const next = beaconLevels(t, true);
    assert.ok(Math.abs(next[0] - last[0]) < 0.05);
    assert.equal(next[2], 0);
    last = next;
  }
});

test("the nearest SUVs get the real lights and the pool stays fixed", async () => {
  const scene = new T.Scene(),
    template = await patrolTemplate({});
  const cops = [60, 10, 30].map((x) => {
    const root = template.scene.clone();
    root.position.set(x, 0, 0);
    scene.add(root);
    return { root, live: true, livery: dressBeacons(root, 0) };
  });
  const before = scene.children.length;
  const street = createPatrolLights(scene, cops, { lights: 2 });
  assert.equal(scene.children.length, before + 3);
  const lights = scene.children.filter((o) => o.isPointLight),
    glow = scene.getObjectByName("PatrolGlow");
  for (const c of cops) c.livery.update(0.01);
  const pos = new T.Vector3(),
    eye = new T.Vector3(0, 2, 20);
  street.update(pos, eye);
  assert.ok(Math.abs(lights[0].position.x - 10) < 2);
  assert.ok(Math.abs(lights[1].position.x - 30) < 2);
  assert.ok(lights[0].color.r > 100 && lights[0].color.b < 20);
  // Seen from behind: one red lens each, no headlamps.
  assert.equal(glow.geometry.instanceCount, 3);
  street.update(pos, eye.set(0, 2, -20));
  assert.equal(glow.geometry.instanceCount, 6);
  for (const c of cops) c.live = false;
  street.update(pos, eye);
  assert.equal(glow.visible, false);
  assert.ok(lights.every((l) => l.visible && l.intensity === 0));
});
