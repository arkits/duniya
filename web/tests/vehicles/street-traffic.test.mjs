// Traffic in the Fort, which drives like everywhere else, and how a vehicle
// leaves and rejoins it. open-world.test.mjs and roads.test.mjs have the rest.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { distanceOut, isOpen } from "../../src/world/open/geo.ts";
import { createSignals } from "../../src/world/open/signals.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import { box, overlap } from "./overlap.mjs";
import {
  chooseExit,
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
let made = 0;
const make = (_x, _z, _yaw, small) => {
  const root = new T.Group();
  root.userData.half = small ? 0.65 : 1.19;
  // Two in three of the small ones have two wheels.
  if (small && made++ % 3) root.userData.bike = true;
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
        height: (x, z, feet) => streets.surfaceAt(x, z, feet)?.y ?? 0,
      },
      options?.make ?? make,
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
    over = 0,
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
        assert.ok(across < 1.6 && across > -5, `${across} m across`);
      if (across > 0) over++;
      for (const d of here.slice(i + 1))
        if (overlap(box(c.root), box(d.root)) > 0.01) touching++;
    }
  }
  assert.ok(samples > 4000, `${samples} samples`);
  assert.equal(touching, 0, `${touching} of ${samples} overlap`);
  assert.ok(over / samples < 0.08, `${over} of ${samples} on the wrong side`);
  assert.ok(waited > 1000, `${waited} frames at a red light`);
  assert.ok(through.size > 5, `${through.size} drove out of the Fort`);
});

/** Cars, lorries, autos and motorcycles, in their real sizes. */
function fleet() {
  const sizes = [
    [1.119, 0.878], // Swift
    [2.404, 1.123], // Konkan lorry
    [1.19], // taxi
    [1.868, 0.962], // ambulance
    [0.852, 0.749], // Nano
  ];
  let big = 0,
    small = 0;
  return (_x, _z, _yaw, little) => {
    const root = new T.Group();
    if (little)
      root.userData =
        small++ % 3
          ? { half: 0.668, halfWidth: 0.39, bike: true }
          : { half: 0.65 };
    else {
      const [half, halfWidth] = sizes[big++ % sizes.length];
      root.userData = halfWidth ? { half, halfWidth, model: "car" } : { half };
    }
    return root;
  };
}

test("no vehicle ever drives into another, nor stands there for good", () => {
  const deck = streets.decks.find((d) => d.name === "J. J. Flyover"),
    top = streets.along(deck, deck.length / 2, {}),
    // Left at an angle across one side of the flyover.
    old = new T.Group();
  old.userData = { half: 1.19 };
  old.position.set(top.x + top.dz * 2.5, top.y, top.z - top.dx * 2.5);
  old.rotation.y = Math.atan2(-top.dx, -top.dz) + 1.1;
  for (const [x, y, z, cars] of [
    [64, 0, 31, []],
    [top.x, top.y, top.z, [old]],
  ]) {
    const sim = city(trafficCount("medium"), { make: fleet() }),
      since = new Map(),
      passed = new Set();
    let moving = 0,
      samples = 0;
    sim.pos.set(x, y, z);
    for (let k = 0; k < 30 * 75; k++) {
      sim.step(cars);
      const here = live(sim),
        boxes = [...here.map((c) => c.root), ...cars].map(box);
      for (const [i, c] of here.entries()) {
        samples++;
        moving += Math.abs(c.v) > 1;
        const still = Math.abs(c.v) < 0.2 ? (since.get(c) ?? 0) + DT : 0;
        since.set(c, still);
        if (still > 45) assert.fail(`${c.root.position.toArray()} for 45 s`);
        const past = (c.s - deck.length / 2) * c.dir;
        if (cars.length && c.street === deck && past > 5 && past < 20)
          passed.add(c);
        // Whoever is in another one takes longer than that to get out.
        if (k % 5) continue;
        const a = boxes[i];
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j];
          if (Math.abs(a.x - b.x) > 8 || Math.abs(a.z - b.z) > 8) continue;
          const deep = overlap(a, b);
          if (deep > 0.01)
            assert.fail(`${deep} m into each other at ${a.x}, ${a.z}`);
        }
      }
    }
    assert.ok(moving / samples > 0.6, `${moving} of ${samples} moving`);
    if (cars.length) assert.ok(passed.size > 5, `${passed.size} got past it`);
  }
});

