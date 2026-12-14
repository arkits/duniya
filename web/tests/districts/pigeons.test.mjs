import test from "node:test";
import assert from "node:assert/strict";
import { createPigeons } from "../../src/districts/pigeons.js";
import { clear, height, PLAZA, SPAWN } from "../../src/districts/gateway.js";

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
