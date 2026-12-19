import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as T from "three";
import { shoppingBag } from "../../src/crowd/shopping.ts";
import {
  dressCommuter,
  dressStandIn,
  shownOn,
} from "../../src/crowd/commuter-wardrobe.ts";
import { bodyBuild, bodyRadius } from "../../src/crowd/body-types.ts";
import {
  placeCommuters,
  provokeCommuter,
  rememberCommutes,
  startCommute,
  stepCommute,
} from "../../src/crowd/commuters.ts";

function actor(z, dir) {
  const h = { dir, root: { position: { x: 10, z }, rotation: { y: 0 } } };
  startCommute(h, 0);
  return h;
}
const far = { x: 70, z: 100 };

test("Fort shoppers share a trimmed jacket but have independent clothes and builds", async () => {
  const source = await readFile(
    new URL("../../public/commuter.glb", import.meta.url),
  );
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const { scene } = await new GLTFLoader().parseAsync(
    new Uint8Array(source).buffer,
    "",
  );
  const top = (root) => root.getObjectByName("Wolf3D_Outfit_Top");
  const original = top(scene).geometry;
  const group = Array.from({ length: 9 }, (_, i) => {
    const root = clone(scene);
    dressCommuter(root, 40 + i);
    return root;
  });
  const jacket = top(group[0]).geometry;
  const { panel, position } = jacket.attributes;
  assert.notEqual(jacket, original);
  assert.equal(original.attributes.panel, undefined);
  assert.ok(jacket.index.count < original.index.count);
  assert.equal(jacket.index.count % 3, 0);
  const visible = new Set(jacket.index.array);
  let rose = 0,
    bow = 0;
  for (let i = 0; i < panel.count; i++) {
    if (panel.getX(i) >= 0) continue;
    assert.ok(!visible.has(i));
    if (position.getY(i) > 1.5) bow++;
    else if (position.getX(i) < -0.08) rose++;
  }
  assert.ok(rose > 100 && bow > 200);
  assert.ok(group.every((root) => top(root).geometry === jacket));
  // From afar they keep the panels of the jacket, their face and its pattern.
  const on = shownOn(top(group[0])),
    face = shownOn(group[0].getObjectByName("Wolf3D_Head"))(0),
    legs = shownOn(group[0].getObjectByName("Wolf3D_Outfit_Bottom"))(0);
  assert.deepEqual(
    new Set([...visible].map(on)),
    new Set([...visible].map((i) => panel.getX(i))),
  );
  assert.equal(new Set([0, 1, 2, face, legs]).size, 5);
  for (const root of group) {
    const { vertexShader, fragmentShader } = T.ShaderLib.standard,
      shader = { uniforms: {}, vertexShader, fragmentShader };
    dressStandIn(shader, root.userData.looks);
    assert.match(shader.fragmentShader, /portrait\(diffuseColor/);
    assert.equal(shader.uniforms.style.value, root.userData.looks.style);
    // No atlas was given, so the face stays the one of the scan.
    assert.equal(shader.uniforms.faceId.value, 0);
  }
  assert.equal(
    new Set(group.map((root) => top(root).material.color.getHex())).size,
    9,
  );
  assert.equal(new Set(group.map((root) => root.scale.y)).size, 9);
  assert.equal(
    new Set(group.map((root) => root.scale.x / root.scale.y)).size,
    9,
  );
  assert.ok(group.some((root) => root.getObjectByName("Commuter headwear")));
  assert.ok(new Set(group.map((root) => root.userData.bodyType)).size >= 5);
  for (const root of group) {
    const { bodyType, bodySeed, build, radius } = root.userData;
    assert.deepEqual(build, bodyBuild(bodyType, bodySeed));
    assert.equal(radius, bodyRadius(build));
    for (const material of [
      top(root).material,
      top(root).customDepthMaterial,
    ]) {
      const shader = {
        uniforms: {},
        vertexShader: T.ShaderLib.physical.vertexShader,
        fragmentShader: T.ShaderLib.physical.fragmentShader,
      };
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.proportions.value, build);
      assert.match(shader.vertexShader, /bodyDelta\(position/);
    }
  }
  const band = group[0].getObjectByName("Cube").geometry;
  assert.equal(band, group[4].getObjectByName("Cube").geometry);
  assert.ok(band.attributes.position.array.every(Number.isFinite));
  assert.equal(
    band.attributes.skinWeight.count,
    band.attributes.position.count,
  );
  assert.ok(band.index.array.every((i) => i < band.attributes.position.count));
});

test("pedestrians leave extra passing room for a larger build", () => {
  const clearance = (type) => {
    const pair = [actor(-2, 1), actor(2, -1)];
    for (const h of pair)
      h.root.userData = { radius: bodyRadius(bodyBuild(type)) };
    let closest = Infinity;
    for (let i = 0; i < 240; i++) {
      for (const h of pair) stepCommute(h, 1 / 60, far, pair, [], () => true);
      const [a, b] = pair.map((h) => h.root.position);
      closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
    }
    return closest;
  };
  assert.ok(clearance("heavy") > clearance("slim") + 0.1);
});
test("head-on commuters take separate passing lanes and rejoin the route", () => {
  const pair = [actor(-2, 1), actor(2, -1)];
  for (let i = 0; i < 360; i++) {
    for (const h of pair) stepCommute(h, 1 / 60, far, pair, [], () => true);
    const [a, b] = pair.map((h) => h.root.position);
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.57);
  }
  for (const h of pair) {
    assert.ok(h.root.position.z * h.dir > 3);
    assert.ok(Math.abs(h.root.position.x - 10) < 0.05);
  }
});

