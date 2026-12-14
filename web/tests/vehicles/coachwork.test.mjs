import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fitCoachwork } from "../../src/vehicles/coachwork.js";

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
    fitCoachwork(models, null);
    assert.equal(front.geometry, spokes, "bike must keep its own wheels");
    assert.equal(spokes.attributes.finish, spokes.attributes.uv);
    assert.ok(spokes.attributes.finish.array.every((v) => v >= 0 && v <= 1));
    assert.equal(front.material, bike.getObjectByName("Fork").material);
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
