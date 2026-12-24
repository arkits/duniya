import test from "node:test";
import assert from "node:assert/strict";
import { slotAt as slotOf, slotsFor } from "../../src/gameplay/weapon-wheel.ts";
import { ORDER, createLoadout } from "../../src/gameplay/shooting.ts";

const wheelSlots = slotsFor(createLoadout().owns),
  slotAt = (dx, dy) => slotOf(dx, dy, wheelSlots.length);

test("wheel pointer picks the slot it points at", () => {
  assert.equal(wheelSlots[0].kind, null);
  assert.equal(slotAt(0, -60), 0); // up: unarmed
  assert.equal(wheelSlots[slotAt(52, 30)].kind, "pistol");
  assert.equal(wheelSlots[slotAt(-52, 30)].kind, "smg");
  assert.equal(wheelSlots[slotAt(0, 60)].kind, "kukri");
  assert.equal(wheelSlots[slotAt(60, -2)].kind, "pistol");
  assert.equal(wheelSlots[slotAt(-60, -2)].kind, "smg");
});

test("every weapon owned gets a wedge of its own", () => {
  const gear = createLoadout();
  assert.equal(slotsFor(gear.owns).length, 4);
  for (const kind of ORDER) gear.grant(kind);
  const slots = slotsFor(gear.owns);
  assert.deepEqual(slots.map((s) => s.kind).sort(), [null, ...ORDER].sort());
  for (const i of slots.keys()) {
    const a = ((i * 360) / slots.length - 90) * (Math.PI / 180);
    assert.equal(slotOf(60 * Math.cos(a), 60 * Math.sin(a), slots.length), i);
  }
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

test("the kukri has no ammunition and cancels firing and reloads", () => {
  const changes = [];
  const gear = createLoadout((slot) => changes.push(slot));
  gear.equip("smg");
  gear.press();
  assert.ok(gear.step(0.01));
  gear.reload();
  assert.ok(gear.reloadLeft > 0);
  gear.switch();
  assert.equal(gear.slot, "kukri");
  gear.press();
  gear.reload();
  assert.equal(gear.reloadLeft, 0);
  assert.equal(gear.rounds, undefined);
  assert.equal(gear.step(2), false);
  gear.switch();
  assert.equal(gear.slot, "pistol");
  assert.equal(gear.step(1), false);
  gear.equip("smg");
  assert.equal(gear.rounds, 29);
  gear.holster();
  assert.deepEqual(changes, ["smg", "kukri", "pistol", "smg", null]);
});