test("nobody keeps to a lane, and two-wheelers go between the rest", () => {
  const sim = city(trafficCount("medium")),
    places = new Set(), // across the road, by 25 cm
    order = new Map(); // who is ahead of whom
  let samples = 0,
    abreast = 0,
    passed = 0;
  for (let k = 0; k < 30 * 180; k++) {
    sim.step();
    if (k % 15 || k < 600) continue;
    const here = live(sim);
    for (const c of here) {
      if (c.street.fort && c.s > 20 && c.s < c.street.length - 20)
        places.add(Math.round(c.across * 4));
      samples++;
      let beside = false;
      for (const d of here) {
        if (c === d || c.street !== d.street || c.dir !== d.dir) continue;
        const ahead = (d.along - c.along) * c.dir;
        beside ||= Math.abs(ahead) < 3;
        // A two-wheeler that went by a car which had no more room than that.
        if (!c.root.userData.bike || d.small) continue;
        const was = order.get(c)?.get(d);
        if (was > 0 && ahead < 0 && Math.abs(c.across - d.across) < 2.2)
          passed++;
        if (!order.has(c)) order.set(c, new Map());
        order.get(c).set(d, ahead);
      }
      if (beside) abreast++;
    }
  }
  assert.ok(places.size > 12, `${places.size} places across the road`);
  assert.ok(abreast / samples > 0.2, `${abreast} of ${samples} abreast`);
  assert.ok(passed > 30, `${passed} squeezed past`);
});

