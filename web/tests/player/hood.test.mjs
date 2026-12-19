import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createFirstPerson } from "../../src/player/firstperson.ts";
import { cabinFor } from "../../src/vehicles/cabin-layout.ts";
import { fitCoachwork } from "../../src/vehicles/coachwork.ts";

async function load(name) {
  const b = await readFile(
    new URL("../../public/" + name + ".glb", import.meta.url),
  );
  return new GLTFLoader().parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    "",
  );
}

test("the hood camera rides in the open just above every car, van and lorry", async (t) => {
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document = {
    createElement: () => ({ getContext: () => context }),
  };
  t.after(() => {
    delete globalThis.document;
  });
  const [auto, premier, omni, bike, taxi, tempo, fleet, cid, army] =
    await Promise.all(
      [
        "auto",
        "models/premier",
        "models/omni",
        "motorbike",
        "kaali",
        "tempo",
        "models/fleet",
        "models/cid-suv",
        "models/army-truck",
      ].map(load),
    );
  fitCoachwork([auto, premier, omni, bike], null);
  for (const [{ scene }, cabin] of [
    [premier, "Taxi"],
    [taxi, "Taxi"],
    [omni, "Omni"],
    [tempo, "Tempo"],
  ])
    scene.userData.cabin = cabin;
  const all = {
    premier: premier.scene,
    taxi: taxi.scene,
    omni: omni.scene,
    tempo: tempo.scene,
    cid: cid.scene.getObjectByName("CIDSUV"),
    army: army.scene.getObjectByName("ArmyALSV"),
  };
  all.cid.userData.model = "CIDSUV";
  all.army.userData.model = "ArmyALSV";
  for (const car of fleet.scene.children)
    if (cabinFor(car)) all[car.userData.model] = car;
  assert.ok(Object.keys(all).length > 18);

  for (const [name, model] of Object.entries(all)) {
    const car = model.clone();
    car.position.set(40, 2, -7);
    car.rotation.set(0.1, 2.2, 0, "YXZ");
    car.updateMatrixWorld(true);
    const camera = new T.PerspectiveCamera(),
      fp = createFirstPerson(camera);
    fp.toggle(car);
    fp.toggle(car);
    fp.update({ active: car, dt: 1, yaw: 2.2, pitch: 0, root: car });
    const eye = car.worldToLocal(camera.position.clone());
    // Everything drawn counts, glass too, and from either side.
    const drawn = [];
    car.traverse((o) => {
      if (!o.isMesh) return;
      o.material = new T.MeshBasicMaterial({ side: T.DoubleSide });
      drawn.push(o);
    });
    const gap = (x, y, z) => {
      const way = new T.Vector3(x, y, z).transformDirection(car.matrixWorld);
      const ray = new T.Raycaster(camera.position, way);
      return ray.intersectObjects(drawn, false)[0]?.distance ?? Infinity;
    };
    const at = `${name} from ${eye.toArray().map((v) => v.toFixed(2))}`;
    await t.test(name, () => {
      assert.equal(gap(0, 1, 0), Infinity, at + " has the car overhead");
      assert.equal(gap(0, 0, -1), Infinity, at + " has the car ahead");
      const below = gap(0, -1, 0);
      assert.ok(below > 0.15 && below < 0.6, at + " floats at " + below);
      // The short, steep bonnets still show at the foot of the picture.
      if (name === "Swift" || name === "WagonR")
        assert.ok(gap(0, -Math.tan(0.56), -1) < 1, at + " shows no bonnet");
    });
  }
});
