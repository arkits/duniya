import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadCrowd, policeModel } from "../../src/crowd/crowd.ts";
import { constableModel } from "../../src/crowd/constable.ts";
import { LATHI } from "../../src/gameplay/melee.ts";
import { createArmRig } from "../../src/player/arm-rig.ts";
import { poseLathi } from "../../src/player/lathi-pose.ts";

const folder = new URL("../../public/", import.meta.url);
const bytes = (name) => {
  const b = readFileSync(new URL("." + name, folder));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
globalThis.fetch = async (url) => ({ arrayBuffer: async () => bytes(url) });
globalThis.self ??= globalThis;
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();

async function commuter() {
  // Only the skeleton matters: leave the pictures out.
  const b = Buffer.from(bytes("/commuter.glb")),
    length = b.readUInt32LE(12),
    json = JSON.parse(b.subarray(20, 20 + length));
  delete json.images;
  delete json.textures;
  for (const m of json.materials) {
    for (const k of Object.keys(m)) if (k.endsWith("Texture")) delete m[k];
    for (const k of Object.keys(m.pbrMetallicRoughness ?? {}))
      if (k.endsWith("Texture")) delete m.pbrMetallicRoughness[k];
    delete m.extensions;
  }
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
  const rest = b.subarray(20 + length),
    head = Buffer.from(b.subarray(0, 20));
  head.writeUInt32LE(20 + text.length + rest.length, 8);
  head.writeUInt32LE(text.length, 12);
  const glb = Buffer.concat([head, text, rest]);
  return new GLTFLoader().parseAsync(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length),
    "",
  );
}
const scan = policeModel(await loadCrowd("a46bc9")),
  model = constableModel(scan, (await commuter()).scene);

test("the scan is bound to the commuter's skeleton", () => {
  const names = [];
  model.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    names.push(o.name);
    const { skinWeight } = o.geometry.attributes;
    for (let i = 0; i < skinWeight.count; i++) {
      const sum = [0, 1, 2, 3].reduce(
        (n, k) => n + skinWeight.getComponent(i, k),
        0,
      );
      assert.ok(Math.abs(sum - 1) < 1e-4, `${o.name} vertex ${i}: ${sum}`);
    }
  });
  assert.deepEqual(names, ["Constable", "Constable cap", "Constable lathi"]);
});

test("the lathi goes up over the shoulder and comes down on the player", () => {
  const root = new T.Group(),
    { lathi } = model.scene.userData;
  root.add(model.scene);
  root.updateMatrixWorld(true);
  const rig = createArmRig(root),
    hand = model.scene.getObjectByName("RightHand");
  /** Both ends of the stick's long side, at `t` of a blow. */
  const stick = (t, take) => {
    poseLathi(rig, lathi, { gait: 0, guard: 1, blow: t, take });
    root.updateMatrixWorld(true);
    const grip = hand.localToWorld(new T.Vector3(...lathi.grip)),
      way = new T.Vector3(...lathi.axis).applyQuaternion(
        hand.getWorldQuaternion(new T.Quaternion()),
      );
    const tip = grip.clone().addScaledVector(way.normalize(), 0.85);
    rig.restore();
    return { grip, tip };
  };
  const hit = LATHI.strike / LATHI.time;
  for (const take of [0, 1]) {
    const start = stick(0, take),
      blow = stick(hit, take);
    // It travels: no more holding the stick still and punching.
    let path = 0,
      last = start.tip;
    for (let t = 0.05; t <= hit; t += 0.05) {
      const { tip } = stick(t, take);
      path += tip.distanceTo(last);
      last = tip;
    }
    assert.ok(path > 1.6, `take ${take} travels ${path} m`);
    // Forwards (+z), and at the height of somebody standing there.
    assert.ok(blow.tip.z > 1.15, `take ${take} reaches ${blow.tip.z} m`);
    assert.ok(blow.tip.y > 0.8 && blow.tip.y < 1.75, `at ${blow.tip.y} m`);
    assert.ok(Math.abs(blow.tip.x) < 0.45);
  }
  // The first is wound up above the head.
  const highest = Math.max(...[0.3, 0.35, 0.4].map((t) => stick(t, 0).grip.y));
  assert.ok(highest > 1.75, `${highest}`);
});
