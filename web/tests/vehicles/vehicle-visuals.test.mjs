import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.ts";
import { SPECS } from "../../src/vehicles/handling.ts";
import { scooterModel } from "../../src/world/scooter.ts";
import { parkedMotorbike } from "../../src/world/street-dress.ts";

for (const [file, count] of [
  ["auto", 3],
  ["kaali", 4],
  ["motorbike", 2],
]) {
  test(
    file + " wheels pivot independently and brake lamps respond",
    async () => {
      const data = await readFile(
        new URL("../../public/" + file + ".glb", import.meta.url),
      );
      const { scene } = await new GLTFLoader().parseAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        "",
      );
      const update = animateVehicle(scene);
      const wheels = scene.children.filter((child) =>
        child.name.startsWith("Wheel"),
      );
      assert.equal(wheels.length, count);
      const lamps = [];
      scene.traverse((o) => {
        if (o.material?.emissive.r > 0) lamps.push(o.material);
      });
      assert.ok(lamps.length);
      scene.position.z = -1;
      scene.userData.physics = { steer: 0.35 };
      update(0.05, true);
      for (const wheel of wheels) {
        assert.ok(Math.abs(wheel.rotation.x * wheel.position.y + 1) < 1e-5);
        assert.equal(wheel.rotation.y > 0, wheel.position.z < 0);
      }
      // What the hands of whoever drives it go by (crowd/motorist.ts).
      const { steered } = scene.userData;
      assert.ok(steered > 0 && steered < 0.35);
      assert.ok(lamps.every((m) => m.emissiveIntensity > 1));
      if (file === "motorbike") {
        const fork = scene.getObjectByName("Fork");
        const front = scene.getObjectByName("WheelFront");
        assert.ok(fork.position.equals(front.position));
        // The bars, mirrors and dials turn with it.
        assert.ok(fork.getObjectByName("BikeNeedle"));
        fork.geometry.computeBoundingBox();
        const { min, max } = fork.geometry.boundingBox;
        assert.ok(fork.position.y + max.y > 1.2 && max.x - min.x > 0.7);
        assert.ok(
          Math.abs(
            wheels[0].position.distanceTo(wheels[1].position) -
              SPECS.bike.wheelbase,
          ) < 1e-5,
        );
        const axle = (mesh) =>
          new Vector3(1, 0, 0).applyQuaternion(mesh.quaternion);
        assert.ok(axle(fork).distanceTo(axle(front)) < 1e-6);
        for (const w of wheels) {
          w.geometry.computeBoundingBox();
          assert.ok(
            Math.abs(w.position.y + w.geometry.boundingBox.min.y) < 0.002,
          );
        }
      }
      scene.position.z = 0;
      update(0.05, false);
      assert.ok(lamps.every((m) => m.emissiveIntensity < 1));
      assert.ok(wheels.every((w) => Math.abs(w.rotation.x) < 1e-5));
    },
  );
}

test("parked bikes keep street contact and tint only their enamel", () => {
  const { frame, panels } = parkedMotorbike();
  frame.computeBoundingBox();
  assert.ok(Math.abs(frame.boundingBox.min.y) < 0.005);
  assert.ok(frame.attributes.color.array.some((x) => x < 0.1));
  assert.ok(panels.attributes.color.array.every((x) => x === 1));
  assert.ok((frame.index.count + panels.index.count) / 3 < 4000);
});

test("the scooter's speedometer turns with the bars, faces the rider and follows the speed", () => {
  const { scene } = scooterModel(null, new Texture());
  const fork = scene.getObjectByName("Fork"),
    needle = fork.getObjectByName("ScooterNeedle");
  const animate = animateVehicle(scene);
  const reading = (kmh) => {
    scene.userData.physics = { steer: 0, speed: kmh / 3.6 };
    animate(1 / 60, false);
    return needle.rotation.z;
  };
  const zero = reading(0);
  assert.ok(zero > 2);
  assert.ok(Math.abs(reading(50)) < 1e-6);
  assert.equal(reading(SPECS.scooter.top * 3.6 * 2), -zero);
  scene.updateMatrixWorld(true);
  const normal = new Vector3(0, 0, 1).transformDirection(needle.matrixWorld);
  assert.ok(normal.y > 0.7 && normal.z > 0.4, "tilts up and back");
});
