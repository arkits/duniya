import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import {
  FLOOR,
  DOORS,
  blocksOutside,
  clearInside,
  fromCoach,
  seatsIn,
  toCoach,
  strikeInside,
} from "../../src/world/open/coach.ts";
import { createCrossings } from "../../src/world/open/level-crossings.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createTrains, poseOf } from "../../src/world/open/train-sim.ts";
import { legs } from "../../src/world/open/train-routes.ts";

import { platform } from "../../src/world/open/landmarks.ts";

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);

test("a place in a coach survives the way there and back", () => {
  const c = { x: 30, y: 4, z: -70, yaw: 2.2, pitch: 0.04, roll: -0.03 };
  const p = { x: 6, y: 1.2, z: -1.1 };
  const q = toCoach(c, fromCoach(c, p, {}), {});
  for (const k of ["x", "y", "z"]) assert.ok(Math.abs(q[k] - p[k]) < 1e-9);
  // Its front is where the heading says.
  const front = fromCoach(
    { ...c, pitch: 0, roll: 0 },
    { x: 5, y: 0, z: 0 },
    {},
  );
  assert.ok(Math.abs(front.x - 30 - 5 * Math.cos(2.2)) < 1e-9);
  assert.ok(Math.abs(front.z + 70 + 5 * Math.sin(2.2)) < 1e-9);
});

test("one can walk from the first door to the last coach, and out", () => {
  const r = 0.26;
  for (const i of [0, 1, 2, 3])
    for (let x = i === 0 || i === 3 ? 6 : 9.7; x > -9.7; x -= 0.1)
      assert.ok(clearInside(i, { x, y: 1, z: 0 }, r), `${i} at ${x}`);
  for (const x of DOORS)
    for (let z = 0; z < 2; z += 0.1)
      assert.ok(clearInside(1, { x, y: 1, z }, r) || z > 1.8);
  assert.ok(!clearInside(1, { x: 0, y: 1, z: 1 }, r));
  assert.ok(blocksOutside({ x: 0, y: FLOOR, z: 1.7 }, 0.3));
  assert.ok(!blocksOutside({ x: 4.6, y: FLOOR, z: 1.7 }, 0.3));
  // From the ground it takes a jump.
  assert.ok(blocksOutside({ x: 4.6, y: 0, z: 1.7 }, 0.3));
  assert.equal(seatsIn(0).length, 48);
  assert.equal(seatsIn(1).length, 64);
});

test("there is a platform at every door of every station", () => {
  const sim = createTrains(),
    train = sim.trains[0];
  for (const leg of legs)
    for (const stop of leg.stops) {
      // The hand-built platform needs its tile (open-details.test.mjs).
      if (stop.name === "Bandra" && leg.id === 1) continue;
      Object.assign(train, { leg, s: stop.s });
      poseOf(train);
      for (const c of train.coaches) {
        const face = Math.sign(
          Math.cos(c.yaw) *
            (leg.x[Math.round(stop.s / 2) + 1] -
              leg.x[Math.round(stop.s / 2)]) -
            Math.sin(c.yaw) *
              (leg.z[Math.round(stop.s / 2) + 1] -
                leg.z[Math.round(stop.s / 2)]),
        );
        for (const x of DOORS) {
          const q = fromCoach(c, { x, y: 1, z: stop.side * face * 2.5 }, {}),
            at = platform(null, q.x, q.z) ?? null;
          assert.ok(at !== null, `${leg.id} ${stop.name}: no platform`);
          const step = toCoach(c, { ...q, y: at }, {}).y - FLOOR;
          assert.ok(
            Math.abs(step) < 0.4,
            `${leg.id} ${stop.name}: a step of ${step}`,
          );
        }
      }
    }
});

test("gates close for every train and stay open without one", () => {
  const streets = createStreets(map),
    crossings = createCrossings(streets),
    sim = createTrains();
  assert.ok(crossings.crossings.length > 20);
  const shut = crossings.crossings.map(() => 0);
  const dt = 0.1,
    long = 900;
  for (let t = 0; t < long; t += dt) {
    sim.step(dt);
    crossings.step(dt, sim.trains);
    for (const c of crossings.crossings) {
      if (c.closed) shut[c.id] += dt;
      if (t < 20) continue;
      for (const { leg, from, to } of c.at)
        for (const train of sim.trains)
          if (train.leg === leg && train.s + 39 > from && train.s - 39 < to)
            assert.ok(c.boom === 1, `crossing ${c.id} open at ${t}: ${c.boom}`);
    }
  }
  for (const [i, s] of shut.entries())
    assert.ok(s > 10 && s < long * 0.62, `${i}: shut for ${s} s`);
});

test("a camera stays in the coach but for the doors", () => {
  const o = (x, z) => ({ x, y: 2.3, z }),
    along = (x, z) => ({ x, y: 0, z });
  // Across the aisle: the wall. In the doorway: out over the platform.
  assert.ok(strikeInside(o(0, 0), along(0, 1), 0.2) < 1.4);
  assert.ok(strikeInside(o(4.6, 1), along(0, 1), 0.2) > 5);
  // Not past the edge of the door, where the outside would be in the way.
  assert.ok(strikeInside(o(4.6, 1), along(0.9, 0.436), 0.2) < 1.4);
  // Down the aisle, but not through the glass by the seats.
  assert.ok(strikeInside(o(0, 0), along(1, 0), 0.2) > 5);
  assert.ok(strikeInside(o(2, 1.2), along(1, 0), 0.2) < 1.5);
});
