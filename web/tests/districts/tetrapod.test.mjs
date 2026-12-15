import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ARMOUR_ROWS,
  ARMOUR_TOE,
  armourSlope,
  armourWashGLSL,
  createSpray,
  tetrapodGeometry,
} from "../../src/districts/tetrapod.ts";
import {
  CAUSEWAYS,
  SEA,
  SEAWALL_X,
  WALL_FACE,
} from "../../src/districts/sealink.ts";
import {
  ARMOUR_Z,
  BOUNDS,
  KERB_X,
  beachClear,
} from "../../src/districts/chowpatty.ts";

const seeded =
  (s = 7) =>
  () =>
    (s = (s * 16807) % 2147483647) / 2147483647;

test("tetrapods reach their legs' length and shade their crotches", () => {
  for (const fine of [true, false]) {
    const g = tetrapodGeometry({ fine }),
      p = g.attributes.position,
      ao = g.attributes.ao;
    assert.equal(ao.count, p.count);
    let reach = 0,
      lo = 1,
      hi = 0;
    for (let i = 0; i < p.count; i++) {
      reach = Math.max(reach, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
      lo = Math.min(lo, ao.getX(i));
      hi = Math.max(hi, ao.getX(i));
    }
    assert.ok(reach > 1.15 && reach < 1.3, "reach " + reach);
    assert.ok(lo < 0.7 && hi > 0.99, `ao ${lo}..${hi}`);
  }
  const fine = tetrapodGeometry().attributes.position.count,
    far = tetrapodGeometry({ sides: 7, fine: false }).attributes.position.count;
  assert.ok(far < fine / 3, "distant cut is much lighter");
});

test("armour heaps in staggered rows from the wall face down below the sea", () => {
  const list = armourSlope({
    x0: -100,
    x1: -20,
    face: WALL_FACE,
    side: -1,
    sea: SEA,
    rnd: seeded(),
  });
  assert.ok(list.length > (80 / 1.4) * ARMOUR_ROWS.length, "dense heap");
  for (const [x, y, z, s] of list) {
    assert.ok(x > -101 && x < -19);
    const d = -z - WALL_FACE;
    assert.ok(d > 0.4 && d < ARMOUR_TOE, "out " + d);
    assert.ok(y < SEA + 1.7 && y > SEA - 1.2, "height " + y);
    assert.ok(s > 0.8 && s < 1.2);
  }
  assert.ok(
    list.some(([, y]) => y < SEA - 0.5),
    "toe below the water",
  );
});

test("armour on a beach rests on the sand", () => {
  const ground = () => -0.9;
  for (const [, y, , s] of armourSlope({
    x0: -40,
    x1: -25,
    face: WALL_FACE,
    side: 1,
    sea: SEA,
    rnd: seeded(3),
    ground,
  }))
    assert.ok(y >= ground() + 0.3 * s);
});

test("causeways cover the city and Bandra ends", () => {
  assert.equal(CAUSEWAYS.length, 2);
  assert.equal(CAUSEWAYS[0][1], SEAWALL_X);
  for (const [a, b] of CAUSEWAYS) assert.ok(a < b && b - a > 40);
});

test("walkers stop at the foot of the armour on the beach", () => {
  assert.ok(ARMOUR_Z > BOUNDS.z0 + 3);
  for (let x = -60; x < KERB_X - 0.5; x += 3)
    assert.equal(beachClear(x, ARMOUR_Z - 0.5, 0.3), false, "x=" + x);
  assert.ok(beachClear(-24, ARMOUR_Z + 2, 0.3));
});

test("whitewater shader and spray are well formed", () => {
  const glsl = armourWashGLSL(CAUSEWAYS, WALL_FACE);
  assert.match(glsl, /float armourWash\(vec2 p,float t\)/);
  assert.equal(glsl.split("{").length, glsl.split("}").length);
  const spray = createSpray(
    [
      [-50, SEA, -15, -1],
      [-40, SEA, 15, 1],
    ],
    { per: 5 },
  );
  assert.equal(spray.geometry.attributes.position.count, 10);
  assert.equal(spray.geometry.attributes.seed.itemSize, 4);
});
