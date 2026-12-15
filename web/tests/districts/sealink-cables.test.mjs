import test from "node:test";
import assert from "node:assert/strict";
import {
  cablePoint,
  cableGeometry,
} from "../../src/districts/sealink-cables.ts";
import { isPatrol, POLICE_EVERY } from "../../src/vehicles/bridge-livery.ts";
import { TOWERS, CABLES, deckHeight } from "../../src/districts/sealink.ts";

test("stay cables hit both anchors and sag at mid-span", () => {
  const c = { a: [0, 0, 0], b: [100, 50, 2], r: 0.07, sag: 0.3 };
  assert.deepEqual(cablePoint(c, 0), c.a);
  assert.deepEqual(cablePoint(c, 1), c.b);
  const mid = cablePoint(c, 0.5);
  assert.ok(Math.abs(mid[1] - (25 - 0.3)) < 1e-9);
});

test("cable ribbons carry an end point and side for every vertex", () => {
  const g = cableGeometry([{ a: [0, 0, 0], b: [0, 10, 0], r: 0.05 }]);
  const n = g.attributes.position.count;
  assert.equal(g.attributes.aEnd.count, n);
  assert.equal(g.attributes.aSide.count, n);
  assert.ok(g.attributes.normal, "normals keep three.js from flat shading");
  assert.equal(g.index.count, (n / 4) * 6);
});

test("cable fans stay on the main span and between the bridge ends", () => {
  const reach = 12 + (CABLES - 1) * 4;
  for (const t of TOWERS)
    for (const x of [t - reach, t + reach])
      assert.ok(Number.isFinite(deckHeight(x)) && x < -8 && x > -850);
});

test("patrol vans are a minority of Omni vans", () => {
  const n = Array.from({ length: 50 }, (_, i) => isPatrol(i)).filter(
    Boolean,
  ).length;
  assert.equal(n, 50 / POLICE_EVERY);
});
