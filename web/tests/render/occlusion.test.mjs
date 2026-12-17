import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createCulling, wasHidden } from "../../src/render/culling.ts";
import { createOcclusion, hideBehind } from "../../src/render/occlusion.ts";

const box = new T.BoxGeometry();

/** A street with one batch of [x, y, z, width, height, depth, yaw] boxes. */
function city(list, material = new T.MeshStandardMaterial()) {
  const scene = new T.Scene(),
    mesh = new T.InstancedMesh(box, material, list.length),
    up = new T.Vector3(0, 1, 0);
  list.forEach(([x, y, z, w, h, d, yaw = 0], i) =>
    mesh.setMatrixAt(
      i,
      new T.Matrix4().compose(
        new T.Vector3(x, y, z),
        new T.Quaternion().setFromAxisAngle(up, yaw),
        new T.Vector3(w, h, d),
      ),
    ),
  );
  scene.add(mesh);
  hideBehind(mesh);
  return { scene, mesh };
}

/** Looks from `eye` at `to`; returns a test for boxes around a point. */
function look(eye, to, level) {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(...eye);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  const occlusion = createOcclusion();
  occlusion.begin(
    new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
    camera.position,
    level,
  );
  const hides = (x, y, z, r = 0.5, whole = false) =>
    occlusion.hidesSphere({ center: new T.Vector3(x, y, z), radius: r }, whole);
  return hides;
}
const WALL = [0, 10, -20, 30, 20, 10]; // x -15..15, up to 20 m, z -25..-15

test("a building hides what is wholly behind it", () => {
  const { scene, mesh } = city([WALL]);
  const hides = look([0, 2, 0], [0, 2, -1]);
  assert.ok(hides(0, 1, -40));
  assert.ok(hides(0, 1, -26));
  assert.ok(!hides(0, 1, -10), "in front");
  assert.ok(!hides(0, 1, -15.2), "half out of the wall");
  assert.ok(!hides(0, 60, -40, 1), "above the roof");
  assert.ok(!hides(0, 10, -40, 60), "larger than the building");
  mesh.visible = false;
  assert.ok(!look([0, 2, 0], [0, 2, -1])(0, 1, -40), "not drawn");
  mesh.visible = true;
  scene.remove(mesh);
  assert.ok(!look([0, 2, 0], [0, 2, -1])(0, 1, -40), "streamed out");
});

test("nothing that could show past an edge or through a gap is hidden", () => {
  const { scene, mesh } = city([
    WALL,
    [33, 10, -20, 30, 20, 10],
    [-30, 10, -20, 20, 20, 10, 0.6],
  ]);
  const eye = new T.Vector3(1, 2, 0);
  const hides = look(eye.toArray(), [4, 4, -20]);
  const walls = [];
  for (let i = 0; i < mesh.count; i++) {
    const m = new T.Matrix4();
    mesh.getMatrixAt(i, m);
    walls.push(m.invert());
  }
  const unit = new T.Box3().setFromObject(new T.Mesh(box)),
    ray = new T.Ray(),
    at = new T.Vector3(),
    hit = new T.Vector3();
  let hidden = 0;
  for (let x = -60; x <= 60; x += 1.7)
    for (let y = 1; y < 40; y += 2.3) {
      if (!hides(x, y, -45, 0.4)) continue;
      hidden++;
      // Every corner must be behind one of the walls.
      for (const s of [-0.4, 0.4])
        for (const t of [-0.4, 0.4]) {
          at.set(x + s, y + t, -45);
          assert.ok(
            walls.some((m) => {
              ray.origin.copy(eye);
              ray.direction.copy(at).sub(eye);
              ray.applyMatrix4(m);
              return ray.intersectBox(unit, hit);
            }),
            `${x} ${y}`,
          );
        }
    }
  assert.ok(hidden > 100);
  scene.remove(mesh);
});

test("only solid, opaque, upright walls hide anything", () => {
  const glass = new T.MeshStandardMaterial({ transparent: true });
  for (const [list, material] of [
    [[[0, 10, -20, 30, 20, 10]], glass],
    [[[0, 0.1, -20, 60, 0.2, 60]]], // a pavement
    [[[0, 5, -20, 0.4, 10, 0.4]]], // a post
  ]) {
    const { scene, mesh } = city(list, material);
    assert.ok(!look([0, 2, 0], [0, 2, -1])(0, 2, -40), JSON.stringify(list));
    scene.remove(mesh);
  }
});

test("a wall around the camera or behind it hides nothing ahead", () => {
  const { scene, mesh } = city([WALL]);
  assert.ok(!look([0, 2, -20], [0, 2, -30])(0, 2, -40), "inside");
  assert.ok(!look([0, 2, -30], [0, 2, -40])(0, 2, -50), "behind");
  // Close enough for the near plane to cut through its corner.
  const hides = look([15.05, 2, -20], [14, 2, -30]);
  assert.ok(!hides(16, 2, -40));
  assert.ok(hides(13.5, 2, -60, 0.2));
  scene.remove(mesh);
});

test("puddles show what rises over a roof in the reflection", () => {
  const { scene, mesh } = city([[0, 4, -20, 60, 8, 10]]);
  const hides = look([0, 2, 0], [0, 1, -10], 0);
  assert.ok(hides(0, 6, -40), "behind the wall in the mirror too");
  assert.ok(!hides(0, 25, -40, 1), "over it");
  assert.ok(!hides(0, 2, -8), "in front");
  scene.remove(mesh);
});

test("people partly off screen count as seen until the next frame", () => {
  const { scene, mesh } = city([[0, 10, -20, 200, 20, 10]]);
  const hides = look([0, 2, 0], [0, 2, -1]);
  const edge = 40 * Math.tan(Math.PI / 6) * (16 / 9);
  assert.ok(hides(edge, 2, -40, 1));
  assert.ok(!hides(edge, 2, -40, 1, true));
  scene.remove(mesh);
});

test("the main view skips hidden meshes, and a cut forgets the last view", () => {
  const { scene, mesh } = city([WALL]);
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(0, 2, 0);
  const frustum = new T.Frustum();
  const car = new T.Mesh(new T.BoxGeometry(2, 1.5, 4));
  car.position.set(0, 1, -40);
  scene.add(car);
  car.updateMatrixWorld();
  for (const occlusion of [true, false]) {
    const culling = createCulling(camera, null, { occlusion });
    culling.begin(720);
    frustum.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    culling.drawMain(() =>
      assert.equal(car.intersectsFrustum(frustum), !occlusion),
    );
    assert.ok(car.intersectsFrustum(frustum), "other passes are unaffected");
    const person = new T.Sphere(car.position, 4);
    assert.equal(wasHidden(person, camera.position), occlusion);
    assert.ok(!wasHidden(person, new T.Vector3(0, 2, -30)));
  }
  scene.remove(mesh);
});
