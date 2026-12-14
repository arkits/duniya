import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, BoxGeometry, MeshStandardMaterial } from "three";
import { damageVehicle, repair } from "../../src/vehicles/damage.js";
import { createPhysics } from "../../src/physics/solver.js";
import { drive } from "../../src/vehicles/physics.js";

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
  damageVehicle(car, 45, 0, 1);
  assert.equal(car.userData.damage, 1);
  assert.ok(drive(car, 0, 0.1, new Set(["KeyS"]), () => true) < 0);
});
