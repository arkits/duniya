import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { retargetClip } from "./retarget.js";
import { createSoleProbe, dressPlayer } from "./wardrobe.js";
import { mountRider } from "./rider.js";
import { makeRoadClear } from "./collisions.js";
import { drive } from "./physics.js";

// Image decoding is immaterial to mesh measurements and is absent in Node.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
async function load(name) {
  const data = await readFile(
    new URL("./public/" + name + ".glb", import.meta.url),
  );
  return await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    "",
  );
}
const bot = await load("Xbot");
for (const name of ["kabir", "mira"]) {
  test(
    name + " retains scale and limb volume in the retargeted idle clip",
    async () => {
      const { scene } = await load(name);
      const action = retargetClip(
        T.AnimationClip.findByName(bot.animations, "idle"),
        bot.scene,
        scene,
      );
      const mixer = new T.AnimationMixer(scene);
      mixer.clipAction(action).play();
      mixer.update(1.5);
      scene.updateMatrixWorld(true);
      const h = new T.Box3()
        .setFromObject(scene, true)
        .getSize(new T.Vector3()).y;
      assert.ok(h > 1.56 && h < 1.94, h);
      if (name === "kabir") {
        const skin = scene.getObjectByName("Kabir_Skin"),
          points = skin.geometry.attributes.position;
        for (const side of [-1, 1]) {
          const bounds = new T.Box3();
          for (let i = 0; i < points.count; i++)
            if (Math.abs(side * points.getX(i) - 0.6) < 0.011)
              bounds.expandByPoint(skin.getVertexPosition(i, new T.Vector3()));
          const size = bounds.getSize(new T.Vector3());
          assert.ok(
            size.x > 0.04 && size.z > 0.04,
            "collapsed forearm " + JSON.stringify(size),
          );
        }
      }
    },
  );
  test(
    name + " boot samples follow actual animated soles within 6 mm",
    async () => {
      const { scene } = await load(name);
      const root = new T.Group();
      root.add(scene);
      const clips = ["idle", "walk", "run"].map((n) =>
        retargetClip(
          T.AnimationClip.findByName(bot.animations, n),
          bot.scene,
          scene,
        ),
      );
      dressPlayer(scene, [new T.Texture(), new T.Texture(), new T.Texture()]);
      const mixer = new T.AnimationMixer(scene);
      const sole = createSoleProbe(root);
      root.position.set(12, 0.2, 18);
      root.rotation.y = 0.853;
      for (const clip of clips) {
        mixer.clipAction(clip).play();
        for (let i = 0; i < 12; i++) {
          mixer.setTime((clip.duration * i) / 12);
          const offset = sole();
          const exact =
            new T.Box3().setFromObject(root, true).min.y - root.position.y;
          assert.ok(
            Math.abs(exact - offset) < 0.006,
            clip.name + " " + exact + " vs " + offset,
          );
        }
        mixer.stopAllAction();
      }
    },
  );
  test(name + " can reach the footrests and handlebars", async () => {
    const rider = mountRider(await load(name), [
      new T.Texture(),
      new T.Texture(),
      new T.Texture(),
    ]);
    for (const side of ["Left", "Right"]) {
      const joint = (n) =>
        rider.getObjectByName(side + n).getWorldPosition(new T.Vector3());
      assert.ok(Math.abs(joint("Foot").y - 0.406) < 0.04);
      assert.ok(Math.abs(joint("Hand").y - 1.078) < 0.045);
      assert.ok(Math.abs(joint("Hand").z + 0.283) < 0.055);
    }
  });
}

test("the motorcycle can ride between both westbound lanes and still collides with traffic", () => {
  const bike = new T.Group();
  bike.userData = { bike: true, half: 0.65 };
  bike.position.z = 4.48;
  bike.rotation.y = Math.PI / 2;
  const traffic = [2.7, 6.25].map((z) => {
    const root = new T.Group();
    root.position.set(-15, 0, z);
    root.rotation.y = Math.PI / 2;
    return { root };
  });
  const clear = makeRoadClear({ traffic, canMove: () => true });
  let speed = 0;
  for (let i = 0; i < 350; i++)
    speed = drive(bike, speed, 1 / 60, new Set(["KeyW"]), clear);
  assert.ok(speed * 3.6 > 105);
  assert.equal(clear(bike, traffic[0].root.position), false);
});

test("crowd pose buffers have intact indices, finite positions and grounded feet", async () => {
  for (const id of ["a46bc9", "acf520"]) {
    const data = await readFile(
      new URL("./public/crowd/" + id + ".bin", import.meta.url),
    );
    const n = data.readUInt32LE(0),
      m = data.readUInt32LE(4);
    assert.equal(data.byteLength, 8 + 2 * m + n * (8 + 13 * 12));
    for (let i = 0; i < m; i++) assert.ok(data.readUInt16LE(8 + 2 * i) < n);
    for (let j = 0; j < 13; j++) {
      let min = Infinity,
        max = 0;
      const start = 8 + 2 * m + n * (8 + j * 12);
      for (let i = 0; i < 3 * n; i++) {
        const v = data.readFloatLE(start + 4 * i);
        assert.ok(Number.isFinite(v));
        if (i % 3 === 1) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      assert.ok(Math.abs(min) < 0.001 && max < 2.1 && max > 0.68);
    }
  }
});
