import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  ARMOUR_ROWS,
  ARMOUR_TOE,
  armourSlope,
  armourWashGLSL,
  createSpray,
  tetrapodGeometry,
} from "../../src/districts/tetrapod.ts";
import { SEA } from "../../src/districts/sealink.ts";
import {
  ARMOUR_SPANS,
  SEAWALL,
  WALL_FACE,
  armourHeight,
  createSeawall,
  onArmour,
} from "../../src/districts/seawall.ts";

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

test("the seawall heaps its stones on the seaward side along the whole front", () => {
  const scene = new T.Scene();
  createSeawall(scene);
  scene.updateMatrixWorld(true);
  const m = new T.Matrix4(),
    p = new T.Vector3();
  let west = -Infinity,
    z0 = Infinity,
    z1 = -Infinity,
    n = 0;
  scene.traverse((o) => {
    if (!o.isInstancedMesh) return;
    for (let i = 0; i < o.count; i++, n++) {
      o.getMatrixAt(i, m);
      p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
      west = Math.max(west, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
  });
  assert.ok(n > 500, `${n} stones`);
  assert.ok(west < -WALL_FACE, `a stone at x ${west}`);
  assert.ok(z0 < SEAWALL[0] + 3 && z1 > SEAWALL[1] - 3, `${z0}..${z1}`);
});

test("the stones can be stood on from the wall down into the water", () => {
  assert.ok(!onArmour(-12, 0) && onArmour(-15, 0) && !onArmour(-25, 0));
  assert.ok(!onArmour(-15, SEAWALL[1] + 1));
  let last = Infinity;
  for (let d = 0.5; d < 5.8; d += 0.1) {
    const h = armourHeight(-WALL_FACE - d);
    assert.ok(h <= last + 0.05 && h < 0.94, `${h} at ${d}`);
    last = h;
  }
  assert.ok(last < SEA);
});

test("whitewater shader and spray are well formed", () => {
  const glsl = armourWashGLSL(ARMOUR_SPANS, WALL_FACE);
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
