import test from "node:test";
import assert from "node:assert/strict";
import { marketStreet } from "../../src/world/market.ts";
import {
  BLADES,
  BOARDS,
  cableSpans,
  layoutFrontage,
  parkedBikes,
  toWorld,
} from "../../src/world/street-layout.ts";

// The street-facing walls of the market avenue, as world.ts reports them.
function marketFrontage() {
  const frontage = [];
  for (const [i, k, yaw] of [
    [0, 3, Math.PI / 2],
    [1, 0, -Math.PI / 2],
  ])
    for (let j = -3; j < 3; j++)
      for (let l = 0; l < 5; l++) {
        const levels = 1 + ((i + j + l + 9) % 3);
        frontage.push({
          a: i * 72 + 36 - 18 + k * 12,
          b: j * 84 + 42 - 24 + l * 12,
          yaw,
          height: levels * 9 + 3.65,
          levels,
          style: (j + l + 9) % 4,
          i,
          j,
          k,
          l,
          imported: false,
          heritage: false,
        });
      }
  return frontage;
}
const walkingLanes = [9.8, 10.33];

test("wall clutter stays in a strip against the shopfronts", () => {
  const { clutter } = layoutFrontage(marketFrontage());
  assert.ok(clutter.length > 40);
  for (const c of clutter) {
    const fromWall = Math.abs(Math.abs(c.x - 72) - 12);
    assert.ok(fromWall > 0.55 && fromWall < 1.2, c.kind + " at " + c.x);
    for (const lane of walkingLanes)
      assert.ok(Math.abs(Math.abs(c.x - 72) - lane) > 0.47);
  }
});

test("signs hang below the parapet and use valid atlas cells", () => {
  const frontage = marketFrontage();
  const { blades, boards, hoardings } = layoutFrontage(frontage);
  assert.ok(blades.length > 20 && boards.length > 20 && hoardings.length > 0);
  for (const b of blades) {
    assert.ok(b.id >= 0 && b.id < BLADES.length);
    const wall = frontage.find(
      (f) =>
        Math.hypot(...toWorld(f, 0, 6).map((v, n) => v - [b.x, b.z][n])) < 6.3,
    );
    assert.ok(b.y + b.h / 2 < wall.height, "blade above roof");
    assert.ok(b.y - b.h / 2 > 3.6, "blade over the shop fascia");
  }
  for (const b of boards) assert.ok(b.id >= 0 && b.id < BOARDS.length);
  for (const h of [...blades, ...boards, ...hoardings])
    assert.ok([h.x, h.y, h.z, h.yaw, h.w, h.h].every(Number.isFinite));
});

test("imported and heritage façades keep their own detail", () => {
  const frontage = marketFrontage().map((f) => ({ ...f, imported: true }));
  const { blades, boards, hoardings } = layoutFrontage(frontage);
  assert.equal(blades.length + boards.length + hoardings.length, 0);
  const heritage = marketFrontage().map((f) => ({ ...f, heritage: true }));
  assert.equal(layoutFrontage(heritage).clutter.length, 0);
});

test("parked two-wheelers avoid poles, trees, carts and walking lanes", () => {
  const posts = [];
  marketStreet({
    put() {},
    box() {},
    beam() {},
    posts,
    art: { posters: [1, 2, 3, 4] },
  });
  const blocksZ = [-252, -168, -84, 0, 84, 168];
  const bikes = parkedBikes([72], blocksZ);
  assert.ok(bikes.length > 30);
  for (const b of bikes) {
    for (const lane of walkingLanes)
      assert.ok(Math.abs(Math.abs(b.x - 72) - lane) > 0.47 + 0.6);
    for (const [x, z] of posts)
      assert.ok(Math.hypot(b.x - x, b.z - z) > 0.9, "bike at " + [b.x, b.z]);
    // Street lamps stand every 28 m on alternating sides.
    for (let z = -238; z < 251; z += 28)
      assert.ok(Math.abs(b.z - z) > 0.9 || Math.abs(b.x - 72) > 9);
  }
});

test("cables sag between the façades above traffic", () => {
  for (const s of cableSpans([72], [0])) {
    assert.ok(Math.abs(s.from[0] - 72) < 12 && Math.abs(s.to[0] - 72) < 12);
    const low = (s.from[1] + s.to[1]) / 2 - s.sag;
    assert.ok(low > 4.6, "cable low enough to hit a bus");
  }
});
