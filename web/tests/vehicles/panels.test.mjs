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
