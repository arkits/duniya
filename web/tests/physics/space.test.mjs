import test from "node:test";
import assert from "node:assert/strict";
import RAPIER, { VEHICLE, groups } from "../../src/physics/rapier.ts";
import { createSpace } from "../../src/physics/space.ts";
import { traceWalls } from "../../src/physics/terrain.ts";

const DT = 1 / 60;
// A 60 cm crate with no friction, so anything that slows it is a snag.
function crate(space, [x, y, z], [vx, vy, vz]) {
  const body = space.add(
    RAPIER.RigidBodyDesc.dynamic().setLinvel(vx, vy, vz),
    x,
    y,
    z,
  );
  space.world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.3, 0.2, 0.3)
      .setMass(10)
      .setFriction(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setCollisionGroups(groups(VEHICLE, 0xffff)),
    body,
  );
  space.loose.add({ body, reach: 0.5 });
  return body;
}
const at = { x: 0, y: 0, z: 0 };

test("walls are traced where the game says they are, thin poles included", () => {
  const clear = (x, z, r) =>
    !(x > 3 - r && x < 5 + r) && Math.hypot(x - 1, z - 1) > 0.07 + r;
  const lines = traceWalls(clear, 0, 0);
  const pole = lines.find((l) => Math.hypot(l[0][0] - 1, l[0][1] - 1) < 0.3);
  assert.ok(pole, "the pole");
  // A pole thinner than the lattice comes out as a slightly smaller diamond.
  for (const [x, z] of pole) assert.ok(Math.hypot(x - 1, z - 1) < 0.08);
  const wall = lines.find((l) => l.every(([x]) => Math.abs(x - 3) < 0.04));
  assert.ok(wall, "the near face");
});

test("things slide across patch borders, along the floor and along a wall", () => {
  for (const clear of [null, (x, z, r) => x < 1 - r || x > 5 + r])
    for (const way of [1, -1]) {
      const space = createSpace({ clear });
      // Pressed gently against the wall, if there is one.
      const body = crate(
        space,
        [0.65, 0.21, -3],
        [clear ? 0.5 : 0, 0, 15 * way],
      );
      for (let i = 0; i < 180; i++) space.step(DT);
      const { y, z } = body.linvel();
      assert.ok(z * way > 14.5, "snagged: " + z);
      assert.ok(Math.abs(y) < 0.3, "bumped up: " + y);
    }
});

test("the simulation follows the player across the map without a jolt", () => {
  const space = createSpace({ ground: (x) => (x > 5000 ? 3 : 0) });
  space.follow(7000, -2000);
  const body = crate(space, [7000, 3.2, -2000], [2, 0, 0]);
  for (let i = 0; i < 30; i++) space.step(DT);
  const { x: before } = space.at(body, at);
  space.follow(7900, -2000);
  assert.ok(Math.abs(space.at(body, at).x - before) < 0.01);
  for (let i = 0; i < 30; i++) space.step(DT);
  space.at(body, at);
  assert.ok(Math.abs(at.x - 7002) < 0.1, "at " + at.x);
  assert.ok(Math.abs(at.y - 3.2) < 0.02, "still on the ground: " + at.y);
});

test("ground nobody needs any more is given back", () => {
  const space = createSpace();
  const body = crate(space, [1, 0.2, 1], [0, 0, 0]);
  space.step(DT);
  assert.ok(space.terrain.size > 0);
  space.loose.clear();
  space.world.removeRigidBody(body);
  for (let i = 0; i < 60 * 8; i++) space.step(DT);
  assert.equal(space.terrain.size, 0);
  assert.equal(space.world.bodies.len(), 0);
});

test("things that break together rebuild the walls around them once", () => {
  let asked = 0,
    broken = false;
  const space = createSpace({
    ground: () => 0,
    clear: (x, z, r) => {
      asked++;
      return broken || Math.hypot(x - 3, z - 3) > 0.3 + r;
    },
  });
  const body = crate(space, [1, 0.3, 3], [0, 0, 0]);
  space.step(DT);
  const { x } = body.translation();
  broken = true;
  asked = 0;
  space.terrain.drop(3, 3, 0.5);
  space.step(DT);
  const once = asked;
  for (let k = 0; k < 5; k++) space.terrain.drop(3, 3, 0.5);
  asked = 0;
  space.step(DT);
  assert.ok(once > 0 && asked === once, `${asked} against ${once}`);
  // And what broke is out of the way from the very next step.
  body.setLinvel({ x: 8, y: 0, z: 0 }, true);
  for (let k = 0; k < 60; k++) space.step(DT);
  assert.ok(body.translation().x - x > 6);
  space.free();
});
