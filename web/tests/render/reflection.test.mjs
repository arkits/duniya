import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { clipHorizontalReflection } from "../../src/render/reflection.ts";

test("reversed depth clips geometry below the water even with an off-centre chase camera", () => {
  const main = new T.PerspectiveCamera(52, 16 / 9, 0.08, 2500);
  main._reversedDepth = true;
  main.setViewOffset(1600, 900, 85, 0, 1600, 900);
  const cam = main.clone();
  cam.position.set(0, -2, 5);
  cam.lookAt(0, 1, -3);
  cam.updateMatrixWorld();
  const reflector = { getReflectionCamera: () => cam };
  const level = 0.34;
  clipHorizontalReflection(reflector, level, cam, main);
  const depth = (y) => new T.Vector3(1, y, -4).project(cam).z;
  assert.ok(Math.abs(depth(level) - 1) < 1e-6);
  assert.ok(depth(level - 0.1) > 1);
  assert.ok(depth(level + 0.1) < 1 && depth(level + 0.1) > 0);
  const point = new T.Vector3(2, 0.8, -5);
  assert.ok(point.clone().project(cam).unproject(cam).distanceTo(point) < 1e-6);
});

test("ordinary depth and unrelated cameras retain their projection", () => {
  const main = new T.PerspectiveCamera();
  const other = main.clone();
  const projection = main.projectionMatrix.clone();
  const reflector = { getReflectionCamera: () => other };
  clipHorizontalReflection(reflector, 0, other, main);
  assert.ok(other.projectionMatrix.equals(projection));
  main._reversedDepth = true;
  clipHorizontalReflection(reflector, 0, main, main);
  assert.ok(main.projectionMatrix.equals(projection));
});
