import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  boardingDistance,
  pickJack,
  doorSpot,
  local,
  createFugitive,
  stepFugitive,
  JACK_SPEED,
  RUN,
  GONE,
} from "../../src/gameplay/carjack.ts";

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
  // The police are no safer than anyone else, but a wreck is no use.
  const jeep = entry(0, 1, 0, { police: true }),
    onItsRoof = entry(0, 0.5, 0, { police: true });
  onItsRoof.root.userData.roll = { side: 1, angle: Math.PI, done: true };
  assert.equal(pickJack([near, jeep, onItsRoof], pos), jeep);
  // A closer parked car limits the reach.
  assert.equal(pickJack([near], pos, 1.5), null);
});

test("a bus can be boarded from its door, which is far from its middle", () => {
  const bus = vehicle(3, 5, Math.PI / 2);
  bus.userData.half = 3.87;
  // It faces -x. Its door is ahead of the front axle, and nobody boards from
  // well past either end.
  const door = { x: 3 - 4.3, z: 5 - 1.9 };
  assert.ok(boardingDistance(bus, door) < 3 ** 2);
  assert.ok(boardingDistance(bus, { x: 3 - 8, z: 5 }) > 2.5 ** 2);
  const stopped = { root: bus, v: 0, live: true };
  assert.equal(pickJack([stopped], door), stopped);
  // A car has no length to speak of.
  const car = vehicle(0, 0, 0.4);
  assert.ok(Math.abs(boardingDistance(car, { x: 3, z: 4 }) - 25) < 1e-9);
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
