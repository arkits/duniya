import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { cluster, outerShell } from "../../src/render/outer-shell.ts";
import { compactIndex } from "../../src/render/reduced.ts";
import { simplify } from "../../src/render/simplify.ts";

const arrays = ({ index, attributes }) => ({
  indices: new Uint32Array(index.array),
  points: attributes.position.array.slice(),
});
/** Two geometries as one list, and the part each vertex belongs to. */
function both(a, b) {
  const p = arrays(a),
    q = arrays(b),
    first = p.points.length / 3;
  return {
    indices: Uint32Array.from([
      ...p.indices,
      ...q.indices.map((i) => i + first),
    ]),
    points: Float32Array.from([...p.points, ...q.points]),
    part: Uint8Array.from(
      { length: first + q.points.length / 3 },
      (_, i) => +(i >= first),
    ),
    first,
  };
}

test("clustering keeps one vertex per cell and drops what collapsed", () => {
  const { indices, points } = arrays(new T.SphereGeometry(1, 64, 48));
  const out = cluster(indices, points, 0.25);
  assert.ok(out.length < indices.length * 0.3);
  const used = new Set(out);
  const cells = new Set(
    [...used].map((i) =>
      [0, 1, 2].map((k) => Math.round(points[i * 3 + k] / 0.25)).join(),
    ),
  );
  assert.equal(cells.size, used.size);
  for (let i = 0; i < out.length; i += 3)
    assert.equal(new Set(out.subarray(i, i + 3)).size, 3);
});

test("parts of a model never share a vertex", () => {
  const { indices, points, part, first } = both(
    new T.BoxGeometry(1, 1, 1),
    new T.BoxGeometry(1.01, 1.01, 1.01),
  );
  const out = cluster(indices, points, 0.2, part);
  for (let i = 0; i < out.length; i += 3) {
    const sides = [...out.subarray(i, i + 3)].map((v) => v >= first);
    assert.equal(new Set(sides).size, 1);
  }
});

test("nothing inside a closed shell is kept", () => {
  const { indices, points, part, first } = both(
    new T.SphereGeometry(0.3, 12, 8),
    new T.BoxGeometry(2, 2, 2),
  );
  const out = outerShell(indices, points, 0.05, part);
  assert.ok(out.length > 0);
  assert.ok(out.every((v) => v >= first));
});

test("a model becomes a light shell of the same size", async () => {
  const { indices, points } = arrays(new T.TorusKnotGeometry(1, 0.3, 200, 24));
  const out = await simplify(indices, points, {
    ratio: 0.1,
    error: 0.06,
    shell: 0.08,
  });
  assert.ok(out.length <= indices.length * 0.2);
  const size = (list) => {
    const box = new T.Box3(),
      p = new T.Vector3();
    for (const i of list) box.expandByPoint(p.fromArray(points, i * 3));
    return box.getSize(new T.Vector3());
  };
  assert.ok(size(out).distanceTo(size(indices)) < 0.25);
});

test("compacting keeps the triangles and drops the spare vertices", () => {
  const full = new T.SphereGeometry(1, 16, 12),
    list = full.index.array.slice(90, 180),
    small = compactIndex(full, new T.BufferAttribute(list, 1));
  assert.equal(small.index.count, 90);
  assert.equal(small.attributes.position.count, new Set(list).size);
  const a = new T.Vector3(),
    b = new T.Vector3();
  for (const name of ["position", "normal"])
    for (let i = 0; i < 90; i++)
      assert.ok(
        a
          .fromBufferAttribute(full.attributes[name], list[i])
          .equals(
            b.fromBufferAttribute(small.attributes[name], small.index.getX(i)),
          ),
      );
});
