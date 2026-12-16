import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  freeShape,
  measure,
  ownShape,
  placed,
  smoothOver,
} from "../../src/vehicles/shell.ts";

test("a dented copy shares what a dent leaves alone", () => {
  const body = new T.SphereGeometry(1, 12, 8),
    copy = ownShape(body);
  assert.equal(copy.attributes.uv, body.attributes.uv);
  assert.notEqual(copy.attributes.position, body.attributes.position);
  assert.notEqual(copy.index, body.index);
  // Disposing frees every buffer still on it: the shared ones must be off.
  let left;
  copy.addEventListener("dispose", () => {
    left = Object.keys(copy.attributes);
  });
  freeShape(copy);
  assert.deepEqual(left, ["position", "normal"]);
  assert.ok(body.attributes.uv);
});

test("only what moved gets new normals, the same as a full pass gives", () => {
  for (const geometry of [
    new T.SphereGeometry(1, 16, 12),
    new T.SphereGeometry(1, 16, 12).toNonIndexed(),
  ]) {
    const { position, normal } = geometry.attributes,
      moved = new Uint8Array(position.count),
      before = normal.clone();
    for (let i = 0; i < position.count; i++)
      if (position.getX(i) > 0.5) {
        position.setX(i, 0.5 + 0.1 * position.getY(i));
        moved[i] = 1;
      }
    const full = geometry.clone();
    full.computeVertexNormals();
    smoothOver(geometry, moved);
    for (let i = 0; i < position.count; i++) {
      const want = moved[i] ? full.attributes.normal : before;
      for (let k = 0; k < 3; k++)
        assert.ok(
          Math.abs(normal.getComponent(i, k) - want.getComponent(i, k)) < 1e-4,
        );
    }
  }
});

test("positions come out the same from interleaved and packed buffers", () => {
  const m = new T.Matrix4().makeRotationY(0.7).setPosition(1, 2, 3),
    mixed = new T.BufferGeometry(),
    data = new T.InterleavedBuffer(
      new Float32Array([1, 2, 3, 9, 4, 5, 6, 9]),
      4,
    ),
    small = new T.BufferGeometry();
  mixed.setAttribute("position", new T.InterleavedBufferAttribute(data, 3, 0));
  small.setAttribute(
    "position",
    new T.Float32BufferAttribute([1, 2, 3, 4, 5, 6], 3),
  );
  const want = new T.Vector3(4, 5, 6).applyMatrix4(m).toArray();
  for (const g of [mixed, small]) {
    const out = placed(g, m);
    for (let k = 0; k < 3; k++)
      assert.ok(Math.abs(out[3 + k] - want[k]) < 1e-5);
    assert.equal(ownShape(g).attributes.position.getY(1), 5);
  }
});

test("the bounds follow a nose that is pushed in", () => {
  const body = new T.BoxGeometry(2, 1, 4, 2, 2, 8),
    { position } = body.attributes;
  body.computeBoundingBox();
  for (let i = 0; i < position.count; i++)
    position.setZ(i, Math.max(-1.4, position.getZ(i)));
  measure(body);
  assert.ok(Math.abs(body.boundingBox.min.z + 1.4) < 1e-6);
  assert.ok(Math.abs(body.boundingBox.max.z - 2) < 1e-6);
  assert.ok(Math.abs(body.boundingSphere.center.z - 0.3) < 1e-6);
});
