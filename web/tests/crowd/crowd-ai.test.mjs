import test from "node:test";
import assert from "node:assert/strict";
import {
  createSim,
  isStriding,
  POSE,
  RUN_STRIDE,
} from "../../src/crowd/crowd-ai.ts";
import {
  bridgeCircuit,
  crossings,
  deckClear,
  followBridge,
  onBridge,
} from "../../src/world/open/footbridges.ts";

const lcg = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

// A 40 m square plaza with a few solid boxes.
function plaza(boxes = []) {
  return {
    height: () => 0.2,
    clear(x, z, r = 0.3) {
      if (x - r < -20 || x + r > 20 || z - r < -20 || z + r > 20) return false;
      for (const [x0, x1, z0, z1] of boxes)
        if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return false;
      return true;
    },
  };
}
const away = { x: 0, z: 55 };
function run(sim, seconds, player = away, each) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    sim.update(dt, typeof player === "function" ? player(t) : player);
    each?.(t);
  }
}

test("walkers keep walking round obstacles and never freeze mid-stride", () => {
  const boxes = [
    [-6, 6, -1, 1],
    [-15, -12, 5, 12],
    [10, 13, -14, -8],
  ];
  const site = plaza(boxes);
  const sim = createSim({ rnd: lcg(3) });
  const walkers = [];
  for (let i = 0; i < 40; i++) {
    const x = -18 + (i % 8) * 4.6,
      z = -18 + Math.floor(i / 8) * 8.5;
    if (!site.clear(x, z, 0.5)) continue;
    walkers.push(
      sim.add({
        x,
        z,
        site,
        role: "walker",
        mode: "wander",
        pose: POSE.walk,
        home: { x0: -19, x1: 19, z0: -19, z1: 19 },
      }),
    );
  }
  const travelled = walkers.map(() => 0),
    last = walkers.map((a) => ({ x: a.x, z: a.z }));
  let frozen = 0,
    frames = 0;
  run(sim, 30, away, () => {
    walkers.forEach((a, i) => {
      travelled[i] += Math.hypot(a.x - last[i].x, a.z - last[i].z);
      last[i] = { x: a.x, z: a.z };
      assert.ok(
        site.clear(a.x, a.z, 0.12),
        `walker inside a wall at ${a.x},${a.z}`,
      );
      frames++;
      if (a.pose === POSE.walk && !a.moving) frozen++;
      assert.ok(Math.abs(a.y - 0.2) < 1e-9);
    });
  });
  for (const d of travelled) assert.ok(d > 12, "walked only " + d.toFixed(1));
  assert.ok(frozen / frames < 0.02, "frozen stride frames " + frozen);
  const paused = walkers.filter((a) => a.mode === "pause").length;
  assert.ok(paused < walkers.length / 2);
});

test("a walker finds its way round a wall to a goal", () => {
  const site = plaza([[-8, 8, -1, 1]]);
  const sim = createSim({ rnd: lcg(9) });
  const a = sim.add({ x: 0, z: -10, site, anchor: false });
  sim.goto(a, 0, 10, { yaw: 1, pose: POSE.phone });
  run(sim, 40, away, () => assert.ok(site.clear(a.x, a.z, 0.12)));
  assert.equal(a.mode, "idle");
  assert.ok(Math.hypot(a.x, a.z - 10) < 0.01);
  assert.equal(a.pose, POSE.phone);
});

test("people walking at each other in a corridor pass without colliding", () => {
  const site = plaza([
    [-20, 20, -20, -1.4],
    [-20, 20, 1.4, 20],
  ]);
  const sim = createSim({ rnd: lcg(4) });
  const a = sim.add({ x: -12, z: 0.1, site, anchor: false });
  const b = sim.add({ x: 12, z: -0.1, site, anchor: false });
  sim.goto(a, 12, 0);
  sim.goto(b, -12, 0);
  let closest = Infinity;
  run(sim, 40, away, () => {
    closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
  });
  assert.equal(a.mode, "idle");
  assert.equal(b.mode, "idle");
  assert.ok(closest > 0.4, "closest " + closest);
});

