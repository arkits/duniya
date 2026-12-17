// How traffic.ts takes cars back from the contact solver
// (physics/solver.ts), and yields to people standing in the road.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createTraffic } from "../../src/vehicles/traffic.ts";

const DT = 1 / 60;
function vehicle(x, z, angle, small = false) {
  const root = new T.Group();
  root.userData.half = small ? 0.65 : 1.19;
  root.position.set(x, 0.015, z);
  root.rotation.y = angle;
  return root;
}
const city = (count = 1) => {
  const sim = createTraffic(vehicle, {
    count,
    seed: 5,
    nearSpawn: [10, 40],
    nearCount: count,
  });
  const pos = new T.Vector3(70, 0, 0);
  sim.update(DT, pos, [], null);
  const car = sim.traffic.find((t) => t.live);
  assert.ok(car, "a car spawned");
  return { sim, pos, car };
};

test("a knocked city car is left to the solver, then eases back into lane", () => {
  const { sim, pos, car } = city();
  for (let i = 0; i < 30; i++) sim.update(DT, pos, [], null);
  // The solver throws it 1.6 m sideways and twists it.
  car.knocked = true;
  const p = car.root.position.clone(),
    yaw = car.root.rotation.y;
  const side = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  car.root.position.addScaledVector(side, 1.6);
  car.root.rotation.y += 0.35;
  const held = car.root.position.clone();
  for (let i = 0; i < 30; i++) sim.update(DT, pos, [], null);
  assert.ok(car.root.position.equals(held), "AI moved a knocked car");
  assert.equal(car.v, 0);
  // At rest: hand it back.
  car.knocked = false;
  car.rejoin = true;
  sim.update(DT, pos, [], null);
  assert.equal(car.wreck, false);
  assert.ok(car.root.position.distanceTo(held) < 0.3, "no snap back to lane");
  assert.ok(Math.abs(car.offset) > 1.2);
  // Driving on, the offsets decay to nothing.
  for (let i = 0; i < 60 * 15; i++) sim.update(DT, pos, [], null);
  assert.equal(car.offset, 0);
  assert.equal(car.yawOff, 0);
  assert.ok(car.v > 2 || car.stuck > 0, "drives on");
  assert.ok(p.distanceTo(car.root.position) > 5);
});

test("a car knocked far off its road becomes a wreck and is recycled out of sight", () => {
  const { sim, pos, car } = city();
  car.knocked = true;
  car.root.position.x += 6;
  car.root.rotation.y += 2;
  sim.update(DT, pos, [], null);
  car.knocked = false;
  car.rejoin = true;
  sim.update(DT, pos, [], null);
  assert.equal(car.wreck, true);
  const at = car.root.position.clone();
  for (let i = 0; i < 60; i++) sim.update(DT, at, [], null);
  assert.ok(
    car.root.position.equals(at),
    "wreck stays while the player is near",
  );
  // Player walks far away: the wreck is recycled as a fresh car.
  const away = at.clone().add(new T.Vector3(0, 0, 120));
  sim.update(DT, away, [], null);
  assert.equal(car.wreck, false);
  assert.ok(!car.root.position.equals(at));
});

test("a car knocked back beyond the start of its path does not jump to it", () => {
  const { sim, pos, car } = city();
  // Just onto a new piece of its route when it is hit head-on.
  for (let i = 0; i < 60 * 60 && !(car.s < 1 && car.v > 2); i++)
    sim.update(DT, pos, [], null);
  assert.ok(car.s < 1 && car.v > 2);
  car.knocked = true;
  const yaw = car.root.rotation.y;
  car.root.position.x += Math.sin(yaw) * 6;
  car.root.position.z += Math.cos(yaw) * 6;
  sim.update(DT, pos, [], null);
  const held = car.root.position.clone();
  car.knocked = false;
  car.rejoin = true;
  sim.update(DT, held, [], null);
  assert.ok(car.root.position.distanceTo(held) < 1);
});

test("traffic waits for a person standing in its lane", () => {
  const { sim, pos, car } = city();
  for (let i = 0; i < 20; i++) sim.update(DT, pos, [], null);
  // Put someone 9 m ahead on the car's path.
  const yaw = car.root.rotation.y;
  const ahead = car.root.position
    .clone()
    .add(new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(9));
  const people = [{ x: ahead.x, z: ahead.z, r: 0.3 }];
  for (let i = 0; i < 60 * 4; i++) sim.update(DT, pos, [], null, people);
  const d = car.root.position.distanceTo(ahead);
  assert.ok(d > 1.19 + 0.95 + 0.3, `drove into the person (${d.toFixed(2)} m)`);
  assert.ok(car.v < 0.3, "stopped");
  // Someone on the pavement does not stop traffic.
  const kerb = [{ x: 36, z: 42, r: 0.3 }];
  for (let i = 0; i < 60 * 3; i++) sim.update(DT, pos, [], null, kerb);
  assert.ok(car.v > 1, "still waiting for a person on the pavement");
});
