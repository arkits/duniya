import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.js";

for (const [file, count] of [
  ["auto", 3],
  ["kaali", 4],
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
      assert.ok(lamps.every((m) => m.emissiveIntensity > 1));
      scene.position.z = 0;
      update(0.05, false);
      assert.ok(lamps.every((m) => m.emissiveIntensity < 1));
      assert.ok(wheels.every((w) => Math.abs(w.rotation.x) < 1e-5));
    },
  );
}
