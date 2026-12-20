import assert from "node:assert/strict";
import test from "node:test";
import {
  SMOOTH,
  createAdaptiveResolution,
  fixedScale,
  keepScale,
  lastScale,
  stepsFor,
} from "../../src/render/adaptive-resolution.ts";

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
  play(scaler, state, 10, gpu(5, 25));
  assert.equal(state.scale, 0.7);
  assert.deepEqual(play(scaler, state, 60, gpu(5, 25)), [0.7]);
});

test("a few late frames a second are worth a little sharpness", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  play(scaler, state, 10, gpu(5, 12.8)); // 56 FPS
  assert.equal(state.scale, 0.92);
});

test("60 FPS come before sharpness, all the way down", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  play(scaler, state, 60, gpu(10, 20)); // 50 FPS at 0.7
  assert.equal(state.scale, 0.56);
});

test("nor does it stay coarse if that hardly helps", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  play(scaler, state, 20, () => 19);
  assert.equal(state.scale, 1);
});

test("one long frame is no trend", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  for (let i = 0; i < 20; i++) {
    const seen = play(scaler, state, 1, () => 16.7);
    assert.deepEqual(seen, [1]);
    state.now += 120;
    assert.equal(scaler(state.now, 1920, 1080), 1);
  }
});

test("a sharper step that is too much costs two late frames", () => {
  const scaler = createAdaptiveResolution(undefined, 0.7),
    state = { now: 0, scale: 0.7 };
  // As a display at 60 Hz shows it: on time or a whole refresh late.
  let late = 0;
  const pace = (scale) => {
    const ms = scale > 0.7 ? 33.3 : 16.7;
    if (ms > 20 && state.now > 1000) late++;
    return ms;
  };
  play(scaler, state, 20, pace);
  assert.equal(state.scale, 0.7);
  // Those before the new size is measured, and then two.
  assert.ok(late > 0 && late <= 5, late + " late");
  // Nor is it tried again soon.
  const was = late;
  play(scaler, state, 8, pace);
  assert.equal(late, was);
});

test("sharpness comes back once the scene is light", () => {
  const scaler = createAdaptiveResolution(),
    state = start();
  play(scaler, state, 15, gpu(8, 50));
  assert.equal(state.scale, 0.5);
  play(scaler, state, 80, gpu(4, 8));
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
  assert.deepEqual(
    stepsFor(3840, 2160),
    [1, 0.92, 0.85, 0.77, 0.7, 0.63, 0.56, 0.5],
  );
  assert.deepEqual(stepsFor(1280, 720), [1, 0.92, 0.85, 0.77, 480 / 720]);
  assert.deepEqual(stepsFor(900, 500), [1]);
  assert.deepEqual(stepsFor(800, 400), [1]);
});

test("?scale= fixes the resolution", () => {
  assert.equal(fixedScale(""), null);
  assert.equal(fixedScale("?scale=0.7"), 0.7);
  assert.equal(fixedScale("?scale=9"), 1);
  assert.equal(fixedScale("?scale=nope"), null);
});

test("a phone gives up sharpness for 60 FPS, and no more than it needs", () => {
  const play874 = (pace, seconds) => {
    const scaler = createAdaptiveResolution(SMOOTH);
    let now = 0,
      scale = 1;
    while (now < seconds * 1000) {
      now += pace(scale);
      scale = scaler(now, 1311, 603);
    }
    return scale;
  };
  // 50 FPS: fine for a large screen, not for a small one.
  assert.equal(play874(gpu(4, 16), 10), 0.92);
  assert.equal(play874(gpu(4, 8), 60), 1);
  // Low Power Mode caps the page at 30 FPS, whatever it draws.
  assert.equal(
    play874(() => 33.3, 20),
    1,
  );
});

test("a visit starts at the scale the last one settled on", () => {
  const store = new Map(),
    storage = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    };
  assert.equal(lastScale(storage), 1);
  keepScale(0.7, storage);
  const again = () => createAdaptiveResolution(undefined, lastScale(storage));
  assert.deepEqual(play(again(), start(), 20, gpu(5, 25)), [0.7]);
  // And finds its way back up when there is time to spare now.
  const state = start();
  play(again(), state, 30, gpu(5, 8));
  assert.equal(state.scale, 1);
  // Nonsense, or no storage at all, starts sharp.
  keepScale(NaN, storage);
  assert.equal(lastScale(storage), 1);
  assert.equal(lastScale({ getItem: () => assert.fail() }), 1);
});
