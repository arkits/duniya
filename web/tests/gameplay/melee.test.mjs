import test from "node:test";
import assert from "node:assert/strict";
import {
  createCombo,
  pickTarget,
  createGuard,
  createBrawler,
  PUNCHES,
  KICKS,
  CLAWS,
  KUKRI,
  TALWAR,
  WHIP,
  COMBO_WINDOW,
  GUARD_BLOWS,
  GUARD_BROKEN,
  GUARD_RECOVER,
  GUARD_REST,
  SWING,
  SWING_GAP,
} from "../../src/gameplay/melee.ts";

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

test("spaced taps vary independently and queued inputs never change a pose mid-move", () => {
  const combo = createCombo();
  for (const take of [0, 1, 2, 0]) {
    for (const kind of ["punch", "kick", "kukri"]) {
      combo.press(kind);
      assert.equal(combo.variation, take);
      throwOne(combo);
      combo.step(COMBO_WINDOW + dt);
    }
  }
  combo.press("punch");
  combo.step(PUNCHES[0].time * 0.7);
  combo.press("punch");
  combo.press("punch");
  assert.equal(combo.variation, 1);
  combo.step(PUNCHES[0].time * 0.31);
  assert.equal(combo.current, PUNCHES[1]);
  assert.equal(combo.variation, 0);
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

test("F opens with a front kick and follows a blow with a roundhouse", () => {
  const combo = createCombo();
  const names = [];
  for (const kind of ["kick", "kick", "kick", "punch", "kick", "punch"]) {
    combo.press(kind);
    names.push(combo.current.name);
    assert.deepEqual(throwOne(combo), [names.at(-1)]);
  }
  assert.deepEqual(names, [
    "front",
    "roundhouse",
    "front",
    "jab",
    "roundhouse",
    "jab",
  ]);
});

test("a kick can be queued during a punch", () => {
  const combo = createCombo();
  combo.press();
  while (combo.progress < 0.6) combo.step(dt);
  combo.press("kick");
  while (combo.current === PUNCHES[0]) combo.step(dt);
  assert.equal(combo.current, KICKS[1]);
});

test("the guard soaks up blows from the front until it breaks", () => {
  const me = { x: 0, z: 0, yaw: 0 },
    front = { x: 0.2, z: 1 },
    behind = { x: 0, z: -1 };
  const guard = createGuard();
  assert.equal(guard.take(me, front), "hit", "lowered");
  guard.step(dt, true);
  assert.equal(guard.take(me, behind), "hit");
  assert.equal(guard.strength, 1);
  for (let i = 1; i < GUARD_BLOWS; i++)
    assert.equal(guard.take(me, front), "blocked");
  assert.equal(guard.take(me, front), "broken");
  guard.step(dt, true);
  assert.equal(guard.up, false, "stays down for a moment");
  for (let t = 0; t < GUARD_BROKEN + 0.05; t += dt) guard.step(dt, true);
  assert.equal(guard.up, true);
  for (let t = 0; t < GUARD_REST + GUARD_RECOVER; t += dt) guard.step(dt, true);
  assert.equal(guard.strength, 1);
});

test("a constable swings only while willing, with a gap between blows", () => {
  const b = createBrawler();
  for (let i = 0; i < 240; i++) assert.equal(b.step(dt, false), false);
  const hits = [];
  for (let t = 0; t < 3; t += dt) if (b.step(dt, true)) hits.push(t);
  assert.equal(hits.length, 3);
  assert.ok(Math.abs(hits[1] - hits[0] - SWING.time - SWING_GAP) < 0.05);
  b.cancel();
  assert.equal(b.current, null);
});

test("buffered kukri attacks land once each, then reset after a pause or kick", () => {
  const combo = createCombo();
  combo.press("kukri");
  for (const [i, move] of KUKRI.entries()) {
    assert.equal(combo.current, move);
    assert.equal(combo.step(move.strike - dt), null);
    assert.equal(combo.step(2 * dt), move);
    assert.equal(combo.step(move.time * 0.25), null);
    if (i < KUKRI.length - 1) combo.press("kukri");
    assert.equal(combo.step(move.time * 0.5), null);
  }
  assert.equal(combo.busy, false);
  combo.press("kukri");
  assert.deepEqual(throwOne(combo), ["sweep"]);
  combo.step(COMBO_WINDOW + dt);
  combo.press("kukri");
  assert.deepEqual(throwOne(combo), ["sweep"]);
  combo.press("kick");
  assert.deepEqual(throwOne(combo), ["roundhouse"]);
  combo.press("kukri");
  assert.deepEqual(throwOne(combo), ["sweep"]);
});

test("each blade goes through its own three moves, then starts over", () => {
  for (const [kind, moves] of Object.entries({
    talwar: TALWAR,
    whip: WHIP,
    claws: CLAWS,
  })) {
    const combo = createCombo(),
      names = moves.map((m) => m.name);
    combo.press(kind);
    for (const [i, move] of moves.entries()) {
      assert.equal(combo.current, move, kind);
      assert.equal(combo.step(move.strike - dt), null);
      assert.equal(combo.step(2 * dt), move);
      combo.step(move.time * 0.25);
      if (i < moves.length - 1) combo.press(kind);
      combo.step(move.time * 0.5);
    }
    combo.step(COMBO_WINDOW + dt);
    combo.press(kind);
    assert.deepEqual(throwOne(combo), [names[0]]);
  }
  const reach = (moves) => Math.min(...moves.map((m) => m.reach));
  assert.ok(reach(WHIP) > reach(TALWAR));
  assert.ok(reach(TALWAR) > reach(KUKRI));
  assert.ok(reach(KUKRI) > reach(CLAWS));
});
