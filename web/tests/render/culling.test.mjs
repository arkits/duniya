import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  cullGroup,
  createCulling,
  divide,
  reflects,
  splitBatches,
} from "../../src/render/culling.js";

function frustumFrom(camera) {
  camera.updateMatrixWorld();
  return new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
}
function cameraAt(z) {
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
  camera.position.set(0, 1, z);
  return camera;
}

test("a puddle shows tall things farther away than short ones", () => {
  assert.ok(reflects(10, 2, 0.05, 1.6));
  assert.ok(!reflects(200, 2, 0.05, 1.6));
  assert.ok(reflects(200, 30, 0.05, 1.6));
});

test("divide keeps every instance exactly once, in compact groups", () => {
  const items = Array.from({ length: 400 }, (_, i) => ({
    i,
    x: (i % 20) * 12,
    z: Math.floor(i / 20) * 12,
  }));
  const parts = divide(items, 100, 1000, 45);
  assert.ok(parts.length > 1);
  assert.deepEqual(
    parts
      .flat()
      .map((p) => p.i)
      .sort((a, b) => a - b),
    items.map((p) => p.i),
  );
});

test("divide copes with instances stacked on one spot", () => {
  const items = Array.from({ length: 64 }, (_, i) => ({ i, x: 3, z: 3 }));
  assert.equal(divide(items, 5000, 1000, 45).flat().length, 64);
});

test("a split batch draws the same instances in the same places", () => {
  const root = new T.Group();
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshBasicMaterial(),
    120,
  );
  const at = new T.Matrix4();
  for (let i = 0; i < 120; i++)
    mesh.setMatrixAt(i, at.makeTranslation(i * 5, 0, i % 7));
  root.add(mesh);
  assert.ok(splitBatches([root]) > 1);
  assert.ok(mesh.userData.split);
  const seen = [];
  for (const piece of mesh.children)
    for (let i = 0; i < piece.count; i++) {
      piece.getMatrixAt(i, at);
      seen.push(at.elements[12]);
    }
  assert.deepEqual(
    seen.sort((a, b) => a - b),
    Array.from({ length: 120 }, (_, i) => i * 5),
  );
});

test("batches that change later are left whole", () => {
  const root = new T.Group();
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshBasicMaterial(),
    120,
  );
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(mesh);
  assert.equal(splitBatches([root]), 0);
  assert.ok(!mesh.userData.split);
});

test("only the main pass drops things under a pixel", () => {
  const camera = cameraAt(0),
    culling = createCulling(camera, null),
    speck = new T.Mesh(new T.SphereGeometry(0.05), new T.MeshBasicMaterial());
  const look = (z) => {
    speck.position.set(0, 1, z);
    speck.updateMatrixWorld(true);
    culling.begin(720);
    let drawn;
    culling.drawMain(() => {
      drawn = speck.intersectsFrustum(frustumFrom(camera));
    });
    return drawn;
  };
  assert.ok(look(-5));
  assert.ok(!look(-400));
  assert.ok(speck.intersectsFrustum(frustumFrom(camera)));
});

test("a group out of view is hidden for the pass and back afterwards", () => {
  const scene = new T.Scene(),
    camera = cameraAt(0),
    root = new T.Group();
  scene.add(root);
  // Casts no shadow into view either.
  const culling = createCulling(camera, { maps: [], casts: () => false });
  cullGroup(root, 4);
  root.position.set(0, 0, 60); // behind the camera
  culling.begin(720);
  culling.drawMain(() => assert.equal(root.visible, false));
  assert.equal(root.visible, true);
  root.position.set(0, 0, -20);
  culling.begin(720);
  culling.drawMain(() => assert.equal(root.visible, true));
  root.visible = false; // the game hid it: the culling must not show it
  culling.begin(720);
  culling.drawMain(() => assert.equal(root.visible, false));
  assert.equal(root.visible, false);
});
