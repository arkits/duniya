import test from "node:test";
import assert from "node:assert/strict";
import {
  BUTTONS,
  buttonsFor,
  stickKeys,
  stickVector,
} from "../../src/gameplay/touch.ts";

test("the stick ignores a resting thumb and tops out at full deflection", () => {
  assert.deepEqual(stickVector(3, -4), { x: 0, y: 0 });
  const far = stickVector(0, -400);
  assert.ok(Math.abs(far.x) < 1e-9 && far.y === 1, "up is forward");
  const v = stickVector(300, 300);
  assert.ok(Math.abs(Math.hypot(v.x, v.y) - 1) < 1e-9);
});

test("the stick walks, sprints and steers", () => {
  assert.deepEqual(stickKeys({ x: 0, y: 0.6 }), ["KeyW"]);
  assert.deepEqual(stickKeys({ x: 0, y: 1 }), ["KeyW", "ShiftLeft"]);
  assert.deepEqual(stickKeys({ x: -0.6, y: -0.6 }), ["KeyA", "KeyS"]);
  // Driving: pedals are buttons, so pushing up must not accelerate.
  assert.deepEqual(stickKeys({ x: 0.7, y: 0.7 }, true), ["KeyD"]);
});

const situations = {
  walking: {},
  beside: { near: true },
  armed: { armed: true },
  knife: { armed: true, knife: true },
  driving: { driving: true },
  taxi: { driving: true, fare: true },
  patrol: { driving: true, siren: true },
  arena: { arena: true },
  seated: { train: "seat" },
  cab: { train: "cab" },
};

test("no two buttons share a place", () => {
  const at = new Map(BUTTONS.map((b) => [b.id, b.at]));
  for (const [name, state] of Object.entries(situations)) {
    const places = buttonsFor(state)
      .map((id) => at.get(id))
      .filter((a) => a !== "row");
    assert.equal(new Set(places).size, places.length, name);
  }
});

test("buttons follow the situation", () => {
  assert.ok(buttonsFor(situations.walking).includes("punch"));
  assert.ok(!buttonsFor(situations.walking).includes("enter"));
  assert.ok(buttonsFor(situations.beside).includes("enter"));
  assert.ok(buttonsFor(situations.armed).includes("fire"));
  const knife = buttonsFor(situations.knife);
  for (const id of ["slash", "block", "kick"]) assert.ok(knife.includes(id));
  for (const id of ["fire", "punch", "reload", "aim"])
    assert.ok(!knife.includes(id));
  assert.ok(!buttonsFor(situations.driving).includes("fare"));
  assert.ok(buttonsFor(situations.taxi).includes("fare"));
  assert.ok(buttonsFor(situations.patrol).includes("siren"));
  assert.ok(!buttonsFor(situations.taxi).includes("siren"));
  assert.ok(buttonsFor(situations.arena).includes("leave"));
  const cab = buttonsFor(situations.cab);
  for (const id of ["power", "slow", "horn", "exit"])
    assert.ok(cab.includes(id), id);
  assert.ok(!cab.includes("punch") && !cab.includes("jump"));
  assert.ok(buttonsFor(situations.seated).includes("exit"));
  assert.ok(!buttonsFor(situations.seated).includes("power"));
  assert.deepEqual(buttonsFor({ wheel: true }), []);
});

test("a photo can be taken anywhere but in the weapon wheel", () => {
  for (const [name, state] of Object.entries(situations))
    assert.ok(buttonsFor(state).includes("photo"), name);
});

test("a swimmer gets dive and rise in place of fists and jumping", () => {
  const ids = buttonsFor({ ...situations.walking, swimming: true });
  for (const id of ["dive", "rise"]) assert.ok(ids.includes(id), id);
  for (const id of ["punch", "kick", "jump", "weapons"])
    assert.ok(!ids.includes(id), id);
  const places = ids
    .map((id) => BUTTONS.find((b) => b.id === id).at)
    .filter((a) => a !== "row");
  assert.equal(new Set(places).size, places.length);
});
