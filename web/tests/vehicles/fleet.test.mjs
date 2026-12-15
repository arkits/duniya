import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createBridgeTraffic } from "../../src/vehicles/bridge-traffic.js";
import { regionalFleet } from "../../src/vehicles/fleet.js";
import { drive, specFor, SPECS } from "../../src/vehicles/physics.ts";
import { makeRoadClear } from "../../src/vehicles/collisions.js";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.js";
import { massOf } from "../../src/physics/rigid.ts";
import { doorSpot } from "../../src/gameplay/carjack.js";
import { panelsOf } from "../../src/vehicles/panels.js";

async function load() {
  const file = await readFile(
    new URL("../../public/models/fleet.glb", import.meta.url),
  );
  // Decode geometry and glTF extras in Node, with a stand-in for the sign atlas.
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 2048, height: 1024 });
  try {
    const { scene } = await new GLTFLoader().parseAsync(
      file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
      "",
    );
    return regionalFleet(scene);
  } finally {
    delete globalThis.createImageBitmap;
    delete globalThis.self;
  }
}
const { parked } = await load();
const names = [
  "Ambassador",
  "Maruti800",
  "Nano",
  "Swift",
  "WagonR",
  "Esteem",
  "Thar",
  "Scorpio",
  "Bolero",
  "Punjab",
  "Konkan",
];
function clone(name) {
  const root = parked[name].scene.clone();
  root.position.set(0, 0, 0);
  return root;
}

test("fleet GLB has nine distinct cars and two freight bodies with usable axle pivots", () => {
  assert.deepEqual(Object.keys(parked).sort(), names.toSorted());
  const shells = new Set();
  for (const name of names) {
    const root = clone(name);
    const u = root.userData;
    const bounds = new Box3().setFromObject(root);
    const length = bounds.max.z - bounds.min.z;
    assert.ok(Math.abs(bounds.min.y) < 0.005, name + " rests on the road");
    assert.ok(
      Math.abs(bounds.max.y - u.height) < 0.06,
      name + " roof clearance",
    );
    assert.ok(
      Math.abs(length - 2 * (u.half + u.halfWidth)) < 0.12,
      name + " length",
    );
    assert.ok(u.truck ? length > 6.5 : length < 4.6);
    assert.equal(Boolean(u.truck), name === "Punjab" || name === "Konkan");
    if (!u.truck) {
      assert.ok(panelsOf(root).doorFR, name);
      assert.equal(!!panelsOf(root).doorRR, name !== "Thar", name);
    }
    shells.add(root.getObjectByName(name + "_paint").geometry);
    assert.ok(root.getObjectByName(name + "_print").material.map);
    assert.ok(root.getObjectByName(name + "_glass").material.transparent);
    for (const part of root.children)
      for (const a of Object.values(part.geometry.attributes))
        assert.ok(a.array.every(Number.isFinite));
    const wheels = root.children.filter((o) => o.name.startsWith("Wheel"));
    assert.equal(wheels.length, 4);
    const z = wheels.map((o) => o.position.z);
    assert.ok(
      Math.abs(Math.max(...z) - Math.min(...z) - specFor(root).wheelbase) <
        0.001,
    );
    const update = animateVehicle(root);
    root.position.z = -2;
    root.userData.physics = { steer: 0.34 };
    update(0.1, true);
    assert.ok(
      root.getObjectByName(name + "_brake").material.emissiveIntensity > 1,
    );
    for (const o of wheels) {
      assert.ok(Math.abs(o.rotation.x * o.position.y + 2) < 1e-5);
      assert.equal(o.rotation.y > 0, o.position.z < 0);
    }
  }
  assert.equal(shells.size, names.length);
});

test("the mixed rotation preserves legacy vehicles and shares geometry across paint variants", async () => {
  const { trafficModel } = await load();
  const tempo = {};
  const pool = Array.from({ length: 72 }, () => trafficModel(tempo));
  assert.equal(pool.filter((o) => o === tempo).length, 3);
  assert.equal(pool.filter((o) => !o).length, 36);
  for (const name of names) {
    const copies = pool.filter((o) => o?.scene?.name === name);
    assert.equal(copies.length, 3);
    const shells = copies.map((o) => o.scene.getObjectByName(name + "_paint"));
    assert.equal(new Set(shells.map((o) => o.geometry)).size, 1);
    assert.equal(
      new Set(shells.map((o) => o.material.color.getHex())).size,
      copies[0].scene.userData.truck ? 1 : 3,
    );
  }
});

test("truck door, mass, road clearance and acceleration use the full size body", () => {
  const truck = clone("Punjab"),
    nano = clone("Nano");
  assert.notEqual(specFor(nano), SPECS.rickshaw);
  assert.ok(panelsOf(nano).doorRL);
  assert.equal(panelsOf(truck).doorRL, undefined);
  assert.equal(doorSpot(truck).z, truck.userData.doorZ);
  assert.ok(massOf(truck).mass > 5 * massOf(nano).mass);
  const clear = makeRoadClear({ cars: [nano], canMove: () => true });
  const width = massOf(truck).radius + massOf(nano).radius;
  assert.equal(clear(truck, new Vector3(width - 0.01, 0, 0)), false);
  assert.equal(clear(truck, new Vector3(width + 0.01, 0, 0)), true);
  const keys = new Set(["KeyW"]);
  const accelerate = (car) => drive(car, 0, 0.1, keys, () => true);
  assert.ok(accelerate(truck) < accelerate(nano));
});

test("Sea Link lorries stop clear of another truck and compact cars keep their pool class", () => {
  const link = {
    lanes: [
      { x0: -10, x1: -850, z: 2, dir: -1 },
      { x0: -850, x1: -10, z: -2, dir: 1 },
    ],
    height: () => 0,
  };
  let type = "Punjab";
  const make = (x, z, yaw, small) => {
    assert.equal(small, false);
    const car = clone(type);
    car.position.set(x, 0, z);
    car.rotation.y = yaw;
    return car;
  };
  const pool = createBridgeTraffic(link, make, { perLane: 1 });
  const truck = pool.traffic[0];
  const blocker = clone("Konkan");
  blocker.position.copy(truck.root.position);
  blocker.position.x -= 29;
  for (let i = 0; i < 400; i++) pool.update(1 / 30, { x: -25, z: 2 }, blocker);
  const gap = truck.root.position.x - blocker.position.x;
  assert.ok(gap > 8 && gap < 11);
  assert.ok(truck.v < 0.1);
  type = "Nano";
  pool.takeover(truck);
  assert.ok(truck.half < 1);
  pool.takeover(truck);
});