test("a visitor blocking the pavement is passed, and a dead end makes the walker turn back", () => {
  const h = actor(-2, 1),
    visitor = { x: 10, z: 0 };
  let passed = false;
  for (let i = 0; i < 720; i++) {
    stepCommute(h, 1 / 60, far, [h], [visitor], (x, z) => z < 3);
    const { x, z } = h.root.position;
    assert.ok(z < 3);
    assert.ok(Math.hypot(x - 10, z) > 0.54);
    passed ||= z > 2.9;
  }
  assert.ok(passed && h.dir === -1 && h.root.position.z < 0);
});

test("a shop visitor starts clear of the counter and existing residents", () => {
  const pair = [actor(0, 0), actor(0, 1)];
  const guest = { x: 10, z: 0.5 };
  placeCommuters(pair, [guest], (x, z) => z > 0.1);
  const [a, b] = pair.map((h) => h.root.position);
  for (const p of [a, b]) {
    assert.ok(p.z > 0.1 && Math.abs(p.x - 10) <= 0.86);
    assert.ok(Math.hypot(p.x - guest.x, p.z - guest.z) >= 0.65);
  }
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.65);
});

test("shopping handles stay in either hand through a stride and settle at rest", () => {
  for (const id of [17, 26]) {
    const side = id % 2 ? -1 : 1,
      name = side < 0 ? "Right" : "Left";
    const root = new T.Group(),
      arm = new T.Bone(),
      hand = new T.Bone();
    root.rotation.y = 0.73;
    root.position.set(82, 0.11, 21);
    root.scale.set(0.87, 0.92, 0.92);
    root.userData.build = [0, 0, 0, 0];
    arm.name = name + "Arm";
    arm.position.set(side * 0.17, 1.47, 0);
    hand.name = name + "HandMiddle1";
    hand.position.set(side * 0.064, -0.61, 0.11);
    root.add(arm);
    arm.add(hand);
    const carry = shoppingBag(root, id);
    let peak = 0;
    for (let i = 0; i < 180; i++) {
      carry.restore();
      arm.rotation.x = i < 60 ? 0.45 * Math.sin((i * Math.PI) / 15) : 0;
      const before = arm.quaternion.clone();
      carry.update(1 / 30);
      const handle = carry.bag.getWorldPosition(new T.Vector3());
      const palm = hand.localToWorld(new T.Vector3(0, 0.028, 0.022));
      assert.ok(handle.distanceTo(palm) < 0.001);
      peak = Math.max(peak, Math.abs(carry.bag.rotation.x));
      carry.restore();
      assert.ok(arm.quaternion.equals(before));
    }
    assert.ok(peak > 0.1 && peak < 0.43);
    assert.ok(Math.abs(carry.bag.rotation.x) < 0.001);
  }
});

test("rememberCommutes() sends everyone back to where they set out", () => {
  const h = actor(20, 1);
  const restore = rememberCommutes([h]);
  h.root.position.x = 14;
  h.root.position.z = -60;
  h.root.rotation.y = 2;
  h.dir = -1;
  provokeCommuter(h, 6);
  restore();
  assert.deepEqual(h.root.position, { x: 10, z: 20 });
  assert.equal(h.root.rotation.y, 0);
  assert.equal(h.dir, 1);
  assert.equal(h.left, null);
  assert.equal(h.mood.state, "calm");
});
