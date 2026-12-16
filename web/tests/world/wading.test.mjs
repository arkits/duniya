// Which people the ferns part for.
import assert from "node:assert/strict";
import test from "node:test";
import { waders } from "../../src/render/breeze.ts";
import { createWading } from "../../src/world/open/wading.ts";

const slots = waders.value;
const here = () =>
  slots.filter((s) => s.y > -100).map((s) => Math.round(s.x * 10) / 10);

test("the player comes first, then the nearest people off the pavement", () => {
  const wading = createWading((x) => x < 0);
  wading.begin({ x: 0, y: 2, z: 0 }, 0.6);
  for (const x of [9, 3, -1, 12, 5, 50, 7, 1, 11, 8, 2])
    wading.add({ x, y: 2, z: 0 }, 0.6);
  assert.deepEqual(here(), [0, 1, 2, 3, 5, 7, 8, 9]);
  wading.begin({ x: 4, y: 2, z: 0 }, 1.5);
  wading.add({ x: 6, y: 2, z: 0 }, 0.6);
  assert.deepEqual(here(), [4, 6]);
  assert.equal(slots[0].w, 1.5);
  // Whoever left is far below every leaf.
  assert.ok(slots.slice(2).every((s) => s.y < -1000));
});
