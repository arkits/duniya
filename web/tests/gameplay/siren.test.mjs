import test from "node:test";
import assert from "node:assert/strict";
import {
  CLOSE,
  PATTERNS,
  createSirens,
  doppler,
  nextPattern,
} from "../../src/gameplay/siren.ts";

test("a siren never plays the same pattern twice running", () => {
  for (const distance of [CLOSE - 10, CLOSE + 60]) {
    let last = null;
    const heard = new Set();
    for (let i = 0; i < 400; i++) {
      const { name, length } = nextPattern(last, distance);
      assert.notEqual(name, last);
      assert.ok(length > 0.9 && length < 10);
      heard.add((last = name));
    }
    assert.ok(heard.size >= 3, [...heard].join());
    assert.equal(heard.has("piercer"), distance < CLOSE);
  }
});

test("wails vary in length and pitch", () => {
  const lengths = new Set(),
    tops = new Set();
  for (let i = 0; i < 20; i++) {
    const cycle = PATTERNS.wail(Math.random);
    lengths.add(cycle.reduce((t, [s]) => t + s, 0).toFixed(2));
    tops.add(Math.round(cycle[0][1]));
  }
  assert.ok(lengths.size > 8 && tops.size > 8);
});

test("a closing siren sounds sharper than a receding one", () => {
  assert.ok(doppler(20) > 80 && doppler(-20) < -80);
  assert.equal(doppler(0), 0);
});

test("pitch is scheduled in order and the sirens fade once updates stop", () => {
  const params = [];
  const param = () => {
    const p = { value: 0, log: [], targets: [] };
    for (const m of ["setValueAtTime", "exponentialRampToValueAtTime"])
      p[m] = (v, t) => p.log.push([v, t]);
    p.setTargetAtTime = (v, t) => p.targets.push([v, t]);
    p.cancelScheduledValues = () => (p.targets.length = 0);
    params.push(p);
    return p;
  };
  const made = [];
  const node = () => {
    const n = { connect: (to) => to, start() {} };
    for (const k of ["frequency", "detune", "gain", "pan", "Q"]) n[k] = param();
    made.push(n);
    return n;
  };
  const ctx = {
    currentTime: 0,
    createOscillator: node,
    createGain: node,
    createBiquadFilter: node,
    createStereoPanner: node,
  };
  const sirens = createSirens(ctx, node());
  const off = { on: false, distance: 1000, pan: 0 };
  sirens.update([off, off]);
  assert.equal(made.length, 1, "no voice until an SUV is out");
  for (; ctx.currentTime < 60; ctx.currentTime += 1 / 60)
    sirens.update([{ on: true, distance: 30, pan: 0 }, off]);
  const tone = made[1].frequency.log;
  assert.ok(tone.length > 100);
  for (let i = 1; i < tone.length; i++) {
    assert.ok(tone[i][1] >= tone[i - 1][1] - 1e-9, "time runs forwards");
    assert.ok(tone[i][0] > 400 && tone[i][0] < 1800);
  }
  const level = params.find(
    (p) => p.targets.length === 2 && p.targets[1][0] === 0,
  );
  assert.ok(level.targets[0][0] > 0.05);
  assert.ok(level.targets[1][1] > level.targets[0][1]);
});
