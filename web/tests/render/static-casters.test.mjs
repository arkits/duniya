import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { ownInstances } from "../../src/physics/props.ts";
import { splitBatches, worthDrawing } from "../../src/render/culling.ts";
import { lift, lower } from "../../src/render/owned.ts";
import { mergeCasters } from "../../src/render/static-casters.ts";

const at = (x, y, z, s = 1) =>
  new T.Matrix4().makeScale(s, s, s).setPosition(x, y, z);

function batch(geometry, matrices, material = {}) {
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial(material),
    matrices.length,
  );
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  return mesh;
}
const blocksOf = (scene) =>
  scene.children.filter((o) => o.name === "Block shadow");
/** Bounds of the triangles that still cover some area. */
function drawn(meshes) {
  const box = new T.Box3(),
    [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  let triangles = 0;
  for (const { geometry } of meshes) {
    const { index, attributes } = geometry;
    for (let i = 0; i < index.count; i += 3) {
      [a, b, c].forEach((v, k) =>
        v.fromBufferAttribute(attributes.position, index.getX(i + k)),
      );
      if (new T.Triangle(a, b, c).getArea() < 1e-9) continue;
      triangles++;
      for (const v of [a, b, c]) box.expandByPoint(v);
    }
  }
  return { triangles, box };
}

test("batches of one block cast as one mesh, in the same places", async () => {
  const scene = new T.Scene();
  const boxes = batch(new T.BoxGeometry(), [at(1, 1, 1), at(9, 2, 4, 3)]),
    drums = batch(new T.CylinderGeometry(1, 1, 2, 8), [at(20, 1, 30)]);
  scene.add(boxes, drums);
  splitBatches([scene]);
  assert.equal(await mergeCasters(scene), 2);
  const blocks = blocksOf(scene);
  assert.equal(blocks.length, 1);
  const { triangles, box } = drawn(blocks);
  assert.equal(triangles, 2 * 12 + 32);
  assert.ok(box.min.distanceTo(new T.Vector3(0.5, 0, 0.5)) < 1e-5);
  assert.ok(box.max.distanceTo(new T.Vector3(21, 3.5, 31)) < 1e-5);
  // Boxes need 8 corners for a shadow, not one per face.
  assert.ok(blocks[0].geometry.attributes.position.count <= 2 * 8 + 18);
});

test("only the merged mesh reaches the sun's maps, only the batch the camera", async () => {
  const scene = new T.Scene(),
    boxes = batch(new T.BoxGeometry(), [at(0, 0, -10)]);
  scene.add(boxes);
  splitBatches([scene]);
  await mergeCasters(scene);
  const [block] = blocksOf(scene);
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 100),
    frustum = new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  const sun = { shadow: true, smallest: 0.02 },
    eye = { eye: new T.Vector3(), scale: 800, smallest: 1 };
  assert.equal(worthDrawing(block, sun, frustum), true);
  assert.equal(worthDrawing(boxes, sun, frustum), false);
  assert.equal(worthDrawing(block, eye, frustum), false);
  assert.equal(worthDrawing(boxes, eye, frustum), true);
});

test("a broken prop takes its shadow along and brings it back", async () => {
  const scene = new T.Scene(),
    boxes = batch(new T.BoxGeometry(), [at(1, 0, 1), at(30, 0, 1)]);
  ownInstances(boxes, [null, { kind: "bin" }]);
  scene.add(boxes);
  splitBatches([scene]);
  await mergeCasters(scene);
  const blocks = blocksOf(scene),
    { index } = blocks[0].geometry,
    before = index.array.slice();
  assert.ok(lift(boxes, 1));
  const { triangles, box } = drawn(blocks);
  assert.equal(triangles, 12);
  assert.ok(box.max.x < 2);
  assert.equal(index.version, 1);
  assert.deepEqual(index.updateRanges, [{ start: 36, count: 36 }]);
  lower(boxes, 1);
  assert.deepEqual(index.array, before);
});

test("cut-out, swaying and moving batches keep their own shadows", async () => {
  const scene = new T.Scene(),
    leaves = batch(new T.PlaneGeometry(), [at(0, 1, 0)], { alphaTest: 0.5 }),
    cloth = batch(new T.PlaneGeometry(), [at(0, 1, 0)]),
    birds = batch(new T.BoxGeometry(), [at(0, 1, 0)]),
    decals = batch(new T.PlaneGeometry(), [at(0, 1, 0)]);
  cloth.customDepthMaterial = new T.MeshDepthMaterial();
  birds.instanceMatrix.setUsage(T.DynamicDrawUsage);
  decals.castShadow = false;
  scene.add(leaves, cloth, birds, decals);
  splitBatches([scene]);
  assert.equal(await mergeCasters(scene), 0);
  assert.equal(blocksOf(scene).length, 0);
});

test("small things stay out of the far map and the smallest out of both", async () => {
  const scene = new T.Scene();
  scene.add(
    batch(new T.BoxGeometry(), [
      at(0, 0, 0),
      at(1, 0, 0, 0.1),
      at(2, 0, 0, 0.01),
    ]),
  );
  splitBatches([scene]);
  await mergeCasters(scene);
  const near = blocksOf(scene).filter((o) => o.userData.nearOnly),
    both = blocksOf(scene).filter((o) => !o.userData.nearOnly);
  assert.equal(drawn(near).triangles, 12);
  assert.equal(drawn(both).triangles, 12);
});
