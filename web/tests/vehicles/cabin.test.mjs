import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createFirstPerson } from "../../src/player/firstperson.ts";
import { createCabin } from "../../src/vehicles/cabin.ts";

function vehicle(taxiCabin = true) {
  const car = new T.Group();
  if (taxiCabin) car.userData.cabin = "Taxi";
  const body = new T.Mesh(new T.BoxGeometry(1.6, 1, 4));
  body.position.y = 0.5;
  car.add(body);
  car.position.set(74, 2, -12);
  car.rotation.set(0.12, 1.4, 0, "YXZ");
  return car;
}

test("taxi camera cuts to the right-hand seat, then uses the original hood and chase views", () => {
  const active = vehicle(),
    camera = new T.PerspectiveCamera(),
    fp = createFirstPerson(camera);
  const frame = { active, dt: 1 / 60, yaw: active.rotation.y, pitch: 0 };
  assert.equal(fp.nextView(active), "Driver’s seat");
  fp.toggle(active);
  assert.equal(fp.update(frame), 1);
  const seat = active.worldToLocal(camera.position.clone());
  assert.ok(
    seat.x > 0.25 && seat.x < 0.4 && seat.y > 1.1 && Math.abs(seat.z) < 0.15,
  );
  assert.ok(camera.quaternion.angleTo(active.quaternion) < 1e-6);
  const body = (active.userData.rollBody = new T.Group());
  active.add(body);
  body.rotation.z = 0.68;
  body.position.y = 0.34;
  fp.update({ ...frame, pitch: 0.21, yaw: frame.yaw + 0.8 });
  assert.ok(body.worldToLocal(camera.position.clone()).distanceTo(seat) < 1e-6);
  assert.equal(fp.nextView(active), "Hood view");
  fp.toggle(active);
  fp.update(frame);
  assert.ok(active.worldToLocal(camera.position.clone()).z < -1);
  assert.equal(fp.nextView(active), "Third person");
  fp.toggle(active);
  assert.equal(fp.update({ ...frame, dt: 0.5 }), 0);
  assert.equal(camera.zoom, 1);
});

test("walking and other vehicles keep two views, and walking out clears hood mode", () => {
  const camera = new T.PerspectiveCamera(),
    fp = createFirstPerson(camera);
  const root = new T.Group(),
    head = new T.Bone();
  head.name = "Head";
  root.add(head);
  const car = vehicle(),
    other = vehicle(false);
  assert.equal(fp.toggle(other), true);
  assert.equal(fp.inCabin(other), false);
  assert.equal(fp.toggle(other), false);
  fp.toggle(car);
  fp.toggle(car);
  fp.update({ dt: 0.5, yaw: 0, pitch: 0, active: null, root });
  assert.ok(head.scale.x < 0.01);
  assert.equal(fp.inCabin(car), true);
  assert.equal(fp.toggle(null), false);
  fp.update({ dt: 0.5, yaw: 0, pitch: 0, active: null, root });
  assert.equal(head.scale.x, 1);
});

test("both grips follow steering, the speedometer reads reverse speed and the cabin stays outside damage meshes", async () => {
  const scene = new T.Scene(),
    car = vehicle();
  scene.add(car);
  const grip = await loadGrip();
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  let cabin;
  try {
    cabin = createCabin(scene, null, grip.scene);
    cabin.update(car, 0, 0, { stage: "idle" }, "Kabir");
  } finally {
    delete globalThis.document;
  }
  const wheel = cabin.root.getObjectByName("Steering wheel");
  const speed = cabin.root.getObjectByName("km/h");
  const grips = [];
  wheel.traverse((o) => {
    // The open hand is for the horn.
    if (o.isSkinnedMesh && o.name !== "Press") grips.push(o);
  });
  assert.equal(grips.length, 2);
  assert.equal(cabin.root.parent, scene);
  const pose = (steer, v) => {
    car.userData.physics = { steer };
    cabin.update(car, 1 / 60, v, { stage: "idle" }, "Kabir");
    scene.updateMatrixWorld(true);
    assert.ok(cabin.root.matrixWorld.equals(car.matrixWorld));
    return grips.map((o) =>
      new T.Vector3(0.18, 0, 0)
        .applyMatrix4(o.matrixWorld)
        .applyMatrix4(car.matrixWorld.clone().invert()),
    );
  };
  const straight = pose(0, 0),
    rest = speed.rotation.z;
  const left = pose(0.58, 6);
  assert.ok(left[0].y < straight[0].y && left[1].y > straight[1].y);
  assert.ok(speed.rotation.z < rest);
  const reading = speed.rotation.z;
  const right = pose(-0.58, -6);
  assert.ok(right[0].y > straight[0].y && right[1].y < straight[1].y);
  assert.equal(speed.rotation.z, reading);
});

async function loadGrip() {
  const data = await readFile(
    new URL("../../public/models/taxi-grip.glb", import.meta.url),
  );
  const grip = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    "",
  );
  return grip;
}

