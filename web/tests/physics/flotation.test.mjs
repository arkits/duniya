import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import {
  createFlotation,
  fill,
  lifted,
  stalled,
} from "../../src/physics/flotation.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import { makeRoadClear } from "../../src/vehicles/collisions.ts";
import { drive } from "../../src/vehicles/physics.ts";
import { wade } from "../../src/vehicles/wading.ts";

const DT = 1 / 60;
// A quay along z = 0: paving at 0, water 1 m below it, the bed at -5.
const bed = (x, z) => (z < 0 ? -5 : 0);
const sea = {
  level: (x, z) => (z < 0 ? -1 : null),
  height: (x, z) => (z < 0 ? -1 : null),
};

function launch({ floor = bed, water = sea, from = 8, data = {} } = {}) {
  const car = new Group();
  car.rotation.order = "YXZ";
  Object.assign(car.userData, { half: 1.19, wheelbase: 2.6, ...data });
  car.position.set(0, floor(0, from) + 0.015, from);
  const roadClear = makeRoadClear({ cars: [car], canMove: () => true });
  const settle = (c) => {
    const front = floor(c.position.x, c.position.z - 1.3),
      back = floor(c.position.x, c.position.z + 1.3);
    c.position.y = (front + back) / 2 + 0.015;
    c.rotation.x = Math.atan2(front - back, 2.6);
  };
  const splashes = [];
  const physics = createPhysics({
    cars: [car],
    roadClear,
    settle,
    ground: floor,
  });
  physics.immerse(
    createFlotation({ ...water, enter: (...a) => splashes.push(a) }),
  );
  const g = { car, physics, splashes, speed: 0, t: 0, log: [] };
  g.run = (seconds, keys = new Set(), active = car) => {
    for (let i = 0; i < seconds / DT; i++) {
      if (active && !car.userData.afloat && !car.userData.roll) {
        g.speed = drive(car, g.speed, DT, keys, roadClear);
        const ford = wade(car, g.speed, DT, water, floor);
        g.speed = ford.speed;
        car.userData.physics.speed = g.speed;
        if (ford.adrift) car.userData.afloat = { lift: 0, depth: 0 };
        else settle(car);
      }
      g.speed = physics.step(DT, { active, speed: g.speed });
      g.t += DT;
      if (process.env.LOG && i % 30 === 0)
        console.log(
          g.t.toFixed(1),
          car.position
            .toArray()
            .map((v) => +v.toFixed(2))
            .join(" "),
          "pitch",
          car.rotation.x.toFixed(2),
          JSON.stringify({
            a: car.userData.afloat,
            f: car.userData.flood,
            r: car.userData.roll,
          }),
          g.speed.toFixed(2),
        );
      assert.ok(Number.isFinite(car.position.y));
    }
  };
  return g;
}
const gas = new Set(["KeyW"]);

test("a car driven off a quay floats, fills and settles on the bed", () => {
  const g = launch({ from: 14 });
  g.speed = 12;
  g.run(1.6, gas);
  assert.ok(g.car.position.z < -2, "over the edge, not stopped at it");
  assert.ok(g.splashes.length >= 1);
  g.run(2);
  assert.ok(g.car.userData.afloat, "adrift");
  assert.ok(
    Math.abs(g.car.position.y + 1.6) < 0.5,
    `rides at ${g.car.position.y}`,
  );
  g.run(30);
  assert.ok(g.car.position.y < -4, `${g.car.position.y}`);
  assert.equal(g.car.userData.flood, 1);
  assert.ok(stalled(g.car.userData));
});

test("it goes on sinking after the driver gets out", () => {
  const g = launch({ from: 14 });
  g.speed = 12;
  g.run(3);
  assert.ok(g.car.userData.afloat);
  g.run(30, gas, null);
  assert.ok(g.car.position.y < -4.5, `${g.car.position.y}`);
  assert.equal(g.car.userData.afloat, undefined, "at rest");
});

// A beach: the sand slopes one in ten into the water.
const sand = (x, z) => z * 0.1;
const surf = {
  level: (x, z) => (z < 0 ? 0 : null),
  height: (x, z) => (z < 0 ? 0 : null),
};
test("the shallows slow a car, which can back out again", () => {
  const g = launch({ floor: sand, water: surf, from: 12 });
  g.speed = 8;
  g.run(1.9);
  const depth = -g.car.position.y;
  assert.ok(depth > 0.02 && depth < 0.5, `${depth}`);
  assert.ok(!g.car.userData.afloat);
  assert.ok(!stalled(g.car.userData));
  g.run(8, new Set(["KeyS"]));
  assert.ok(g.car.position.z > 0, `out at ${g.car.position.z}`);
});

test("foot down it drives on until it floats and the engine drowns", () => {
  const g = launch({ floor: sand, water: surf, from: 12 });
  g.run(60, gas);
  assert.ok(g.car.position.z < -8);
  assert.ok(stalled(g.car.userData));
  assert.equal(g.car.userData.flood, 1);
});

test("a wave is nothing, a dry cabin carries the car, a full one does not", () => {
  assert.ok(lifted(0.3, {}) < 0.85);
  assert.ok(lifted(1, {}) > 1);
  assert.ok(lifted(3, { flood: 1 }) < 0.2);
  const u = {};
  fill(u, 0.2, 5);
  assert.ok(!u.flood);
  for (let i = 0; i < 600; i++) fill(u, 0.6, 1 / 60);
  const closed = u.flood;
  const auto = { auto: true };
  for (let i = 0; i < 600; i++) fill(auto, 0.6, 1 / 60);
  assert.ok(closed > 0.2 && closed < 0.6 && auto.flood === 1, `${closed}`);
});

test("water puts out an engine fire", () => {
  const g = launch({ from: 14 });
  g.car.userData.fire = { t: 1, heat: 0, char: 0, fuse: 99, blown: false };
  g.speed = 12;
  g.run(8);
  assert.equal(g.car.userData.fire, undefined);
});
