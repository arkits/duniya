import test from "node:test";
import assert from "node:assert/strict";
import { Group, Vector3 } from "three";
import {
  createLocomotion,
  overlapsVehicle,
} from "../../src/player/locomotion.ts";

const forward = new Vector3(0, 0, 1);
const stopped = new Vector3();
const clear = () => true;
test("sprinting accelerates, retains momentum in flight, brakes and resets", () => {
  const root = new Group(),
    motion = createLocomotion();
  const step = (v, air = false) => motion.step(root, v, 0.05, true, air, clear);
  assert.ok(Math.abs(step(forward) - 0.047) < 1e-6);
  for (let i = 0; i < 10; i++) step(forward);
  assert.ok(Math.abs(step(forward) - 0.275) < 1e-6);
  assert.ok(step(stopped, true) > 0.25);
  assert.ok(step(stopped) < 0.2);
  for (let i = 0; i < 4; i++) step(stopped);
  assert.equal(step(stopped), 0);
  step(forward);
  motion.reset();
  assert.equal(step(stopped, true), 0);
});
test("diagonal sprint slides along a thin obstacle without tunnelling or gaining speed", () => {
  const root = new Group(),
    motion = createLocomotion();
  const v = new Vector3(1, 0, 1).normalize();
  const wall = ({ x }) => x < 0.78 || x > 0.89;
  for (let i = 0; i < 40; i++) {
    const travel = motion.step(root, v, 0.05, true, false, wall);
    assert.ok(travel <= 0.275001 && root.position.x < 0.78);
  }
  assert.ok(root.position.z > 6);
  assert.ok(Math.abs(root.rotation.y) < 0.01);
});

test("vehicle clearance accepts plain knockdown probes and follows a rotated bus", () => {
  const car = new Group();
  assert.ok(overlapsVehicle({ x: 0, y: 0, z: 2.4 }, car));
  assert.ok(!overlapsVehicle({ x: 1.1, y: 0, z: 2.4 }, car));
  car.userData = { parkedBus: true, half: 4.1, halfWidth: 1.32 };
  car.rotation.y = Math.PI / 2;
  assert.ok(overlapsVehicle({ x: 5.3, y: 0, z: 1.5 }, car));
  assert.ok(!overlapsVehicle({ x: 0, y: 0, z: 5 }, car));
  assert.ok(!overlapsVehicle({ x: 0, y: 5, z: 0 }, car));
});