test("a walking group moves together and stops to chat", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(12) });
  const members = [0, 1, 2].map((i) =>
    sim.add({ x: -10 + i * 0.7, z: -10, site }),
  );
  const g = sim.walkGroup(members, { home: { r: 15, x: 0, z: 0 } });
  let spread = 0,
    paused = false;
  const start = { x: g.x, z: g.z };
  let path = 0,
    prev = { ...start };
  run(sim, 60, away, (t) => {
    if (t > 3)
      for (const m of members)
        spread = Math.max(spread, Math.hypot(m.x - g.x, m.z - g.z));
    if (g.pause > 0) paused = true;
    path += Math.hypot(g.x - prev.x, g.z - prev.z);
    prev = { x: g.x, z: g.z };
  });
  assert.ok(path > 20, "group walked " + path);
  assert.ok(spread < 2.6, "spread " + spread);
  assert.ok(paused, "never stopped to chat");
});

test("photographer and posers take turns: pose, check the phone, pose again", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(21) });
  const ph = sim.add({ x: 0, z: 0, yaw: 0, site });
  const posers = [-0.5, 0.5].map((x) =>
    sim.add({ x, z: 3.6, yaw: Math.PI, site }),
  );
  sim.photoGroup(ph, posers);
  const seen = new Set(),
    struck = new Set();
  run(sim, 40, { x: 30, z: 30 }, () => {
    seen.add(ph.pose);
    for (const p of posers)
      if (p.pose >= POSE.pose && p.pose < POSE.pose + 3) {
        struck.add(p.pose);
        if (ph.pose === POSE.photo && p.mode === "idle") {
          const face = Math.atan2(ph.x - p.x, ph.z - p.z);
          const d = Math.abs(
            ((p.yaw - face + 9 * Math.PI) % (2 * Math.PI)) - Math.PI,
          );
          assert.ok(d < 0.6, "poser not facing the camera");
        }
      }
  });
  assert.ok(seen.has(POSE.photo) && seen.has(POSE.phone));
  assert.ok(struck.size >= 2, "poses " + [...struck]);
  assert.equal(ph.role, "photographer");
  assert.equal(posers[0].role, "poser");
});

test("impact knocks people over or makes them stagger, then they go back", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(5) });
  const a = sim.add({ x: 0, z: 0, yaw: 0, site, pose: 1 });
  const b = sim.add({ x: 1, z: 0, yaw: -Math.PI / 2, site, pose: 2 });
  sim.talkGroup([a, b]);
  run(sim, 0.5, away);
  sim.impact(a, -1, 0, 6);
  assert.equal(a.mode, "fallen");
  assert.equal(a.pose, POSE.lounge);
  assert.ok(b.look?.who === a, "friend looks at the victim");
  run(sim, 0.8, away);
  assert.ok(a.x < -1, "pushed along the impact " + a.x);
  assert.equal(a.pose, POSE.lounge);
  run(sim, 15, away);
  assert.equal(a.mode, "idle");
  assert.ok(Math.hypot(a.x, a.z) < 0.01, "back on the spot");
  assert.ok(a.pose <= 2, "back to chatting " + a.pose);
  sim.impact(b, 0, 1, 1.5);
  assert.equal(b.mode, "stagger");
  assert.equal(b.pose, POSE.flinch);
  run(sim, 0.4, away);
  assert.ok(b.z > 0.2);
});

test("seated people topple at lower speeds and sit back down", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(6) });
  const a = sim.add({ x: 2, z: 2, site, pose: POSE.sit, lift: 0.025 });
  run(sim, 0.2, away);
  assert.ok(a.seated && Math.abs(a.y - 0.225) < 1e-9);
  sim.impact(a, 1, 0, 2);
  assert.equal(a.pose, POSE.lounge);
  run(sim, 20, away);
  assert.equal(a.pose, POSE.sit);
  assert.ok(Math.hypot(a.x - 2, a.z - 2) < 0.01);
});

test("writing x and z moves an agent; standing people drift back to their friends", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(7) });
  const a = sim.add({ x: 0, z: 0, site, pose: 0 });
  run(sim, 0.2, away);
  a.x = 1.5;
  sim.update(1 / 60, away);
  assert.ok(a.x > 1.4, "write kept");
  run(sim, 12, away);
  assert.ok(Math.hypot(a.x, a.z) < 0.01);
});

test("standing people make way for the player and come back after", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(8) });
  const a = sim.add({ x: 0, z: 0, yaw: 0, site, pose: 0 });
  // Walk up to them at 1.4 m/s and stop 0.4 m short.
  run(sim, 6, (t) => ({ x: 0, z: Math.min(-0.4, -6 + t * 1.4) }));
  assert.ok(Math.hypot(a.x, a.z + 0.4) > 0.9, "did not step aside");
  run(sim, 20, (t) => ({ x: 0, z: -0.4 - Math.min(10, t * 1.4) }));
  assert.ok(Math.hypot(a.x, a.z) < 0.01, "did not return");
});

