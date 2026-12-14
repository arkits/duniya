import { test } from "node:test";
import assert from "node:assert/strict";
import {
  placeCommuters,
  startCommute,
  stepCommute,
} from "../../src/crowd/commuters.js";

function actor(z, dir) {
  const h = { dir, root: { position: { x: 10, z }, rotation: { y: 0 } } };
  startCommute(h, 0);
  return h;
}
const far = { x: 70, z: 100 };
test("head-on commuters take separate passing lanes and rejoin the route", () => {
  const pair = [actor(-2, 1), actor(2, -1)];
  for (let i = 0; i < 360; i++) {
    for (const h of pair) stepCommute(h, 1 / 60, far, pair, [], () => true);
    const [a, b] = pair.map((h) => h.root.position);
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.57);
  }
  for (const h of pair) {
    assert.ok(h.root.position.z * h.dir > 3);
    assert.ok(Math.abs(h.root.position.x - 10) < 0.05);
  }
});

test("a visitor blocking the pavement is passed, and a dead end makes the walker turn back", () => {
  const h = actor(-2, 1),
    visitor = { x: 10, z: 0 };
  let passed = false;
  for (let i = 0; i < 720; i++) {
    stepCommute(h, 1 / 60, far, [h], [visitor], (x, z) => z < 3);
    const { x, z } = h.root.position;
    assert.ok(z < 3);
    assert.ok(Math.hypot(x - 10, z) > 0.54);
    passed ||= z > 2.9;
  }
  assert.ok(passed && h.dir === -1 && h.root.position.z < 0);
});

test("a shop visitor starts clear of the counter and existing residents", () => {
  const pair = [actor(0, 0), actor(0, 1)];
  const guest = { x: 10, z: 0.5 };
  placeCommuters(pair, [guest], (x, z) => z > 0.1);
  const [a, b] = pair.map((h) => h.root.position);
  for (const p of [a, b]) {
    assert.ok(p.z > 0.1 && Math.abs(p.x - 10) <= 0.86);
    assert.ok(Math.hypot(p.x - guest.x, p.z - guest.z) >= 0.65);
  }
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.65);
});
