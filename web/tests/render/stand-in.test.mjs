import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { cluster, outerShell } from "../../src/render/outer-shell.ts";
import { compactIndex } from "../../src/render/reduced.ts";
import { faceTheFaces, glassLast, islands } from "../../src/render/stand-in.ts";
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

test("a seam in the texture parts what clustering may weld", () => {
  // Three squares side by side. The first two run on along the texture; the
  // third meets the second at the same corners, from elsewhere in it.
  const corners = [],
    coords = [];
  const square = (x, u) => {
    corners.push(x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0);
    coords.push(u, 0, u + 0.25, 0, u + 0.25, 1, u, 1);
  };
  square(0, 0);
  square(1, 0.25);
  square(2, 0.75);
  const index = [];
  for (let q = 0; q < 3; q++)
    index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
  const position = new T.BufferAttribute(new Float32Array(corners), 3),
    uv = new T.BufferAttribute(new Float32Array(coords), 2),
    own = islands(index, position, uv);
  assert.equal(own[0], own[4]);
  assert.notEqual(own[4], own[8]);
  assert.equal(new Set(own).size, 2);
  // In pieces, as flat-shaded meshes have it, each stretch is still one.
  const flat = new T.BufferGeometry();
  flat.setAttribute("position", position);
  flat.setAttribute("uv", uv);
  flat.setIndex(index);
  const loose = flat.toNonIndexed().attributes;
  assert.equal(new Set(islands(null, loose.position, loose.uv)).size, 2);
});

test("what is left of a simplified mesh is lit by the way it faces", () => {
  const box = new T.BoxGeometry(1, 1, 1);
  // As clustering leaves them: eight corners, each with the normal of any face.
  const at = new Map(),
    { position } = box.attributes,
    corners = [],
    weld = Array.from({ length: position.count }, (_, i) => {
      const p = [position.getX(i), position.getY(i), position.getZ(i)];
      if (!at.has(p.join())) {
        at.set(p.join(), at.size);
        corners.push(...p);
      }
      return at.get(p.join());
    });
  const welded = new T.BufferGeometry();
  welded.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array(corners), 3),
  );
  const normals = new Int8Array(at.size * 4);
  for (let i = 0; i < at.size; i++)
    for (let k = 0; k < 3; k++)
      normals[i * 4 + k] = Math.sign(corners[i * 3 + k]) * 73;
  welded.setAttribute("normal", new T.BufferAttribute(normals, 4, true));
  welded.setIndex([...box.index.array].map((i) => weld[i]));
  const { index, attributes } = faceTheFaces(welded);
  assert.equal(index.count, 36);
  assert.equal(attributes.position.count, 24, "the edges stay hard");
  for (let k = 0; k < index.count; k += 3) {
    const [a, b, c] = [0, 1, 2].map((j) =>
        new T.Vector3().fromBufferAttribute(
          attributes.position,
          index.getX(k + j),
        ),
      ),
      face = b.sub(a).cross(c.sub(a)).normalize();
    for (let j = 0; j < 3; j++) {
      const n = new T.Vector3().fromBufferAttribute(
        attributes.normal,
        index.getX(k + j),
      );
      assert.ok(n.dot(face) > 0.98);
    }
  }
});

test("glass is drawn after all that can be seen through it", () => {
  const geometry = new T.BufferGeometry(),
    tint = new Uint8Array(9 * 4);
  [1, 0, 1].forEach((slot, t) => {
    for (let j = 0; j < 3; j++) tint[(t * 3 + j) * 4 + 3] = slot;
  });
  geometry.setAttribute("tint", new T.BufferAttribute(tint, 4));
  geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  glassLast(geometry, [false, true]);
  assert.deepEqual([...geometry.index.array], [3, 4, 5, 0, 1, 2, 6, 7, 8]);
});
