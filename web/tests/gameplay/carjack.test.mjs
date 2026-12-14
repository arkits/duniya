import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  pickJack,
  doorSpot,
  local,
  createFugitive,
  stepFugitive,
  JACK_SPEED,
  RUN,
  GONE,
} from "../../src/gameplay/carjack.js";
import { createTraffic } from "../../src/vehicles/traffic.js";
import { createBridgeTraffic } from "../../src/vehicles/bridge-traffic.js";
import { LANES, deckHeight } from "../../src/districts/sealink.js";

function vehicle(x, z, angle, small = false) {
  const root = new T.Group();
  root.userData.half = small ? 0.65 : 1.19;
  root.position.set(x, 0.015, z);
  root.rotation.y = angle;
  return root;
}
const entry = (x, z, v = 0, extra = {}) => ({
  root: vehicle(x, z, 0),
  v,
  live: true,
  ...extra,
});

test("only nearby, slow, live traffic can be taken", () => {
  const near = entry(2, 0),
    nearer = entry(0, 1.5),
    fast = entry(0, 1, JACK_SPEED + 1),
    knocked = entry(1, 0, 0, { knocked: true }),
    dead = entry(0, 0.5, 0, { live: false }),
    hidden = entry(0.5, 0);
  hidden.root.visible = false;
  const pos = { x: 0, z: 0 };
  assert.equal(
    pickJack([near, nearer, fast, knocked, dead, hidden], pos),
    nearer,
  );
  assert.equal(pickJack([entry(10, 0)], pos), null);
  // A closer parked car limits the reach.
  assert.equal(pickJack([near], pos, 1.5), null);
});

test("the driver gets out on the right-hand side, or wherever is free", () => {
  const car = vehicle(10, 20, 0);
  // Yaw 0 faces -z, so the right-hand (driver's) side is +x.
  assert.deepEqual(doorSpot(car), { x: 11.6, z: 20 });
  car.rotation.y = Math.PI / 2; // facing -x: right-hand side is -z
  const door = doorSpot(car);
  assert.ok(Math.abs(door.x - 10) < 1e-9 && Math.abs(door.z - 18.4) < 1e-9);
  const far = doorSpot(car, (x, z) => z > 20);
  assert.ok(
    Math.abs(far.z - 21.6) < 1e-9,
    "far door when the near one is blocked",
  );
  assert.equal(
    doorSpot(car, () => false),
    null,
  );
  const p = local(car, 0, 2);
  assert.ok(Math.abs(p.x - 12) < 1e-9 && Math.abs(p.z - 20) < 1e-9);
});

test("a pulled-out driver stumbles, runs away from the car, then gives up", () => {
  const car = { x: 0, z: 0 };
  const f = createFugitive(1.6, 0, car, 3);
  stepFugitive(f, 0.2, () => true, car);
  assert.equal(f.gait, 0, "stumbles first");
  let top = 0;
  for (let t = 0; t < 4; t += 1 / 30) {
    stepFugitive(f, 1 / 30, () => true, car);
    top = Math.max(top, f.speed);
  }
  assert.ok(Math.hypot(f.x, f.z) > 10, `ran ${Math.hypot(f.x, f.z)} m`);
  assert.ok(top <= RUN + 1e-9 && top > RUN - 0.1);
  for (let t = 0; t < GONE; t += 1 / 30)
    stepFugitive(f, 1 / 30, () => true, car);
  assert.ok(f.done);
});

test("a fugitive slides along a wall instead of stopping", () => {
  const car = { x: 0, z: 0 };
  const f = createFugitive(1.6, 0, car, 0);
  f.heading = Math.PI / 2; // straight at the wall
  const clear = (x) => x < 4;
  for (let t = 0; t < 3; t += 1 / 30) stepFugitive(f, 1 / 30, clear, null);
  assert.ok(f.x < 4);
  assert.ok(Math.abs(f.z) > 3, `moved along the wall: z ${f.z}`);
});

test("city traffic hands over a car and keeps its pool full", () => {
  const made = [];
  const sim = createTraffic(
    (...a) => {
      const r = vehicle(...a);
      made.push(r);
      return r;
    },
    {
      count: 8,
      keepOut: [],
      firstSpawn: [5, 120],
      spawn: [60, 150],
      cull: 400,
    },
  );
  const pos = new T.Vector3(72, 0, 0);
  for (let i = 0; i < 20; i++) sim.update(1 / 30, pos, []);
  const car = sim.traffic.find((c) => c.live),
    old = car.root,
    at = old.position.clone();
  const stolen = sim.takeover(car);
  assert.equal(stolen, old);
  assert.ok(stolen.position.equals(at), "stolen car stays where it was");
  assert.notEqual(car.root, old);
  assert.equal(made.length, 9);
  assert.equal(car.live, false);
  for (const set of sim.occupants.values()) assert.ok(!set.has(car));
  for (let i = 0; i < 300; i++) sim.update(1 / 30, pos, [stolen]);
  assert.ok(car.live, "the fresh body respawns");
  assert.ok(
    stolen.position.equals(at),
    "traffic no longer moves the stolen car",
  );
});

test("sea link traffic hands over a car and respawns one at the Bandra end", () => {
  const link = {
    lanes: LANES,
    height: (x, z) =>
      x <= -8 && x >= -850 && Math.abs(z) <= 11 ? deckHeight(x) : -Infinity,
  };
  const make = (x, z, yaw, small) => ({
    position: new T.Vector3(x, 0, z),
    rotation: { x: 0, y: yaw, order: "XYZ" },
    userData: { half: small ? 0.65 : 1.19 },
  });
  const sim = createBridgeTraffic(link, make);
  const car = sim.traffic.find((c) => c.lane.dir < 0),
    old = car.root,
    x = old.position.x;
  assert.equal(sim.takeover(car), old);
  assert.equal(old.position.x, x);
  assert.ok(car.lane.dir > 0);
  assert.equal(car.root.position.x, car.lane.x0 + 6);
  sim.update(1 / 30, { x: 200, y: 0, z: 200 });
  assert.equal(old.position.x, x);
});