test("traffic goes round a car that is left in the road", () => {
  // One seen from afar, and one that stops right in front.
  for (const room of [35, 8]) {
    const sim = city(1),
      car = cruising(sim),
      p = streets.along(car.street, car.along + room * car.dir),
      old = make(0, 0, 0, false),
      { street, dir, across } = car;
    if (room < 10) car.v = 2;
    old.position.set(p.x + p.dz * across * dir, 0, p.z - p.dx * across * dir);
    old.rotation.y = Math.atan2(-p.dx * dir, -p.dz * dir);
    let by = false;
    for (let k = 0; k < 30 * 20 && !by; k++) {
      sim.step([old]);
      assert.ok(overlap(box(car.root), box(old)) <= 0, "drove into it");
      const { x, z } = car.root.position;
      by =
        car.street !== street ||
        ((x - p.x) * p.dx + (z - p.z) * p.dz) * dir > 5;
    }
    assert.ok(by, `still behind it, from ${room} m`);
  }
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

test("traffic waits for someone crossing, goes round who stands there", () => {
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
  const person = { ...ahead(14), vx: 0.5 };
  for (let k = 0; k < 120; k++) sim.step([], [person]);
  assert.ok(car.v < 0.3, `${car.v} m/s`);
  assert.ok(
    Math.hypot(car.root.position.x - person.x, car.root.position.z - person.z) >
      2.5,
  );
  const aside = { ...ahead(14, -7), vx: 0.5 };
  for (let k = 0; k < 60; k++) sim.step([], [aside]);
  assert.ok(car.v > 1, "still waiting");
  // Never touching them, and past them before long.
  const still = ahead(14),
    { street } = car,
    body = {
      x: still.x,
      y: 0,
      z: still.z,
      wide: 0.2,
      long: 0.2,
      sin: 0,
      cos: 1,
    };
  let by = false;
  for (let k = 0; k < 30 * 15 && !by; k++) {
    sim.step([], [still]);
    assert.ok(overlap(box(car.root), body) <= 0, "brushed against them");
    const { x, z } = car.root.position,
      yaw = car.root.rotation.y;
    by =
      car.street !== street ||
      (still.x - x) * Math.sin(yaw) + (still.z - z) * Math.cos(yaw) > 3;
  }
  assert.ok(by, "still behind them");
});

test("nobody gets stuck behind the player where the game starts", () => {
  // In the road, beside the taxi.
  const taxi = make(0, 0, 0, false);
  taxi.position.set(78.55, 0, 27.32);
  for (const seed of [11, 1, 2]) {
    const sim = city(trafficCount("medium"), { seed }),
      held = new Map();
    sim.pos.set(76.74, 0, 31);
    for (let k = 0; k < 30 * 60; k++) {
      sim.step([taxi], [{ x: 76.74, z: 31 }]);
      for (const c of live(sim)) {
        const { x, z } = c.root.position,
          near = Math.hypot(x - 76.74, z - 31) < 8,
          still = near && c.v < 0.3 && !c.root.userData.waiting;
        held.set(c, still ? (held.get(c) ?? 0) + DT : 0);
        assert.ok(held.get(c) < 8, "stuck in front of the player");
        assert.equal(c.charge, 0, "drove at someone there was room to pass");
        if (!k) assert.ok(Math.hypot(x - 76.74, z - 31) > 20, "on top of them");
      }
    }
  }
});

test("a driver the player keeps blocking runs them over, sooner or later", () => {
  const waits = [];
  for (const seed of [3, 5, 8, 13, 21]) {
    const sim = city(1, { seed }),
      car = cruising(sim),
      player = new T.Group(),
      physics = createPhysics({
        cars: [],
        movers: sim.traffic,
        roadClear: () => true,
      });
    let t = 0;
    for (let k = 0; k < 30 * 120; k++) {
      if (physics.knocks.state(player)?.down) break;
      // Not counting red lights.
      if (!car.root.userData.waiting) t += DT;
      // Always right in front, whichever way it turns.
      if (!car.charge) {
        const p = streets.along(
          car.street,
          car.along + (car.half + (k ? 3.6 : 11.6)) * car.dir,
        );
        const off = car.across * car.dir;
        player.position.set(p.x + p.dz * off, 0, p.z - p.dx * off);
      }
      sim.pos.copy(player.position);
      sim.step([], physics.people);
      physics.step(DT, { foot: { root: player } });
    }
    assert.ok(physics.knocks.state(player)?.down, "stood there for ever");
    waits.push(t);
  }
  assert.ok(Math.min(...waits) > 5, `after ${waits}`);
  assert.ok(Math.max(...waits) - Math.min(...waits) > 3, `after ${waits}`);
});

test("there is no traffic for whoever is out at sea", () => {
  const sim = city(10);
  sim.pos.set(-1900, 0, 1900);
  for (let k = 0; k < 10; k++) sim.step();
  assert.equal(live(sim).length, 0);
  assert.ok(distanceOut(sim.pos.x, sim.pos.z) > 1000);
});

test("a bus takes a side street only where there is no other way", () => {
  let chances = 0,
    cars = 0;
  for (const street of streets.streets) {
    if (!street.class) continue;
    for (const [node, s, way] of [
      [street.a, 0, -1],
      [street.b, street.length, 1],
    ]) {
      const at = streets.along(street, s),
        heading = { x: at.dx * way, z: at.dz * way };
      const exits = (long) =>
        [0.1, 0.3, 0.5, 0.7, 0.9].map((roll) =>
          chooseExit(streets, street, node, heading, roll, long),
        );
      const taken = exits(true);
      if (!taken.some((exit) => exit?.street.class)) continue;
      assert.ok(
        taken.every((exit) => exit.street.class),
        street.name,
      );
      chances++;
      if (exits(false).some((exit) => !exit.street.class)) cars++;
    }
  }
  // Cars do turn off at many of the same junctions.
  assert.ok(chances > 100 && cars > 50, `${cars} of ${chances}`);
});

test("drivers signal before they turn, on the side they turn to", () => {
  const sim = city(60),
    before = new Map();
  let right = 0,
    wrong = 0,
    straight = 0;
  for (let k = 0; k < 30 * 120; k++) {
    sim.step();
    for (const c of live(sim)) {
      const { signal } = c.root.userData,
        last = before.get(c);
      if (last?.street !== c.street) {
        // Judge the last one by how far it has come round since.
        if (last?.said !== undefined && last.street.b !== last.street.a) {
          const p = streets.along(last.street, last.s),
            q = streets.along(c.street, c.s),
            hx = p.dx * last.dir,
            hz = p.dz * last.dir,
            x = q.dx * c.dir,
            z = q.dz * c.dir,
            side = x * hz - z * hx;
          if (Math.abs(side) > 0.8) {
            if (last.said === Math.sign(side)) right++;
            else wrong++;
          } else if (x * hx + z * hz > 0.95 && !last.said) straight++;
        }
      }
      before.set(c, { street: c.street, s: c.s, dir: c.dir, said: signal });
    }
    for (const c of before.keys()) if (!c.live) before.delete(c);
  }
  assert.ok(
    right > 20 && straight > 20,
    `${right} turned, ${straight} did not`,
  );
  assert.ok(wrong < 0.1 * right, `${wrong} wrong, ${right} right`);
});
