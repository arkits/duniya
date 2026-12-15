import test from "node:test";
import assert from "node:assert/strict";
import {
  RULES,
  createFight,
  step,
  ahead,
  facingTo,
  strikeIn,
  outsideBoss,
} from "../../../src/arenas/mill/fight.ts";

// past the boss's opening stare, so he fights straight away
function fresh(opts) {
  const f = createFight(opts);
  f.time = RULES.boss.intro;
  return f;
}

const idle = (x, z, extra = {}) => ({
  player: { x, z },
  move: { x: 0, z: 0 },
  attack: false,
  evade: false,
  ...extra,
});

function run(fight, seconds, input, dt = 1 / 60) {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt)
    events.push(
      ...step(fight, dt, typeof input === "function" ? input(fight) : input),
    );
  return events;
}

test("ahead and facingTo agree with three's rotation.y convention", () => {
  const p = ahead(0, 0, 0, 2);
  assert.ok(Math.abs(p.x) < 1e-9 && Math.abs(p.z - 2) < 1e-9);
  assert.ok(Math.abs(facingTo(0, 0, 3, 0) - Math.PI / 2) < 1e-9);
  // right of a +z facing body is -x
  assert.ok(ahead(0, 0, 0, 0, 1).x < 0);
});

test("boss waits out the intro, then walks toward a distant player", () => {
  const f = createFight({ boss: { x: 0, z: 0 } });
  run(f, RULES.boss.intro - 0.1, idle(0, 20));
  assert.equal(f.boss.state, "idle", "waits through the intro");
  assert.equal(f.boss.z, 0);
  const events = run(f, 3, idle(0, 20));
  assert.equal(f.boss.state, "walk");
  assert.ok(f.boss.z > 3, "advanced " + f.boss.z);
  assert.ok(!events.some((e) => e.type === "telegraph"));
});

test("slam is telegraphed, then lands where it was telegraphed", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  const p = idle(0, RULES.slam.reach + 1);
  const events = run(f, 2, p);
  const tele = events.find((e) => e.type === "telegraph");
  assert.equal(tele.attack, "slam");
  assert.ok(Math.abs(tele.z - RULES.slam.reach) < 0.05);
  const more = run(f, RULES.slam.duration, p);
  const impact = more.find((e) => e.type === "impact");
  assert.equal(impact.x, tele.x);
  assert.equal(impact.z, tele.z);
  assert.equal(f.player.hp, RULES.player.hp - RULES.slam.damage);
  assert.ok(more.some((e) => e.type === "playerHit"));
});

test("strikeIn counts down to the impact", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  run(f, 1.3, idle(0, 5));
  assert.equal(f.boss.state, "slam");
  const left = strikeIn(f);
  assert.ok(left > 0 && left <= RULES.slam.impact);
});

test("evading through the impact (i-frames) avoids damage and is perfect", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  const where = { x: 0, z: RULES.slam.reach };
  run(f, 1.2, idle(where.x, where.z)); // telegraph starts at ~1.2 s
  while (strikeIn(f) > 0.2) step(f, 1 / 60, idle(where.x, where.z));
  const events = run(f, 0.5, (fight) =>
    idle(where.x, where.z, { evade: fight.player.sinceEvade > 50 }),
  );
  assert.equal(f.player.hp, RULES.player.hp);
  assert.ok(events.some((e) => e.type === "perfectEvade"));
  assert.ok(f.player.focus >= RULES.player.perfectFocus);
  assert.ok(f.boss.stagger >= RULES.player.perfectStagger);
});

test("evade costs stamina, needs enough of it, and regenerates", () => {
  const f = fresh({ boss: { x: 0, z: -30 } });
  let count = 0;
  for (let i = 0; i < 10; i++) {
    const ev = step(f, 0.5, idle(0, 0, { evade: true }));
    count += ev.filter((e) => e.type === "evade").length;
  }
  assert.ok(count < 10, "stamina limits evades");
  const s = f.player.stamina;
  run(f, 2, idle(0, 0));
  assert.ok(f.player.stamina > s);
});

