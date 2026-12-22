import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  drawn,
  glowGeometry,
  glowMaterial,
  placeGlow,
} from "../../src/render/lamp-glow.ts";
import { createLamplight } from "../../src/render/post/lamplight.ts";

/** A renderer that only writes down what it is asked to draw. */
function recorder() {
  const drawings = [];
  return {
    drawings,
    capabilities: { reversedDepthBuffer: true },
    getClearColor: (c) => c.set(0x123456),
    getClearAlpha: () => 1,
    setClearColor() {},
    setRenderTarget() {},
    clear() {},
    render: (scene) => drawings.push([...scene.children]),
  };
}

test("lamps light what stands under them, not a sheet above the road", () => {
  const g = glowGeometry(0, 7.6, 2.2),
    { position, halo } = g.attributes,
    heights = [];
  for (let i = 0; i < position.count; i++)
    if (!halo.getX(i)) heights.push(position.getY(i));
  assert.ok(Math.min(...heights) < 0, "reaches below the road");
  assert.ok(Math.max(...heights) > 2, "reaches over a head");
});

test("the light pass draws just the batches the scene drew", () => {
  drawn.length = 0;
  const renderer = recorder(),
    pass = createLamplight(renderer),
    camera = new T.PerspectiveCamera();
  assert.equal(pass.render(null, camera, 0), false);
  assert.equal(renderer.drawings.length, 0);

  const mesh = new T.InstancedMesh(glowGeometry(), glowMaterial, 2);
  mesh.setMatrixAt(0, placeGlow(new T.Matrix4(), 5, 0, 5, 0));
  mesh.matrixWorld.makeTranslation(100, 0, 0);
  glowMaterial.onBeforeRender(null, null, camera, mesh.geometry, mesh, null);
  assert.equal(pass.render(null, camera, 0), true);
  const [[volume]] = renderer.drawings;
  assert.equal(volume.instanceMatrix, mesh.instanceMatrix);
  assert.equal(volume.count, 2);
  assert.deepEqual(volume.matrixWorld.elements, mesh.matrixWorld.elements);
  assert.notEqual(volume.material, glowMaterial);
  drawn.length = 0;
});
