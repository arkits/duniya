import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  clipHorizontalReflection,
  reflectionCache,
  reflectionParallax,
} from "../../src/render/reflection.ts";

const camera = () => {
  const cam = new T.PerspectiveCamera(50, 16 / 9, 0.08, 2500);
  cam.position.set(4, 2.2, 6);
  cam.lookAt(0, 1, 0);
  return cam;
};

test("a parked camera reuses the reflection until the traffic cadence", () => {
  const cache = reflectionCache({ height: 360 });
  const cam = camera();
  assert.ok(cache.stale(cam, 0));
  cache.store(cam, 0);
  assert.ok(!cache.stale(cam, 16));
  assert.ok(!cache.stale(cam, 50));
  assert.ok(cache.stale(cam, 66));
});

test("walking without reprojection exceeds a texel in a single frame", () => {
  const cache = reflectionCache({ height: 360 });
  const cam = camera();
  cache.store(cam, 0);
  // 3.6 m/s at 60 Hz: the old 0.24 m threshold held this for four frames.
  cam.position.x += 0.06;
  assert.ok(cache.error(cam) > 1.5);
  // Even so it is drawn every other frame at most.
  assert.ok(!cache.stale(cam, 16));
  assert.ok(cache.stale(cam, 33));
});

test("the reflection makes room for the far shadow map, but not for a cut", () => {
  const cache = reflectionCache({ height: 360 });
  const cam = camera();
  cache.store(cam, 0);
  cam.position.x += 0.06;
  assert.ok(!cache.stale(cam, 16));
  assert.ok(!cache.stale(cam, 33, true));
  assert.ok(cache.stale(cam, 50, true));
  cache.store(cam, 50);
  cam.rotateY(0.6);
  assert.ok(cache.stale(cam, 66, true));
  cache.store(cam, 66);
  cache.invalidate();
  assert.ok(cache.stale(cam, 83, true));
});

test("depth-corrected reuse limits translation without relaxing turns", () => {
  const cache = reflectionCache({ height: 360, translationBudget: 9 });
  const cam = camera();
  cache.store(cam, 0);
  cam.position.x += 0.12;
  assert.ok(!cache.stale(cam, 33));
  cam.position.x += 0.06;
  assert.ok(cache.stale(cam, 50));
  cache.store(cam, 50);
  cam.rotateY(0.02);
  assert.ok(!cache.stale(cam, 66));
  assert.ok(cache.stale(cam, 83));
});

for (const reversed of [false, true]) {
  test(
    "cached reflections track a translated eye on a flat facade, reversed Z = " +
      reversed,
    () => {
      const main = camera();
      main._reversedDepth = reversed;
      main.setViewOffset(1600, 900, 85, 0, 1600, 900);
      const view = main.clone();
      view._reversedDepth = reversed;
      view.position.set(0, -2, 5);
      view.lookAt(0, 1, -3);
      view.updateMatrixWorld();
      clipHorizontalReflection(
        { getReflectionCamera: () => view },
        0,
        view,
        main,
      );
      const shift = reflectionParallax();
      shift.store(view);
      assert.equal(shift.origin.length(), 0);
      main.position.set(0.09, 2.01, 4.93);
      shift.update(view, main, 0);
      const eye = main.position.clone();
      eye.y *= -1;
      const road = new T.Vector3(1, 0, -2);
      const hit = eye.clone().lerp(road, 1.6);
      const depth = (point) =>
        -point.clone().applyMatrix4(view.matrixWorldInverse).z;
      const uv = (point) => {
        const p = point.clone().project(view);
        return new T.Vector2(0.5 + 0.5 * p.x, 0.5 + 0.5 * p.y);
      };
      // The cached texel at the road UV hits the same view-parallel wall.
      const oldHit = view.position.clone().lerp(road, depth(hit) / depth(road));
      const z = oldHit.project(view).z;
      const p = uv(road);
      const inv = shift.inverseDepth.dot(
        new T.Vector4(p.x, p.y, reversed ? z : z * 0.5 + 0.5, 1),
      );
      assert.ok(Math.abs(inv - 1 / depth(hit)) < 1e-8);
      const c = shift.origin;
      const corrected = p
        .clone()
        .addScaledVector(
          p.clone().multiplyScalar(c.w).sub(new T.Vector2(c.x, c.y)),
          (1 - depth(road) * inv) / (depth(road) - c.w),
        );
      assert.ok(p.distanceTo(uv(hit)) > 0.001);
      assert.ok(corrected.distanceTo(uv(hit)) < 1e-8);
    },
  );
}

test("sub-texel drift and gentle turns keep the cached image", () => {
  const cache = reflectionCache({ height: 360 });
  const cam = camera();
  cache.store(cam, 0);
  cam.position.y += 0.01;
  cam.rotateY(0.005);
  assert.ok(cache.error(cam) < 1.5);
  assert.ok(!cache.stale(cam, 16));
  cam.rotateY(0.02);
  assert.ok(cache.stale(cam, 16));
});

test("a change of aspect invalidates immediately, a zoom a frame later", () => {
  const cache = reflectionCache({ height: 360 });
  const cam = camera();
  cache.store(cam, 0);
  cam.fov += 0.5;
  assert.ok(!cache.stale(cam, 1));
  assert.ok(cache.stale(cam, 2));
  cam.fov -= 0.5;
  cam.aspect = 4 / 3;
  assert.ok(cache.stale(cam, 1));
});

test("an aiming shoulder shift slides the frame like a turn", () => {
  const cache = reflectionCache({ height: 360, translationBudget: 9 });
  const cam = camera();
  cam.setViewOffset(1200, 720, 86, 0, 1200, 720);
  cache.store(cam, 0);
  // Sub-pixel damping at rest keeps the image.
  cam.setViewOffset(1200, 720, 86.5, 0, 1200, 720);
  assert.ok(!cache.stale(cam, 16));
  // The same frame at double the resolution has the same projected centre.
  cam.setViewOffset(2400, 1440, 172, 0, 2400, 1440);
  assert.ok(!cache.stale(cam, 16));
  cam.setViewOffset(2400, 1440, 86, 0, 2400, 1440);
  assert.ok(cache.stale(cam, 16));
  // One 60 Hz step of the focus blend toward the centred view moves the
  // frame by ~10 reflection texels, exposing that much clamped rim.
  cam.setViewOffset(1200, 720, 66, 0, 1200, 720);
  assert.ok(cache.error(cam) > 9);
  assert.ok(cache.stale(cam, 16));
  cache.store(cam, 16);
  cam.clearViewOffset();
  assert.ok(cache.stale(cam, 17));
});
