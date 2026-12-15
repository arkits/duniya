import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, BoxGeometry, MeshStandardMaterial } from "three";
import {
  condition,
  damageVehicle,
  onImpact,
  repair,
} from "../../src/vehicles/damage.js";
import { createPhysics } from "../../src/physics/solver.js";
import { drive } from "../../src/vehicles/physics.ts";

function sedan() {
  const car = new Group();
  car.userData.half = 1.19;
  const panel = new Mesh(
    new BoxGeometry(1.6, 1, 4, 6, 4, 10),
    new MeshStandardMaterial(),
  );
  panel.position.y = 0.75;
  car.add(panel);
  return car;
}
test("dents are local, survive switching drivers and leave shared geometry intact", () => {
  const car = sedan(),
    other = car.clone(),
    mesh = car.children[0],
    original = mesh.geometry;
  car.rotation.y = Math.PI / 2;
  damageVehicle(car, 2, 1, 0);
  assert.equal(car.userData.damage, undefined);
  damageVehicle(car, 11, 1, 0);
  assert.notEqual(mesh.geometry, original);
  assert.equal(other.children[0].geometry, original);
  const a = original.attributes.position,
    b = mesh.geometry.attributes.position;
  let dent = 0;
  for (let i = 0; i < a.count; i++) {
    if (a.getZ(i) > 0) assert.equal(a.getZ(i), b.getZ(i));
    dent = Math.max(dent, b.getZ(i) - a.getZ(i));
  }
  assert.ok(dent > 0.04);
  delete car.userData.physics;
  assert.ok(car.userData.damage > 0);
  repair(car);
  assert.equal(mesh.geometry, original);
  assert.equal(car.userData.damage, undefined);
});
test("a hard collision damages both vehicles once and reduces acceleration", () => {
  const car = sedan(),
    target = sedan();
  target.position.z = -4.25;
  const physics = createPhysics({ cars: [car, target], roadClear: () => true });
  physics.step(1 / 60, { active: car, speed: 17 });
  assert.ok(car.userData.damage > 0.1 && car.userData.damage < 0.35);
  assert.equal(car.userData.damage, target.userData.damage);
  const keys = new Set(["KeyW"]);
  const accelerate = (c) => drive(c, 0, 0.1, keys, () => true);
  assert.ok(accelerate(car) < accelerate(sedan()));
});
test("wall impacts accumulate up to 100 percent and don't disable reverse", () => {
  const car = sedan();
  drive(car, 15, 0.05, new Set(), (_, p) => p.z > -0.2);
  assert.ok(car.userData.damage > 0);
  // From behind: the body is written off but the engine (in the nose) runs.
  damageVehicle(car, 45, 0, -1);
  assert.equal(car.userData.damage, 1);
  assert.ok(drive(car, 0, 0.1, new Set(["KeyS"]), () => true) < 0);
});
test("a frontal hit wears the front and engine, not the rear", () => {
  const car = sedan();
  // Struck on the nose (-Z): the normal points into the car, toward +Z.
  damageVehicle(car, 12, 0, 1);
  const p = car.userData.parts;
  assert.ok(p.front > 0.2, "front " + p.front);
  assert.ok(p.engine > 0.15, "engine " + p.engine);
  assert.equal(p.rear, 0);
  const rear = p.wheels.filter((w) => w.key[0] === "R");
  assert.ok(rear.every((w) => w.damage === 0));
});
test("a bent front-left wheel pulls the car left", () => {
  const car = sedan();
  // A strike at the front-left corner.
  damageVehicle(car, 14, 1, 0, -0.9, -1.4);
  const fl = car.userData.parts.wheels.find((w) => w.key === "FL");
  assert.ok(fl.damage > 0.3, "FL " + fl.damage);
  assert.ok(condition(car).pull > 0);
  // Coasting straight with no steering input drifts the heading left.
  let speed = 15;
  for (let i = 0; i < 30; i++)
    speed = drive(car, speed, 1 / 30, new Set(["KeyW"]), () => true);
  assert.ok(car.rotation.y > 0.02, "yaw " + car.rotation.y);
  repair(car);
  assert.equal(car.userData.parts, undefined);
});
test("hits report a world-space strike point for effects", () => {
  const car = sedan(),
    seen = [];
  car.position.set(10, 0, 5);
  const off = onImpact((e) => seen.push(e));
  damageVehicle(car, 8, 0, 1);
  off();
  assert.equal(seen.length, 1);
  assert.ok(seen[0].z < 5 - 1.5, "front of the car is -Z: " + seen[0].z);
  assert.ok(Math.abs(seen[0].x - 10) < 0.01);
});
