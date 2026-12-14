import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clear,
  createFight,
  stepFight,
  objective,
  prompt,
  SPAWN,
  RULES,
} from "../../../src/arenas/docks/fight.js";

function run(f, frames, dist = 2, action = {}) {
  const events = [];
  for (let i = 0; i < frames; i++)
    events.push(...stepFight(f, 1 / 60, { dist, ...(i === 0 ? action : {}) }));
  return events;
}
test("clear approach to melee, solid cargo and live boss", () => {
  for (let z = SPAWN.z; z > 1.45; z -= 0.1) assert.ok(clear(SPAWN.x, z, 0.32));
  assert.ok(!clear(8, -11, 0.3));
  assert.ok(!clear(0, 0, 0.3));
  assert.ok(clear(0, 0, 0.3, false));
});
test("the seal is hit on contact, not on button down", () => {
  const f = createFight();
  run(f, 6, 2, { attack: true });
  assert.equal(f.seals, 6);
  run(f, 24, 5);
  assert.equal(f.seals, 6);
  for (let j = 0; j < 6; j++) run(f, 30, 2, { attack: true });
  assert.equal(f.seals, 0);
  assert.equal(f.hp, RULES.health);
  assert.equal(objective(f), "Defeat Simhika");
  for (let j = 0; j < 17; j++) run(f, 30, 2, { attack: true });
  assert.equal(f.phase, "dead");
  assert.equal(f.waves.length, 0);
  assert.deepEqual(run(f, 200), []);
});
test("timed dodge breaks two seals, enraged waves hit once apiece", () => {
  const f = createFight();
  f.phase = "release";
  f.timer = 0.1;
  assert.equal(prompt(f, 2), "Dodge shadow wave");
  assert.ok(run(f, 60, 2, { dodge: true }).includes("evade"));
  assert.equal(f.seals, 4);
  assert.equal(f.life, 100);
  f.hp = 500;
  f.phase = "release";
  f.timer = 0.1;
  assert.equal(run(f, 135).filter((e) => e === "hurt").length, 2);
  assert.equal(f.life, 56);
});
test("a fatal hit resets the fight without pending attacks", () => {
  const f = createFight();
  f.life = 1;
  f.waves.push({ radius: 1.98, hit: false });
  run(f, 1, 2, { attack: true });
  assert.equal(f.phase, "down");
  assert.ok(run(f, 190).includes("reset"));
  assert.equal(f.life, 100);
  assert.equal(f.seals, 6);
  assert.equal(f.pending, false);
});
