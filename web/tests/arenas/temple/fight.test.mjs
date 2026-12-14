import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RULES,
  createFight,
  stepFight,
  promptFor,
  dodgeWarning,
  objectiveFor,
} from "../../../src/arenas/temple/fight.js";

const run = (s, seconds, input = {}, dt = 1 / 60) => {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt)
    events.push(...stepFight(s, dt, input));
  return events;
};
const types = (ev) => ev.map((e) => e.type);

test("idle leads to a telegraph, a slam and a shockwave", () => {
  const s = createFight();
  const ev = types(
    run(s, RULES.idleGap[0] + RULES.telegraph + 0.5, { dist: 50 }),
  );
  const order = ["telegraph", "slam", "impact"].map((t) => ev.indexOf(t));
  assert.ok(
    order.every((i) => i >= 0),
    ev.join(),
  );
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
  );
  assert.equal(s.waves.length, 1);
});

test("a shockwave that sweeps past the player deals damage once", () => {
  const s = createFight();
  const dist = 8;
  const ev = run(s, RULES.idleGap[0] + RULES.telegraph + 2, { dist });
  const hits = ev.filter((e) => e.type === "playerHit");
  assert.equal(hits.length, 1);
  assert.equal(s.playerHp, RULES.playerMax - RULES.waveDamage);
});

test("dodging inside the window avoids the shockwave and costs stamina", () => {
  const s = createFight();
  const dist = 8;
  run(s, RULES.idleGap[0] + RULES.telegraph + RULES.impactDelay, { dist });
  // Ring reaches 8 m after ~0.76 s; dodge just before.
  run(s, 8 / RULES.waveSpeed - 0.3, { dist });
  const ev = types(stepFight(s, 1 / 60, { dist, dodge: true }));
  assert.ok(ev.includes("dodge"));
  assert.ok(s.stamina < RULES.staminaMax);
  const after = types(run(s, 1, { dist }));
  assert.ok(after.includes("dodged"));
  assert.equal(s.playerHp, RULES.playerMax);
});

test("dodge needs stamina and respects its cooldown", () => {
  const s = createFight();
  s.stamina = RULES.dodgeCost - 1;
  assert.deepEqual(types(stepFight(s, 0.001, { dodge: true, dist: 50 })), []);
  s.stamina = RULES.staminaMax;
  assert.ok(
    types(stepFight(s, 0.001, { dodge: true, dist: 50 })).includes("dodge"),
  );
  assert.ok(
    !types(stepFight(s, 0.001, { dodge: true, dist: 50 })).includes("dodge"),
  );
});

test("attacks land only within reach and build a combo", () => {
  const s = createFight();
  let ev = types(stepFight(s, 0.01, { attack: true, dist: RULES.reach + 1 }));
  assert.deepEqual(ev, ["swing", "whiff"]);
  assert.equal(s.bossHp, RULES.bossMax);
  run(s, RULES.attackCooldown, { dist: 3 });
  let total = 0;
  for (let i = 0; i < 3; i++) {
    const hit = stepFight(s, 0.01, { attack: true, dist: 3 }).find(
      (e) => e.type === "bossHit",
    );
    assert.equal(hit.damage, RULES.comboDamage[i]);
    total += hit.damage;
    run(s, RULES.attackCooldown, { dist: 50 });
  }
  assert.equal(s.bossHp, RULES.bossMax - total);
});

test("attack cooldown blocks button mashing", () => {
  const s = createFight();
  stepFight(s, 0.01, { attack: true, dist: 2 });
  const ev = types(stepFight(s, 0.01, { attack: true, dist: 2 }));
  assert.ok(!ev.includes("swing"));
});

test("half health enrages: shorter gap and a second ring", () => {
  const s = createFight();
  s.bossHp = RULES.bossMax / 2 + 10;
  const ev = types(stepFight(s, 0.01, { attack: true, dist: 2 }));
  assert.ok(ev.includes("enrage"));
  assert.ok(s.enraged);
  s.phase = "telegraph";
  s.timer = 0.001;
  const slam = types(
    run(s, RULES.impactDelay + RULES.secondWaveDelay + 0.1, { dist: 99 }),
  );
  assert.equal(slam.filter((t) => t === "impact").length, 2);
});

test("boss dies at zero health and stops attacking", () => {
  const s = createFight();
  s.bossHp = 10;
  s.waves.push({ r: 1, hit: false, delay: 0 });
  const ev = types(stepFight(s, 0.01, { attack: true, dist: 2 }));
  assert.ok(ev.includes("bossDead"));
  assert.equal(s.phase, "dead");
  assert.equal(s.waves.length, 0);
  const later = types(run(s, 10, { dist: 2 }));
  assert.ok(!later.includes("telegraph"));
  assert.match(objectiveFor(s), /defeated/i);
});

test("player defeat resets the fight after the respawn delay", () => {
  const s = createFight();
  s.playerHp = RULES.waveDamage;
  s.bossHp = 300;
  s.waves.push({ r: 4.9, hit: false, delay: 0 });
  const ev = types(stepFight(s, 0.05, { dist: 5 }));
  assert.ok(ev.includes("playerDead"));
  assert.equal(s.phase, "down");
  const later = types(run(s, RULES.respawn + 0.1, { dist: 5 }));
  assert.ok(later.includes("reset"));
  assert.equal(s.playerHp, RULES.playerMax);
  assert.equal(s.bossHp, RULES.bossMax);
});

test("prompt warns during the telegraph and before a ring arrives", () => {
  const s = createFight();
  assert.equal(promptFor(s, 20), "");
  assert.equal(promptFor(s, 2), "STRIKE");
  s.phase = "telegraph";
  assert.equal(promptFor(s, 20), "DODGE SHOCKWAVE");
  s.phase = "idle";
  s.waves.push({ r: 10, hit: false, delay: 0 });
  assert.ok(dodgeWarning(s, 12));
  assert.ok(!dodgeWarning(s, 40));
  assert.ok(!dodgeWarning(s, 8)); // already passed
});
