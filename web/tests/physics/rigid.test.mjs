import test from "node:test";
import assert from "node:assert/strict";
import { Object3D } from "three";
import {
  closestSegments,
  massOf,
  restitution,
  solveContact,
  tyreFriction,
} from "../../src/physics/rigid.js";
import { createGrid } from "../../src/physics/grid.js";

const body = (x, z, vx, vz, mass = 1000, inertia = 2000) => ({
  x,
  z,
  vx,
  vz,
  w: 0,
  invMass: mass ? 1 / mass : 0,
  invInertia: inertia ? 1 / inertia : 0,
  spinDamp: 4,
});

test("closest points between segments: crossing, parallel, skew", () => {
  const out = [0, 0, 0, 0];
  assert.equal(closestSegments(-1, 0, 1, 0, 0, -1, 0, 1, out), 0);
  assert.equal(closestSegments(0, 0, 0, 2, 3, 0, 3, 2, out), 3);
  const d = closestSegments(0, 0, 0, 2, 1, 3, 2, 4, out);
  assert.ok(Math.abs(d - Math.hypot(1, 1)) < 1e-9);
  assert.deepEqual(out, [0, 2, 1, 3]);
});

test("head-on contact conserves momentum and separates the bodies", () => {
  const a = body(0, 0, 0, -10, 1150),
    b = body(0, -3, 0, 0, 1150);
  const p0 = 1150 * a.vz + 1150 * b.vz;
  // Normal from b to a is +z; contact point between them.
  const j = solveContact(a, b, 0, 1, 0, -1.5, 0.4, 0.2);
  assert.ok(j > 0);
  assert.ok(Math.abs(1150 * a.vz + 1150 * b.vz - p0) < 1e-6);
  assert.ok(b.vz < a.vz, "b now moves away faster than a follows");
  assert.ok(a.w === 0 && b.w === 0, "central hit: no spin");
  // Already separating: nothing happens.
  assert.equal(solveContact(a, b, 0, 1, 0, -1.5), 0);
});

test("heavy body barely moves, light one is thrown", () => {
  const taxi = body(0, 0, 0, -12, 1150),
    bike = body(0, -2, 0, 0, 230);
  solveContact(taxi, bike, 0, 1, 0, -1, 0.4, 0.2);
  assert.ok(bike.vz < -11.5, `bike ${bike.vz}`);
  assert.ok(taxi.vz < -9, `taxi keeps most of its speed ${taxi.vz}`);
  const car = body(0, 0, 0, -12, 1150),
    bus = body(0, -6, 0, 0, 11500, 1e5);
  solveContact(car, bus, 0, 1, 0, -2, 0.4, 0.2);
  assert.ok(bus.vz > -2.5 && car.vz > 0, "car bounces off the bus");
});

test("off-centre hit spins the struck body", () => {
  const a = body(0, 0, 10, 0, 1150),
    b = body(3, 1.2, 0, 0, 1150, 2400);
  solveContact(a, b, -1, 0, 1.5, 0, 0.4, 0.2);
  assert.ok(Math.abs(b.w) > 0.3, `spin ${b.w}`);
});

test("slow pushes do not bounce", () => {
  assert.equal(restitution(0.5), 0);
  assert.ok(restitution(10) > 0.15);
});

test("tyre friction stops sideways sliding faster than rolling", () => {
  const b = body(0, 0, 3, -3); // yaw 0: forward is -z, right is +x
  tyreFriction(b, 0, 0.1, 1, 8);
  assert.ok(Math.abs(b.vx - 2.2) < 1e-9 && Math.abs(b.vz + 2.9) < 1e-9);
});

test("mass classes from vehicle userData", () => {
  const o = (u) => Object.assign(new Object3D(), { userData: u });
  assert.equal(massOf(o({ half: 1.19 })).mass, 1150);
  assert.equal(massOf(o({ half: 0.65 })).mass, 420);
  assert.equal(massOf(o({ half: 0.65, bike: true })).mass, 230);
  assert.ok(massOf(o({ half: 4.1, parkedBus: true })).mass > 10000);
});

test("grid returns each item in range once", () => {
  const g = createGrid(4);
  const items = Array.from({ length: 50 }, (_, i) => ({ i, x: i - 25, z: 0 }));
  for (const it of items) g.insert(it, it.x, it.z);
  const seen = [];
  g.query(-3, -1, 3, 1, (it) => {
    if (Math.abs(it.x) <= 3) seen.push(it.i);
  });
  assert.deepEqual(
    seen.sort((a, b) => a - b),
    [22, 23, 24, 25, 26, 27, 28],
  );
  g.clear();
  assert.equal(g.size, 0);
});
