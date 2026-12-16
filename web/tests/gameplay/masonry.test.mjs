import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createMasonry } from "../../src/gameplay/masonry.ts";

// A wall along x at z = -5, 20 m wide, and a thin pole in front of the car.
function scene({ pole = false, front = null } = {}) {
  const cast = (from, to) => {
    const d = new T.Vector3().subVectors(to, from);
    if (pole)
      return Math.abs(from.x) < 0.1
        ? { kind: "wall", point: new T.Vector3(from.x, from.y, -4) }
        : null;
    const t = (-5 - from.z) / d.z;
    const point = from.clone().addScaledVector(d, t);
    return t >= 0 && t <= 1 && Math.abs(point.x) < 10
      ? { kind: "wall", point }
      : null;
  };
  const rubble = [],
    hits = [],
    stuffs = [];
  const masonry = createMasonry({
    scene: new T.Scene(),
    cast,
    ground: () => 0,
    breakables: {
      spill: (point, normal, speed, lumps) =>
        rubble.push({ point: point.clone(), normal, lumps }),
    },
    frontAt: () => front,
    onHit: (point, normal, force, stuff) => {
      hits.push(force);
      stuffs.push(stuff);
    },
  });
  return { masonry, rubble, hits, stuffs };
}
const impact = (extra = {}) => ({
  root: { userData: {} },
  kind: "hit",
  x: 0,
  y: 0.5,
  z: -4.6,
  nx: 0,
  nz: 1,
  loss: 14,
  amount: 0.3,
  wall: true,
  ...extra,
});

test("a hard crash knocks rubble out of the wall, towards the car", () => {
  const { masonry, rubble, hits } = scene();
  assert.ok(masonry.knock(impact()));
  assert.equal(masonry.scars.walls.count, 1);
  assert.equal(rubble.length, 1);
  assert.ok(Math.abs(rubble[0].point.z + 5) < 1e-6);
  assert.ok(rubble[0].normal.z > 0.99);
  assert.ok(hits[0] > 0.4);
  // Pressed against it, the same spot doesn't go again at once.
  assert.ok(!masonry.knock(impact()));
  masonry.clear();
  assert.equal(masonry.scars.walls.count, 0);
});

test("a scrape, another car and a pole leave no hole", () => {
  const { masonry } = scene();
  assert.ok(!masonry.knock(impact({ loss: 3 })));
  assert.ok(!masonry.knock(impact({ wall: false })));
  assert.ok(!scene({ pole: true }).masonry.knock(impact()));
  assert.equal(masonry.scars.walls.count, 0);
});

test("an explosion marks the walls within reach", () => {
  const near = scene();
  assert.ok(near.masonry.blast(0, 0, -2, 9) >= 1);
  assert.equal(scene().masonry.blast(0, 0, 8, 9), 0);
});

const shop = (trade) => ({
  trade,
  key: trade,
  x: 1,
  z: -5,
  half: 2.2,
  paint: trade === "shutter" ? new T.Color(0x67938a) : null,
});

test("a shop front breaks as what it is", () => {
  for (const [trade, mark, stuff, shape] of [
    ["shutter", "shutter", "metal", "slat"],
    ["glass", "glass", "glass", "shard"],
    ["fruit", "counter", "wood", "ball"],
    ["books", "counter", "wood", "box"],
  ]) {
    const { masonry, rubble, stuffs } = scene({ front: shop(trade) });
    assert.ok(masonry.knock(impact()));
    assert.equal(masonry.scars.count(mark), 1, trade);
    assert.equal(masonry.scars.walls.count, 0);
    assert.deepEqual(stuffs, [stuff]);
    assert.ok(rubble[0].lumps.some((l) => l.shape === shape));
    masonry.clear();
    assert.equal(masonry.scars.count(mark), 0);
  }
});

test("a shop runs out of stock, and its mark stays between its pillars", () => {
  const { masonry, rubble } = scene({ front: shop("fruit") });
  for (let i = 0; i < 12; i++) masonry.blast(0, 0, -3.5, 9);
  const first = rubble[0].lumps.length,
    last = rubble.at(-1).lumps.length;
  assert.ok(first > 8 && last <= 1, `${first} then ${last}`);
  const edge = scene({ front: shop("shutter") });
  edge.masonry.knock(impact({ x: 3.1 }));
  const { x } = edge.rubble[0].point;
  assert.ok(x < 3.1 && x > 1, `${x}`);
});
