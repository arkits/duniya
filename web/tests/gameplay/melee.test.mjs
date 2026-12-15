import test from "node:test";
import assert from "node:assert/strict";
import {
  createCombo,
  pickTarget,
  PUNCHES,
  COMBO_WINDOW,
} from "../../src/gameplay/melee.js";

const dt = 1 / 120;
function throwOne(combo) {
  const hits = [];
  do {
    const hit = combo.step(dt);
    if (hit) hits.push(hit.name);
  } while (combo.busy);
  return hits;
}

test("each punch lands once, at its moment of contact", () => {
  const combo = createCombo();
  combo.press();
  assert.equal(combo.current.name, "jab");
  let t = 0,
    at = null;
  while (combo.busy) {
    t += dt;
    if (combo.step(dt)) at = t;
  }
  assert.ok(Math.abs(at - PUNCHES[0].strike) < dt * 1.5);
  assert.equal(combo.step(dt), null);
});

test("presses within the window chain jab, cross, hook", () => {
  const combo = createCombo();
  const names = [];
  for (let i = 0; i < 4; i++) {
    combo.press();
    names.push(combo.current.name);
    throwOne(combo);
  }
  assert.deepEqual(names, ["jab", "cross", "hook", "jab"]);
});

test("a pause restarts the combo with the jab", () => {
  const combo = createCombo();
  combo.press();
  throwOne(combo);
  for (let t = 0; t < COMBO_WINDOW + 0.1; t += dt) combo.step(dt);
  combo.press();
  assert.equal(combo.current.name, "jab");
});

test("a late press during a punch queues the next one", () => {
  const combo = createCombo();
  combo.press();
  combo.press(); // too early: ignored
  while (combo.progress < 0.6) combo.step(dt);
  combo.press();
  while (combo.current?.name === "jab") combo.step(dt);
  assert.equal(combo.current?.name, "cross");
  throwOne(combo);
  assert.equal(combo.busy, false);
});

test("cancel drops the punch and the queue", () => {
  const combo = createCombo();
  combo.press();
  while (combo.progress < 0.6) combo.step(dt);
  combo.press();
  combo.cancel();
  assert.equal(combo.busy, false);
  assert.deepEqual(throwOne(combo), []);
});

test("targets: nearest in front, within reach", () => {
  const from = { x: 0, z: 0, yaw: 0 }; // facing +z
  const ahead = { x: 0, z: 1 },
    further = { x: 0.2, z: 1.1 },
    behind = { x: 0, z: -0.5 },
    far = { x: 0, z: 3 };
  assert.equal(pickTarget(from, [further, ahead, behind, far], 1.5, 1), ahead);
  assert.equal(pickTarget(from, [behind, far], 1.5, 1), null);
  assert.equal(pickTarget({ ...from, yaw: Math.PI }, [behind], 1.5, 1), behind);
});