test("people jump out of the way of a fast vehicle", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(10) });
  const a = sim.add({ x: 0.3, z: 0, site, pose: 0 });
  let dodged = false,
    minGap = Infinity;
  run(
    sim,
    2.2,
    (t) => ({ x: 0, z: -14 + t * 11 }),
    () => {
      dodged ||= a.mode === "dodge";
    },
  );
  // Re-run the pass and measure: the agent should be off the line.
  assert.ok(dodged);
  assert.ok(Math.abs(a.x) > 1.2, "still in the path " + a.x);
  minGap = Math.abs(a.x);
  assert.ok(minGap > 1.2);
});

test("agents far from the player are left alone", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(11) });
  const a = sim.add({
    x: 0,
    z: 0,
    site,
    mode: "wander",
    home: { r: 10, x: 0, z: 0 },
  });
  run(sim, 3, { x: 0, z: 300 });
  assert.equal(a.x, 0);
  assert.equal(a.z, 0);
});

test("people standing alone fidget, glance about, check phones and stroll", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(21) });
  const people = Array.from({ length: 8 }, (_, i) =>
    sim.add({ x: -14 + i * 4, z: 0, yaw: 0, site, pose: 0 }),
  );
  sim.add({ x: -16, z: -8, site, mode: "wander", home: { r: 12, x: 0, z: 0 } });
  const did = new Set();
  run(sim, 60, away, () => {
    for (const a of people) {
      if (a.rest === POSE.phone) did.add("phone");
      if (a.mode === "goto" || a.mode === "linger") did.add("stroll");
      if (Math.abs(a.face) > 0.05) did.add("turn");
      if (a.rest !== 0 && a.rest <= 2) did.add("stance");
      if (a.glanceAt) did.add("glance");
    }
  });
  for (const k of ["phone", "stroll", "turn", "stance", "glance"])
    assert.ok(did.has(k), "never " + k + ": " + [...did]);
  // They wander back to where they belong.
  run(sim, 40, away, () => {
    for (const a of people) a.fidget = 99;
  });
  for (const a of people)
    assert.ok(Math.hypot(a.x - a.anchor.x, a.z - a.anchor.z) < 0.7);
});

test("a chat takes turns: one speaks, the others look at them", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(22) });
  const g = [0, 1, 2].map((i) => sim.add({ x: i * 0.9, z: 0, site, pose: i }));
  sim.talkGroup(g);
  const speakers = new Set();
  run(sim, 30, away, () => {
    const on = g.filter((m) => m.talking);
    assert.ok(on.length <= 1);
    if (on[0]) speakers.add(on[0]);
  });
  assert.ok(speakers.size >= 2);
  assert.ok(g.some((m) => g.includes(m.glanceAt?.who)));
});

test("a shove makes people step and lean instead of sliding", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(23) });
  const a = sim.add({ x: 0, z: 0, yaw: 0, site, pose: 0 });
  run(sim, 0.5, away);
  let stepped = false,
    lean = 0,
    phase = a.phase;
  for (let i = 0; i < 30; i++) {
    a.x += 0.02; // pushed sideways by the physics
    sim.update(1 / 60, away);
    stepped ||= a.pose === POSE.walk && a.phase !== phase;
    lean = Math.max(lean, a.tiltX);
  }
  assert.ok(stepped, "feet move with the push");
  assert.ok(lean > 0.02, "leans with the push " + lean);
  run(sim, 3, away);
  assert.ok(Math.abs(a.tiltX) < 0.01 && Math.abs(a.tiltZ) < 0.01, "settles");
  assert.notEqual(a.pose, POSE.walk);
});

test("light bumps turn people round; sprint hits can knock them down", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(24) });
  const a = sim.add({ x: 0, z: 0, yaw: 0, site, pose: 2 });
  run(sim, 0.2, away);
  sim.impact(a, 0, 1, 0.8);
  assert.equal(a.mode, "stagger");
  assert.equal(a.pose, 2, "no flinch for a brush");
  assert.ok(a.look, "turns to look");
  let floored = 0;
  for (let i = 0; i < 40; i++) {
    const b = sim.add({ x: -18 + i * 0.9, z: 10, site, pose: 0 });
    sim.impact(b, 1, 0, 3.4);
    if (b.mode === "fallen") floored++;
  }
  assert.ok(floored > 5 && floored < 35, "floored " + floored);
});

