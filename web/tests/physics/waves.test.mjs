import test from "node:test";
import assert from "node:assert/strict";
import RAPIER, { VEHICLE, groups } from "../../src/physics/rapier.ts";
import { createWaves } from "../../src/physics/waves.ts";
import { createBuoyancy, FLOAT } from "../../src/physics/buoyancy.ts";
import { createSpace } from "../../src/physics/space.ts";
import { shoal, swell, swellScale } from "../../src/physics/swell.ts";
import { splashRadius, splashSpeed } from "../../src/render/splash.ts";

const DT = 1 / 60;
function pond(depthAt = () => 3) {
  const waves = createWaves({ cells: 96, size: 0.2 });
  waves.centre(0, 0);
  waves.shape(depthAt);
  return waves;
}
const run = (waves, seconds) => {
  for (let i = 0; i < seconds / DT; i++) waves.step(DT);
};

test("a ring runs out from a blow, alike on all sides, and dies away", () => {
  const waves = pond();
  waves.press(0, 0, 0.5, -0.3);
  assert.ok(waves.height(0, 0) < -0.2);
  assert.ok(Math.abs(waves.height(2.5, 0)) < 1e-3);
  let crest = 0;
  for (let i = 0; i < 120; i++) {
    waves.step(DT);
    crest = Math.max(crest, Math.abs(waves.height(2.5, 0)));
    assert.ok(Math.abs(waves.height(2.5, 0) - waves.height(0, 2.5)) < 1e-5);
  }
  assert.ok(crest > 0.004, `${crest}`);
  run(waves, 60);
  assert.equal(waves.live, false, "still water costs nothing");
});

test("ripples stop at a quay", () => {
  const waves = pond((i) => (i < 60 ? 3 : 0));
  waves.press(0, 0, 0.5, 0.3);
  run(waves, 2.5);
  assert.equal(waves.height(6, 0), 0);
  assert.ok(Number.isFinite(waves.volume()));
});

test("ripples stay where they are in the world when the square moves", () => {
  const waves = pond();
  waves.press(1, 0.6, 0.5, 0.3);
  run(waves, 0.2);
  const before = waves.height(1.2, 0.4);
  assert.ok(waves.centre(2, -1));
  assert.ok(Math.abs(waves.height(1.2, 0.4) - before) < 1e-6);
});

test("the swell keeps to the open sea and dies on the shore", () => {
  assert.ok(swellScale(-1.55) > 4 * swellScale(13.7));
  assert.equal(shoal(0), 0);
  assert.equal(shoal(4), 1);
  let high = 0;
  for (let t = 0; t < 60; t += 0.1)
    high = Math.max(high, Math.abs(swell(3, 8, t)));
  assert.ok(high > 0.06 && high < 0.12, `${high}`);
});

test("a bigger splash takes far more energy", () => {
  const crate = splashRadius(0.5 * 20 * 5 ** 2),
    person = splashRadius(0.5 * 74 * 7 ** 2);
  assert.ok(crate < person && person < 0.8);
  assert.ok(splashSpeed(person) > splashSpeed(crate));
});

test("wood floats, steel sinks, and both splash once", () => {
  const space = createSpace({ ground: () => -5 });
  const entered = [];
  const buoyancy = createBuoyancy(space, {
    height: () => 0,
    slope: (_x, _z, out) => Object.assign(out, { x: 0, z: 0 }),
    enter: (x, _z, _mass, speed) => entered.push([x, speed]),
    stir() {},
  });
  space.soak = buoyancy.hold;
  const drop = (x, float) => {
    const body = space.add(RAPIER.RigidBodyDesc.dynamic(), x, 2, 0);
    space.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.3, 0.2, 0.3)
        .setMass(20)
        .setCollisionGroups(groups(VEHICLE, 0xffff)),
      body,
    );
    space.loose.add({ body, reach: 0.5, float });
    return body;
  };
  const wood = drop(0, FLOAT.wood),
    steel = drop(4, FLOAT.metal);
  for (let i = 0; i < 8 / DT; i++) {
    space.step(DT);
    buoyancy.update(0, 0);
  }
  const at = { x: 0, y: 0, z: 0 };
  assert.ok(Math.abs(space.at(wood, at).y) < 0.25, `${at.y}`);
  assert.ok(space.at(steel, at).y < -4, `${at.y}`);
  assert.deepEqual(entered.map(([x]) => Math.round(x)).sort(), [0, 4]);
  for (const [, speed] of entered) assert.ok(speed > 4 && speed < 7);
});
