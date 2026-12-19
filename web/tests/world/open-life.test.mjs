import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as T from "three";
import { crossing, station } from "../../src/world/open/station-layout.ts";
import { depotWalk, walks } from "../../src/world/open/walks.ts";
import { SIGHTS, isOpen } from "../../src/world/open/geo.ts";
import {
  AVENUES,
  EXITS,
  FORT,
  HALF,
  KERB,
  STREETS,
} from "../../src/world/fort-plan.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createFootpaths } from "../../src/world/open/footpaths.ts";
import { createStreetCrowd } from "../../src/crowd/street-crowd.ts";
import { createSim } from "../../src/crowd/crowd-ai.ts";
import { createPursuitRoute } from "../../src/gameplay/pursuit-route.ts";
import { createPursuit } from "../../src/gameplay/police.ts";
import { makeRoadClear } from "../../src/vehicles/collisions.ts";
import { drive } from "../../src/vehicles/physics.ts";

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map);
function random(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const onStreet = (sight, shift = 0) => {
  const { street, s } = streets.nearest(sight.x, sight.z, 900),
    q = streets.along(street, s + shift);
  return { x: q.x, z: q.z, yaw: Math.atan2(-q.dx, -q.dz) };
};

test("a walker follows footpaths round corners for kilometres", () => {
  const paths = createFootpaths(streets),
    rnd = random(5),
    walked = new Set();
  let legs = 0,
    crossed = 0;
  for (let n = 0; n < 60; n++) {
    const street = streets.streets[Math.floor(rnd() * streets.streets.length)],
      r = paths.on(street, street.length / 2, 1, 1.5, n % 2 ? 1 : -1);
    if (!r) continue;
    let last = paths.point(r);
    for (let k = 0; k < 120; k++) {
      const q = paths.next(r),
        l = Math.hypot(q.x - last.x, q.z - last.z);
      assert.ok(l < 75, `a step of ${l} m`);
      for (let t = 0; t < l; t += 1) {
        const on = streets.surfaceAt(
          last.x + ((q.x - last.x) * t) / l,
          last.z + ((q.z - last.z) * t) / l,
        );
        legs++;
        if (on && !on.kerb) crossed++;
      }
      last = q;
      walked.add(r.street.id);
    }
  }
  assert.ok(legs > 30000, `${legs} m`);
  assert.ok(walked.size > 100, `${walked.size} streets`);
  assert.ok(crossed / legs < 0.02, `${crossed} of ${legs} m on the asphalt`);
});

function crowd(count = 50) {
  const rnd = random(11),
    sim = createSim({ rnd });
  const clear = (x, z) => {
    const on = streets.surfaceAt(x, z);
    return !on || on.kerb;
  };
  const site = { live: true, clear, height: () => 0 };
  const make = (mode) =>
    sim.add({ x: 1e6, z: 1e6, site, mode, speed: 1.2, pose: 0 });
  const walkers = Array.from({ length: count }, () => make("wander")),
    circles = [1, 2, 3].map(() => [make(), make(), make()]);
  const street = createStreetCrowd({
    sim,
    walkers,
    circles,
    rnd,
    open: {
      streets,
      covers: isOpen,
      coverAt: () => 1,
      ready: () => true,
      clear,
    },
  });
  const step = (pos, n, dt = 1 / 30, look = { x: 0, z: -1 }) => {
    for (let k = 0; k < n; k++) {
      street.update(pos, look);
      sim.update(dt, pos);
    }
  };
  return { sim, street, step, walkers, circles };
}
const around = (agents, pos, r = 104) =>
  agents.filter((a) => Math.hypot(a.x - pos.x, a.z - pos.z) < r);

test("people are about on arrival, walk, and stay off the road", () => {
  const { sim, step, walkers } = crowd(),
    pos = onStreet(SIGHTS[3]);
  step(pos, 1);
  assert.ok(around(sim.agents, pos).length > 35);
  const from = new Map(walkers.map((a) => [a, [a.x, a.z]]));
  step(pos, 300);
  const here = around(walkers, pos);
  assert.ok(here.length > 25);
  const moved = here.filter(
    (a) => Math.hypot(a.x - from.get(a)[0], a.z - from.get(a)[1]) > 4,
  );
  assert.ok(moved.length > here.length * 0.6, `${moved.length} walked`);
  const off = around(sim.agents, pos).filter((a) => {
    const on = streets.surfaceAt(a.x, a.z);
    return on && !on.kerb;
  });
  assert.ok(off.length <= 1, `${off.length} on the asphalt`);
});

test("the pool keeps up with a drive and nobody appears in plain view", () => {
  const { sim, step } = crowd(),
    pos = onStreet(SIGHTS[3]);
  step(pos, 30);
  const s = streets.nearest(pos.x, pos.z, 900).street,
    was = new Map();
  for (let d = 0; d < Math.min(700, s.length); d += 0.5) {
    const q = streets.along(s, d);
    for (const a of sim.agents) was.set(a, [a.x, a.z]);
    const jump = Math.hypot(q.x - pos.x, q.z - pos.z) > 50;
    Object.assign(pos, { x: q.x, z: q.z });
    step(pos, 1);
    if (jump) continue;
    for (const a of sim.agents) {
      const [x, z] = was.get(a);
      if (Math.hypot(a.x - x, a.z - z) < 3) continue;
      const dx = a.x - pos.x,
        dz = a.z - pos.z,
        l = Math.hypot(dx, dz);
      if (l < 110 && -dz / l > 0.5)
        assert.ok(l > 70, `appeared ${l.toFixed(0)} m ahead`);
    }
  }
  assert.ok(around(sim.agents, pos).length > 20);
});

test("crossing between the hand-built city and the streamed map replaces nobody in view", () => {
  for (const [x0, x1, z0, z1] of EXITS) {
    const ox = x1 === FORT.x1 ? 1 : 0,
      oz = ox ? 0 : Math.sign(z0);
    const edge = ox
      ? { x: x1, z: (z0 + z1) / 2 }
      : { x: (x0 + x1) / 2, z: oz * FORT.z1 };
    const { sim, step } = crowd(),
      was = new Map();
    const at = (d) => ({ x: edge.x + ox * d, z: edge.z + oz * d });
    const pos = at(-200);
    // Arriving fills the streets within sight, wherever the player looks.
    step(pos, 1);
    const walk = (dir) => {
      for (let d = -200; d <= 200; d += 0.25) {
        for (const a of sim.agents) was.set(a, [a.x, a.z]);
        Object.assign(pos, at(d * dir));
        step(pos, 1, 1 / 30, { x: ox * dir, z: oz * dir });
        for (const a of sim.agents) {
          const [x, z] = was.get(a);
          if (Math.hypot(a.x - x, a.z - z) < 3) continue;
          for (const [px, pz] of [
            [x, z],
            [a.x, a.z],
          ]) {
            const dx = px - pos.x,
              dz = pz - pos.z,
              l = Math.hypot(dx, dz);
            if ((dx * ox + dz * oz) * dir > 0.5 * l)
              assert.ok(
                l > 80,
                `${l.toFixed(0)} m ahead, ${d} m past the edge`,
              );
            else assert.ok(l > 33, `${l.toFixed(0)} m behind`);
          }
        }
        if (d === 0 && dir > 0)
          assert.ok(around(sim.agents, pos).length > 5, "nobody at the edge");
      }
    };
    walk(1);
    walk(-1);
    walk(1);
  }
});

test("someone shot comes back as a new walker further on", () => {
  const { sim, street, step, walkers, circles } = crowd(),
    pos = onStreet(SIGHTS[3]);
  step(pos, 2);
  const a = around(walkers, pos)[0],
    b = circles.find((c) => around(c, pos).length)?.[0];
  sim.shotDown(a, 1, 0);
  if (b) sim.shotDown(b, 1, 0);
  assert.ok(a.dead);
  pos.x += 400;
  step(pos, 60);
  assert.ok(!a.dead && a.mode !== "fallen");
  assert.ok(!b || !b.dead);
  // No group is left behind by the people moved.
  assert.equal(sim.groups.length, circles.filter((c) => c[0].group).length);
  pos.x = 72;
  pos.z = 0;
  step(pos, 2);
  assert.ok(street.parties.every((q) => q.out));
});

// --- Police ---------------------------------------------------------------
const route = createPursuitRoute({ streets, covers: isOpen });
// Streets, footpaths and Fort's roads may be driven on; nothing else may.
const roadClear = makeRoadClear({
  canMove: ({ x, z }, r) =>
    isOpen(x, z)
      ? !!streets.surfaceAt(x, z)
      : (Math.abs(x) < KERB.x - r &&
          Math.abs(z) < KERB.z - r &&
          (AVENUES.some((at) => Math.abs(x - at) < HALF - r) ||
            STREETS.some((at) => Math.abs(z - at) < HALF - r))) ||
        EXITS.some(
          ([x0, x1, z0, z1]) =>
            x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r,
        ),
});
function chase(from, to, seconds) {
  const root = new T.Object3D();
  root.position.set(from.x, 0, from.z);
  root.rotation.y = from.yaw ?? 0;
  root.userData.half = 2.1;
  const cop = { root, live: true, v: 0 };
  const pursuit = createPursuit([cop], { drive, roadClear, aim: route.aim });
  for (let t = 0; t < seconds; t += 1 / 30) {
    pursuit.update(1 / 30, to);
    const d = Math.hypot(root.position.x - to.x, root.position.z - to.z);
    if (d < 9) return { t, d };
  }
  return {
    t: Infinity,
    d: Math.hypot(root.position.x - to.x, root.position.z - to.z),
  };
}

test("a planned route joins up and slows for its bends", () => {
  for (const [a, b] of [
    [0, 1],
    [1, 3],
    [2, 8],
    [6, 9],
  ]) {
    const { points } = route.plan(onStreet(SIGHTS[a]), onStreet(SIGHTS[b]));
    for (let k = 1; k < points.length; k++) {
      const gap = points[k].d - points[k - 1].d;
      assert.ok(gap < 9, `${SIGHTS[a].name}: a gap of ${gap} m`);
      assert.ok(streets.paved(points[k].x, points[k].z));
      assert.ok(points[k - 1].v ** 2 - points[k].v ** 2 < 12 * gap + 0.01);
    }
    const end = points.at(-1),
      goal = onStreet(SIGHTS[b]);
    assert.ok(Math.hypot(end.x - goal.x, end.z - goal.z) < 12);
  }
});

test("a van reaches the player through real streets", () => {
  for (const [a, b, limit] of [
    [1, 3, 260],
    [3, 2, 140],
    [4, 7, 260],
  ]) {
    const from = onStreet(SIGHTS[a]),
      to = onStreet(SIGHTS[b]),
      { points } = route.plan(from, to),
      run = chase(from, to, limit);
    assert.ok(
      run.t < limit,
      `${SIGHTS[a].name} to ${SIGHTS[b].name}: ${run.d.toFixed(0)} m short`,
    );
    assert.ok(points.at(-1).d / run.t > 9, "keeps up a chase speed");
  }
});

test("a van takes the corners of the Fort like any others", () => {
  for (const [from, to] of [
    [
      { x: 72, z: 150 },
      { x: 130, z: 0 },
    ],
    [
      { x: 0, z: -150 },
      { x: 144, z: 120 },
    ],
    [
      { x: 140, z: 168, yaw: Math.PI / 2 },
      { x: 4, z: -130 },
    ],
  ]) {
    const run = chase(from, to, 60);
    assert.ok(run.t < 60, `stopped ${run.d.toFixed(0)} m short`);
  }
});

test("a chase passes in and out of the Fort", () => {
  const outside = { x: 72, z: -420 },
    q = streets.nearest(outside.x, outside.z, 300),
    far = streets.along(q.street, q.s);
  const out = chase({ x: 72, z: 60, yaw: 0 }, { x: far.x, z: far.z }, 90);
  assert.ok(out.t < 90, `stopped ${out.d.toFixed(0)} m short going out`);
  const back = chase({ x: far.x, z: far.z }, { x: 144, z: 40 }, 110);
  assert.ok(back.t < 110, `stopped ${back.d.toFixed(0)} m short coming in`);
});

test("vans are offered spawns on the streets around, facing the player", () => {
  assert.ok(
    route.spawns({ x: 72, z: 0 }).filter((p) => !isOpen(p.x, p.z)).length > 50,
  );
  const pos = onStreet(SIGHTS[3]),
    list = route.spawns(pos);
  assert.ok(list.length > 20);
  assert.ok(list.some((p) => Math.hypot(p.x - pos.x, p.z - pos.z) < 130));
  for (const p of list) {
    assert.ok(isOpen(p.x, p.z) && streets.paved(p.x, p.z));
    const toward =
      -Math.sin(p.yaw) * (pos.x - p.x) - Math.cos(p.yaw) * (pos.z - p.z);
    assert.ok(toward >= -1e-6);
  }
});

test("the existing crowd pool walks the new paths and returns to city streets", () => {
  const { walkers, step } = crowd();
  for (const id of [
    "juhu",
    "dharavi",
    "worli",
    "carter",
    "powai",
    "borivali",
  ]) {
    const walk = walks.find((w) => w.id === id);
    step(walk, 3);
    const local = walkers.filter(
      (a) =>
        a.route?.walk?.id === id && Math.hypot(a.x - walk.x, a.z - walk.z) < 70,
    );
    assert.ok(local.length >= 2, id);
    const prev = local.map((a) => [a.x, a.z]);
    step(walk, 240);
    assert.ok(
      local.some((a, i) => Math.hypot(a.x - prev[i][0], a.z - prev[i][1]) > 3),
      id,
    );
  }
  step(onStreet(SIGHTS[3]), 3);
  assert.ok(around(walkers, onStreet(SIGHTS[3])).every((a) => a.route?.street));
});

test("Borivali commuters cross the yard while friends chat off the crossing", () => {
  const { step, walkers, circles } = crowd(84);
  step(station.sight, 1);
  const across = walkers.filter((a) => a.route?.walk === depotWalk);
  assert.ok(across.length > 0);
  const from = across.map((a) => a.x);
  for (const a of circles.flat()) {
    const u = a.x - station.x;
    if (u >= depotWalk.start && u <= depotWalk.end)
      assert.ok(Math.abs(a.z - depotWalk.z) > crossing.depth / 2);
  }
  step(station.sight, 120);
  assert.ok(across.some((a, i) => Math.abs(a.x - from[i]) > 2));
});

test("the hiking trails have small groups even in a busy city", () => {
  const { step, walkers } = crowd(84);
  for (const id of ["kanheri", "gilbert"]) {
    const route = walks.find((w) => w.id === id);
    step(route, 40);
    const hikers = walkers.filter((a) => a.route?.walk === route);
    assert.ok(
      hikers.length > 1 && hikers.length <= 10,
      id + " " + hikers.length,
    );
  }
});

test("arriving parties leave room for locals and for each other on Juhu sand", () => {
  const { street, sim } = crowd(84);
  const beach = walks.find((w) => w.id === "juhu");
  // Locals are outside the previous frame's active list after fast travel.
  const locals = Array.from({ length: 14 }, (_, i) =>
    sim.add({
      x: beach.x + beach.sin * (10 + i),
      z: beach.z + beach.cos * (10 + i),
    }),
  );
  street.update(beach, { x: 0, z: -1 });
  const placed = [...locals];
  let pairs = 0;
  for (const party of street.parties) {
    if (party.out) continue;
    for (const a of party.members)
      for (const b of placed)
        assert.ok((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= 0.8);
    placed.push(...party.members);
    if (
      party.members.length === 2 &&
      party.members[0].route?.walk?.id === "juhu"
    ) {
      const [a, b] = party.members;
      assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 0.8) < 1e-6);
      pairs++;
    }
  }
  assert.ok(pairs > 0);
});
