// Traffic in the Fort, which drives like everywhere else, and how a vehicle
// leaves and rejoins it. open-world.test.mjs and roads.test.mjs have the rest.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { distanceOut, isOpen } from "../../src/world/open/geo.ts";
import { createSignals } from "../../src/world/open/signals.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import {
  createStreetTraffic,
  trafficCount,
} from "../../src/vehicles/street-traffic.ts";

const DT = 1 / 30,
  NORTH = { x: 0, z: -1 };
const streets = createStreets(
  JSON.parse(
    readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
  ),
);
const make = (_x, _z, _yaw, small) => {
  const root = new T.Group();
  root.userData.half = small ? 0.65 : 1.19;
  return root;
};
function city(count, options) {
  const signals = createSignals(streets),
    sim = createStreetTraffic(
      {
        streets,
        signals,
        covers: isOpen,
        streamer: { tileAt: () => ({ ready: true }) },
        height: (x, z) => streets.surfaceAt(x, z)?.y ?? 0,
      },
      make,
      { count, ...options },
    ),
    pos = new T.Vector3(64, 0, 31);
  const step = (cars = [], people = []) => {
    signals.tick(DT);
    sim.update(DT, pos, cars, NORTH, [], people);
  };
  return { ...sim, signals, pos, step };
}
const live = (sim) => sim.traffic.filter((c) => c.live);
/** One in the Fort, driving along a block. */
function cruising(sim) {
  for (let k = 0; k < 30 * 120; k++) {
    sim.step();
    const car = live(sim).find(
      (c) =>
        c.street.fort && c.v > 4 && Math.abs(c.s - c.street.length / 2) < 8,
    );
    if (car) return car;
  }
  assert.fail("nobody drives through the Fort");
}

test("Fort's traffic keeps left, stops at red and never gets stuck", () => {
  const sim = city(trafficCount("high")),
    since = new Map(),
    before = new Map(),
    inside = new Set(),
    through = new Set();
  let samples = 0,
    touching = 0,
    waited = 0;
  for (let k = 0; k < 30 * 240; k++) {
    sim.step();
    for (const c of live(sim)) {
      const still = c.v < 0.2 ? (since.get(c) ?? 0) + 1 : 0,
        last = before.get(c),
        light = sim.signals.ahead(c.street, c.dir),
        room = light && (light.stop - c.s) * c.dir;
      since.set(c, still);
      assert.ok(still < 30 * 60, `${c.root.position.toArray()} for a minute`);
      if (c.street.fort && light) {
        const red = sim.signals.aspect(light) === 0;
        if (last?.light === light && last.room > 0 && room <= 0)
          assert.ok(last.red < 45, "ran a red light");
        if (red && c.v < 0.1 && room > 0 && room < 6) waited++;
        before.set(c, { light, room, red: red ? (last?.red ?? 0) + 1 : 0 });
      } else before.delete(c);
      if (c.street.fort) inside.add(c);
      else if (
        inside.delete(c) &&
        distanceOut(c.root.position.x, c.root.position.z) < 5
      )
        through.add(c);
    }
    if (k % 30 || k < 600) continue;
    const here = live(sim).filter((c) => c.street.fort);
    for (const [i, c] of here.entries()) {
      samples++;
      const p = c.root.position,
        on = streets.along(c.street, c.s),
        across = ((p.z - on.z) * on.dx - (p.x - on.x) * on.dz) * c.dir;
      if (c.s > 25 && c.s < c.street.length - 25)
        assert.ok(across < -1.2 && across > -3, `${across} m across`);
      for (const d of here.slice(i + 1))
        if (p.distanceTo(d.root.position) < 1.7) touching++;
    }
  }
  assert.ok(samples > 4000, `${samples} samples`);
  assert.ok(touching / samples < 0.01, `${touching} of ${samples} overlap`);
  assert.ok(waited > 1000, `${waited} frames at a red light`);
  assert.ok(through.size > 5, `${through.size} drove out of the Fort`);
});

