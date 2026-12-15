import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createPigeons } from "../../src/districts/pigeons.ts";
import {
  createGateway,
  clear,
  height,
  PLAZA,
  SPAWN,
} from "../../src/districts/gateway.ts";

const safe = (x, z) => height(x, z) === PLAZA && clear(x, z, 0.2);
function flock() {
  let seed = 42;
  return createPigeons(
    safe,
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  );
}

test("undisturbed feeding grounds stay quiet past the old takeoff timers", () => {
  const { birds, update } = flock();
  assert.equal(birds.length, 149);
  for (let i = 0; i < 1200; i++) {
    update(1 / 30, SPAWN);
    assert.ok(birds.every((b) => !b.flight && !b.height));
  }
});

test("a handful draws nearby birds in to peck, but they still flee an approaching player", () => {
  const { birds, update, feed } = flock();
  const x = -88.5,
    z = -95.4;
  feed(x, z);
  const group = birds.filter((b) => b.food);
  assert.ok(group.length >= 3 && group.length <= 7);
  for (const b of group) {
    assert.ok(Math.hypot(b.x - x, b.z - z) < 2.35);
    assert.ok(safe(b.food.x, b.food.z));
  }
  const distance = () =>
    group.reduce((sum, b) => sum + Math.hypot(b.x - x, b.z - z), 0);
  const before = distance();
  const pecking = new Set();
  for (let i = 0; i < 90; i++) {
    update(1 / 30, SPAWN);
    for (const b of group) {
      assert.ok(!b.flight && safe(b.x, b.z));
      if (b.pitch > 0.5 && Math.hypot(b.x - x, b.z - z) < 0.7) pecking.add(b);
    }
  }
  assert.ok(distance() < before * 0.8 && pecking.size >= 2);
  for (let i = 0; i < 32; i++) update(1 / 30, SPAWN);
  assert.ok(birds.every((b) => !b.food));
  feed(x, z);
  const nearest = birds.find((b) => b.food && Math.hypot(b.x - x, b.z - z) < 1);
  update(1 / 30, { x, z });
  assert.ok(nearest.flight && !nearest.food);
});

test("a local disturbance spreads, birds escape outwards and settle around a lingering player", () => {
  const { birds, update } = flock();
  const player = { x: -62, z: -127 };
  update(1 / 60, player);
  const launched = birds.filter((b) => b.flight);
  assert.ok(launched.length > 0 && launched.length < 70);
  for (const b of launched)
    assert.ok(b.vx * (b.x - player.x) + b.vz * (b.z - player.z) > 0);
  for (let i = 0; i < 30; i++) update(1 / 60, player);
  assert.ok(birds.filter((b) => b.flight).length > launched.length);
  assert.ok(birds.slice(70).every((b) => !b.flight));
  for (let i = 0; i < 420; i++) update(1 / 30, player);
  for (const b of birds) {
    assert.equal(b.height, 0);
    assert.ok(safe(b.x, b.z));
    assert.ok(Math.hypot(b.x - player.x, b.z - player.z) > b.shy);
  }
});

test("sprinting startles birds farther away without triggering them on fast travel", () => {
  const count = (speed) => {
    const { birds, update } = flock();
    update(1 / 60, { x: -88.5, z: -90 + speed / 60 });
    update(1 / 60, { x: -88.5, z: -90 });
    return birds.filter((b) => b.flight).length;
  };
  assert.ok(count(5.5) > count(1.85));
  assert.equal(count(5000), count(0));
});

test("feeding brings the beak to the stone and walking keeps a supporting foot down", async () => {
  const scene = new T.Scene();
  const g = await createGateway(scene);
  const heads = scene.getObjectByName("Pigeon heads");
  const feet = scene.getObjectByName("Pigeon feet");
  const m = new T.Matrix4(),
    bill = new T.Vector3();
  let lowest = Infinity,
    highest = -Infinity,
    step = 0;
  for (let tick = 0; tick < 50; tick++) {
    g.update(1 / 30, tick / 30);
    for (let i = 0; i < heads.count; i++) {
      heads.getMatrixAt(i, m);
      bill.set(0, 0.092, 0.151).applyMatrix4(m);
      lowest = Math.min(lowest, bill.y - PLAZA);
      highest = Math.max(highest, bill.y - PLAZA);
      feet.getMatrixAt(2 * i, m);
      const left = m.elements[13] - PLAZA;
      feet.getMatrixAt(2 * i + 1, m);
      const right = m.elements[13] - PLAZA;
      assert.ok(Math.abs(Math.min(left, right)) < 1e-5);
      step = Math.max(step, Math.abs(left - right));
    }
  }
  assert.ok(
    lowest > -0.01 && lowest < 0.015 && highest > 0.18,
    [lowest, highest].join(","),
  );
  assert.ok(step > 0.01);
});
