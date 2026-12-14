import assert from "node:assert/strict";
import { test } from "node:test";
import * as T from "three";
import { fitJunctions } from "./fort-junctions.mjs";

test("street fittings preserve unrelated masonry and register every signal pole", () => {
  const scene = new T.Scene(),
    posts = [[1, 1]];
  const masonry = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.93 }),
    3,
  );
  const transforms = [
    new T.Matrix4().makeScale(0.29, 0.2, 1).setPosition(80, 0.1, 30.5),
    new T.Matrix4().makeScale(1, 0.2, 0.29).setPosition(85.5, 0.1, 8),
    new T.Matrix4().makeScale(56, 0.11, 68).setPosition(108, 0.054, 42),
  ];
  transforms.forEach((m, i) => {
    masonry.setMatrixAt(i, m);
    masonry.setColorAt(i, new T.Color([0x292829, 0xe9b244, 0xb4a898][i]));
  });
  scene.add(masonry);
  assert.deepEqual(fitJunctions(scene, posts), { kerbs: 2, signals: 40 });
  assert.equal(new Set(posts.map((p) => p.join(","))).size, 41);
  assert.equal(masonry.count, 1);
  const matrix = new T.Matrix4(),
    colour = new T.Color();
  masonry.getMatrixAt(0, matrix);
  masonry.getColorAt(0, colour);
  assert.equal(colour.getHex(), 0xb4a898);
  assert.deepEqual(matrix.elements, transforms[2].elements.map(Math.fround));
  const blocks = scene.getObjectByName("FortKerbs");
  blocks.geometry.computeBoundingBox();
  assert.ok(Math.abs(blocks.geometry.boundingBox.max.y - 0.2) < 0.0001);
  assert.equal(scene.getObjectByName("FortStopLines").count, 40);
  for (const name of ["SignalNorth", "SignalEast"]) {
    const lenses = scene.children.find((o) => o.material.name === name);
    assert.equal(lenses.count, 20 * 2 * 3);
    for (let i = 0; i < lenses.count; i++) {
      lenses.getColorAt(i, colour);
      assert.equal(colour.getHex(), [0xff1004, 0xff9905, 0x00ff8f][i % 3]);
    }
  }
});