test("someone placed before the ground loads is lifted onto it", () => {
  const sim = createSim({ rnd: lcg(5) });
  let ground = -2.6;
  const late = { clear: () => true, height: () => ground };
  const a = sim.add({ x: 6, z: 6, site: late, pose: POSE.sit, lift: 0.44 });
  run(sim, 0.5, away);
  ground = 0.7;
  run(sim, 2, away);
  assert.ok(Math.abs(a.y - 1.14) < 1e-6);
});

test("remember() brings everyone back to where they were, alive", () => {
  const sim = createSim({ rnd: lcg(5) });
  const site = plaza();
  const pair = [
    sim.add({ x: 0, z: 0, yaw: 1, site }),
    sim.add({ x: 0.9, z: 0, yaw: -1, site }),
  ];
  const group = sim.talkGroup(pair);
  const walker = sim.add({
    x: 6,
    z: 6,
    site,
    mode: "wander",
    pose: POSE.walk,
    home: { x0: -19, x1: 19, z0: -19, z1: 19 },
  });
  const restore = sim.remember();
  const player = { x: 0, z: 4 };
  run(sim, 2, player);
  sim.shotDown(pair[0], 0, -1);
  sim.strike(pair[1], 1, 0, 6);
  run(sim, 5, player);
  assert.ok(pair[0].dead);
  assert.equal(sim.groups.length, 0);

  // Twice: the first reset must not spoil what the second one needs.
  for (let i = 0; i < 2; i++) {
    restore();
    assert.deepEqual(
      [...pair, walker].map((a) => [a.x, a.z, a.mode, a.mood.state]),
      [
        [0, 0, "idle", "calm"],
        [0.9, 0, "idle", "calm"],
        [6, 6, "wander", "calm"],
      ],
    );
    assert.ok(!pair[0].dead);
    assert.deepEqual(sim.groups, [group]);
    assert.ok(pair.every((a) => a.group === group));
    run(sim, 5);
    assert.ok(pair.every((a) => a.mode !== "fallen" && Math.abs(a.z) < 4));
    sim.shotDown(pair[1], 0, 1);
  }
});

test("people on a footbridge keep to the deck, and mind only whoever is up there", () => {
  for (const span of crossings) {
    const deckY = 6;
    const deck = {
      live: true,
      deck: () => true,
      height: () => deckY,
      clear: (x, z, r) => deckClear(span, x, z, r),
    };
    const sim = createSim({ rnd: lcg(5) }),
      lap = bridgeCircuit(span);
    const people = Array.from({ length: span.count }, (_, i) => {
      const route = { s: (lap * i) / span.count },
        at = onBridge(span, route.s);
      const a = sim.add({
        ...at,
        site: deck,
        mode: "wander",
        pose: POSE.walk,
        speed: 1.2,
        home: {},
      });
      a.guide = () => followBridge(span, route, a);
      return a;
    });
    // A shopkeeper right under the deck.
    const below = sim.add({ ...onBridge(span, 4), role: "vendor" });
    const travelled = people.map(() => 0),
      last = people.map(({ x, z }) => ({ x, z }));
    const step = (t) => {
      for (const [i, a] of people.entries()) {
        assert.ok(deckClear(span, a.x, a.z, 0.15), `off the deck at ${t}`);
        assert.equal(a.y, deckY);
        travelled[i] += Math.hypot(a.x - last[i].x, a.z - last[i].z);
        last[i] = { x: a.x, z: a.z };
      }
    };
    const mid = onBridge(span, lap / 4);
    // Somebody standing on the ground below is nothing to them.
    run(sim, 60, { x: mid.x, y: 0, z: mid.z }, (t) => {
      step(t);
      assert.ok(people.every((a) => a.look === null));
    });
    const brisk = travelled.filter((d) => d > 40);
    assert.ok(brisk.length > 0.8 * people.length, travelled.join(" "));
    assert.equal(below.mode, "idle");
    // Up there with them, they walk round. The solver sees to the last bit.
    let closest = Infinity;
    travelled.fill(0);
    run(sim, 60, { x: mid.x, y: deckY, z: mid.z }, (t) => {
      step(t);
      if (t > 5)
        for (const a of people)
          closest = Math.min(closest, Math.hypot(a.x - mid.x, a.z - mid.z));
    });
    assert.ok(closest > 0.3, String(closest));
    assert.ok(
      travelled.filter((d) => d > 25).length > 0.8 * people.length,
      travelled.join(" "),
    );
    // Knocked flat, they get up and walk on.
    const [victim] = people;
    sim.impact(victim, 1, 0, 6);
    assert.equal(victim.mode, "fallen");
    run(sim, 15, { x: mid.x, y: 0, z: mid.z }, step);
    assert.ok(["wander", "pause"].includes(victim.mode), victim.mode);
  }
});

