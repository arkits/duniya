import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { seatDriver } from "../../src/player/driver.ts";
import { createFirstPerson } from "../../src/player/firstperson.ts";
import { cabinFor, steeringWheel } from "../../src/vehicles/cabin-layout.ts";
import { ignite, stepFire } from "../../src/vehicles/fire.ts";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
async function load(name) {
  const b = await readFile(
    new URL("../../public/" + name + ".glb", import.meta.url),
  );
  return new GLTFLoader().parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    "",
  );
}
const MODELS =
  "Ambassador Maruti800 Bolero Nano Swift WagonR Esteem EvoIX Santro Indica Octavia Corolla Thar Scorpio Punjab Konkan WaterTanker MarutiOmni Padmini Ambulance Innova City Creta Ace Traveller FireEngine Taxi Omni Tempo PatrolSUV CIDSUV ArmyALSV BESTBus".split(
    " ",
  );
function parked(model) {
  const car = new T.Group();
  car.userData = { model };
  car.position.set(40, 2, -7);
  car.rotation.set(0.1, 2.2, 0, "YXZ");
  return car;
}

for (const name of ["kabir", "mira"]) {
  const driver = seatDriver(await load(name));
  const place = (car, bone) =>
    car.worldToLocal(
      driver.getObjectByName(bone).getWorldPosition(new T.Vector3()),
    );
  test(name + " sits at the wheel of every car, whichever came before", () => {
    for (const model of [...MODELS, ...MODELS.toReversed()]) {
      const car = parked(model),
        layout = cabinFor(car);
      driver.userData.fit(layout);
      car.add(driver);
      const head = place(car, "Head"),
        [x, y, z] = layout.eye;
      assert.ok(Math.abs(head.x - x) < 0.01, model + " head across");
      assert.ok(Math.abs(head.y + 0.09 - y) < 0.01, model + " head height");
      assert.ok(head.z > z - 0.05 && head.z < z + 0.13, model + " head along");
      assert.ok(place(car, "Hips").y < y - 0.6, model + " hips");
      const { centre, radius, tilt } = steeringWheel(layout);
      const hub = new T.Vector3(...centre);
      const axis = new T.Vector3(0, 0, 1).applyAxisAngle(
        new T.Vector3(1, 0, 0),
        tilt,
      );
      for (const steer of [0, 0.55, -0.55, 0]) {
        driver.userData.updateFace(1 / 60, 8, steer);
        for (const side of ["Left", "Right"]) {
          // Fingers closed round the rim: the knuckles stay beside it.
          const knuckle = place(car, side + "HandMiddle2").sub(hub);
          const off = knuckle.dot(axis);
          const r = knuckle.addScaledVector(axis, -off).length();
          assert.ok(
            Math.hypot(r - radius, off) < 0.06,
            [model, side, steer, r - radius, off].join(" "),
          );
        }
      }
    }
  });
  test(name + " stays out of the hood view and of the car's fire", () => {
    const car = parked("Swift");
    const body = new T.Mesh(
      new T.BoxGeometry(1.6, 1, 4),
      new T.MeshStandardMaterial({ color: 0xff0000 }),
    );
    body.position.y = 0.5;
    car.add(body);
    driver.userData.fit(cabinFor(car));
    car.add(driver);
    const camera = new T.PerspectiveCamera(),
      fp = createFirstPerson(camera);
    fp.toggle(car);
    fp.toggle(car);
    fp.update({ active: car, dt: 1, yaw: 2.2, pitch: 0, root: driver });
    assert.ok(car.worldToLocal(camera.position.clone()).z < -1);
    assert.equal(driver.getObjectByName("Head").scale.x, 1);

    const worn = [];
    driver.traverse((o) => o.isMesh && worn.push([o, o.material]));
    const paint = body.material;
    ignite(car);
    for (let i = 0; i < 200; i++) stepFire(car, 0.1);
    assert.notEqual(body.material, paint);
    for (const [mesh, material] of worn) assert.equal(mesh.material, material);
  });
}
