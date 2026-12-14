import test from "node:test";
import assert from "node:assert/strict";
import { ragdoll, standingJoints, segment } from "../../src/physics/ragdoll.js";
import { createSim } from "../../src/crowd/crowd-ai.js";

test("falls conserve limb lengths, settle on the ground and blend to rest", () => {
  for (const dt of [1 / 30, 1 / 60, 0.05]) {
    const rest = standingJoints(1.76),
      doll = ragdoll(rest, 0, -1, 7);
    for (let i = 0; i < 2 / dt; i++) doll.step(dt);
    const p = doll.points;
    for (const j of Object.values(p)) assert.ok(j.y > 0.04 && j.y < 0.35);
    assert.ok(p.head.z < p.hips.z - 0.5);
    assert.ok(p.LWrist.x > p.LShoulder.x + 0.08);
    for (const [a, b] of [
      ["hips", "neck"],
      ["LKnee", "LAnkle"],
      ["RElbow", "RWrist"],
    ]) {
      assert.ok(
        Math.abs(p[a].distanceTo(p[b]) - rest[a].distanceTo(rest[b])) < 0.012,
      );
      assert.ok(
        rest[a]
          .clone()
          .applyMatrix4(segment(doll, a, b))
          .distanceTo(p[a]) < 0.001,
      );
      assert.ok(
        rest[b]
          .clone()
          .applyMatrix4(segment(doll, a, b, 0))
          .distanceTo(rest[b]) < 0.001,
      );
    }
  }
});
test("sprinting through a group doesn't trigger a vehicle dodge", () => {
  const sim = createSim({ rnd: () => 0.52 });
  const onPath = sim.add({ x: 0.1, z: 0 }),
    nearby = sim.add({ x: 1, z: 0 });
  for (let i = 0; i < 120; i++) {
    sim.update(1 / 60, { x: 0, z: -5 + (5.5 * i) / 60 }, false);
    assert.notEqual(onPath.mode, "dodge");
    assert.ok(Math.hypot(onPath.vx, onPath.vz) < 1.3);
    assert.equal(nearby.mode, "idle");
  }
  assert.equal(nearby.x, 1);
});
test("a gentle brush cannot invalidate a walker's active destination", () => {
  const sim = createSim(),
    a = sim.add({ x: 0, z: 0 });
  sim.goto(a, 0, 4);
  sim.impact(a, 1, 0, 0.2);
  sim.update(1 / 60, { x: 20, z: 20 });
  assert.equal(a.mode, "goto");
  assert.equal(a.goal.z, 4);
});
