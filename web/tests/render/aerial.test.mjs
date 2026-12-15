import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  AERIAL,
  aerial,
  aerialWeights,
  setAerialCity,
} from "../../src/render/aerial.ts";
import { sunScreen } from "../../src/render/post/composite.ts";

test("district aerial amounts blend like the film zones", () => {
  assert.deepEqual(aerialWeights({}), AERIAL.fort);
  assert.deepEqual(aerialWeights({ bridge: 1 }), AERIAL.bridge);
  assert.deepEqual(aerialWeights({ harbour: 1, bridge: 0.5 }).shafts, 0.375);
  // Night wins: no sun shafts at dusk whatever else is mixed in.
  assert.equal(aerialWeights({ night: 1, bridge: 1, harbour: 1 }).shafts, 0);
  for (const a of Object.values(AERIAL))
    for (const v of Object.values(a)) assert.ok(v >= 0 && v <= 1);
});

test("arenas switch the city-only effects off and back on", () => {
  setAerialCity(false);
  assert.equal(aerial.city, 0);
  setAerialCity(true);
  assert.equal(aerial.city, 1);
});

function camera(lookAt) {
  const c = new T.PerspectiveCamera(50, 16 / 9, 0.1, 2500);
  c.position.set(0, 2, 0);
  c.lookAt(...lookAt);
  c.updateMatrixWorld();
  return c;
}

test("sun screen position: centred ahead, off to the side, hidden behind", () => {
  const sun = new T.Vector3(0, 0.5, -1).normalize();
  let c = camera([0, 2 + 0.5, -1]);
  let s = sunScreen(sun, c.matrixWorld, c.projectionMatrix);
  assert.ok(Math.abs(s.uv.x - 0.5) < 1e-6 && Math.abs(s.uv.y - 0.5) < 1e-6);
  assert.equal(s.facing, 1);

  // Level camera: the sun is above the frame centre, still in front.
  c = camera([0, 2, -1]);
  s = sunScreen(sun, c.matrixWorld, c.projectionMatrix);
  assert.ok(s.uv.y > 0.5 && Math.abs(s.uv.x - 0.5) < 1e-6);
  assert.ok(s.facing > 0.5);
  // Matches three's own projection.
  const p = new T.Vector3()
    .copy(c.position)
    .addScaledVector(sun, 100)
    .project(c);
  assert.ok(Math.abs(s.uv.y - (p.y / 2 + 0.5)) < 1e-6);

  // Facing away: no shafts.
  c = camera([0, 2, 1]);
  s = sunScreen(sun, c.matrixWorld, c.projectionMatrix);
  assert.equal(s.facing, 0);
});
