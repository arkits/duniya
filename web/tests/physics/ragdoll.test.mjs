import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { getUp } from "../../src/physics/get-up.ts";
import {
  ragdoll,
  standingJoints,
  segment,
  sweep,
} from "../../src/physics/ragdoll.ts";
import { createSim } from "../../src/crowd/crowd-ai.ts";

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

test("somebody shoved lands where they were pushed, off the spot they stood on", () => {
  const rest = standingJoints(1.76);
  for (const [dx, dz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-0.6, 0.8],
  ]) {
    const body = sweep(
      ragdoll(rest, dx, dz, 5, null, { start: rest, shove: 4 }),
    );
    const v = new Vector3(4 * dx, 0, 4 * dz),
      at = new Vector3();
    let upright = 0;
    for (let i = 0; i < 150; i++) {
      at.addScaledVector(body.step(1 / 60, v), 1 / 60);
      if (body.points.head.y > 1.2) upright = i / 60;
    }
    assert.ok(body.settled);
    const along = at.x * dx + at.z * dz;
    assert.ok(along > 0.8 && along < 4, "carried along: " + along);
    assert.ok(Math.abs(at.x * dz - at.z * dx) < 0.6, "and not aside");
    assert.ok(upright > 0.1 && upright < 0.6, "topples first: " + upright);
    for (const p of Object.values(body.points)) assert.ok(p.y < 0.5);
    // The joints stay around where they stand, not around where they stood.
    assert.ok(Math.hypot(body.points.hips.x, body.points.hips.z) < 0.4);
  }
});
test("a wall stops a shoved body", () => {
  const rest = standingJoints(1.76);
  const body = sweep(ragdoll(rest, 0, 1, 5, null, { start: rest, shove: 4 }));
  const v = new Vector3(0, 0, 4);
  let z = 0;
  for (let i = 0; i < 150; i++) {
    body.step(1 / 60, v);
    if (z + v.z / 60 > 0.4) v.z = 0;
    z += v.z / 60;
  }
  assert.ok(z <= 0.4);
  assert.ok(Math.abs(body.points.hips.z) < 0.5);
});
test("people get up from however they lie without playing the fall backwards", () => {
  const rest = standingJoints(1.76);
  for (const [dx, dz] of [
    [0, 1],
    [0, -1],
    [1, 0],
  ]) {
    const body = sweep(ragdoll(rest, dx, dz, 5, null, { shove: 4 }));
    const v = new Vector3(4 * dx, 0, 4 * dz);
    for (let i = 0; i < 150; i++) body.step(1 / 60, v);
    const lying = body.points,
      up = getUp(rest, lying);
    // It starts exactly as they lie and ends standing, facing ahead.
    const turned = (p) =>
      p.clone().applyAxisAngle(new Vector3(0, 1, 0), -up.yaw);
    const first = up.pose(0),
      last = up.pose(1);
    for (const name in rest) {
      assert.ok(first[name].distanceTo(turned(lying[name])) < 0.03, name);
      assert.ok(last[name].distanceTo(rest[name]) < 0.001, name);
    }
    let before = first,
      propped = 0;
    for (let i = 1; i <= 126; i++) {
      const p = up.pose(i / 126);
      for (const name in rest) {
        assert.ok(p[name].y > -0.02, `${name} under the road: ${p[name].y}`);
        const step = p[name].distanceTo(before[name]);
        assert.ok(step < 0.16, `${name} jumps ${step} at ${i}`);
      }
      for (const [a, b] of [
        ["LHip", "LKnee"],
        ["RKnee", "RAnkle"],
        ["LElbow", "LWrist"],
      ])
        assert.ok(
          Math.abs(p[a].distanceTo(p[b]) - rest[a].distanceTo(rest[b])) < 0.01,
          a + b,
        );
      // A hand on the ground with the chest already off it.
      if (Math.min(p.LWrist.y, p.RWrist.y) < 0.12 && p.neck.y > 0.4) propped++;
      before = p;
    }
    assert.ok(propped > 5, "never leans on a hand: " + propped);
  }
});
