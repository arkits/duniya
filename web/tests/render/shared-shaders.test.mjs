import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  asBothSides,
  isEmpty,
  plainColors,
  shareShaders,
  whiten,
  withRoom,
} from "../../src/render/shared-shaders.ts";

/** A renderer that notes the state each draw is made with. */
function recorder() {
  const drawn = [],
    uploaded = new Set();
  const renderer = {
    // As three does: buffers go up once, and then each mesh is drawn for its
    // shadow and again in view.
    render(meshes) {
      for (const mesh of meshes) uploaded.add(mesh.instanceMatrix);
      for (let pass = 0; pass < 2; pass++)
        for (const mesh of meshes) {
          draw(mesh);
          drawn.at(-1).uploaded = uploaded.has(mesh.instanceMatrix);
        }
    },
    getContext: () => ({
      uniform1fv() {},
      uniform3fv() {},
      uniform4fv() {},
      uniformMatrix4fv() {},
    }),
    properties: { get: () => ({}) },
    state: {
      setMaterial: (material) => (drawn.at(-1).faces = material.side),
    },
    renderBufferDirect(_camera, _scene, geometry, material, object) {
      drawn.push({
        shader: material.side,
        map: material.map,
        tinted: !!object.instanceColor,
        morphs: Object.keys(geometry.morphAttributes).length,
      });
      renderer.state.setMaterial(material, false);
    },
  };
  shareShaders(renderer);
  const draw = (mesh, material = mesh.material) =>
    renderer.renderBufferDirect(null, null, mesh.geometry, material, mesh);
  return { draw, drawn, render: (...meshes) => renderer.render(meshes) };
}

test("one-sided materials borrow the shader, not the faces", () => {
  const { draw, drawn } = recorder();
  for (const side of [T.FrontSide, T.BackSide, T.DoubleSide]) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({ side }),
    );
    draw(mesh);
    assert.equal(drawn.at(-1).shader, T.DoubleSide);
    assert.equal(drawn.at(-1).faces, side);
    assert.equal(mesh.material.side, side);
  }
});

test("shadows know nothing of paint, tints or faces", () => {
  const { draw, drawn } = recorder();
  const geometry = new T.BoxGeometry(),
    map = new T.Texture();
  geometry.morphAttributes.position = [geometry.attributes.position];
  const { morphAttributes } = geometry;
  const batch = new T.InstancedMesh(geometry, new T.Material(), 2);
  batch.setColorAt(0, new T.Color(1, 0, 0));
  const tints = batch.instanceColor;
  draw(batch, new T.MeshDepthMaterial({ map }));
  assert.deepEqual(
    [drawn[0].map, drawn[0].tinted, drawn[0].morphs],
    [null, false, 1],
  );
  assert.equal(batch.instanceColor, tints);
  // What is cut out needs its picture.
  draw(batch, new T.MeshDepthMaterial({ map, alphaTest: 0.5 }));
  assert.equal(drawn[1].map, map);
  draw(
    new T.SkinnedMesh(geometry, new T.Material()),
    new T.MeshDepthMaterial(),
  );
  assert.equal(drawn[2].morphs, 0);
  assert.equal(geometry.morphAttributes, morphAttributes);
});

test("nothing to draw is not drawn", () => {
  const { draw, drawn } = recorder();
  const batch = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    4,
  );
  batch.count = 0;
  assert.equal(isEmpty(batch, batch.geometry), true);
  draw(batch);
  assert.equal(drawn.length, 0);
});

test("a batch of one gets room for two, and whoever shares it too", () => {
  const { drawn, render } = recorder();
  const make = () =>
    new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 1);
  const body = make(),
    clothes = make(),
    at = new T.Matrix4().makeTranslation(1, 2, 3);
  body.setMatrixAt(0, at);
  clothes.instanceMatrix = body.instanceMatrix;
  const own = body.instanceMatrix;
  render(body, clothes);
  // Not while they are being drawn: the new ones have no buffer until the next
  // render, and the fallen vanished.
  assert.equal(body.instanceMatrix, own);
  render(body, clothes);
  assert.equal(drawn.length, 8);
  assert.ok(drawn.every((d) => d.uploaded));
  assert.equal(body.instanceMatrix.array.length, 32);
  // Owners go by this to tell when a batch is full.
  assert.equal(body.instanceMatrix.count, 1);
  assert.equal(clothes.instanceMatrix, body.instanceMatrix);
  assert.equal(body.count, 1);
  const out = new T.Matrix4();
  body.getMatrixAt(0, out);
  assert.deepEqual(out.elements, at.elements);
  assert.equal(withRoom(make().instanceMatrix).array.length, 32);
});

test("the sides come back even after an error", () => {
  const m = new T.MeshStandardMaterial();
  assert.throws(() =>
    asBothSides([m], () => {
      assert.equal(m.side, T.DoubleSide);
      throw new Error("lost");
    }),
  );
  assert.equal(m.side, T.FrontSide);
});

test("solid paint is three floats a vertex, and plain batches are white", () => {
  const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  const { count } = mesh.geometry.attributes.position;
  const paint = new T.BufferAttribute(
    new Uint16Array(count * 4).fill(65535),
    4,
    true,
  );
  mesh.geometry.setAttribute("color", paint);
  plainColors(mesh);
  const { color } = mesh.geometry.attributes;
  assert.equal(color.itemSize, 3);
  assert.ok(color.array instanceof Float32Array);
  assert.equal(color.getY(count - 1), 1);
  // Glass fades by its alpha.
  mesh.material.transparent = true;
  mesh.geometry.setAttribute("color", paint);
  plainColors(mesh);
  assert.equal(mesh.geometry.attributes.color, paint);

  const batch = new T.InstancedMesh(new T.BoxGeometry(), mesh.material, 2);
  whiten(batch);
  assert.deepEqual([...batch.instanceColor.array], [1, 1, 1, 1, 1, 1]);
  batch.setColorAt(1, new T.Color(0, 0, 0));
  whiten(batch);
  assert.equal(batch.instanceColor.getX(1), 0);
});

test("what a pass does without is never drawn", () => {
  const drawn = [];
  const renderer = {
    render() {},
    state: { setMaterial() {} },
    getContext: () => ({}),
    properties: { get: () => ({}) },
    renderBufferDirect: (_c, _s, _g, _m, object) => drawn.push(object.name),
  };
  shareShaders(renderer, (object) => object.name === "footprint");
  for (const name of ["footprint", "wall"]) {
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
    mesh.name = name;
    renderer.renderBufferDirect(null, null, mesh.geometry, mesh.material, mesh);
  }
  assert.deepEqual(drawn, ["wall"]);
});
