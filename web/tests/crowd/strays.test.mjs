import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Scene, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createStrays } from "../../src/crowd/strays.ts";
import { strayPose } from "../../src/crowd/stray-pose.ts";
import { createStreets } from "../../src/world/open/streets.ts";

async function load(name) {
  const data = await readFile(
    new URL("../../public/models/" + name + ".glb", import.meta.url),
  );
  return (await new GLTFLoader().parseAsync(data.buffer, "")).scene;
}

for (const species of ["dog", "cat"]) {
  test(
    species + " rig lifts all four paws and settles back on the ground",
    async () => {
      const root = await load(species),
        pose = strayPose(root, species === "cat");
      const paws = ["fore1", "fore-1", "hind1", "hind-1"].map((name) =>
        root.getObjectByName(name + "Paw"),
      );
      const y = (o) => o.getWorldPosition(new Vector3()).y;
      const baseline = paws.map(y),
        lifts = paws.map(() => 0);
      const tail = root.getObjectByName("tail2");
      for (let i = 0; i < 120; i++) {
        pose(1 / 60, i / 60, 0.012, i >= 60, null);
        root.updateMatrixWorld();
        paws.forEach((paw, k) => {
          const lift = y(paw) - baseline[k];
          assert.ok(lift >= -0.001);
          lifts[k] = Math.max(lifts[k], lift);
        });
      }
      assert.ok(lifts.every((lift) => lift > 0.025));
      assert.notEqual(tail.rotation.y, 0);
      for (let i = 0; i < 60; i++) pose(1 / 60, 2 + i / 60, 0, false, 0.7);
      assert.ok(root.getObjectByName("head").rotation.z > 0.6);
      paws.forEach((paw, k) =>
        assert.ok(Math.abs(y(paw) - baseline[k]) < 0.001),
      );
    },
  );
}

async function streetScene() {
  // A single ground street in addition to the Fort network.
  const streets = createStreets({
    nodes: [
      [500, 0, -100],
      [500, 0, 100],
    ],
    names: ["Test"],
    roads: [
      { a: 0, b: 1, c: 0, n: 0, p: [500, 0, -100, 500, 0, 100], half: 5 },
    ],
    places: [],
  });
  const scene = new Scene(),
    calls = [];
  let seed = 3245,
    ready = true;
  const pavement = {
    open: { streets, ready: () => ready, fort: (x) => x < 250 },
    clear: (x, z) =>
      x > 250 ||
      (Math.abs(x - 72) >= 8 && Math.abs(x - 72) < 12 && z > 8 && z < 76),
    height: (x) => (x > 250 ? 0.15 : 0.109),
  };
  const pool = createStrays(
    scene,
    pavement,
    await load("cat"),
    await load("dog"),
    () => new Group(),
    (sound, at) => calls.push({ sound, at: at.clone() }),
    () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  );
  return {
    pool,
    streets,
    calls,
    visible: () => scene.children.filter((o) => o.visible),
    unload: () => (ready = false),
  };
}

test("Fort strays flee the player and are removed when the street unloads", async () => {
  const { pool, visible, unload } = await streetScene();
  pool.update(1 / 60, { x: 76.74, y: 0, z: 31 }, false, [], []);
  const dog = visible().find((o) => o.name === "Street dog");
  assert.ok(dog);
  assert.ok(visible().some((o) => o.name === "Street cat"));
  const start = dog.position.clone();
  assert.equal(start.y, 0.109);
  const player = start.clone();
  player.z += 1;
  for (let i = 0; i < 60; i++) pool.update(1 / 60, player, false, [], []);
  assert.ok(dog.position.z < start.z - 1);
  unload();
  pool.update(1 / 60, player, false, [], []);
  assert.equal(visible().length, 0);
});

test("on streamed streets strays stay on kerbs and space out their calls", async () => {
  const { pool, streets, visible, calls } = await streetScene();
  const player = { x: 500, y: 0, z: 0 };
  let last = -Infinity;
  for (let i = 0; i < 600; i++) {
    const before = calls.length;
    pool.update(0.05, player, false, [], []);
    if (calls.length > before) {
      assert.equal(calls.length, before + 1);
      assert.ok((i - last) * 0.05 >= 4);
      last = i;
      const { sound, at } = calls.at(-1);
      assert.ok(
        Math.hypot(at.x - player.x, at.z) < (sound === "meow" ? 9 : 15),
      );
    }
    for (const { position: p } of visible()) {
      assert.ok(streets.surfaceAt(p.x, p.z)?.kerb);
      assert.equal(p.y, 0.15);
    }
  }
  assert.ok(calls.length > 0);
  pool.reset();
  assert.equal(visible().length, 0);
});
