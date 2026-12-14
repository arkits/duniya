import test from "node:test";
import assert from "node:assert/strict";
import { slotAt, wheelSlots } from "../../src/gameplay/weapon-wheel.js";
import { createLoadout } from "../../src/gameplay/shooting.js";

test("wheel pointer picks the slot it points at", () => {
  assert.equal(wheelSlots[0].kind, null);
  assert.equal(slotAt(0, -60), 0); // up: unarmed
  assert.equal(slotAt(52, 30), 1); // lower right: pistol
  assert.equal(slotAt(-52, 30), 2); // lower left: smg
  assert.equal(slotAt(60, -2), 1);
  assert.equal(slotAt(-60, -2), 2);
});

test("small pointer travel stays in the dead zone", () => {
  assert.equal(slotAt(5, 8), -1);
});

test("equipping keeps each slot's rounds", () => {
  const gear = createLoadout();
  gear.equip("pistol");
  gear.press();
  assert.ok(gear.step(0.016));
  gear.equip("smg");
  assert.equal(gear.slot, "smg");
  assert.equal(gear.ammo("pistol"), 11);
  assert.equal(gear.ammo("smg"), 30);
  gear.equip(null);
  assert.equal(gear.slot, null);
});
