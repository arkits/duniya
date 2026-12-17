import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { keysFor, padKeys, weighKeys } from "../../src/crowd/pose-keys.ts";

const body = (targets) => {
  const g = new T.BoxGeometry();
  for (const name of ["position", "normal"])
    g.morphAttributes[name] = Array.from({ length: targets }, () =>
      g.attributes[name].clone(),
    );
  return g;
};

test("a body has no targets, three or eight", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 7, 8, 9].map(keysFor),
    [0, 3, 3, 3, 8, 8, 8, 9],
  );
  const g = body(2),
    second = g.morphAttributes.normal[1];
  assert.equal(padKeys(g), 3);
  assert.equal(padKeys(g), 3);
  assert.equal(g.morphAttributes.normal.length, 3);
  assert.equal(g.morphAttributes.normal[2], second);
  assert.equal(padKeys(new T.BoxGeometry()), 0);
});

test("weights of fewer targets stay in their own row", () => {
  const mesh = new T.InstancedMesh(body(2), new T.Material(), 3);
  assert.equal(weighKeys(mesh), 3);
  mesh.setMorphAt(0, { morphTargetInfluences: [0.25, 0.25] });
  mesh.setMorphAt(1, { morphTargetInfluences: [0, 0, 1] });
  mesh.setMorphAt(2, { morphTargetInfluences: [0.5] });
  mesh.setMorphAt(1, { morphTargetInfluences: [0.5] }); // the third goes
  assert.equal(mesh.morphTexture.image.width, 4);
  assert.deepEqual(
    [...mesh.morphTexture.image.data],
    [0.5, 0.25, 0.25, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0],
  );
});
