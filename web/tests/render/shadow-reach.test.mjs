import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createShadowReach } from "../../src/render/post/shadow-reach.ts";

function view({ at = [0, 1.7, 0], yaw = 0, pitch = 0 } = {}) {
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
  camera.position.set(...at);
  camera.rotation.set(pitch, yaw, 0, "YXZ");
  camera.updateMatrixWorld();
  return camera;
}
const sunAt = (x, y, z) => new T.Vector3(x, y, z).normalize();

test("a shadow that falls into view counts, whichever side it comes from", () => {
  const reach = createShadowReach();
  // Looking north (-z), with the sun in the south.
  reach.aim(view(), sunAt(0, 1, 1), 0, 0);
  assert.ok(reach.sphere({ x: 0, y: 1, z: -10 }, 1), "in view itself");
  assert.ok(reach.sphere({ x: 0, y: 20, z: 5 }, 1), "thrown over the camera");
  assert.ok(!reach.sphere({ x: 0, y: 1, z: 20 }, 1), "far behind it");
  assert.ok(!reach.sphere({ x: 60, y: 1, z: 0 }, 1), "beside it");
  // The same tower with the sun in the north throws its shadow away from us.
  reach.aim(view(), sunAt(0, 1, -1), 0, 0);
  assert.ok(!reach.sphere({ x: 0, y: 20, z: 5 }, 1));
});

test("boxes go by the corner that comes closest", () => {
  const reach = createShadowReach();
  reach.aim(view(), sunAt(0, 1, 1), 0, 0);
  const tower = new T.Box3(new T.Vector3(-5, 0, 10), new T.Vector3(5, 40, 20));
  assert.ok(reach.box(tower));
  tower.max.y = 5;
  assert.ok(!reach.box(tower));
});

test("no caster whose shadow can be seen is ever left out", () => {
  const reach = createShadowReach(),
    frustum = new T.Frustum(),
    at = new T.Vector3();
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let seen = 0,
    skipped = 0;
  for (let k = 0; k < 40; k++) {
    const camera = view({
        at: [0, 1 + 5 * random(), 0],
        yaw: 6.3 * random(),
        pitch: random() - 0.6,
      }),
      sun = sunAt(random() - 0.5, 0.2 + random(), random() - 0.5);
    reach.aim(camera, sun, 0, 0);
    frustum.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    for (let i = 0; i < 200; i++) {
      const point = {
        x: 120 * (random() - 0.5),
        y: 25 * random(),
        z: 120 * (random() - 0.5),
      };
      let visible = false;
      for (let t = 0; point.y - t * sun.y > 0 && !visible; t += 0.2)
        visible = frustum.containsPoint(
          at.copy(point).addScaledVector(sun, -t),
        );
      if (visible) {
        seen++;
        assert.ok(reach.sphere(point, 0.01));
      } else if (!reach.sphere(point, 0.01)) skipped++;
    }
  }
  assert.ok(seen > 500);
  assert.ok(skipped > 3000, "and most of the rest is: " + skipped);
});

test("what only the puddles show keeps its shadow too", () => {
  const reach = createShadowReach(),
    camera = view({ pitch: -0.8 }), // down at the road
    lamp = { x: 0, y: 14, z: -20 }, // above the view, but not its reflection
    sun = sunAt(0, 1, 0);
  reach.aim(camera, sun, 0, 0);
  assert.ok(!reach.sphere(lamp, 0.5));
  reach.aim(camera, sun, 0, 0, 0);
  assert.ok(reach.sphere(lamp, 0.5));
});

test("a map that is kept allows for a turn, and an open one for everything", () => {
  const reach = createShadowReach(),
    beside = { x: 24, y: 1, z: -20 };
  reach.aim(view(), sunAt(0, 1, 0), 0, 0);
  assert.ok(!reach.sphere(beside, 0.5));
  reach.aim(view(), sunAt(0, 1, 0), 0.25, 0);
  assert.ok(reach.sphere(beside, 0.5));
  reach.open();
  assert.ok(reach.sphere({ x: 0, y: 1, z: 500 }, 0.5));
});
