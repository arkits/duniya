import test from "node:test";
import assert from "node:assert/strict";
import { createSim, POSE } from "../../src/crowd/crowd-ai.ts";
import {
  clusterOf,
  createStare,
  staredAt,
  temperOf,
  TEMPERS,
} from "../../src/crowd/stare.ts";

const lcg = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const DT = 1 / 60;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The player stands at the origin with the camera behind them, facing +z
// unless `yaw` says otherwise.
const looking = (yaw = 0, speed = 0) => ({
  eye: { x: -3 * Math.sin(yaw), y: 1.9, z: -3 * Math.cos(yaw) },
  dir: { x: Math.sin(yaw), y: -0.08, z: Math.cos(yaw) },
  at: { x: 0, y: 0.11, z: 0 },
  speed,
});
function world(seed = 5) {
  const sim = createSim({ rnd: lcg(seed) });
  const stare = createStare({ people: () => sim.active, rnd: lcg(seed + 1) });
  const run = (seconds, gaze, each) => {
    for (let t = 0; t < seconds - DT / 2; t += DT) {
      stare.update(DT, gaze);
      sim.update(DT, { x: 0, z: 0 });
      each?.(t);
    }
  };
  run(DT, null);
  return { sim, run };
}
// A number that gives one person alone, or a whole circle, the temper wanted.
function tempered(name, members) {
  for (let g = 0.01; g < 6.28; g += 0.013) {
    members.forEach((a, i) => (a.gesture = (g + i * 0.77) % 6.28));
    if (temperOf(members).name === name) return temperOf(members);
  }
  assert.fail("no " + name);
}
const facing = (a) =>
  Math.abs(wrap(Math.atan2(-a.x, -a.z) - a.yaw - (a.regard?.head ?? 0)));

test("somebody stared at from close by turns round after about a second", () => {
  for (const { name } of TEMPERS) {
    const { sim, run } = world();
    // With their back to the player.
    const a = sim.add({ x: 0.1, z: 2.5, yaw: 0.4 });
    const { patience } = tempered(name, [a]);
    run(patience - 0.1, looking());
    assert.ok(!a.regard, name + " has not noticed yet");
    let best = Infinity;
    run(3, looking(), () => a.regard && (best = Math.min(best, facing(a))));
    assert.ok(best < 0.45, `${name} looks back, ${best} rad off`);
  }
});

test("nobody minds a glance, someone walking past, or a stare from afar", () => {
  const { sim, run } = world();
  const a = sim.add({ x: 0, z: 2.5, yaw: 0 });
  const far = sim.add({ x: 8, z: 0, yaw: 1.5 });
  tempered("bold", [a]);
  for (let i = 0; i < 5; i++) {
    run(0.5, looking());
    run(0.5, looking(Math.PI));
  }
  run(3, looking(0, 1.85));
  run(3, looking(Math.PI / 2));
  run(3, null);
  assert.ok(!a.regard && !far.regard);
});

test("they go back to what they were doing once the player looks away", () => {
  const { sim, run } = world();
  const a = sim.add({ x: 0, z: 2.5, yaw: 0.2, role: "police" });
  tempered("bold", [a]);
  run(4, looking());
  assert.ok(a.regard && facing(a) < 0.1);
  run(8, looking(Math.PI));
  assert.ok(!a.regard);
  assert.ok(Math.abs(wrap(a.yaw - 0.2)) < 0.05, "facing as before");
});

test("a circle catches on one after another and falls silent", () => {
  const { sim, run } = world();
  const friends = [0, 1, 2].map((k) => {
    const t = (k / 3) * Math.PI * 2;
    return sim.add({
      x: Math.sin(t) * 0.66,
      z: 2.8 + Math.cos(t) * 0.66,
      yaw: t + Math.PI,
      role: "group",
    });
  });
  sim.talkGroup(friends);
  const stranger = sim.add({ x: 1.5, z: 3, yaw: 0 });
  tempered("bold", friends);
  const when = friends.map(() => null);
  run(6, looking(), (t) =>
    friends.forEach((a, i) => a.regard && (when[i] ??= t)),
  );
  assert.ok(when.every((t) => t != null));
  assert.equal(new Set(when).size, 3);
  assert.ok(friends.every((a) => facing(a) < 0.15 && !a.talking));
  assert.ok(!stranger.regard, "not one of them");
});

test("every cluster has its own temper, whoever is looked at first", () => {
  const { sim } = world(9);
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const pair = [0, 1].map((k) => sim.add({ x: i * 5, z: k, yaw: 0 }));
    const names = pair.map((a) => temperOf(clusterOf(a, sim.agents)).name);
    assert.equal(names[0], names[1]);
    seen.add(names[0]);
  }
  assert.equal(seen.size, TEMPERS.length);
});

test("the shy only peek, the bold hold the player's eye", () => {
  const watched = (name) => {
    const { sim, run } = world();
    const a = sim.add({ x: 0, z: 2.5, yaw: 2.6 });
    tempered(name, [a]);
    let frames = 0,
      times = 0,
      before = false;
    run(12, looking(), () => {
      if (a.regard) frames++;
      if (a.regard && !before) times++;
      before = !!a.regard;
    });
    return { seconds: frames * DT, times };
  };
  const bold = watched("bold"),
    shy = watched("shy");
  assert.ok(bold.seconds > 10 && bold.times === 1, JSON.stringify(bold));
  assert.ok(shy.seconds < 7 && shy.times > 2, JSON.stringify(shy));
});

test("those who sit or work turn only the head, and not through their back", () => {
  const { sim, run } = world();
  const vendor = sim.add({
    x: 0,
    z: 2.5,
    yaw: 2.2,
    role: "vendor",
    pose: POSE.vend,
  });
  tempered("bold", [vendor]);
  run(3, looking());
  assert.ok(vendor.regard.head > 0.5 && vendor.regard.chest > 0.2);
  assert.equal(vendor.yaw, 2.2);

  const other = world();
  const sitter = other.sim.add({ x: 0, z: 2.5, yaw: 0, pose: POSE.sit });
  tempered("bold", [sitter]);
  other.run(3, looking());
  assert.ok(!sitter.regard);
});

test("a bold walker stops for it and then walks on", () => {
  const { sim, run } = world();
  const a = sim.add({
    x: 0,
    z: 3,
    yaw: 0,
    mode: "wander",
    pose: POSE.walk,
    home: { x: 0, z: 30, r: 2 },
    speed: 0.5,
  });
  tempered("bold", [a]);
  run(2.6, looking());
  assert.ok(a.regard?.stop && !a.moving && a.pose === POSE.talk);
  assert.ok(facing(a) < 0.2);
  const { z } = a;
  run(8, looking(Math.PI));
  assert.ok(!a.regard && a.z > z + 1, "on their way again");
});

test("a fright ends it at once", () => {
  const { sim, run } = world();
  const a = sim.add({ x: 0, z: 2.5, yaw: 0 });
  tempered("bold", [a]);
  run(3, looking());
  assert.ok(a.regard);
  sim.strike(a, 0, 1, 2);
  run(DT, looking());
  assert.ok(!a.regard);
});

test("the one nearest the middle of the view is meant", () => {
  const { sim } = world();
  const left = sim.add({ x: 0.9, z: 2.5 }),
    middle = sim.add({ x: 0.1, z: 3 });
  sim.add({ x: 0, z: -1.5 }); // between the camera and the player
  assert.equal(staredAt(looking(), sim.agents), middle);
  assert.equal(staredAt(looking(0.32), sim.agents), left);
  assert.equal(staredAt(looking(Math.PI / 2), sim.agents), null);
});
