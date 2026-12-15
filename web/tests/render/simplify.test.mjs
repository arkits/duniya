import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { simplify, weld } from "../../src/render/simplify.js";
import { drawablesAround } from "../../src/render/precompile.js";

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
