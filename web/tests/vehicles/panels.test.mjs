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
import { damageVehicle, repair } from "../../src/vehicles/damage.ts";
import {
  _state,
  clearDebris,
  shedWheel,
  stepPanels,
} from "../../src/vehicles/panels.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import { createSpace } from "../../src/physics/space.ts";

const DT = 1 / 60;
const settle = (d, space, frames = 400) => {
  for (let i = 0; i < frames && !d.body?.isSleeping(); i++) {
    stepPanels(DT, space);
    space.step(DT);
  }
};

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
  settle(fallen, createSpace());
  assert.ok(fallen.body.isSleeping(), "came to rest");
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
function fallenBumper(space) {
  const { scene, car } = sedan();
  damageVehicle(car, 10, 0, 1);
  damageVehicle(car, 15, 0, 1);
  const d = _state.debris.at(-1);
  settle(d, space);
  return { scene, car, d };
}

test("a fallen part stops at a wall instead of passing through it", () => {
  const wallX = 2.5;
  const space = createSpace({ clear: (x, z, r) => x + r < wallX });
  const { d } = fallenBumper(space);
  d.body.setLinvel({ x: 8, y: 2, z: 0 }, true);
  const box = new Box3();
  for (let i = 0; i < 120; i++) {
    space.step(DT);
    stepPanels(DT, space);
    box.setFromObject(d.group);
    assert.ok(box.max.x < wallX + 0.1, "through the wall: " + box.max.x);
  }
  assert.ok(box.max.x > wallX - 1.5, "reached it: " + box.max.x);
  assert.ok(d.body.linvel().x < 0.2, "stopped");
});

test("a car driving into a fallen part shoves it along", () => {
  const truck = new Group();
  truck.userData.half = 1.19;
  const entry = { root: truck, v: 8, live: true };
  const physics = createPhysics({ movers: [entry] });
  const { d } = fallenBumper(physics.space);
  const start = d.group.position.clone();
  // Approach along +X from 5 m away at 8 m/s, nose first (yaw -π/2).
  truck.rotation.y = -Math.PI / 2;
  truck.position.set(start.x - 5, 0, start.z);
  for (let i = 0; i < 60; i++) {
    truck.position.x += 8 / 60;
    physics.step(DT, { foot: null });
    stepPanels(DT, physics.space);
  }
  assert.ok(
    d.group.position.x > start.x + 1.2,
    "shoved the way the car was going: " + (d.group.position.x - start.x),
  );
  assert.ok(entry.v > 7.5 && !entry.knocked, "the car hardly notices");
});

test("clearDebris() takes fallen parts out of the scene and the physics", () => {
  const space = createSpace(),
    { d } = fallenBumper(space);
  assert.ok(d.group.parent);
  assert.ok(d.body);
  clearDebris();
  assert.equal(_state.debris.length, 0);
  assert.equal(d.group.parent, null);
  assert.equal(space.loose.size, 0);
});

test("a wheel built of nested groups comes off and rolls in the world", () => {
  const { car } = sedan();
  const hub = new Group();
  hub.name = "WheelFL";
  hub.position.set(-0.8, 0.3, -1.2);
  const inner = new Group();
  inner.add(
    new Mesh(new BoxGeometry(0.2, 0.6, 0.6), new MeshStandardMaterial()),
  );
  hub.add(inner);
  car.add(hub);
  assert.ok(shedWheel(car, { key: "fl", x: -0.8, z: -1.2, damage: 0 }));
  const wheel = _state.debris.at(-1);
  settle(wheel, createSpace());
  assert.ok(wheel.body, "entered the physics world");
  clearDebris();
});

test("repair frees the geometry carved for a panel", () => {
  const { car } = sedan();
  damageVehicle(car, 10, 0, 1);
  const { piece, recess } = car.userData.panels.bumperF;
  let freed = 0;
  const cut = [...piece.children, ...recess.children];
  for (const m of cut) m.geometry.addEventListener("dispose", () => freed++);
  repair(car);
  assert.equal(freed, cut.length);
});
