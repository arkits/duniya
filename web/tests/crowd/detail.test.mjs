import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadCrowd, POSE } from "../../src/crowd/crowd.ts";
import { dressCommuter } from "../../src/crowd/commuter-wardrobe.ts";
import {
  createCrowdDetail,
  distantFrames,
  levelFor,
} from "../../src/crowd/detail.ts";
import { createCulling, setDetail } from "../../src/render/culling.ts";

test("the distant scan retains matching vertex order for all stride and gesture keys", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (path) =>
      new Response(
        await readFile(new URL("../../public" + path, import.meta.url)),
      ),
  );
  t.mock.method(
    T.TextureLoader.prototype,
    "loadAsync",
    async () => new T.Texture(),
  );
  await createCrowdDetail([]);
  for (const id of ["a46bc9", "acf520"]) {
    const { frames } = await loadCrowd(id);
    const low = distantFrames(frames);
    const count = low[0].attributes.position.count;
    assert.ok(low[0].index.count < frames[0].index.count * 0.3);
    assert.ok(count < frames[0].attributes.position.count * 0.4);
    assert.ok(low[0].index.array.every((i) => i < count));
    for (const [i, frame] of low.entries()) {
      assert.equal(frame.index, low[0].index);
      for (const a of Object.values(frame.attributes))
        assert.equal(a.count, count);
      for (const [key, list] of Object.entries(frames[i].morphAttributes)) {
        for (const [j, attr] of list.entries()) {
          const source = frames.findIndex((f) => f.attributes[key] === attr);
          assert.equal(
            frame.morphAttributes[key][j],
            low[source].attributes[key],
          );
        }
      }
    }
    assert.equal(low[POSE.walk].morphAttributes.position.length, 7);
  }
});

test("commuters switch independently, keeping the same rig and full detail on return", async () => {
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const bytes = await readFile(
    new URL("../../public/commuter.glb", import.meta.url),
  );
  const { scene } = await new GLTFLoader().parseAsync(
    new Uint8Array(bytes).buffer,
    "",
  );
  const walkers = [4, 8].map((id) => {
    const root = clone(scene);
    dressCommuter(root, id);
    return { root };
  });
  const update = await createCrowdDetail(walkers);
  const camera = new T.Vector3();
  const [a, b] = walkers.map(({ root }) =>
    root.getObjectByName("Wolf3D_Outfit_Top"),
  );
  const full = a.geometry;
  const buckles = walkers[0].root.getObjectByName("Cube_3");
  walkers[0].root.position.z = 25;
  update(camera);
  assert.ok(b.geometry === full);
  assert.ok(a.geometry.index.count < full.index.count * 0.8);
  assert.equal(a.geometry.attributes.skinWeight, full.attributes.skinWeight);
  assert.equal(buckles.visible, false);
  walkers[1].root.position.z = 25;
  walkers[0].root.position.z = 14;
  update(camera);
  assert.ok(a.geometry === b.geometry);
  walkers[0].root.position.z = 12;
  update(camera);
  assert.ok(a.geometry === full);
  assert.equal(buckles.visible, true);
  assert.ok(b.geometry !== full);
});

test("detail drops twice with distance, and not back and forth", () => {
  assert.deepEqual(
    [5, 20, 80].map((d) => levelFor(d * d)),
    [0, 1, 2],
  );
  assert.equal(levelFor(15 ** 2, 1), 1);
  assert.equal(levelFor(12 ** 2, 1), 0);
  assert.equal(levelFor(50 ** 2, 2), 2);
  assert.equal(levelFor(50 ** 2, 1), 1);
  assert.equal(levelFor(5 ** 2, 2), 0);
});

test("low detail turns to simpler people sooner", () => {
  const culling = createCulling(new T.PerspectiveCamera(50, 2), null);
  culling.begin(720);
  culling.drawMain(() => {}); // a metre is some 770 pixels at a metre
  try {
    const levels = () => [5, 7, 20, 30].map((d) => levelFor(d * d));
    setDetail("high");
    assert.deepEqual(levels(), [0, 0, 1, 2]);
    setDetail("low");
    assert.deepEqual(levels(), [0, 1, 2, 2]);
  } finally {
    setDetail("high");
  }
});
