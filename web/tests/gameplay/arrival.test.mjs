import test from "node:test";
import assert from "node:assert/strict";
import { nearestSpot, roomyHeading } from "../../src/gameplay/arrival.ts";

test("a spot that is clear is taken exactly", () => {
  assert.deepEqual(
    nearestSpot({ x: 12.3, z: -4 }, () => true, 100),
    {
      x: 12.3,
      z: -4,
    },
  );
});

test("a point inside a building gives the nearest wall's outside", () => {
  // 40 m by 20 m, clicked 3 m in from its east wall.
  const outside = (x, z) => Math.abs(x) > 20 || Math.abs(z) > 10;
  const spot = nearestSpot({ x: 17, z: 0 }, outside, 100);
  assert.ok(outside(spot.x, spot.z));
  assert.ok(Math.hypot(spot.x - 17, spot.z) < 4);
});

test("far searches stay close to the nearest and give up at the reach", () => {
  const shore = (x) => x > 700;
  const spot = nearestSpot({ x: 0, z: 0 }, shore, 2500);
  assert.ok(Math.hypot(spot.x, spot.z) < 780);
  assert.equal(nearestSpot({ x: 0, z: 0 }, shore, 600), null);
});

test("the heading is kept unless a wall is behind it", () => {
  const spot = { x: 0, z: 0 };
  assert.equal(
    roomyHeading(spot, 0.5, () => true),
    0.5,
  );
  // Yaw 0 faces -z, so a wall at z = 1 is where the camera would go.
  const yaw = roomyHeading(spot, 0, (x, z) => z < 1);
  assert.ok(Math.cos(yaw) * 4.5 < 1);
  // Walled in on every side: still a heading.
  assert.equal(
    roomyHeading(spot, 2, () => false),
    2,
  );
});