test("somebody knocked off a bench ends up back on it", () => {
  // Nobody can walk where the bench stands, its sitter included.
  const site = plaza([[-1, 1, -0.3, 0.3]]);
  for (let seed = 1; seed < 9; seed++) {
    const sim = createSim({ rnd: lcg(seed) }),
      a = sim.add({ x: 0, z: 0, yaw: 0, site, pose: POSE.lounge });
    run(sim, 1);
    sim.impact(a, Math.sin(seed), Math.cos(seed), 6);
    run(sim, 60);
    assert.ok(Math.hypot(a.x, a.z) < 0.3, `${seed}: ${a.x}, ${a.z}`);
    assert.equal(a.pose, POSE.lounge);
  }
});

test("nobody is knocked or walks off the wall they sit on", () => {
  // A sea wall 1.2 m wide, with the bed 3 m down on one side of it.
  const site = {
    live: true,
    height: (x) => (x > 0.6 ? -3 : 0.2),
    clear: (x, _z, r) => x < -0.6 - r,
  };
  for (let seed = 1; seed < 20; seed++) {
    const sim = createSim({ rnd: lcg(seed) }),
      a = sim.add({ x: 0, z: 0, site, pose: POSE.lounge });
    run(sim, 0.5);
    sim.impact(a, 1, Math.sin(seed), 8);
    run(sim, 30, away, () => assert.ok(a.x < 0.61, `${seed}: ${a.x}`));
  }
});

test("a person thrown against a wall walks away from it", () => {
  const site = {
    live: true,
    height: () => 0,
    clear: (_x, z, r) => z < -r,
  };
  for (let seed = 1; seed < 60; seed++) {
    const sim = createSim({ rnd: lcg(seed) }),
      a = sim.add({
        x: 0,
        z: -0.6 - (seed % 7) / 5,
        site,
        mode: "wander",
        home: { x0: -6, x1: 6, z0: -12, z1: -1 },
      });
    run(sim, 0.1);
    sim.impact(a, 0.2, 1, 5 + (seed % 9) / 2);
    run(sim, 8);
    const { x, z } = a;
    let furthest = 0;
    run(sim, 30, away, () => {
      furthest = Math.max(furthest, Math.hypot(a.x - x, a.z - z));
    });
    assert.ok(furthest > 1, `${seed}: ${furthest}`);
  }
});

test("hitting somebody who is down does not turn them round", () => {
  const sim = createSim({ rnd: lcg(4) }),
    a = sim.add({ x: 0, z: 0, site: plaza() });
  run(sim, 0.1);
  sim.impact(a, 0, 1, 6);
  run(sim, 0.5);
  assert.equal(a.mode, "fallen");
  const { yaw } = a;
  sim.impact(a, 1, 0, 6);
  run(sim, 0.1);
  assert.equal(a.yaw, yaw);
  assert.equal(a.mode, "fallen");
});

test("the frightened run at a runner's cadence, and a stroll stays a walk", () => {
  const site = plaza();
  const sim = createSim({ rnd: lcg(7) });
  const at = { x: 0, z: -15 };
  const scared = sim.add({ x: 0, z: -13, site, pose: POSE.talk });
  const calm = sim.add({
    x: 12,
    z: 12,
    site,
    mode: "wander",
    pose: POSE.walk,
    home: { x0: 6, x1: 19, z0: 6, z1: 19 },
  });
  run(sim, 0.5, at);
  scared.mood.temper = 0;
  sim.strike(scared, 0, 1, 0.5);
  let strides = 0,
    metres = 0,
    time = 0,
    was = scared.phase,
    from = { x: scared.x, z: scared.z };
  run(sim, 4, at, () => {
    if (scared.pose === POSE.run && scared.moving) {
      strides += ((scared.phase - was + 8) % 8) / 8;
      metres += Math.hypot(scared.x - from.x, scared.z - from.z);
      time += 1 / 60;
    }
    was = scared.phase;
    from = { x: scared.x, z: scared.z };
    if (isStriding(calm.pose)) assert.equal(calm.pose, POSE.walk);
  });
  assert.ok(time > 1, `ran for ${time} s`);
  const hertz = strides / time;
  assert.ok(hertz > 1 && hertz < 1.7, `${hertz} strides a second`);
  assert.ok(
    Math.abs(metres / strides / (RUN_STRIDE * scared.scale) - 1) < 0.15,
  );
});
