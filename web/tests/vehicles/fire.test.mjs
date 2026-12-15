import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { condition, damageVehicle, repair } from "../../src/vehicles/damage.ts";
import { checkIgnition, clearFire, stepFire } from "../../src/vehicles/fire.ts";

function car() {
  const root = new T.Group();
  root.userData.half = 1.19;
  const paint = new T.MeshStandardMaterial({ color: 0xcc2222 });
  const body = new T.Mesh(new T.BoxGeometry(1.8, 1.2, 4), paint);
  root.add(body);
  return { root, body, paint };
}

test("a just-destroyed engine does not burn yet", () => {
  const { root } = car();
  root.userData.parts = { engine: 1, overkill: 1.2 };
  assert.equal(checkIgnition(root), false);
  assert.equal(root.userData.fire, undefined);
});

test("head-on wrecks set the engine on fire and kill it", () => {
  const { root } = car();
  for (let i = 0; i < 12 && !root.userData.fire; i++)
    damageVehicle(root, 40, 0, 1);
  assert.ok(root.userData.fire, "fire started");
  assert.equal(condition(root).power, 0);
});

test("smoke first, then flames that grow, blaze and die back", () => {
  const { root } = car();
  root.userData.parts = { engine: 1, overkill: 2 };
  checkIgnition(root);
  stepFire(root, 1);
  assert.equal(root.userData.fire.heat, 0, "smoulders first");
  for (let i = 0; i < 70; i++) stepFire(root, 0.1);
  assert.equal(root.userData.fire.heat, 1, "full blaze");
  for (let i = 0; i < 600; i++) stepFire(root, 0.1);
  assert.ok(
    root.userData.fire.heat < 0.2 && root.userData.fire.heat > 0,
    "dies back",
  );
});

test("the paint chars, and repair restores it", () => {
  const { root, body, paint } = car();
  root.userData.parts = { engine: 1, overkill: 2 };
  checkIgnition(root);
  for (let i = 0; i < 300; i++) stepFire(root, 0.1);
  assert.notEqual(body.material, paint, "own material while burning");
  assert.ok(body.material.color.r < 0.15, "blackened");
  assert.equal(paint.color.getHex(), 0xcc2222, "shared paint untouched");
  repair(root);
  assert.equal(body.material, paint);
  assert.equal(root.userData.fire, undefined);
  clearFire(root); // harmless twice
});
