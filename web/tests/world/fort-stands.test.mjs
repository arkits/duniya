import test from "node:test";
import assert from "node:assert/strict";
import { FORT } from "../../src/world/fort-plan.ts";
import { standSites } from "../../src/world/fort-stands.ts";
import { fruitCarts } from "../../src/world/market.ts";
import { STAND } from "../../src/world/vada-pav.ts";

const carts = [-1, 1].flatMap((side) =>
  [-2, -1, 0, 1].flatMap((block) => fruitCarts(side, block)),
);
const props = carts.map((at) => ({ ...at, w: 1.1, d: 1.98 }));

test("vada pav stands are all over the Fort, clear of what is there", () => {
  const posts = carts.map(({ x, z }) => [x, z, 0.5]);
  const sites = standSites(posts, props);
  assert.ok(sites.length >= 20, sites.length + " stands");
  assert.ok(sites.filter((s) => Math.abs(s.x - 72) < 9).length === 8);
  for (const [i, a] of sites.entries()) {
    assert.ok(a.x > FORT.x0 && a.x < FORT.x1, "in the Fort");
    assert.ok(a.z > FORT.z0 && a.z < FORT.z1, "in the Fort");
    for (const { x, z } of carts)
      assert.ok(Math.hypot(a.x - x, a.z - z) > STAND.w / 2 + 0.5);
    for (const b of sites.slice(i + 1))
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2 * STAND.w);
  }
});

test("a pavement without a gap does without", () => {
  const posts = [];
  for (let z = -176; z < 176; z++) posts.push([80.94, z, 0.2]);
  const sites = standSites(posts, []);
  assert.ok(!sites.some((s) => s.x === 80.94));
  assert.ok(sites.some((s) => s.x === 63.06));
});
