import assert from "node:assert/strict";
import test from "node:test";
import {
  createAdaptiveResolution,
  fixedScale,
  stepsFor,
} from "../../src/render/adaptive-resolution.js";

/** Run the game for `seconds`; `pace(scale)` gives ms per frame. */
function play(scaler, state, seconds, pace) {
  const seen = [];
  for (const end = state.now + seconds * 1000; state.now < end;) {
    state.now += pace(state.scale);
    state.scale = scaler(state.now, 1920, 1080);
    if (seen.at(-1) !== state.scale) seen.push(state.scale);
  }
  return seen;
}
const start = () => ({ now: 0, scale: 1 });
// A display at 60 Hz in front of a GPU whose time goes with the pixels.
const gpu = (fixed, pixels) => (s) => Math.max(16.7, fixed + pixels * s * s);

test("a fast game stays at full resolution", () => {
  assert.deepEqual(
    play(createAdaptiveResolution(), start(), 60, gpu(5, 8)),
    [1],
  );
});

test("a slow picture gets just small enough, then holds still", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  play(scaler, state, 10, gpu(4, 25));
  assert.equal(state.scale, 0.85);
  assert.deepEqual(play(scaler, state, 60, gpu(4, 25)), [0.85]);
});

test("sharpness comes back once the scene is light", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  play(scaler, state, 15, gpu(8, 50));
  assert.equal(state.scale, 0.5);
  play(scaler, state, 40, gpu(4, 8));
  assert.equal(state.scale, 1);
});

test("failed attempts to sharpen become rare", () => {
  // Full speed at 0.7, too slow at 0.85.
  const pace = gpu(2, 29),
    scaler = createAdaptiveResolution(),
    state = start();
  const changes = (seconds) => play(scaler, state, seconds, pace).length;
  play(scaler, state, 200, pace);
  assert.ok(changes(120) <= 5);
});

test("a processor-bound game gets its sharpness back", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  const seen = play(scaler, state, 20, () => 40);
  assert.ok(seen.includes(0.5));
  assert.equal(state.scale, 1);
});

test("hitches and pauses are not a slow frame rate", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  for (let i = 0; i < 20; i++) {
    assert.deepEqual(
      play(scaler, state, 0.5, () => 16.7),
      [1],
    );
    state.now += 900;
    assert.equal(scaler(state.now, 1920, 1080), 1);
    scaler(null);
    state.now += 5000;
  }
});

test("small screens keep enough lines to read the picture", () => {
  assert.deepEqual(stepsFor(3840, 2160), [1, 0.85, 0.7, 0.6, 0.5]);
  assert.deepEqual(stepsFor(1280, 720), [1, 0.85, 480 / 720]);
  assert.deepEqual(stepsFor(900, 500), [1]);
  assert.deepEqual(stepsFor(800, 400), [1]);
});

test("?scale= fixes the resolution", () => {
  assert.equal(fixedScale(""), null);
  assert.equal(fixedScale("?scale=0.7"), 0.7);
  assert.equal(fixedScale("?scale=9"), 1);
  assert.equal(fixedScale("?scale=nope"), null);
});
