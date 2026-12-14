import test from "node:test";
import assert from "node:assert/strict";
import { marketStreet } from "../../src/world/market.js";
import { readFileSync } from "node:fs";

test("market props leave both pavement walking lanes and outer driving lanes open", () => {
  const posts = [];
  const noop = () => {};
  marketStreet({
    put: noop,
    box: noop,
    beam: noop,
    posts,
    art: { posters: [1, 2, 3, 4] },
  });
  for (const side of [-1, 1]) {
    for (const [lane, radius] of [
      [6.55, 0.96],
      [9.8, 0.32],
      [10.33, 0.32],
    ]) {
      for (const [x, z] of posts)
        assert.ok(
          Math.abs(x - (72 + side * lane)) > radius + 0.15,
          "blocked at " + [x, z],
        );
    }
    for (const z of side === 1 ? [18, 26, 51] : [23, 29, 54]) {
      assert.ok(
        posts.some(
          ([x, p]) =>
            Math.abs(x - 72 - side * 8.94) < 0.35 && Math.abs(p - z) < 0.1,
        ),
      );
    }
  }
});
test("the Blender bus has four wheels and a route sign material", () => {
  const bin = readFileSync(new URL("../../public/best.glb", import.meta.url));
  const model = JSON.parse(bin.toString("utf8", 20, 20 + bin.readUInt32LE(12)));
  assert.equal(model.nodes.filter((o) => o.name.startsWith("Wheel")).length, 4);
  assert.ok(model.materials.some((m) => m.name === "e3d3b2"));
});
