import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fitCoachwork } from "../../src/vehicles/coachwork.ts";
import { dressBridgeVehicle } from "../../src/vehicles/bridge-livery.ts";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.ts";

test("fitted coachwork and spun wheels keep valid geometry and share materials", async () => {
  // Only geometry is tested. Stub the browser's atlas drawing and GLB decoding.
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document = {
    createElement: () => ({ getContext: () => context }),
  };
  try {
    const models = await Promise.all(
      ["auto", "models/premier", "models/omni", "motorbike"].map(
        async (name) => {
          const data = await readFile(
            new URL("../../public/" + name + ".glb", import.meta.url),
          );
          return new GLTFLoader().parseAsync(
            data.buffer.slice(
              data.byteOffset,
              data.byteOffset + data.byteLength,
            ),
            "",
          );
        },
      ),
    );
    const bike = models.at(-1).scene;
    const front = bike.getObjectByName("WheelFront");
    const spokes = front.geometry;
    const van = models[2].scene;
    const hardware = van.getObjectByName("Coachwork");
    fitCoachwork(models, null);
    assert.deepEqual(
      van.children.filter((o) => o.name === "Coachwork"),
      [hardware],
    );
    assert.equal(van.getObjectByName("RoofRack").material, hardware.material);
    assert.ok(van.getObjectByName("Windows").material.transparent);
    assert.ok(van.getObjectByName("Omni").material.map);
    const update = animateVehicle(van);
    const brake = van.getObjectByName("TailLamp").material;
    update(1 / 60, false);
    const idle = brake.emissiveIntensity;
    van.position.z -= 0.5;
    update(1 / 60, true);
    assert.ok(brake.emissiveIntensity > idle);
    assert.ok(
      van.children
        .filter((o) => o.name.startsWith("Wheel"))
        .every((w) => w.rotation.x < 0),
    );
    const patrol = van.clone();
    patrol.userData.height = 1.91;
    assert.equal(dressBridgeVehicle(patrol), null);
    assert.ok(dressBridgeVehicle(patrol));
    assert.equal(patrol.getObjectByName("RoofRack").visible, false);
    assert.equal(patrol.getObjectByName("Omni").material.map, null);
    assert.ok(van.getObjectByName("RoofRack").visible);
    assert.ok(van.getObjectByName("Omni").material.map);
    assert.equal(front.geometry, spokes, "bike must keep its own wheels");
    assert.equal(spokes.attributes.finish, spokes.attributes.uv);
    assert.ok(spokes.attributes.finish.array.every((v) => v >= 0 && v <= 1));
    assert.equal(front.material, bike.getObjectByName("Fork").material);
    for (const [{ scene }, name, data, top] of [
      [models[0], "AutoNeedle", { auto: true }, 80],
      [models.at(-1), "BikeNeedle", { bike: true }, 160],
    ]) {
      const root = scene.clone();
      Object.assign(root.userData, data);
      const needle = root.getObjectByName(name);
      const animate = animateVehicle(root);
      const reading = (kmh) => {
        root.userData.physics = { steer: 0, speed: kmh / 3.6 };
        animate(1 / 60, false);
        return needle.rotation.z;
      };
      const zero = reading(0);
      assert.ok(zero > 2, name + " rests at the bottom left");
      assert.ok(
        Math.abs(reading(top / 2)) < 1e-6,
        name + " is upright halfway",
      );
      assert.ok(Math.abs(reading(-top / 4) - zero / 2) < 1e-6, "reverse");
      assert.equal(reading(top * 2), -zero, name + " stops at the end");
    }
    models.pop();
    const wheelMaterial = models[0].scene.getObjectByName("Wheel").material;
    for (const { scene } of models) {
      const trim = scene.getObjectByName("Coachwork");
      assert.ok(trim);
      assert.equal(trim.geometry.groups.length, 0);
      for (const part of [
        trim,
        ...scene.children.filter((o) => o.name.startsWith("Wheel")),
      ]) {
        for (const attr of Object.values(part.geometry.attributes))
          assert.ok(attr.array.every(Number.isFinite));
        assert.equal(
          part.geometry.attributes.position.count,
          part.geometry.attributes.finish.count,
        );
        if (part !== trim) assert.ok(part.material === wheelMaterial);
      }
    }
  } finally {
    delete globalThis.self;
    delete globalThis.createImageBitmap;
    delete globalThis.document;
  }
});
