import assert from "node:assert/strict";
import { test } from "node:test";
import { legs, legAt, STEP, TRAIN } from "../../src/world/open/train-routes.ts";
import { createTrains } from "../../src/world/open/train-sim.ts";
import { railNet } from "../../src/world/open/rail-net.ts";
import { railAt } from "../../src/world/open/rail-track.ts";
import { SERVICES } from "../../src/world/open/rail-services.ts";

test("every service runs out and back past all of its stations", () => {
  assert.equal(legs.length, SERVICES.length * 2);
  for (const leg of legs) {
    const names = leg.stops.map((s) => s.name),
      want = leg.service.stations.map((s) => s.name);
    assert.deepEqual(names, leg.id % 2 ? want.reverse() : want);
    assert.equal(leg.back.back, leg);
    // Room for the whole train at both ends.
    assert.ok(leg.stops[0].s >= TRAIN / 2, names[0]);
    assert.ok(leg.length - leg.stops.at(-1).s >= TRAIN / 2 - 1, names.at(-1));
  }
});

test("the ways have no gaps, sharp bends or steps in them", () => {
  for (const leg of legs)
    for (let k = 4; k < leg.n - 4; k++) {
      const run = Math.hypot(leg.x[k + 1] - leg.x[k], leg.z[k + 1] - leg.z[k]);
      assert.ok(run > 1.7 && run < 2.2, `${leg.id} at ${k * STEP}: ${run}`);
      assert.ok(Math.abs(leg.y[k + 1] - leg.y[k]) < 0.1);
      const turn = (i, j) =>
        Math.atan2(leg.x[j] - leg.x[i], leg.z[j] - leg.z[i]);
      const d = turn(k - 3, k) - turn(k, k + 3);
      assert.ok(
        Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 0.18,
        `${leg.id} at ${k * STEP}`,
      );
    }
});

test("they run on ballast all the way", () => {
  const p = { x: 0, y: 0, z: 0 };
  for (const leg of legs)
    for (let s = 0; s < leg.length; s += 10) {
      legAt(leg, s, p);
      if (leg.service.id === "main" && p.z > -482) continue; // CSMT's own
      assert.ok(
        railNet.bedAt(p.x, p.z, 0.4) || railAt(p.x, p.z) !== null,
        `${leg.id} at ${s}: ${p.x}, ${p.z}`,
      );
    }
});

test("trains go round for an hour, call everywhere and keep apart", () => {
  const calls = new Map();
  const sim = createTrains({
    called: ({ leg, next }) => {
      const k = leg.id + " " + leg.stops[next].name;
      calls.set(k, (calls.get(k) ?? 0) + 1);
    },
  });
  const dt = 0.1;
  for (let t = 0; t < 3600; t += dt) {
    const before = sim.trains.map((q) => q.coaches.map((c) => ({ ...c })));
    sim.step(dt);
    for (const [i, train] of sim.trains.entries()) {
      for (const [j, c] of train.coaches.entries())
        assert.ok(
          Math.hypot(c.x - before[i][j].x, c.z - before[i][j].z) < 2.4,
          `train ${i} jumped at ${t}`,
        );
      if (Math.round(t * 10) % 10) continue;
      for (const other of sim.trains.slice(i + 1))
        for (const c of train.coaches)
          for (const d of other.coaches)
            if (Math.abs(c.x - d.x) < 20 && Math.abs(c.z - d.z) < 20) {
              // Beside it is fine, on the same rails is not.
              const dx = d.x - c.x,
                dz = d.z - c.z,
                ahead = Math.abs(dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)),
                side = Math.abs(dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw));
              assert.ok(
                side > 3.3 || ahead > 19,
                `${train.id} and ${other.id} meet at ${t}`,
              );
            }
    }
  }
  for (const leg of legs)
    for (const stop of leg.stops.slice(1))
      assert.ok(
        calls.get(leg.id + " " + stop.name) >= 6,
        `${leg.id} ${stop.name}: ${calls.get(leg.id + " " + stop.name)}`,
      );
  assert.ok(sim.arrivals(legs[0], 3)[0].seconds < 400);
});

test("whoever drives cannot run into anything", () => {
  const sim = createTrains();
  const train = sim.trains[0];
  train.driven = true;
  train.lever = 1;
  let past = 0;
  for (let t = 0; t < 1500; t += 0.05) {
    sim.step(0.05);
    past = Math.max(past, train.v);
    if (
      sim.trains.some(
        (o) => o !== train && o.leg === train.leg && o.s > train.s,
      )
    )
      assert.ok(sim.room(train) > -20, `${sim.room(train)} at ${t}`);
  }
  assert.ok(past > 15);
});

test("a frame that takes no time changes nothing", () => {
  const { trains, step } = createTrains();
  for (let t = 0; t < 5; t += 0.1) step(0.1);
  const before = JSON.stringify(trains.map(({ s, v, a }) => [s, v, a]));
  step(0);
  assert.equal(JSON.stringify(trains.map(({ s, v, a }) => [s, v, a])), before);
});
