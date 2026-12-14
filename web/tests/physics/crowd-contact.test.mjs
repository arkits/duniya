import test from "node:test";
import assert from "node:assert/strict";
import { Object3D } from "three";
import { createSim, POSE } from "../../src/crowd/crowd-ai.js";
import { createPhysics } from "../../src/physics/solver.js";

for (const role of ["vendor", "seller", "picnic", "blocked walker"]) {
  test("walking into a " + role + " cannot push them through scenery", () => {
    const crowd = createSim({ rnd: () => 0.52 });
    const root = new Object3D();
    root.position.set(0, 0, -1.1);
    const a = crowd.add({
      x: 0,
      z: 0,
      role,
      pose: role === "picnic" ? POSE.sit : POSE.talk,
    });
    const physics = createPhysics({
      crowd: () => crowd,
      pedClear: (x, z) => role !== "blocked walker" || z <= 0,
    });
    for (let i = 0; i < 75; i++) {
      root.position.z += 1.85 / 60;
      physics.step(1 / 60, { foot: { root } });
    }
    assert.equal(a.z, 0);
    assert.ok(root.position.z <= -0.59);
  });
}

test("a swept vehicle impact reaches the live crowd and the agent gets back up", () => {
  const sim = createSim({ rnd: () => 0.4 });
  const car = new Object3D();
  const a = sim.add({ x: 0, z: -2.8 });
  const physics = createPhysics({ cars: [car], crowd: () => sim });
  physics.step(1 / 60, { active: car, speed: 14 });
  car.position.z = -0.7;
  const speed = physics.step(0.05, { active: car, speed: 14 });
  assert.ok(speed < 14 && speed > 11);
  assert.equal(a.mode, "fallen");
  const atImpact = a.z;
  for (let i = 0; i < 120; i++) sim.update(1 / 60, { x: 25, z: 25 });
  assert.ok(a.z < atImpact - 1);
  for (let i = 0; i < 900; i++) sim.update(1 / 60, { x: 25, z: 25 });
  assert.equal(a.mode, "idle");
  assert.equal(a.pose, POSE.talk);
});

test("a car cannot drive through a pedestrian pinned against a wall", () => {
  const car = new Object3D();
  const agent = { x: 0, z: -4, y: 0 };
  const physics = createPhysics({
    cars: [car],
    crowd: () => ({ agents: [agent] }),
    pedClear: (_, z) => z >= -4,
  });
  physics.step(1 / 60, { active: car, speed: 20 });
  car.position.z = -2.05;
  const speed = physics.step(0.05, { active: car, speed: 20 });
  assert.equal(Math.abs(speed), 0);
  assert.ok(car.position.z >= -4 + 1.19 + 0.935 + 0.3);
  assert.equal(agent.z, -4);
});
