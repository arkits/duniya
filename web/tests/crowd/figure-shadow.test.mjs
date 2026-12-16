import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { dressCommuter } from "../../src/crowd/commuter-wardrobe.ts";
import { cloneFigure } from "../../src/player/clone-figure.ts";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const bytes = await readFile(
  new URL("../../public/commuter.glb", import.meta.url),
);
const { scene } = await new GLTFLoader().parseAsync(
  new Uint8Array(bytes).buffer,
  "",
);
function commuter(id) {
  const root = new T.Group(),
    body = cloneFigure(scene);
  body.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  root.add(body);
  dressCommuter(root, id);
  return root;
}
const casterOf = (root) => root.getObjectByName("Figure shadow");
function skinsOf(root) {
  const list = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh && !o.userData.shadowOnly) list.push(o);
  });
  return list;
}

test("a figure poses one skeleton, on bones of its own", () => {
  const [a, b] = [cloneFigure(scene), cloneFigure(scene)];
  const skeletons = new Set(skinsOf(a).map((o) => o.skeleton));
  assert.ok(skinsOf(a).length > 8);
  assert.equal(skeletons.size, 1);
  const [own] = skeletons,
    bones = new Set();
  a.traverse((o) => o.isBone && bones.add(o));
  assert.ok(own.bones.every((bone) => bones.has(bone)));
  assert.notEqual(own, skinsOf(b)[0].skeleton);
});

test("one caster follows every piece of clothing through a pose", () => {
  const root = commuter(7); // glasses and a cap
  const caster = casterOf(root),
    { skeleton } = caster;
  root.getObjectByName("LeftArm").rotation.z += 0.9;
  root.getObjectByName("Head").rotation.y += 0.6;
  root.getObjectByName("Spine").rotation.x += 0.3;
  root.position.set(4, 0, -3);
  root.updateMatrixWorld(true);
  skeleton.update();
  const parts = skinsOf(root).filter((o) => o.visible && o.castShadow);
  const hat = root.getObjectByName("Commuter headwear");
  assert.ok(hat && parts.length >= 5);
  const p = new T.Vector3(),
    q = new T.Vector3();
  let v = 0;
  for (const part of [...parts, hat]) {
    const { count } = part.geometry.attributes.position;
    for (let i = 0; i < count; i += 37) {
      part.getVertexPosition(i, p).applyMatrix4(part.matrixWorld);
      caster.getVertexPosition(v + i, q).applyMatrix4(caster.matrixWorld);
      assert.ok(p.distanceTo(q) < 1e-4, `${part.name} vertex ${i}`);
    }
    v += count;
  }
  assert.equal(v, caster.geometry.attributes.position.count);
});

test("the pieces leave the sun's maps to it, and nothing else", () => {
  const root = commuter(7),
    caster = casterOf(root);
  for (const part of skinsOf(root).filter((o) => o.visible && o.castShadow)) {
    assert.ok(part.userData.shadowedBy && part.userData.always);
    assert.ok(part.frustumCulled, "or the culling hook is never asked");
  }
  assert.ok(caster.userData.shadowOnly && caster.frustumCulled);
  assert.notEqual(caster.customDepthMaterial, undefined);
});

test("people in the same pieces share a shadow's geometry", () => {
  // Same headwear (none), hair and bag, but other colours and builds.
  const geometry = (id) => casterOf(commuter(id)).geometry;
  assert.equal(geometry(3), geometry(18));
  assert.notEqual(geometry(3), geometry(7));
});
