import test from "node:test";
import assert from "node:assert/strict";
import { corners, createPlans } from "../../src/world/open/plans.ts";

const settle = () => new Promise((done) => setImmediate(done));
// Records the first corner of every outline.
globalThis.Path2D ??= class {
  at = [];
  moveTo(x, z) {
    this.at.push([x, z]);
  }
  lineTo() {}
  closePath() {}
};
const house = (x, z) => ({ x, z, w: 10, d: 10, cos: 1, sin: 0 });
const tile = (x, z) => ({ buildings: [house(x, z)], landmarks: [] });
const keys = [];
for (let x = 0; x < 6; x++) for (let z = 0; z < 4; z++) keys.push(x + "_" + z);

function rig(options) {
  const asked = [];
  let time = 0;
  const plans = createPlans({
    keys,
    held: () => null,
    fetchTile: async (key) => {
      asked.push(key);
      const [x, z] = key.split("_").map((v) => v * 512 + 256);
      return tile(x, z);
    },
    foundations: () => [],
    scale: 0.25,
    now: () => time,
    ...options,
  });
  const paint = (x0, x1, z0, z1, unit) => {
    const drawn = [];
    plans.paint({ fill: (p) => drawn.push(p) }, x0, x1, z0, z1, unit);
    return drawn.length;
  };
  return { paint, asked, wait: (ms) => (time += ms) };
}

test("corners follow the same turn as the collisions", () => {
  const yaw = 0.7,
    b = { x: 5, z: -3, w: 20, d: 8, cos: Math.cos(yaw), sin: Math.sin(yaw) };
  for (const [x, z] of corners(b)) {
    // Back into the footprint's own axes, as gap() in index.ts does.
    const dx = x - b.x,
      dz = z - b.z;
    assert.ok(Math.abs(Math.abs(dx * b.cos - dz * b.sin) - 10) < 1e-9);
    assert.ok(Math.abs(Math.abs(dx * b.sin + dz * b.cos) - 4) < 1e-9);
  }
});

test("the city map fetches what it shows, the middle first and only once", async () => {
  const { paint, asked } = rig({ parallel: 2 });
  const view = [600, 2000, 600, 900, 1];
  assert.equal(paint(...view), 0);
  assert.deepEqual(asked.slice().sort(), ["2_1", "3_1"].sort());
  for (let i = 0; i < 20; i++) {
    paint(...view);
    await settle();
  }
  assert.equal(new Set(asked).size, asked.length);
  assert.equal(paint(...view), asked.length);
});

test("the minimap draws the tiles in memory and fetches none", () => {
  const { paint, asked } = rig({
    held: (key) => (key === "1_1" ? tile(700, 700) : null),
  });
  assert.equal(paint(600, 900, 600, 900, 0), 1);
  assert.deepEqual(asked, []);
});

test("a tile that does not come is asked for again later", async () => {
  let tries = 0;
  const { paint, wait } = rig({
    fetchTile: async () => {
      tries++;
      throw new Error("offline");
    },
  });
  const view = [700, 800, 700, 800, 1];
  for (let i = 0; i < 5; i++) {
    paint(...view);
    await settle();
  }
  assert.equal(tries, 1);
  wait(6000);
  paint(...view);
  assert.equal(tries, 2);
});
