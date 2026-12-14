import test from "node:test";
import assert from "node:assert/strict";
import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Scene,
} from "three";
import { damageVehicle, repair } from "../../src/vehicles/damage.js";
import { _state, stepPanels } from "../../src/vehicles/panels.js";

function sedan() {
  const scene = new Scene(),
    car = new Group();
  car.userData.half = 1.19;
  const shell = new Mesh(
    new BoxGeometry(1.8, 1.3, 4.2, 12, 8, 28),
    new MeshStandardMaterial(),
  );
  shell.position.y = 0.75;
  car.add(shell);
  scene.add(car);
  return { scene, car, shell };
}
const tris = (m) => m.geometry.index.count / 3;
const pieces = (car) =>
  Object.values(car.userData.panels ?? {}).filter((p) => p.state !== "on");

test("a medium nose hit leaves the front bumper hanging; a big one tears it off", () => {
  const { scene, car, shell } = sedan(),
    before = tris(shell),
    shared = shell.geometry;
  damageVehicle(car, 10, 0, 1);
  const bumper = car.userData.panels.bumperF;
  assert.equal(bumper.state, "loose");
  assert.ok(tris(shell) < before, "cut out of the shell");
  assert.equal(shared.index.count / 3, before, "fleet geometry untouched");
  assert.equal(bumper.piece.parent, car);
  assert.equal(car.userData.panels.bumperR.state, "on");
  // It droops on its mount.
  for (let i = 0; i < 30; i++) stepPanels(1 / 60);
  assert.ok(Math.abs(bumper.piece.rotation.z) > 0.05);
  damageVehicle(car, 15, 0, 1);
  assert.equal(bumper.state, "off");
  const fallen = _state.debris.at(-1);
  assert.equal(fallen.group.parent, scene, "now loose in the world");
  // Falls to the road and stops.
  for (let i = 0; i < 400; i++) stepPanels(1 / 60);
  assert.ok(fallen.rest, "came to rest");
  const bounds = new Box3().setFromObject(fallen.group);
  assert.ok(Math.abs(bounds.min.y) < 0.05, "on the road: " + bounds.min.y);
  repair(car);
  assert.equal(shell.geometry, shared);
  assert.equal(car.userData.panels, undefined);
  assert.ok(!car.children.some((o) => o.userData.panel), "recess removed");
});

test("a side hit opens the door on that side only", () => {
  const { car } = sedan();
  // Struck on the left (-X) at the front door: the normal points to +X.
  damageVehicle(car, 11, 1, 0, -0.95, -0.4);
  const open = pieces(car).map((p) => p.key);
  assert.ok(open.includes("doorFL"), open.join());
  assert.ok(!open.some((k) => k.endsWith("R") && k.startsWith("door")));
  const door = car.userData.panels.doorFL;
  for (let i = 0; i < 40; i++) stepPanels(1 / 60);
  // Its rear edge swings out to the left.
  assert.ok(door.piece.rotation.y < -0.05, "ajar " + door.piece.rotation.y);
});

// Tear a front bumper off and let it settle; returns the debris record.
function fallenBumper() {
  const { scene, car } = sedan();
  damageVehicle(car, 10, 0, 1);
  damageVehicle(car, 15, 0, 1);
  const d = _state.debris.at(-1);
  for (let i = 0; i < 400 && !d.rest; i++) stepPanels(1 / 60);
  return { scene, car, d };
}

test("a fallen part bounces off a wall instead of passing through it", () => {
  const { d } = fallenBumper();
  const wallX = new Box3().setFromObject(d.group).max.x + 0.6;
  const world = {
    clear: (x, z, r) => x + r < wallX,
    vehicles: () => [],
  };
  d.rest = false;
  d.vx = 6;
  d.vz = 0;
  d.vy = 2;
  d.wx = d.wy = d.wz = 0;
  const box = new Box3();
  let back = 0;
  for (let i = 0; i < 120; i++) {
    stepPanels(1 / 60, world);
    back = Math.min(back, d.vx);
    box.setFromObject(d.group);
    assert.ok(box.max.x < wallX + 0.25, "through the wall: " + box.max.x);
  }
  assert.ok(back < -1, "bounced back: " + back);
});

test("a car driving into a fallen part shoves it along", () => {
  const { d } = fallenBumper();
  const start = d.group.position.clone();
  const truck = new Group();
  truck.userData.half = 1.19;
  // Approach along +X from 4 m away at 8 m/s, nose first (yaw -π/2).
  truck.rotation.y = -Math.PI / 2;
  truck.position.set(start.x - 4, 0, start.z);
  const world = { clear: () => true, vehicles: () => [truck] };
  for (let i = 0; i < 60; i++) {
    truck.position.x += 8 / 60;
    stepPanels(1 / 60, world);
  }
  const moved = Math.hypot(
    d.group.position.x - start.x,
    d.group.position.z - start.z,
  );
  assert.ok(moved > 1.2, "shoved " + moved);
  assert.ok(d.group.position.x > start.x, "the way the car was going");
});
