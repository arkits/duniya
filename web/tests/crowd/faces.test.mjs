import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync } from "node:fs";
import {
  chooseFace,
  commuterFace,
  hairGrey,
  FACE_COUNT,
} from "../../src/crowd/faces.js";

test("neighbours exhaust different faces before reusing the most distant one", () => {
  for (const [female, child, count] of [
    [false, false, 12],
    [true, false, 10],
    [false, true, 4],
    [true, true, 4],
  ]) {
    const neighbours = new Map();
    for (let i = 0; i < count; i++) {
      const id = chooseFace(female, child, 0.12, neighbours);
      const key = id || (female ? -1 : 0);
      assert.ok(!neighbours.has(key));
      neighbours.set(key, i + 1);
    }
    const repeat = chooseFace(female, child, 0.75, neighbours);
    assert.equal(neighbours.get(repeat || (female ? -1 : 0)), count);
  }
});

test("Mumbai residents predominate and children only get child portraits", () => {
  for (const female of [false, true]) {
    const adults = [],
      kids = new Set();
    for (let i = 0; i < 100; i++) {
      const seed = (i + 0.5) / 100;
      adults.push(chooseFace(female, false, seed));
      kids.add(chooseFace(female, true, seed));
    }
    assert.deepEqual([...kids], female ? [23, 24] : [21, 22]);
    assert.equal(adults.filter((id) => id >= 9 && id <= 20).length, 86);
    assert.ok(adults.every((id) => id < 21));
    for (const id of kids) assert.equal(hairGrey(id, 1), 0);
  }
  for (const id of [12, 16]) assert.ok(hairGrey(id, 0) > 0.7);
});

test("Fort shoppers on the same side have distinct faces across six storefronts", () => {
  for (const start of [40, 41]) {
    const group = Array.from({ length: 6 }, (_, i) =>
      commuterFace(start + 2 * i),
    );
    assert.equal(new Set(group).size, 6);
    assert.ok(group.filter((id) => id >= 9 && id <= 18).length >= 5);
  }
});

test("all portrait tiles have distinct colour and facial relief", async () => {
  const encoded = readFileSync(
    new URL("../../public/crowd/faces.webp", import.meta.url),
  );
  const atlas = await loadImage(encoded);
  assert.equal(atlas.width, 1024);
  assert.equal(atlas.height, 1536);
  const ctx = createCanvas(atlas.width, atlas.height).getContext("2d");
  ctx.drawImage(atlas, 0, 0);
  const samples = new Set();
  for (let i = 0; i < FACE_COUNT; i++) {
    const { data } = ctx.getImageData(
      256 * (i % 4) + 64,
      256 * Math.floor(i / 4) + 64,
      128,
      128,
    );
    const channel = (k) => data.filter((_, j) => j % 4 === k);
    for (const k of [0, 3]) {
      const values = channel(k);
      assert.ok(Math.max(...values) - Math.min(...values) > 32);
      samples.add(Buffer.from(values).toString("base64"));
    }
  }
  assert.equal(samples.size, FACE_COUNT * 2);
});