test("switching vehicles fits a single driver rig behind each wheel and leaves the road visible", async (t) => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    fp = createFirstPerson(camera);
  const grip = await loadGrip();
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => {
    delete globalThis.document;
  });
  const cabin = createCabin(scene, null, grip.scene);
  const wheel = cabin.root.getObjectByName("Steering wheel");
  const eyes = new Set();
  for (const name of [
    "Taxi",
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
    "Omni",
    "MarutiOmni",
    "Padmini",
    "Ambulance",
    "Tempo",
    "Punjab",
    "Konkan",
    "WaterTanker",
    "Innova",
    "City",
    "Creta",
    "Ace",
    "Traveller",
    "FireEngine",
    "BESTBus",
  ]) {
    const active = vehicle(false);
    if (["Taxi", "Omni", "Tempo"].includes(name)) active.userData.cabin = name;
    else active.userData.model = name;
    const bays = {
      Ambulance: "PatientBay",
      Traveller: "PassengerBay",
      BESTBus: "Bus passengers",
    };
    if (bays[name]) {
      const bay = new T.Mesh(new T.BoxGeometry(1.7, 0.1, 3.2));
      bay.position.set(0, 0.68, 1.05);
      bay.name = bays[name];
      active.add(bay);
    }
    const frame = { active, dt: 1 / 60, yaw: active.rotation.y, pitch: 0 };
    assert.equal(fp.nextView(active), "Driver’s seat", name);
    fp.toggle(active);
    fp.update(frame);
    cabin.update(active, frame.dt, 12, { stage: "off" }, "Mira");
    scene.updateMatrixWorld(true);
    const eye = active.worldToLocal(camera.position.clone());
    eyes.add(eye.toArray().join());
    const centre = active.worldToLocal(wheel.getWorldPosition(new T.Vector3()));
    assert.ok(eye.x > 0.25 && Math.abs(eye.x - centre.x) < 1e-6, name);
    assert.ok(eye.y - centre.y > 0.25 && eye.z - centre.z > 0.4, name);
    const ahead = new T.Raycaster(
      camera.position,
      camera.getWorldDirection(new T.Vector3()),
      0,
      4,
    );
    assert.equal(ahead.intersectObject(cabin.root).length, 0, name);
    assert.equal(
      cabin.root.getObjectsByProperty("isSkinnedMesh", true).length,
      3,
      name,
    );
    const speedometer = cabin.root.getObjectByName("km/h");
    assert.ok(speedometer, name);
    if (
      [
        "EvoIX",
        "Santro",
        "Indica",
        "Octavia",
        "Corolla",
        "Nano",
        "Swift",
        "WagonR",
        "Esteem",
        "Thar",
        "Scorpio",
        "Innova",
        "City",
        "Creta",
      ].includes(name)
    ) {
      const speedX = active.worldToLocal(
        speedometer.getWorldPosition(new T.Vector3()),
      ).x;
      assert.equal(
        Math.abs(speedX) < 0.05,
        name === "Nano",
        name + " central instrument",
      );
      const reading = speedometer.rotation.z;
      cabin.update(active, frame.dt, 0, { stage: "off" }, "Mira");
      assert.ok(speedometer.rotation.z > reading, name + " speed needle");
    }
    assert.equal(
      !!cabin.root.getObjectByName("RPM"),
      [
        "EvoIX",
        "Indica",
        "Octavia",
        "Corolla",
        "Swift",
        "Thar",
        "Scorpio",
        "Esteem",
        "Innova",
        "City",
        "Creta",
      ].includes(name),
      name,
    );
    const bay = cabin.root.getObjectByName(bays[name] ?? "PatientBay");
    assert.equal(!!bay, !!bays[name], name);
    if (bay) {
      const source = active.getObjectByName(bays[name]);
      assert.notEqual(bay, source);
      assert.equal(bay.geometry, source.geometry);
    }
    const meter = cabin.root.getObjectByName("Fare meter");
    assert.equal(!!meter, name === "Omni" || name === "Taxi", name);
    if (name === "Omni") {
      assert.equal(meter.visible, false);
      cabin.update(active, frame.dt, 0, { stage: "idle" }, "Mira");
      assert.equal(meter.visible, true);
    }
    assert.equal(fp.nextView(active), "Hood view", name);
    fp.toggle(active);
    fp.update(frame);
    assert.ok(active.worldToLocal(camera.position.clone()).z < -1, name);
    assert.equal(fp.nextView(active), "Third person", name);
    fp.toggle(active);
    assert.equal(fp.update({ ...frame, dt: 0.5 }), 0, name);
  }
  assert.equal(eyes.size, 26);
});

test("an auto's driver looks out under the hood, not from inside it", () => {
  const auto = vehicle(false),
    camera = new T.PerspectiveCamera(),
    fp = createFirstPerson(camera);
  auto.userData.auto = true;
  const rider = new T.Group(),
    body = new T.Group(),
    head = new T.Bone();
  rider.name = "Rider";
  head.name = "Head";
  head.position.y = 1.7;
  auto.add(rider.add(body.add(head)));
  const frame = { active: auto, dt: 1 / 60, yaw: auto.rotation.y, pitch: 0 };
  assert.equal(fp.nextView(auto), "First person");
  fp.toggle(auto);
  assert.equal(fp.update(frame), 1, "cuts in without passing through the hood");
  const eye = auto.worldToLocal(camera.position.clone());
  // Between the cowl (1.12 m) and the hood lining (1.668 m), behind the glass.
  assert.ok(eye.y > 1.3 && eye.y < 1.6 && eye.z > -0.8 && eye.z < 0);
  assert.ok(head.scale.x < 0.01, "the driver's head is out of the lens");
  fp.toggle(auto);
  assert.equal(fp.update(frame), 0);
  assert.equal(head.scale.x, 1);
});
