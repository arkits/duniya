import assert from "node:assert/strict";
import test from "node:test";
import { benching, randomFrom } from "../../src/bench/seed.ts";
import { middle, missed, quantile, summarize } from "../../src/bench/stats.ts";

const frame = (interval, gpu = 8) => ({
  interval,
  cpu: 10,
  gpu,
  calls: 900,
  triangles: 5e6,
  scale: 1,
});

test("a refresh is missed by every full one a frame runs over", () => {
  assert.deepEqual([8.3, 16.7, 20, 33.3, 50].map(missed), [0, 0, 0, 1, 2]);
});

test("a steady run drops nothing at 60 FPS", () => {
  const { dropped, fps } = summarize(Array(60).fill(frame(1000 / 60)));
  assert.equal(dropped, 0);
  assert.ok(Math.abs(fps - 60) < 0.1);
});

test("a hitch shows in the sum, the worst frames and the time they came", () => {
  const frames = Array(60).fill(frame(1000 / 60));
  frames[29] = frame(100);
  const { dropped, worst, interval } = summarize(frames);
  assert.equal(dropped, 5);
  assert.equal(worst[0].interval, 100);
  assert.ok(Math.abs(worst[0].at - (29 / 60 + 0.1)) < 0.01);
  assert.equal(interval.max, 100);
});

test("a GPU that tells no times has none", () => {
  assert.equal(summarize([frame(16, null)]).gpu, null);
  assert.equal(summarize([frame(16, null), frame(16, 5)]).gpu.mean, 5);
});

test("quantiles and the middle run", () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2);
  assert.equal(quantile([1, 2, 3, 4], 1), 4);
  assert.equal(quantile([], 0.5), 0);
  assert.equal(
    middle([9, 1, 5], (v) => v),
    5,
  );
});

test("the same seed draws the same city", () => {
  const draw = (seed) => Array.from({ length: 5 }, randomFrom(seed));
  assert.deepEqual(draw(1), draw(1));
  assert.notDeepEqual(draw(1), draw(2));
  assert.ok(draw(3).every((v) => v >= 0 && v < 1));
});

test("only ?bench measures", () => {
  assert.equal(benching("?bench"), true);
  assert.equal(benching("?bench=gateway&scale=1"), true);
  assert.equal(benching("?quality=low"), false);
});
