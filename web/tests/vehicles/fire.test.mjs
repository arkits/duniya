import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { condition, damageVehicle, repair } from "../../src/vehicles/damage.ts";
import { checkIgnition, clearFire, stepFire } from "../../src/vehicles/fire.ts";
import { shatter } from "../../src/vehicles/glass.ts";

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

// Fire and bullets both put a copy of the material on a pane.
const burn = (root) => {
  root.userData.parts = { engine: 1, overkill: 2 };
  checkIgnition(root);
  for (let i = 0; i < 300; i++) stepFire(root, 0.1);
};
const shoot = (root, pane) =>
  shatter(root, pane, 0, new T.Vector3(0, 0, 0), new T.Vector3(0, 0, 1));

for (const [order, steps] of [
  ["burnt, then shot", [burn, shoot]],
  ["shot, then burnt", [shoot, burn]],
])
  test(`a pane ${order} is charred and cracked, and repair makes it whole`, () => {
    const { root, body, paint } = car();
    paint.name = "FleetGlass";
    const freed = new Set();
    for (const step of steps) {
      step(root, body);
      const m = body.material;
      m.addEventListener("dispose", () => freed.add(m));
    }
    // Keeps burning after the last of it.
    stepFire(root, 30);
    const { material } = body;
    assert.ok(material.color.r < 0.15, "blackened, not NaN");
    assert.match(material.customProgramCacheKey(), /glass-damage/);
    repair(root);
    assert.equal(body.material, paint);
    assert.ok(freed.has(material), "the copy is freed");
  });

test("a fire put out by water leaves the cracks in the glass", () => {
  const { root, body, paint } = car();
  shoot(root, body);
  burn(root);
  clearFire(root);
  assert.equal(body.material.color.getHex(), paint.color.getHex());
  assert.match(body.material.customProgramCacheKey(), /glass-damage/);
  repair(root);
  assert.equal(body.material, paint);
});