test("evade without direction moves away from the boss", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  const [e] = step(f, 1 / 60, idle(0, 3, { evade: true })).filter(
    (e) => e.type === "evade",
  );
  assert.ok(e.z > 0 && Math.abs(e.x) < 1e-9);
  assert.ok(f.player.evading > 0);
});

test("attacks in reach damage the boss; out of reach they whiff", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  f.boss.cooldown = 99;
  const far = run(f, 0.5, idle(0, 10, { attack: true }));
  assert.ok(far.some((e) => e.type === "whiff"));
  assert.equal(f.boss.hp, RULES.boss.hp);
  const near = run(f, 0.5, idle(0, 3, { attack: true }));
  assert.ok(near.some((e) => e.type === "bossHit"));
  assert.equal(f.boss.hp, RULES.boss.hp - RULES.player.damage);
});

test("repeated hits fill stagger, stagger stuns and boosts damage", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  f.boss.cooldown = 999;
  const hits = Math.ceil(RULES.boss.stagger / RULES.player.staggerGain) + 2;
  const events = [];
  for (let i = 0; i < hits && f.boss.state !== "stagger"; i++) {
    events.push(...step(f, 1 / 60, idle(0, 3, { attack: true })));
    events.push(...run(f, RULES.player.attackCooldown, idle(0, 3)));
    f.boss.cooldown = 999;
  }
  assert.ok(events.some((e) => e.type === "stagger"));
  assert.equal(f.boss.state, "stagger");
  const hp = f.boss.hp;
  f.player.focus = 0;
  run(f, 0.4, idle(0, 3, { attack: true }));
  assert.equal(
    hp - f.boss.hp,
    Math.round(RULES.player.damage * RULES.boss.staggerDamage),
  );
  run(f, RULES.boss.staggerTime + 0.1, idle(0, 30));
  assert.notEqual(f.boss.state, "stagger");
  assert.equal(f.boss.stagger, 0);
});

test("full focus turns the next hit into a heavy blow", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  f.boss.cooldown = 99;
  f.player.focus = 100;
  const ev = run(f, 0.3, idle(0, 3, { attack: true }));
  const hit = ev.find((e) => e.type === "bossHit");
  assert.ok(hit.heavy);
  assert.equal(
    hit.damage,
    Math.round(RULES.player.damage * RULES.player.heavy.damage),
  );
  assert.equal(f.player.focus, 0);
});

test("stomp punishes standing next to the boss", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  const ev = run(f, 3, idle(0, 3));
  const tele = ev.find((e) => e.type === "telegraph");
  assert.equal(tele.attack, "stomp");
  assert.equal(f.player.hp, RULES.player.hp - RULES.stomp.damage);
});

test("boss defeat ends the fight; player defeat resets after a delay", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  f.boss.hp = 10;
  f.boss.cooldown = 99;
  const ev = run(f, 0.3, idle(0, 3, { attack: true }));
  assert.ok(ev.some((e) => e.type === "bossDefeated"));
  assert.equal(f.outcome, "victory");
  assert.equal(f.boss.state, "dead");

  const g = fresh({ boss: { x: 0, z: 0 } });
  g.player.hp = 5;
  const ev2 = run(g, 3, idle(0, 3));
  assert.ok(ev2.some((e) => e.type === "playerDown"));
  assert.equal(g.outcome, "defeat");
  const ev3 = run(g, RULES.respawn + 0.1, idle(0, 3));
  assert.ok(ev3.some((e) => e.type === "reset"));
  assert.equal(g.outcome, null);
  assert.equal(g.player.hp, RULES.player.hp);
  assert.equal(g.boss.hp, RULES.boss.hp);
});

test("player may not stand inside the boss body", () => {
  const f = fresh({ boss: { x: 0, z: 0 } });
  assert.equal(outsideBoss(f, 0, 1), false);
  assert.equal(outsideBoss(f, 0, 3), true);
});

test("boss walking stays inside bounds", () => {
  const f = fresh({
    boss: { x: 0, z: 0 },
    bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
  });
  run(f, 10, idle(0, 60));
  assert.ok(f.boss.z <= 5);
});
