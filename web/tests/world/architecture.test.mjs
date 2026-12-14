import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { shopAt } from "../../src/world/shop-layout.js";

test("neighbouring shops never repeat their interior", () => {
  for (const r of [-Math.PI / 2, Math.PI / 2, Math.PI, 0]) {
    const bays = [];
    for (let i = 0; i < 5; i++) {
      const n = r === Math.PI || r === Math.PI / 2 ? 4 - i : i;
      for (const u of [-3, 3]) bays.push(shopAt(0, 0, n, n, r, u));
    }
    assert.equal(new Set(bays).size, 4);
    for (let i = 1; i < bays.length; i++) assert.notEqual(bays[i], bays[i - 1]);
  }
});
test("both Sketchfab vehicles have four wheel pivots, textured bodies and brake lights", async () => {
  for (const name of ["premier", "omni"]) {
    const data = await readFile(
      new URL("../../public/models/" + name + ".glb", import.meta.url),
    );
    const glb = JSON.parse(
      data.toString("utf8", 20, 20 + data.readUInt32LE(12)),
    );
    const wheels = glb.nodes.filter((n) => n.name.startsWith("Wheel"));
    assert.equal(wheels.length, 4);
    assert.equal(wheels.filter((n) => n.translation[2] < 0).length, 2);
    assert.ok(glb.materials.some((m) => m.name === "a71512"));
    assert.ok(
      glb.materials.some((m) => m.pbrMetallicRoughness?.baseColorTexture),
    );
  }
});
