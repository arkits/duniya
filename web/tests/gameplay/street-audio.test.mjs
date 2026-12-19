import test from "node:test";
import assert from "node:assert/strict";
import { rounded, streetAudio } from "../../src/gameplay/street-audio.ts";

test("quiet sounds pass untouched and loud ones stay below full scale", () => {
  for (const v of [0, 0.2, -0.59]) assert.equal(rounded(v), v);
  let last = 0;
  for (let v = 0; v <= 6; v += 0.05) {
    assert.ok(rounded(v) >= last && rounded(v) < 1);
    assert.equal(rounded(-v), -rounded(v));
    last = rounded(v);
  }
});

// Enough of a Web Audio graph to see what is wired to what.
test("everything goes through the limiter", () => {
  const links = [];
  const param = () => ({
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const node = (kind) => ({
    kind,
    gain: param(),
    frequency: param(),
    Q: {},
    pan: {},
    connect(to) {
      links.push([kind, to.kind]);
      return to;
    },
    disconnect() {},
    start() {},
    stop() {},
  });
  const before = globalThis.AudioContext;
  globalThis.AudioContext = class {
    sampleRate = 100;
    currentTime = 0;
    state = "running";
    destination = node("speakers");
    createBuffer = () => ({ getChannelData: () => new Float32Array(30) });
    createGain = () => node("gain");
    createBufferSource = () => node("noise");
    createBiquadFilter = () => node("filter");
    createOscillator = () => node("tone");
    createStereoPanner = () => node("pan");
    createWaveShaper = () => node("limiter");
  };
  try {
    const audio = streetAudio();
    audio.unlock();
    audio.punch(1);
    audio.slash();
    audio.whiff();
    audio.block();
    audio.boom();
    for (const stuff of ["metal", "wood", "plastic", "stone", "glass"])
      audio.smash(stuff, 1);
  } finally {
    globalThis.AudioContext = before;
  }
  const out = links.filter(([, to]) => to === "speakers");
  assert.deepEqual(out, [["gain", "speakers"]]);
  assert.deepEqual(
    links.filter(([from]) => from === "limiter"),
    [["limiter", "gain"]],
  );
  assert.ok(links.length > 40);
});
