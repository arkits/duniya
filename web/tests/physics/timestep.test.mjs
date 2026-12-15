import test from "node:test";
import assert from "node:assert/strict";
import { Object3D } from "three";
import { makeRoadClear } from "../../src/vehicles/collisions.js";
import { drive } from "../../src/vehicles/physics.ts";
import { createPhysics } from "../../src/physics/solver.js";
import { MAX_STEP, stepsFor } from "../../src/physics/timestep.ts";

test("long frames are cut up, frames of 60 Hz and faster stay whole", () => {
  assert.equal(stepsFor(0), 1);
  assert.equal(stepsFor(1 / 144), 1);
  assert.equal(stepsFor(1 / 60), 1);
  assert.equal(stepsFor(0.0172), 1); // a late frame on a 60 Hz display
  assert.equal(stepsFor(1 / 50), 2);
  assert.equal(stepsFor(1 / 30), 2);
  assert.equal(stepsFor(1 / 20), 3);
  for (let dt = 0.001; dt <= 0.05; dt += 0.001)
    assert.ok(dt / stepsFor(dt) <= MAX_STEP * 1.06, `${dt}`);
});

function vehicle(x, z, yaw = 0) {
  const c = new Object3D();
  c.userData.half = 1.19;
  c.position.set(x, 0.015, z);
  c.rotation.y = yaw;
  return c;
}

// How far a car hit at v m/s ends up from where it was parked.
function ram(hz, { v, offset, yaw }) {
  const car = vehicle(0, 60),
    parked = vehicle(offset, 30, yaw),
    cars = [car, parked];
  const canMove = ({ x, z }, r) =>
    Math.abs(x) < 200 - r && Math.abs(z) < 300 - r;
  const roadClear = makeRoadClear({ cars, traffic: [], canMove });
  const physics = createPhysics({ cars, roadClear });
  const steps = stepsFor(1 / hz),
    dt = 1 / hz / steps;
  for (let i = 0; i < 5 * hz * steps; i++) {
    v = drive(car, v, dt, new Set(), roadClear);
    v = physics.step(dt, { active: car, speed: v });
  }
  return Math.hypot(parked.position.x - offset, parked.position.z - 30);
}

test("a crash is as hard at 20 and 30 FPS as at 60", () => {
  // Whole 30 FPS frames shoved the first of these half as far.
  for (const hit of [
    { v: 15, offset: 0.7, yaw: 0.2 },
    { v: 10, offset: 0, yaw: 0 },
    { v: 20, offset: 0.5, yaw: 1.2 },
    { v: 25, offset: -0.4, yaw: 0 },
  ]) {
    const smooth = ram(60, hit);
    assert.ok(smooth > 1);
    for (const hz of [20, 30]) {
      const slow = ram(hz, hit);
      assert.ok(
        Math.abs(slow - smooth) < 0.02 * smooth,
        `${hz} FPS: ${slow.toFixed(2)} m, 60 FPS: ${smooth.toFixed(2)} m`,
      );
    }
  }
});
