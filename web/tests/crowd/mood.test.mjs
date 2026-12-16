import test from "node:test";
import assert from "node:assert/strict";
import { createSim, POSE } from "../../src/crowd/crowd-ai.ts";
import {
  provokeCommuter,
  startCommute,
  stepCommute,
  stepUpset,
} from "../../src/crowd/commuters.ts";
import {
  ATTACKERS,
  calm,
  createMood,
  MOB,
  provoke,
  swingOf,
  witness,
} from "../../src/crowd/mood.ts";
import { SWING } from "../../src/gameplay/melee.ts";

const lcg = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const site = {
  height: () => 0,
  clear: (x, z, r = 0.3) => Math.abs(x) < 40 - r && Math.abs(z) < 40 - r,
};
const dt = 1 / 60;
function run(sim, seconds, player, each) {
  for (let t = 0; t < seconds; t += dt) {
    sim.update(dt, player, false);
    each?.(t);
  }
}
function bystander(sim, x, z, temper = 0.5, more = {}) {
  const a = sim.add({ x, z, site, ...more });
  a.mood.temper = temper;
  calm(a.mood); // full nerve for the new temper
  return a;
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("somebody who is punched squares up, chases and hits back", () => {
  const sim = createSim({ rnd: lcg(5) });
  const a = bystander(sim, 0, 1);
  const player = { x: 0, z: 0 };
  run(sim, 0.5, player);
  assert.equal(a.mood.state, "calm");
  sim.strike(a, 0, 1, 2.1);
  assert.equal(a.mood.state, "angry");
  assert.equal(a.mode, "stagger", "reels from the blow first");
  // The player backs away: they follow.
  player.z = -6;
  const hands = new Set();
  let blows = 0;
  run(sim, 6, player, () => {
    if (swingOf(a.mood)) hands.add(swingOf(a.mood).hand);
    for (const b of sim.blows) {
      blows++;
      assert.equal(b, a);
      assert.ok(distance(a, player) < SWING.reach);
      const bearing = Math.atan2(player.x - a.x, player.z - a.z);
      assert.ok(Math.cos(bearing - a.yaw) > 0.8, "faces the player");
    }
  });
  assert.equal(a.mode, "fight");
  assert.ok(blows >= 2, blows + " blows");
  assert.deepEqual([...hands].sort(), ["Left", "Right"]);
});

test("they cool down when the player gets away, and go back", () => {
  const sim = createSim({ rnd: lcg(6) });
  const a = bystander(sim, 0, 1);
  const player = { x: 0, z: 0 };
  run(sim, 0.2, player);
  sim.strike(a, 0, 1, 2.1);
  run(sim, 3, player);
  player.x = 38;
  player.z = -38;
  run(sim, 25, player);
  assert.equal(a.mood.state, "calm");
  assert.equal(a.mode, "idle");
  assert.ok(distance(a, a.anchor) < 0.4);
});

test("someone floored gets up angry, and flees once they have had enough", () => {
  const sim = createSim({ rnd: lcg(7) });
  const a = bystander(sim, 0, 1, 0.5);
  const player = { x: 0, z: 0 };
  run(sim, 0.2, player);
  sim.strike(a, 0, 1, 5.6);
  assert.equal(a.mode, "fallen");
  run(sim, 7, player);
  assert.equal(a.mode, "fight");
  sim.strike(a, 0, 1, 5.6);
  run(sim, 7, player);
  assert.equal(a.mode, "fight");
  sim.strike(a, 0, 1, 5.6);
  assert.equal(a.mood.state, "afraid");
  let furthest = 0,
    blows = 0;
  run(sim, 25, player, () => {
    furthest = Math.max(furthest, distance(a, player));
    blows += sim.blows.length;
  });
  assert.ok(furthest > 8, "ran " + furthest);
  assert.equal(blows, 0);
  assert.equal(a.mood.state, "calm");
});

test("children run rather than fight", () => {
  const sim = createSim({ rnd: lcg(8) });
  const a = bystander(sim, 0, 1, 1);
  a.mood.young = true;
  run(sim, 0.2, { x: 0, z: 0 });
  sim.strike(a, 0, 1, 2.1);
  assert.equal(a.mood.state, "afraid");
});

test("friends join in, the timid run and a crowd takes turns", () => {
  const sim = createSim({ rnd: lcg(9) });
  const friends = [
    bystander(sim, 0, 1.2),
    bystander(sim, 0.9, 1.9),
    bystander(sim, -0.9, 1.9),
  ];
  sim.talkGroup(friends);
  const timid = bystander(sim, 3, 3, 0.05),
    steady = bystander(sim, -3.5, 3.5, 0.5);
  const hot = Array.from({ length: 9 }, (_, i) =>
    bystander(sim, -4 + i, 5, 0.95),
  );
  const player = { x: 0, z: 0 };
  run(sim, 0.2, player);
  sim.strike(friends[0], 0, 1, 2.1);
  assert.ok(friends.every((a) => a.mood.state === "angry"));
  assert.equal(timid.mode, "flee");
  assert.equal(steady.mood.state, "calm");
  assert.ok(hot.filter((a) => a.mood.state === "angry").length <= MOB);
  let most = 0,
    blows = 0;
  run(sim, 8, player, () => {
    const swinging = sim.agents.filter((a) => a.mood.brawl.current).length;
    most = Math.max(most, swinging);
    blows += sim.blows.length;
  });
  assert.ok(blows > 4);
  // A swing under way is finished even if someone else has stepped closer.
  assert.ok(most <= ATTACKERS + 1, most + " at once");
});

test("nobody swings at a car, a player on the ground or after settling", () => {
  const sim = createSim({ rnd: lcg(10) });
  const a = bystander(sim, 0, 1.2);
  const player = { x: 0, z: 0 };
  run(sim, 0.2, player);
  sim.strike(a, 0, 1, 2.1);
  sim.player.down = true;
  run(sim, 3, player, () => assert.equal(sim.blows.length, 0));
  sim.player.down = false;
  sim.settle();
  run(sim, 4, player, () => assert.equal(sim.blows.length, 0));
  assert.notEqual(a.mode, "fight");
  sim.strike(a, 0, 1, 2.1);
  for (let t = 0; t < 6; t += dt) {
    sim.update(dt, player, true);
    assert.equal(sim.blows.length, 0);
  }
  assert.equal(a.mood.state, "calm", "gives up on the car");
});

test("a brush from the player makes nobody angry", () => {
  const sim = createSim({ rnd: lcg(11) });
  const a = bystander(sim, 0, 1);
  run(sim, 0.2, { x: 0, z: 0 });
  sim.impact(a, 0, 1, 2);
  assert.equal(a.mood.state, "calm");
});

test("gunfire scares off a fighter, and the dead stay out of it", () => {
  const sim = createSim({ rnd: lcg(12) });
  const a = bystander(sim, 0, 1.2),
    b = bystander(sim, 2, 2);
  const player = { x: 0, z: 0 };
  run(sim, 0.2, player);
  sim.strike(a, 0, 1, 2.1);
  run(sim, 2, player);
  sim.shotDown(b, 0, 1);
  assert.equal(a.mode, "flee");
  assert.equal(witness(createMood(1), { distance: 30 }), false);
  sim.strike(b, 0, 1, 2);
  assert.equal(b.mode, "fallen");
  assert.equal(b.mood.state, "calm");
});

test("nerve runs out with the blows taken and returns with calm", () => {
  const m = createMood(3.3);
  m.temper = 0;
  calm(m);
  provoke(m, 5.6);
  assert.equal(m.state, "angry");
  provoke(m, 5.6);
  assert.equal(m.state, "afraid");
  calm(m);
  provoke(m, 5.6);
  assert.equal(m.state, "angry");
});

test("a commuter fights back, then returns to the footpath", () => {
  for (const dir of [0, 1]) {
    const h = {
      dir,
      root: {
        position: { x: 10, y: 0, z: 5 },
        rotation: { y: 0 },
        userData: {},
      },
    };
    startCommute(h, 3);
    h.mood.temper = 0.5;
    calm(h.mood);
    const player = { x: 7, z: 5 };
    provokeCommuter(h, 2.1);
    let blows = 0,
      t = 0;
    for (; t < 60 && h.left; t += dt) {
      if (t > 8) player.x = -40;
      const s = stepUpset(h, dt, player, {}, () => true);
      if (s?.blow) {
        blows++;
        assert.ok(distance(h.root.position, player) < SWING.reach);
      }
    }
    assert.ok(blows >= 2, blows + " blows");
    assert.equal(h.left, null);
    assert.ok(Math.abs(h.root.position.x - h.lane) < 0.6);
    assert.equal(
      stepCommute(h, dt, { x: 60, z: 60 }, [h], [], () => true),
      !!dir,
    );
  }
});

test("a chase steps round anything solid", () => {
  const sim = createSim({ rnd: lcg(13) });
  const walled = {
    height: () => 0,
    clear: (x, z, r = 0.3) => !(Math.abs(x) < 2 + r && Math.abs(z - 4) < 1 + r),
  };
  const a = bystander(sim, 0, 7, 0.9, { site: walled });
  const player = { x: 0, z: 1 };
  run(sim, 0.2, player);
  sim.strike(a, 0, 1, 2.1);
  let blows = 0;
  run(sim, 12, player, () => {
    assert.ok(walled.clear(a.x, a.z, 0.1));
    blows += sim.blows.length;
  });
  assert.ok(blows > 0);
  assert.ok([POSE.talk, POSE.walk].includes(a.pose));
});
