import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { ladder, simplify, weld } from "../../src/render/simplify.ts";
import { drawablesAround } from "../../src/render/precompile.ts";

const arrays = ({ index, attributes }) => ({
  indices: new Uint32Array(index.array),
  points: attributes.position.array.slice(),
});

test("welding joins the split corners of a box", () => {
  const { indices, points } = arrays(new T.BoxGeometry(1, 1, 1));
  const welded = weld(indices, points);
  assert.equal(points.length / 3, 24);
  assert.equal(welded.points.length / 3, 8);
  assert.equal(welded.indices.length, indices.length);
  assert.ok(welded.indices.every((i) => i < 8));
});

test("a reduced index keeps the shape and refers to the original vertices", async () => {
  const { indices, points } = arrays(new T.SphereGeometry(1, 64, 48));
  for (const welded of [false, true]) {
    const out = await simplify(indices, points, {
      ratio: 0.2,
      error: 0.02,
      welded,
    });
    assert.ok(out.length < indices.length * 0.5);
    assert.equal(out.length % 3, 0);
    const box = new T.Box3(),
      p = new T.Vector3();
    for (const i of out) {
      assert.ok(i < points.length / 3);
      box.expandByPoint(p.fromArray(points, i * 3));
    }
    const size = box.getSize(p);
    for (const side of size.toArray()) assert.ok(side > 1.9, `${side}`);
  }
});

test("a shape with nothing to spare is left alone", async () => {
  const { indices, points } = arrays(new T.BoxGeometry(1, 1, 1));
  assert.equal(
    await simplify(indices, points, { ratio: 0.2, error: 0.01 }),
    null,
  );
});

test("precompiling covers hidden effects nearby but not other places", () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    here = new T.Group(),
    away = new T.Group(),
    closed = new T.Group();
  const add = (group) => {
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
    group.add(mesh);
    return mesh;
  };
  const flash = add(here);
  flash.visible = false;
  add(away);
  away.position.x = 20000;
  add(closed);
  closed.visible = false;
  scene.add(here, away, closed);
  scene.updateMatrixWorld();
  assert.deepEqual(drawablesAround(scene, camera, 2000), [flash]);
});

const looksOf = ({ attributes: { normal, uv, position } }) => {
  const looks = new Float32Array(position.count * 8);
  for (let i = 0; i < position.count; i++)
    looks.set([normal.getX(i), normal.getY(i), normal.getZ(i), 0, 0, 0], i * 8);
  if (uv)
    for (let i = 0; i < uv.count; i++)
      looks.set([uv.getX(i), uv.getY(i)], i * 8 + 6);
  return looks;
};

test("a ladder gets simpler step by step and says how far off each step is", async () => {
  const sphere = new T.SphereGeometry(1, 64, 48);
  const { indices, points } = arrays(sphere);
  const errors = [0.005, 0.02, 0.08];
  const rungs = await ladder(indices, points, errors, looksOf(sphere));
  assert.ok(rungs.length >= 2);
  let count = indices.length,
    error = 0;
  for (const rung of rungs) {
    assert.ok(rung.list.length <= count * 0.75);
    assert.ok(rung.error > error);
    assert.ok(rung.error <= errors.reduce((a, b) => a + b));
    assert.ok(rung.list.every((v) => v < points.length / 3));
    count = rung.list.length;
    error = rung.error;
  }
  const box = new T.BoxGeometry(1, 1, 1);
  const { indices: i, points: p } = arrays(box);
  assert.deepEqual(await ladder(i, p, [0.01], looksOf(box)), []);
});

test("small figures' clothes lose more triangles across hard edges", async () => {
  // Every triangle with corners of its own, as around a pleat.
  const faceted = new T.CylinderGeometry(0.3, 0.4, 1, 48, 12, true);
  faceted.translate(0, 0.5, 0);
  const flat = faceted.toNonIndexed();
  const points = flat.attributes.position.array;
  const indices = Uint32Array.from({ length: points.length / 3 }, (_, i) => i);
  const aim = { ratio: 0.04, error: 0.025 };
  const tight = await simplify(indices, points.slice(), aim);
  const loose = await simplify(indices, points.slice(), {
    ...aim,
    loose: true,
  });
  assert.ok(loose.length < (tight?.length ?? indices.length) * 0.5);
});
