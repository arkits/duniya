import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { detailVehicles } from "./vehicle-detail.mjs";

const sizes = new Map([
  ["best", [3, 3.3, 10.6]],
  ["auto", [1.9, 2, 3]],
  ["models/premier", [1.85, 1.85, 4.6]],
]);
const models = new Map([...sizes.keys()].map((name) => [name, new T.Group()]));
detailVehicles(models);

for (const [name, scene] of models) {
  test(name + " preserves the vehicle frame and packed paint data", () => {
    const hardware = scene.getObjectByName("FittedHardware");
    const g = hardware.geometry;
    assert.equal(scene.clone().getObjectByName("FittedHardware").geometry, g);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const [width, height, length] = sizes.get(name);
    assert.ok(min.y > 0 && max.y <= height);
    assert.ok(Math.max(-min.x, max.x) <= width / 2);
    assert.ok(Math.max(-min.z, max.z) <= length / 2);
    const { position, normal, finish, color } = g.attributes;
    assert.equal(position.count % 3, 0);
    assert.ok(position.array.every(Number.isFinite));
    for (const attr of [normal, finish, color])
      assert.equal(attr.count, position.count);
    assert.ok(normal.array.every(Number.isFinite));
    for (const attr of [finish, color])
      assert.ok(attr.array.every((value) => value >= 0 && value <= 1));
    assert.ok(hardware.material.vertexColors);
    assert.equal(finish.itemSize, 2);
    const hasFinish = (predicate) =>
      finish.array.some(
        (metal, i) => i % 2 === 0 && predicate(metal, finish.array[i + 1]),
      );
    assert.ok(
      hasFinish((m, r) => m > 0.9 && r < 0.2),
      "missing polished metal",
    );
    assert.ok(
      hasFinish((m, r) => m < 0.05 && r > 0.75),
      "missing rubber",
    );
  });
}
