import test from "node:test";
import assert from "node:assert/strict";
import {
  DREGS,
  FULL,
  HEAL,
  PUNCH,
  REST,
  blastHarm,
  crashHarm,
  createHealth,
  fallHarm,
  knockHarm,
} from "../../src/gameplay/health.ts";
import { SWING } from "../../src/gameplay/melee.ts";
import { GRAVITY, JUMP_SPEED } from "../../src/player/jump.ts";

test("a blow costs health, and only the last one finishes the player", () => {
  const health = createHealth();
  assert.equal(health.hurt(40), false);
  assert.equal(health.left, 0.6);
  assert.ok(health.sting > 0);
  assert.equal(health.hurt(60), true);
  assert.equal(health.left, 0);
  assert.equal(health.hurt(10), false, "nobody dies twice");
  health.step(60);
  assert.equal(health.left, 0, "the dead do not heal");
  health.reset();
  assert.equal(health.left, 1);
});

test("nothing happens for a blow without harm", () => {
  const health = createHealth();
  for (const amount of [0, -5, NaN]) assert.equal(health.hurt(amount), false);
  assert.equal(health.left, 1);
  assert.equal(health.sting, 0);
});

test("health comes back after a rest, and another blow restarts the wait", () => {
  const health = createHealth(),
    wait = (s) => {
      for (let t = 0; t < s * 60; t++) health.step(1 / 60);
    };
  health.hurt(50);
  wait(REST - 0.5);
  assert.equal(health.left, 0.5);
  health.hurt(10);
  wait(REST - 0.5);
  assert.equal(health.left, 0.4);
  wait(0.5 + 2);
  assert.ok(Math.abs(health.left - (40 + 2 * HEAL) / FULL) < 0.01);
  wait(60);
  assert.equal(health.left, 1);
});

test("punches are counted once, not again as a knock", () => {
  assert.equal(knockHarm(SWING.force * 1.35), 0);
  assert.ok(FULL / PUNCH > 10, "a fight gives time to run");
});

test("slow bumps and jumps are free, hard ones are not", () => {
  const drop = (height) => fallHarm(Math.sqrt(2 * GRAVITY * height));
  assert.equal(fallHarm(JUMP_SPEED), 0);
  assert.equal(drop(2.9), 0);
  assert.ok(drop(6) > 20 && drop(6) < FULL);
  assert.ok(drop(15) >= FULL);
  assert.equal(crashHarm(8), 0);
  assert.ok(crashHarm(20) > 30 && crashHarm(20) < FULL);
  assert.ok(knockHarm(10) < FULL && knockHarm(20) >= FULL);
});

test("an explosion hurts most up close and not at all out of reach", () => {
  assert.ok(blastHarm(0, 9, 1) >= FULL);
  assert.ok(blastHarm(2, 9, 1) > blastHarm(5, 9, 1));
  assert.ok(blastHarm(2, 9, 0.6) < blastHarm(2, 9, 1));
  assert.equal(blastHarm(9, 9, 1), 0);
  assert.equal(blastHarm(20, 9, 1), 0);
});

test("food heals at once, and a bad stomach never kills", () => {
  const health = createHealth();
  health.hurt(80);
  health.feed(30);
  assert.equal(health.left, 0.5);
  health.feed(500);
  assert.equal(health.left, 1);
  for (let i = 0; i < 20; i++) health.sap(15);
  assert.equal(health.left, DREGS / FULL);
  health.step(REST - 0.1);
  assert.equal(health.left, DREGS / FULL, "it takes a while to get over");
  // Somebody already worse off is left as they were.
  health.hurt(DREGS - 4);
  health.sap(15);
  assert.equal(health.left, 4 / FULL);
  health.hurt(FULL);
  health.feed(50);
  assert.ok(health.dead, "no vada pav brings back the dead");
});
