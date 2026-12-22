import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { swingArms } from "../../src/crowd/arm-swing.ts";
import { POSE } from "../../src/crowd/crowd-ai.ts";

test("arms swing past the hips from still shoulders, opposite each other", () => {
  // Two arms with bent elbows, and a belly between them.
  const points = [];
  for (const side of [-1, 1])
    for (let y = 1.6; y > 0.95; y -= 0.01)
      points.push(side * 0.22, y, y > 1.22 ? 0 : (1.22 - y) * 0.6);
  const hands = [points.length / 6 - 1, points.length / 3 - 1];
  const belly = points.length / 3;
  points.push(0.05, 1.1, 0.12);
  const zone = new T.BufferAttribute(new Float32Array((belly + 1) * 4), 4);
  const poses = [];
  poses[0] = new Float32Array(points);
  for (let k = 0; k < 8; k++) poses[POSE.walk + k] = new Float32Array(points);
  swingArms(poses, zone, false);

  const walk = poses.slice(POSE.walk, POSE.walk + 8);
  const reach = hands.map((i) => walk.map((p) => p[3 * i + 2]));
  for (const z of reach) {
    assert.ok(Math.min(...z) < -0.05, `back to ${Math.min(...z)}`);
    assert.ok(Math.max(...z) > 0.05, `ahead to ${Math.max(...z)}`);
  }
  // Half a cycle later the other arm is where this one was.
  for (let k = 0; k < 8; k++)
    assert.ok(Math.abs(reach[0][k] - reach[1][(k + 4) % 8]) < 1e-6);
  for (const p of walk) {
    for (const i of [0, hands[0] + 1])
      assert.ok(Math.abs(p[3 * i + 2]) < 0.001, "shoulders stay");
    assert.deepEqual(
      p.slice(3 * belly),
      poses[0].slice(3 * belly),
      "the belly stays",
    );
  }
});
