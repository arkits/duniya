import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createFortDetails } from "../../src/world/fort-detail.js";

test("Fort street batches detailed, finite meshes at pedestrian scale", async (t) => {
  const ctx = new Proxy(
    {},
    {
      get: (_, name) =>
        name === "createLinearGradient"
          ? () => ({ addColorStop() {} })
          : () => {},
    },
  );
  const documentBefore = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => {
    if (documentBefore) globalThis.document = documentBefore;
    else delete globalThis.document;
  });
  t.mock.method(
    T.TextureLoader.prototype,
    "loadAsync",
    async () => new T.Texture({ width: 1024, height: 1024 }),
  );
  const putDetails = await createFortDetails();
  const batches = new Map();
  let triangles = 0;
  putDetails((g, material, color, ...transform) => {
    assert.ok(transform.every(Number.isFinite));
    const id = g.uuid + material.uuid;
    if (!batches.has(id)) {
      for (const attr of Object.values(g.attributes))
        assert.ok(attr.array.every(Number.isFinite));
      g.computeBoundingBox();
      assert.ok(g.boundingBox.min.y >= -0.5 || transform[1] > 3);
      assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    }
    batches.set(id, (batches.get(id) ?? 0) + 1);
    triangles += g.index.count / 3;
  });
  assert.ok(
    [...batches.values()].includes(48),
    "nine street bays and three on the corner, four floors high",
  );
  assert.ok(batches.size <= 12);
  t.diagnostic(
    batches.size + " batches, " + triangles + " instanced triangles",
  );
});
