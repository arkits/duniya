import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  createWarmUp,
  kindOf,
  shadowKindOf,
} from "../../src/render/warm-up.ts";

const box = new T.BoxGeometry(),
  budget = { upload: 100, start: 10, draw: 10 };

/** Just enough of a renderer: shaders are ready once `linked`. */
function rig() {
  const held = new WeakMap(),
    sent = [],
    state = { linked: false };
  const renderer = {
    properties: {
      get: (o) => held.get(o) ?? held.set(o, {}).get(o),
    },
    initTexture: (t) => {
      sent.push(t);
      renderer.properties.get(t).__version = t.version;
    },
    getRenderTarget: () => null,
    setRenderTarget() {},
    compile(list) {
      list.traverse?.((o) => {
        if (!o.material) return;
        renderer.properties.get(o.material).programs ??= new Map([
          ["", { isReady: () => state.linked, getUniforms() {} }],
        ]);
      });
      return new Set();
    },
  };
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  return {
    state,
    sent,
    scene,
    booth: () => scene.getObjectByName("warm-up").children,
    warm: createWarmUp(renderer, scene, camera, new T.WebGLRenderTarget()),
  };
}

test("what is new waits for its shader and its textures", () => {
  const { state, sent, booth, warm } = rig(),
    map = new T.DataTexture(new Uint8Array(4), 1, 1);
  map.needsUpdate = true;
  const mesh = new T.Mesh(box, new T.MeshStandardMaterial({ map }));
  assert.equal(warm.admit(mesh), false);
  warm.begin(budget);
  for (let i = 0; i < 3; i++) warm.begin(budget);
  assert.deepEqual(sent, [map]);
  assert.equal(warm.admit(mesh), false, "still linking");
  state.linked = true;
  warm.begin(budget);
  assert.equal(booth().length, 1, "drawn once where nobody sees it");
  assert.equal(warm.admit(mesh), true);
  for (let i = 0; i < 8; i++) warm.begin(budget);
  assert.equal(booth().length, 0);
  assert.equal(warm.busy, false);
  // The next one like it has nothing to wait for.
  assert.equal(warm.admit(new T.Mesh(box, mesh.material)), true);
});

test("sparks are drawn once before there are any", () => {
  const { state, booth, warm } = rig(),
    geometry = new T.InstancedBufferGeometry().copy(box);
  geometry.instanceCount = 0;
  state.linked = true;
  warm.admit(new T.Mesh(geometry, new T.ShaderMaterial()));
  warm.begin(budget);
  warm.begin(budget);
  const [proxy] = booth();
  assert.equal(proxy.geometry.instanceCount, 1);
  assert.equal(
    proxy.geometry.attributes.position,
    geometry.attributes.position,
  );
  assert.equal(geometry.instanceCount, 0, "there are still none");
});

test("a batch needs another shader than a single mesh, and so does its shadow", () => {
  const material = new T.MeshStandardMaterial(),
    one = new T.Mesh(box, material),
    many = new T.InstancedMesh(box, material, 2);
  assert.notEqual(kindOf(one), kindOf(many));
  const plain = kindOf(many);
  many.setColorAt(0, new T.Color());
  assert.notEqual(kindOf(many), plain);
  assert.equal(shadowKindOf(one), null);
  one.castShadow = many.castShadow = true;
  assert.notEqual(shadowKindOf(one), shadowKindOf(many));
});
