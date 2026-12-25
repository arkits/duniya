import { ignite } from "../../src/vehicles/fire.ts";
import { instruments } from "../../src/vehicles/instruments.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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
  globalThis.createImageBitmap = async () => ({ width: 2048, height: 2048 });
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
  "EvoIX",
  "Santro",
  "Indica",
  "Octavia",
  "Corolla",
  "Thar",
  "Scorpio",
  "Bolero",
  "Punjab",
  "Konkan",
  "WaterTanker",
  "MarutiOmni",
  "Padmini",
  "Ambulance",
  "Innova",
  "City",
  "Creta",
  "Ace",
  "Traveller",
  "FireEngine",
];
const TRUCKS = ["Punjab", "Konkan", "WaterTanker", "FireEngine"];
const VANS = ["Ambulance", "Traveller"];
function clone(name) {
  const root = parked[name].scene.clone();
  root.position.set(0, 0, 0);
  return root;
}

test("fleet GLB has distinct enclosed vehicles with usable axle pivots", () => {
  assert.deepEqual(
    Object.keys(parked).sort(),
    [...names, "BullockCart", "Tractor", "Loader", "Avenger", "Bullet"].sort(),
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
    if (VANS.includes(name)) assert.ok(Math.abs(length - 5.585) < 0.1);
    else assert.ok(u.truck ? length > 6.5 : length < 4.6);
    assert.equal(Boolean(u.truck), TRUCKS.includes(name));
    if (!u.truck) {
      assert.ok(panelsOf(root).doorFR, name);
      assert.equal(
        !!panelsOf(root).doorRR,
        !["Thar", "Ace", ...VANS].includes(name),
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
  const tempo = {},
    bus = {};
  // Beside those of the fleet come the tempo and, twice, the bus.
  const slots = (names.length + 3) * 3;
  const pool = Array.from({ length: slots * 2 }, () =>
    trafficModel(tempo, bus),
  );
  // At minimum density and detail, 40 slots include 13 small vehicles and 3 patrols.
  assert.ok(pool.slice(0, 24).some((o) => o?.scene?.name === "WaterTanker"));
  assert.equal(pool.filter((o) => o === tempo).length, 3);
  assert.equal(pool.filter((o) => o === bus).length, 6);
  assert.equal(pool.filter((o) => !o).length, slots);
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

test("the loaded water tanker carries its painted tank behind the cab", () => {
  const tanker = clone("WaterTanker");
  const tank = tanker.getObjectByName("WaterTank");
  assert.ok(tank.material.map);
  const high = new Box3().setFromObject(tank);
  assert.ok(high.max.y > 3 && high.max.z > 3);
  assert.ok(massOf(tanker).mass > 2 * massOf(clone("Konkan")).mass);
  assert.equal(doorSpot(tanker).z, tanker.userData.doorZ);
  assert.ok(specFor(tanker).accel < specFor(clone("Punjab")).accel);
});

test("open vehicles have measured clearances, no car doors and their own driving speeds", () => {
  for (const [name, pose, count] of [
    ["Tractor", "tractor", 4],
    ["Loader", "tractor", 4],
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
    assert.ok(speed < (pose === "cart" ? 3 : name === "Loader" ? 12 : 10));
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
      assert.ok(car.getObjectByName(name + "Steering").rotation.z > 0);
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

test("the minibus seats its passengers in a bay the driver's view can borrow", () => {
  const bus = clone("Traveller");
  const bay = new Box3().setFromObject(bus.getObjectByName("PassengerBay"));
  assert.ok(bay.min.z > -0.7 && bay.max.z < 2.7);
  assert.ok(bay.min.y > 0.6 && bay.max.y < 2.35);
  assert.equal(bus.getObjectByName("PatientBay"), undefined);
});

test("the fire engine flashes on a call and outweighs an empty lorry", () => {
  const engine = clone("FireEngine"),
    update = animateVehicle(engine);
  const lights = ["FireBeaconLeft", "FireBeaconRight"].map(
    (key) => engine.getObjectByName(key).material,
  );
  const lit = [0, 0];
  for (let i = 0; i < 46; i++) {
    engine.position.z -= 0.2;
    update(0.02, false);
    lights.forEach((m, j) => (lit[j] += Number(m.emissiveIntensity > 1)));
  }
  assert.ok(lit.every((n) => n > 0));
  assert.ok(massOf(engine).mass > massOf(clone("Konkan")).mass);
  assert.ok(specFor(engine).top > specFor(clone("Konkan")).top);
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

test("the Bullet stands on its tyres, and its needle turns with the fork", () => {
  const bike = clone("Bullet"),
    { bike: two, wheelbase, riderPose } = bike.userData;
  assert.equal(two, true);
  // Sat on upright, like the motorcycle, and not like the cruiser.
  assert.equal(riderPose, undefined);
  const fork = bike.getObjectByName("Fork"),
    needle = fork.getObjectByName("BulletNeedle"),
    wheels = bike.children.filter((o) => o.name.startsWith("Wheel"));
  assert.equal(wheels.length, 2);
  assert.ok(Math.abs(new Box3().setFromObject(bike).min.y) < 0.003);
  assert.ok(
    Math.abs(wheels[1].position.z - wheels[0].position.z - wheelbase) < 1e-6,
  );
  assert.equal(specFor(bike).wheelbase, wheelbase);
  const animate = animateVehicle(bike);
  animate(0.05);
  const zero = needle.rotation.z;
  assert.equal(bike.getObjectByName("Stand").visible, true);
  bike.userData.physics = { steer: 0.4, speed: 14 };
  bike.position.z = -0.7;
  animate(0.05, false, true);
  assert.ok(needle.rotation.z < zero);
  assert.ok(fork.rotation.y > 0);
  assert.equal(bike.getObjectByName("Stand").visible, false);
});

test("half of the bikes in traffic are not the plain motorcycle", async () => {
  const { lightModel } = await load();
  const round = Array.from({ length: 18 }, lightModel);
  const count = (of) => round.filter(of).length;
  assert.equal(
    count((m) => m === "auto"),
    6,
  );
  assert.equal(
    count((m) => m === "scooter"),
    4,
  );
  assert.equal(
    count((m) => m === "bike"),
    4,
  );
  const two = (name) => round.filter((m) => m.scene?.name === name);
  assert.equal(two("Avenger").length, 2);
  // It comes in more than one colour.
  assert.equal(new Set(two("Bullet")).size, 2);
});
