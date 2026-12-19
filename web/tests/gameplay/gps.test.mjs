import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as T from "three";
import { SIGHTS, isOpen } from "../../src/world/open/geo.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createFareMap } from "../../src/gameplay/fare-map.ts";
import {
  createPlanner,
  follow,
  inFort,
  nextTurn,
  pointAt,
} from "../../src/gameplay/gps-course.ts";
import { createTrail } from "../../src/gameplay/gps-trail.ts";

// world.ts builds a canvas texture at import time; give it an inert canvas.
const inert = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : inert),
  apply: () => inert,
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => inert }),
};
const { route } = await import("../../src/gameplay/fares.ts");
const { moveAt } = await import("../../src/gameplay/gps.ts");
delete globalThis.document;

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map);
const city = createFareMap({
  streets,
  covers: isOpen,
  places: map.places,
  grid: route,
});
const planner = createPlanner({ streets, city });
const TAXI = { x: 76.74, z: 31 };
const planTo = (at, from = TAXI) => planner.plan(from, planner.snap(at));

const ends = [
  ...SIGHTS,
  { name: "Chowpatty", x: -420, z: -640 },
  { name: "Gateway", x: 384, z: 328 },
  { name: "the Sea Link", x: -560, z: -3400 },
  { name: "out at sea", x: -1900, z: -900 },
  { name: "Marine Drive", x: 3, z: -120 },
];

test("there is a way by road to every sight, the waterfronts and the sea", () => {
  for (const end of ends) {
    const { points, length } = planTo(end);
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1],
        b = points[k];
      assert.ok(b.s > a.s, `${end.name}: goes on`);
      for (let d = 0; d < b.s - a.s; d += 10) {
        const t = d / (b.s - a.s),
          x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t;
        // Fort is a grid of its own, and the gaps in its edge are short.
        if (inFort({ x, z }) || b.s < 400) continue;
        const gap = streets.nearest(x, z, 60);
        assert.ok(gap, `${end.name}: off the road at ${x | 0}, ${z | 0}`);
      }
    }
    assert.ok(length > 50 && length < 20000, `${end.name}: ${length} m`);
  }
});

test("a trip ends on the street nearest to the point", () => {
  for (const end of ends) {
    const stop = planner.snap(end),
      last = planTo(end).points.at(-1);
    assert.ok(Math.hypot(last.x - stop.x, last.z - stop.z) < 0.2, end.name);
  }
});

test("corners in the Fort are called out to the right side", () => {
  // North up Maharshi Karve Road's neighbour, then east along a cross street.
  const course = planTo({ x: 110, z: -84 }),
    turn = nextTurn(course, 0);
  assert.ok(Math.abs(turn.s - (31 + 84)) < 1, `corner at ${turn.s}`);
  assert.deepEqual(moveAt(turn.angle), { move: "turn", right: true });
  assert.equal(nextTurn(course, turn.s + 10), undefined);

  const west = planTo({ x: 40, z: -84 });
  assert.deepEqual(moveAt(nextTurn(west, 0).angle), {
    move: "turn",
    right: false,
  });
});

test("corners out in the city name the street they lead into", () => {
  const { turns, length } = planTo(SIGHTS.find((s) => s.name === "Borivali"));
  assert.ok(turns.length > 4 && turns.length < 60, `${turns.length} turns`);
  assert.ok(turns.filter((t) => t.street).length > turns.length / 2);
  for (const [k, { s, angle }] of turns.entries()) {
    assert.ok(s > (turns[k - 1]?.s ?? 0) && s < length);
    assert.ok(Math.abs(angle) > 0.5);
  }
});

test("the player is found on the route wherever they are along it", () => {
  const course = planTo(SIGHTS[2]);
  let last = 0;
  for (let s = 0; s < course.length; s += 40) {
    const p = pointAt(course, s),
      on = follow(course, { x: p.x - p.dz * 4, z: p.z + p.dx * 4 }, last);
    assert.ok(on.off < 4.5, `${on.off} m off at ${s}`);
    assert.ok(Math.abs(on.s - s) < 15, `${on.s} rather than ${s}`);
    last = on.s;
  }
  const { off } = follow(course, { x: TAXI.x + 400, z: TAXI.z }, 0);
  assert.ok(off > 100);
});

test("the trail lies on the road ahead and stops short of the end", () => {
  const trail = createTrail(new T.Group(), () => 2),
    course = planTo({ x: 110, z: -84 }),
    { position, color } = trail.mesh.geometry.attributes;
  trail.update(0.1, course, 0);
  const drawn = trail.mesh.geometry.drawRange.count / 3 + 2;
  assert.ok(drawn > 60 && drawn <= position.count);
  assert.equal(color.getW(0), 0);
  for (let i = 0; i < drawn; i++) {
    assert.ok(Math.abs(position.getY(i) - 2) < 0.1);
    const { off } = follow(course, {
      x: position.getX(i),
      z: position.getZ(i),
    });
    assert.ok(off < 8, `${off} m from the middle`);
  }
  trail.update(0.1, course, course.length - 1);
  assert.ok(trail.mesh.geometry.drawRange.count === 0);
  trail.update(0.1, null);
  assert.equal(trail.mesh.visible, false);
});
