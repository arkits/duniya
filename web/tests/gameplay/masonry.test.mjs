import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createMasonry } from "../../src/gameplay/masonry.ts";

// A wall along x at z = -5, 20 m wide, and a thin pole in front of the car.
function scene({ pole = false } = {}) {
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
    hits = [];
  const masonry = createMasonry({
    scene: new T.Scene(),
    cast,
    ground: () => 0,
    breakables: {
      crumble: (point, normal, speed, count) =>
        rubble.push({ point, normal, count }),
    },
    onHit: (point, normal, force) => hits.push(force),
  });
  return { masonry, rubble, hits };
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
