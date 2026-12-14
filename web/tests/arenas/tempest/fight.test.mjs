import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIG,
  WALL_X,
  createFight,
  stepFight,
  waveFront,
  bossAction,
  telegraph,
  enraged,
  bossFraction,
} from "../../../src/arenas/tempest/fight.js";

const near = { x: WALL_X - 4, z: -10 }; // on the promenade, 4 m from the wall
const run = (s, seconds, input = near, dt = 1 / 60) => {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt)
    events.push(...stepFight(s, dt, input));
  return events;
};
const types = (events) => events.map((e) => e.type);
const until = (s, type, input = near) => {
  for (let i = 0; i < 6000; i++) {
    const ev = stepFight(s, 1 / 60, input);
    if (ev.some((e) => e.type === type)) return ev;
  }
  throw new Error("never saw " + type);
};

test("bolts damage the titan only within range and respect the cooldown", () => {
  const s = createFight();
  let ev = stepFight(s, 0.016, { ...near, attack: true });
  assert.ok(types(ev).includes("boss-hit"));
  assert.equal(s.bossHp, CONFIG.bossMaxHp - CONFIG.boltDamage);
  ev = stepFight(s, 0.016, { ...near, attack: true });
  assert.ok(!types(ev).includes("bolt"), "cooldown blocks a second bolt");
  const far = createFight();
  ev = stepFight(far, 0.016, { x: -80, z: 0, attack: true });
  assert.deepEqual(
    ev.find((e) => e.type === "bolt"),
    { type: "bolt", hit: false, heavy: false },
  );
  assert.equal(far.bossHp, CONFIG.bossMaxHp);
});

test("a full storm charge triples the next bolt and staggers the boss", () => {
  const s = createFight();
  s.charge = 1;
  const ev = stepFight(s, 0.016, { ...near, attack: true });
  assert.equal(
    ev.find((e) => e.type === "boss-hit").amount,
    CONFIG.boltDamage * 3,
  );
  assert.equal(s.charge, 0);
  assert.equal(bossAction(s), "stagger");
});

test("the wave is telegraphed, then hurts a grounded player it sweeps over", () => {
  const s = createFight();
  s.next = 1; // pattern[1] is the wave
  const tele = until(s, "wave-telegraph");
  assert.ok(tele);
  assert.equal(bossAction(s), "slam");
  run(s, CONFIG.waveTelegraph * 0.5);
  assert.ok(telegraph(s) > 0.4 && telegraph(s) < 0.7);
  const ev = run(s, CONFIG.waveTelegraph + CONFIG.waveTravel);
  assert.ok(types(ev).includes("wave-launch"));
  assert.equal(ev.filter((e) => e.type === "player-hit").length, 1);
  assert.equal(s.playerHp, CONFIG.playerMaxHp - CONFIG.waveDamage);
  assert.equal(s.phase, "idle");
});

test("jumping or dashing through the wave avoids damage", () => {
  for (const mode of ["jump", "dash"]) {
    const s = createFight();
    s.next = 1;
    until(s, "wave-telegraph");
    until(s, "wave-launch");
    const events = [];
    let dashed = false;
    for (let i = 0; i < 200; i++) {
      // react as the front closes in on the player
      const close = s.wave && s.wave.front > WALL_X - near.x - 3;
      const input = {
        ...near,
        airborne: mode === "jump" && close,
        dash: mode === "dash" && close && !dashed,
      };
      if (input.dash) dashed = true;
      events.push(...stepFight(s, 1 / 60, input));
    }
    assert.equal(s.playerHp, CONFIG.playerMaxHp, mode);
    assert.ok(
      events.some((e) => e.type === "dodged" && e.source === "wave"),
      mode,
    );
  }
});

test("the wave cannot reach a player standing far inland", () => {
  const s = createFight();
  s.next = 1;
  const far = { x: WALL_X - CONFIG.waveReach - 3, z: 0 };
  until(s, "wave-launch", far);
  until(s, "wave-spent", far);
  assert.equal(s.playerHp, CONFIG.playerMaxHp);
});

test("waveFront eases from the wall to its reach", () => {
  assert.equal(waveFront(CONFIG, 0), CONFIG.waveStart);
  assert.equal(waveFront(CONFIG, CONFIG.waveTravel), CONFIG.waveReach);
  assert.ok(
    waveFront(CONFIG, CONFIG.waveTravel / 2) >
      (CONFIG.waveStart + CONFIG.waveReach) / 2,
  );
});

test("lightning strikes the marked spot; moving away dodges it", () => {
  const stay = createFight();
  const mark = until(stay, "strike-telegraph");
  assert.deepEqual(
    mark.find((e) => e.type === "strike-telegraph"),
    { type: "strike-telegraph", ...near },
  );
  assert.equal(bossAction(stay), "sweep");
  until(stay, "strike");
  assert.equal(stay.playerHp, CONFIG.playerMaxHp - CONFIG.strikeDamage);

  const move = createFight();
  until(move, "strike-telegraph");
  until(move, "strike", { x: near.x - 6, z: near.z });
  assert.equal(move.playerHp, CONFIG.playerMaxHp);
});

test("dash costs stamina and cannot be spammed", () => {
  const s = createFight();
  let dashes = 0;
  for (let i = 0; i < 30; i++)
    dashes += stepFight(s, 1 / 60, { ...near, dash: true }).filter(
      (e) => e.type === "dash",
    ).length;
  assert.ok(dashes >= 1 && dashes <= 3, String(dashes));
  assert.ok(s.stamina < 1);
});

test("the titan enrages at half health and attacks more often", () => {
  const s = createFight();
  s.bossHp = CONFIG.bossMaxHp * 0.4;
  assert.ok(enraged(s));
  until(s, "strike-telegraph");
  until(s, "strike");
  assert.equal(s.rest, CONFIG.enragedRest);
});

test("defeating the titan ends the fight; losing resets it", () => {
  const win = createFight();
  win.bossHp = CONFIG.boltDamage;
  const ev = stepFight(win, 0.016, { ...near, attack: true });
  assert.ok(types(ev).includes("boss-down"));
  assert.equal(bossAction(win), "defeated");
  assert.equal(bossFraction(win), 0);
  assert.deepEqual(run(win, 10), [], "no more attacks once he falls");

  const lose = createFight();
  lose.playerHp = 1;
  until(lose, "player-down");
  assert.equal(lose.phase, "lost");
  until(lose, "reset");
  assert.equal(lose.playerHp, CONFIG.playerMaxHp);
  assert.equal(lose.bossHp, CONFIG.bossMaxHp);
});
