import test from "node:test";
import assert from "node:assert/strict";
import { settleOn } from "../../src/vehicles/suspension.ts";
import { bowl, hump } from "../../src/world/road-bumps.ts";

const DT = 1 / 60;
const car = () => ({
  position: { x: 0, y: 0.015, z: 0 },
  rotation: { x: 0, y: 0, z: 0, order: "XYZ" },
  userData: { wheelbase: 2.6, halfWidth: 0.85 },
});
/** Drives north over `at` and says how high it went and how it felt. */
function cross(at, speed, root = car()) {
  let high = -Infinity,
    low = Infinity,
    jolt = 0;
  root.position.z = 12;
  settleOn(root, at, { at }, DT);
  while (root.position.z > -25) {
    root.position.z -= speed * DT;
    settleOn(root, at, { at }, DT); // the height of a road has its bumps in it
    high = Math.max(high, root.position.y);
    low = Math.min(low, root.position.y);
    jolt = Math.max(jolt, root.userData.ride.jolt);
  }
  return { high, low, jolt, root };
}
const breaker = (_x, z) => 0.1 * hump(z / 1.2);
const pothole = (_x, z) => -0.08 * bowl(Math.abs(z) / 0.5);

test("without bumps it follows the slope of the road", () => {
  const root = car();
  settleOn(root, (_x, z) => -0.1 * z, null);
  assert.ok(Math.abs(root.position.y - 0.015) < 1e-9);
  assert.ok(Math.abs(root.rotation.x - Math.atan(0.1)) < 1e-9);
  assert.equal(root.userData.ride, undefined);
});

test("a breaker is gentle at a crawl and a jolt at speed", () => {
  const slow = cross(breaker, 2.5),
    fast = cross(breaker, 18);
  assert.ok(slow.jolt < 0.3, `jolt ${slow.jolt}`);
  assert.ok(fast.jolt > 1, `jolt ${fast.jolt}`);
  for (const { root } of [slow, fast]) {
    assert.ok(Math.abs(root.position.y - 0.015) < 1e-6, "back on the road");
    assert.ok(Math.abs(root.rotation.x) < 1e-6);
  }
  assert.ok(fast.high < 0.2, "it does not take off");
});

test("a slow car drops into a pothole that a fast one clears", () => {
  const slow = cross(pothole, 2),
    fast = cross(pothole, 22);
  assert.ok(slow.low < -0.02, `down to ${slow.low}`);
  assert.ok(fast.low > slow.low + 0.015);
});

test("one wheel in a hole leans the car towards it", () => {
  const root = car();
  const at = (x) => (x < 0 ? -0.08 : 0);
  settleOn(root, at, { at });
  assert.ok(root.userData.ride.roll > 0.03);
});

test("a car put somewhere else starts afresh", () => {
  const { root } = cross(breaker, 18);
  root.position.z = 0;
  const at = () => 0.1;
  settleOn(root, at, { at }, DT);
  assert.equal(root.userData.ride.jolt, 0);
  assert.ok(Math.abs(root.position.y - 0.115) < 1e-9);
});