test("more or less traffic is a matter of who comes next", () => {
  const sim = city(20);
  for (let k = 0; k < 300; k++) sim.step();
  assert.equal(live(sim).length, 20);
  const added = sim.resize(45);
  assert.equal(added.length, 25);
  assert.equal(sim.traffic.length, 45);
  for (let k = 0; k < 300; k++) sim.step();
  assert.ok(live(sim).length > 42, `${live(sim).length} of 45`);
  assert.deepEqual(sim.resize(20), []);
  sim.step();
  // Those in view or close by stay until they are not.
  const left = sim.traffic.slice(20).filter((c) => c.live);
  for (const { root } of left) {
    const d = root.position.clone().sub(sim.pos);
    assert.ok(d.length() < 68 || -d.z >= d.length() * 0.5);
  }
  assert.ok(left.length < 25);
  for (let k = 0; k < 30 * 120; k++) sim.step();
  assert.ok(live(sim).length < 28, `${live(sim).length} of 20`);
  assert.ok(sim.traffic.slice(0, 20).every((c) => c.live));
});

test("a stolen car stays where it was and another one takes its place", () => {
  const sim = city(8),
    car = cruising(sim),
    old = car.root,
    at = old.position.clone();
  assert.equal(sim.takeover(car), old);
  assert.notEqual(car.root, old);
  assert.equal(car.live, false);
  for (let k = 0; k < 300; k++) sim.step([old]);
  assert.ok(car.live);
  assert.ok(old.position.equals(at));
});

test("a car knocked out of its lane drives back into it", () => {
  const sim = city(8),
    car = cruising(sim),
    { root } = car,
    yaw = root.rotation.y;
  car.knocked = true;
  root.position.x += 1.6 * Math.cos(yaw);
  root.position.z -= 1.6 * Math.sin(yaw);
  root.rotation.y += 0.35;
  const held = root.position.clone();
  for (let k = 0; k < 30; k++) sim.step();
  assert.ok(root.position.equals(held), "the solver has it");
  car.knocked = false;
  car.rejoin = true;
  sim.step();
  assert.equal(car.wreck, false);
  assert.ok(root.position.distanceTo(held) < 0.3, "no snap back to the lane");
  for (let k = 0; k < 120; k++) sim.step();
  assert.ok(root.position.distanceTo(held) > 5);
});

test("a car thrown off the road is a wreck", () => {
  const sim = city(8),
    car = cruising(sim),
    p = streets.along(car.street, car.s);
  car.root.position.set(p.x - p.dz * 9, 0, p.z + p.dx * 9);
  car.rejoin = true;
  sim.step();
  assert.equal(car.wreck, true);
  const at = car.root.position.clone();
  for (let k = 0; k < 60; k++) sim.step();
  assert.ok(car.root.position.equals(at));
});

test("traffic waits for someone in the road, not on the pavement", () => {
  const sim = city(1),
    car = cruising(sim),
    ahead = (m, side = 0) => {
      const yaw = car.root.rotation.y,
        { x, z } = car.root.position;
      return {
        x: x - Math.sin(yaw) * m + Math.cos(yaw) * side,
        z: z - Math.cos(yaw) * m - Math.sin(yaw) * side,
      };
    };
  const person = ahead(14);
  for (let k = 0; k < 120; k++) sim.step([], [person]);
  assert.ok(car.v < 0.3, `${car.v} m/s`);
  assert.ok(
    Math.hypot(car.root.position.x - person.x, car.root.position.z - person.z) >
      2.5,
  );
  const aside = ahead(14, -7);
  for (let k = 0; k < 60; k++) sim.step([], [aside]);
  assert.ok(car.v > 1, "still waiting");
});

test("there is no traffic for whoever is out at sea", () => {
  const sim = city(10);
  sim.pos.set(-1900, 0, 1900);
  for (let k = 0; k < 10; k++) sim.step();
  assert.equal(live(sim).length, 0);
  assert.ok(distanceOut(sim.pos.x, sim.pos.z) > 1000);
});
