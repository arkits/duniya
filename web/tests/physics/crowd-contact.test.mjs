import test from "node:test";
import assert from "node:assert/strict";
import { Object3D } from "three";
import { createSim, POSE } from "../../src/crowd/crowd-ai.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import {
  bandra,
  bridgeCircuit,
  crossings,
  deckClear,
  followBridge,
  onBridge,
} from "../../src/world/open/footbridges.ts";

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

test("the commuters on a footbridge are solid, whatever the ground below is like", () => {
  const span = crossings.find((c) => c.site === bandra),
    lap = bridgeCircuit(span),
    Y = 6.28;
  const sim = createSim({ rnd: () => 0.52 });
  const site = {
    live: true,
    deck: () => true,
    height: () => Y,
    clear: (x, z, r) => deckClear(span, x, z, r),
  };
  const people = Array.from({ length: span.count }, (_, i) => {
    const route = { s: (lap * i) / span.count };
    const a = sim.add({
      ...onBridge(span, route.s),
      site,
      mode: "wander",
      pose: POSE.walk,
      speed: 1.2,
      home: {},
    });
    a.guide = () => followBridge(span, route, a);
    return a;
  });
  const root = new Object3D(),
    // Against the stream, from one end of a lane to the other.
    from = onBridge(span, lap / 2 - 3),
    to = onBridge(span, 1);
  const length = Math.hypot(to.x - from.x, to.z - from.z),
    dx = (to.x - from.x) / length,
    dz = (to.z - from.z) / length;
  root.position.set(from.x, Y, from.z);
  const physics = createPhysics({
    crowd: () => sim,
    pedClear: () => false, // the tracks, or a wall
    footClear: ({ x, z }) => deckClear(span, x, z, 0.3),
  });
  let met = 0,
    closest = Infinity;
  const walk = (seconds, speed) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      const x = root.position.x + (dx * speed) / 60,
        z = root.position.z + (dz * speed) / 60;
      if (deckClear(span, x, z, 0.3)) root.position.set(x, Y, z);
      physics.step(1 / 60, { foot: { root } });
      sim.update(1 / 60, root.position);
      for (const a of people) {
        assert.ok(deckClear(span, a.x, a.z, 0.1));
        const d = Math.hypot(a.x - root.position.x, a.z - root.position.z);
        closest = Math.min(closest, d);
        if (d < 0.9) met++;
      }
    }
  };
  walk(20, 1.85);
  assert.ok(met > 0);
  assert.ok(closest > 0.5, String(closest));
  // Traffic passing underneath does not stop for them.
  assert.equal(physics.people.length, 1);
  const gone =
    (root.position.x - from.x) * dx + (root.position.z - from.z) * dz;
  assert.ok(gone > length - 2, `${gone} of ${length}`);
});
