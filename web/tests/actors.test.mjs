import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { retargetClip } from "../src/player/retarget.js";
import { createSoleProbe, dressPlayer } from "../src/player/wardrobe.js";
import { mountRider } from "../src/player/rider.js";
import { makeRoadClear } from "../src/vehicles/collisions.js";
import { drive } from "../src/vehicles/physics.js";

// Image decoding is immaterial to mesh measurements and is absent in Node.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
async function load(name) {
  const data = await readFile(
    new URL("../public/" + name + ".glb", import.meta.url),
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
        const throat = new T.Box3();
        for (let i = 0; i < points.count; i++) {
          const y = points.getY(i);
          if (y > 1.51 && y < 1.525)
            throat.expandByPoint(new T.Vector3().fromBufferAttribute(points, i));
        }
        const width = throat.getSize(new T.Vector3()).x;
        assert.ok(width > 0.08 && width < 0.1, "neck width in metres " + width);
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
    if (name === "kabir") {
      assert.ok(rider.getObjectByName("Kabir_Hair"), "keep stubble and lashes");
      assert.ok(!rider.getObjectByName("Kabir_Strands"), "hair under helmet");
    }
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
      new URL("../public/crowd/" + id + ".bin", import.meta.url),
    );
    // Layout written by scripts/crowd.mjs (CRW2): see its header comment.
    const [magic, n, m, F, na, ma] = Array.from({ length: 6 }, (_, i) =>
      data.readUInt32LE(4 * i),
    );
    assert.equal(magic, 0x32575243);
    assert.equal(F, 25);
    const pad = (bytes) => Math.ceil(bytes / 4) * 4;
    let at = 24;
    const index = at;
    at += pad(2 * m) + 8 * n + 16 * n;
    const frames = at;
    at += F * pad(6 * n);
    const gIndex = at;
    at += pad(2 * ma) + 16 * na;
    const gFrames = at;
    at += F * pad(6 * na);
    assert.equal(data.byteLength, at);
    for (let i = 0; i < m; i++) assert.ok(data.readUInt16LE(index + 2 * i) < n);
    for (let i = 0; i < ma; i++)
      assert.ok(data.readUInt16LE(gIndex + 2 * i) < na);
    for (let j = 0; j < F; j++) {
      let min = Infinity,
        max = 0;
      const start = frames + j * pad(6 * n);
      for (let i = 0; i < 3 * n; i++) {
        const v = data.readInt16LE(start + 2 * i) / 2000;
        if (i % 3 === 1) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      assert.ok(Math.abs(min) < 0.001 && max < 2.1 && max > 0.68, `${id} ${j}`);
      if (j === 3 || j === 15) {
        // Contact must include the hips. A heel touching sand alone allowed
        // the original beach poses to hover a handspan above the mat.
        let seat = Infinity;
        for (let i = 0; i < n; i++) {
          const x = data.readInt16LE(start + 6 * i) / 2000;
          const z = data.readInt16LE(start + 6 * i + 4) / 2000;
          if (Math.abs(x) < 0.13 && z < 0.06 && z > -0.2)
            seat = Math.min(seat, data.readInt16LE(start + 6 * i + 2) / 2000);
        }
        assert.ok(seat < 0.012, id + " frame " + j + " seat height " + seat);
        assert.ok(max < 1.15, id + " standing on mat");
      }
      // Garments stay near the body.
      const g = gFrames + j * pad(6 * na);
      for (let i = 0; i < 3 * na; i++)
        assert.ok(Math.abs(data.readInt16LE(g + 2 * i) / 2000) < 2.2);
    }
  }
});
