import { ignite } from "../../src/vehicles/fire.ts";
import { instruments } from "../../src/vehicles/instruments.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createBridgeTraffic } from "../../src/vehicles/bridge-traffic.ts";
import { regionalFleet } from "../../src/vehicles/fleet.ts";
import { drive } from "../../src/vehicles/physics.ts";
import { specFor, SPECS } from "../../src/vehicles/handling.ts";
import { makeRoadClear } from "../../src/vehicles/collisions.ts";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.ts";
import { massOf } from "../../src/physics/rigid.ts";
import { doorSpot } from "../../src/gameplay/carjack.ts";
import { panelsOf } from "../../src/vehicles/panels.ts";

async function load() {
  const file = await readFile(
    new URL("../../public/models/fleet.glb", import.meta.url),
  );
  // Decode geometry and glTF extras in Node, with a stand-in for the sign atlas.
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 2048, height: 1536 });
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
  "MarutiOmni",
  "Padmini",
  "Ambulance",
];
function clone(name) {
  const root = parked[name].scene.clone();
  root.position.set(0, 0, 0);
  return root;
}

test("fleet GLB has distinct enclosed vehicles with usable axle pivots", () => {
  assert.deepEqual(
    Object.keys(parked).sort(),
    [...names, "BullockCart", "Tractor", "Avenger"].sort(),
  );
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
    if (name === "Ambulance") assert.ok(Math.abs(length - 5.585) < 0.1);
    else assert.ok(u.truck ? length > 6.5 : length < 4.6);
    assert.equal(Boolean(u.truck), name === "Punjab" || name === "Konkan");
    if (!u.truck) {
      assert.ok(panelsOf(root).doorFR, name);
      assert.equal(
        !!panelsOf(root).doorRR,
        name !== "Thar" && name !== "Ambulance",
        name,
      );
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
  const pool = Array.from({ length: 90 }, () => trafficModel(tempo));
  assert.equal(pool.filter((o) => o === tempo).length, 3);
  assert.equal(pool.filter((o) => !o).length, 45);
  for (const name of names) {
    const copies = pool.filter((o) => o?.scene?.name === name);
    assert.equal(copies.length, 3);
    const shells = copies.map((o) => o.scene.getObjectByName(name + "_paint"));
    assert.equal(new Set(shells.map((o) => o.geometry)).size, 1);
    assert.equal(
      new Set(shells.map((o) => o.material.color.getHex())).size,
      copies[0].scene.userData.truck || name === "Ambulance" ? 1 : 3,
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

test("open vehicles have measured clearances, no car doors and their own driving speeds", () => {
  for (const [name, pose, count] of [
    ["Tractor", "tractor", 4],
    ["BullockCart", "cart", 2],
  ]) {
    const car = clone(name);
    const { halfWidth, half, height, riderPose } = car.userData;
    assert.equal(riderPose, pose);
    assert.deepEqual(Object.keys(panelsOf(car)), []);
    const bounds = new Box3().setFromObject(car);
    assert.ok(Math.abs(bounds.min.y) < 0.006, name + " ground");
    assert.ok(Math.abs(bounds.max.y - height) < 0.01, name + " clearance");
    assert.ok(
      Math.abs(bounds.max.z - bounds.min.z - 2 * (half + halfWidth)) < 0.02,
      name + " length",
    );
    car.traverse((o) => {
      if (o.isMesh)
        for (const a of Object.values(o.geometry.attributes))
          assert.ok(a.array.every(Number.isFinite), o.name);
    });
    const wheels = car.children.filter((o) => o.name.startsWith("Wheel"));
    assert.equal(wheels.length, count);
    const spec = specFor(car),
      update = animateVehicle(car);
    let speed = 0;
    const keys = new Set(["KeyW"]);
    for (let i = 0; i < 600; i++)
      speed = drive(car, speed, 1 / 60, keys, () => true);
    assert.ok(speed > spec.top * 0.8 && speed <= spec.top);
    assert.ok(speed < (pose === "cart" ? 3 : 10));
    car.userData.physics.steer = 0.32;
    update(0.1);
    for (const wheel of wheels) {
      assert.ok(
        Math.abs(wheel.rotation.x * wheel.position.y - car.position.z) < 0.0001,
      );
      assert.equal(wheel.rotation.y > 0, wheel.position.z < 0);
    }
    if (pose === "tractor") {
      assert.ok(wheels[2].position.y > wheels[0].position.y * 1.6);
      assert.ok(car.getObjectByName("TractorSteering").rotation.z > 0);
    }
  }
});

test("both bullocks plant their hooves, step independently and settle at rest", () => {
  const cart = clone("BullockCart"),
    update = animateVehicle(cart);
  const hooves = [];
  cart.traverse((o) => {
    if (o.name.startsWith("Hoof")) hooves.push(o);
  });
  assert.equal(hooves.length, 8);
  const raised = new Set(),
    planted = new Set();
  const points = () => hooves.map((h) => h.getWorldPosition(new Vector3()));
  let previous = points();
  for (let frame = 0; frame < 120; frame++) {
    cart.position.z -= 1 / 60;
    update(1 / 60);
    const current = points();
    for (const [i, p] of current.entries()) {
      assert.ok(p.y > 0.054, "foot above ground");
      if (p.y > 0.16) raised.add(i);
      if (
        frame > 45 &&
        p.y < 0.05501 &&
        previous[i].y < 0.05501 &&
        Math.abs(p.z - previous[i].z) < 0.0001
      )
        planted.add(i);
    }
    previous = current;
  }
  assert.equal(raised.size, 8);
  assert.equal(planted.size, 8);
  for (let i = 0; i < 90; i++) update(1 / 60);
  assert.ok(points().every((p) => Math.abs(p.y - 0.055) < 0.0001));
  assert.equal(ignite(cart), false);
  assert.equal(instruments(cart, 1.2).gear, "");
});

test("the Traveller carries a stretcher bay and flashes its own blue light bar only in motion", () => {
  const van = clone("Ambulance");
  const bay = van.getObjectByName("PatientBay");
  const bounds = new Box3().setFromObject(bay);
  assert.ok(bounds.min.z < -0.5 && bounds.max.z > 2.6);
  assert.ok(bounds.min.y > 0.6 && bounds.max.y > 2.2);
  assert.equal(specFor(van).wheelbase, 3.35);
  const update = animateVehicle(van);
  const lights = ["BeaconLeft", "BeaconRight"].map(
    (key) => van.getObjectByName(key).material,
  );
  const other = clone("Ambulance").getObjectByName("BeaconLeft").material;
  assert.notEqual(other, lights[0]);
  const pulses = [0, 0];
  for (let i = 0; i < 46; i++) {
    van.position.z -= 0.2;
    update(0.02, false);
    const active = lights.map((m) => m.emissiveIntensity > 1);
    assert.ok(!active.every(Boolean));
    active.forEach((on, i) => {
      if (on) pulses[i]++;
    });
  }
  assert.ok(pulses.every((n) => n > 0));
  update(0.02, false);
  assert.ok(lights.every((m) => m.emissiveIntensity < 1));
  assert.ok(other.emissiveIntensity < 1);
});

test("the low cruiser rolls on different tyre sizes and steers its screen and speedometer with the fork", () => {
  const bike = clone("Avenger");
  assert.equal(bike.userData.bike, true);
  assert.equal(bike.userData.riderPose, "cruiser");
  const fork = bike.getObjectByName("Fork");
  const needle = fork.getObjectByName("CruiserNeedle");
  const wheels = bike.children.filter((o) => o.name.startsWith("Wheel"));
  assert.equal(wheels.length, 2);
  assert.notEqual(wheels[0].position.y, wheels[1].position.y);
  assert.ok(fork.position.equals(wheels[0].position));
  assert.equal(
    wheels[1].position.z - wheels[0].position.z,
    specFor(bike).wheelbase,
  );
  assert.ok(fork.getObjectByName("Avenger_glass").material.transparent);
  assert.ok(Math.abs(new Box3().setFromObject(bike).min.y) < 0.003);
  const animate = animateVehicle(bike);
  animate(0.05);
  const zero = needle.rotation.z;
  bike.userData.physics = { steer: 0.44, speed: 14 };
  bike.position.z = -0.7;
  animate(0.05, true);
  assert.ok(needle.rotation.z < zero);
  assert.ok(fork.rotation.y > 0 && fork.rotation.z > 0);
  assert.equal(bike.getObjectByName("Stand").visible, false);
  assert.ok(
    bike.getObjectByName("Avenger_brake").material.emissiveIntensity > 1,
  );
  for (const wheel of wheels)
    assert.ok(Math.abs(wheel.rotation.x * wheel.position.y + 0.7) < 0.00001);
});

test("the tractor's speedometer follows its speed, with or without a driver", () => {
  const tractor = clone("Tractor");
  const needle = tractor.getObjectByName("TractorNeedle");
  const animate = animateVehicle(tractor);
  animate(0.05);
  const zero = needle.rotation.z;
  assert.ok(zero > 2);
  // In traffic the speed comes from how far it moved: 20 km/h, half the scale.
  tractor.position.z -= (20 / 3.6) * 0.05;
  animate(0.05);
  assert.ok(Math.abs(needle.rotation.z) < 1e-6);
  tractor.userData.physics = { steer: 0, speed: 10 / 3.6 };
  animate(0.05);
  assert.ok(Math.abs(needle.rotation.z - zero / 2) < 1e-6);
});
