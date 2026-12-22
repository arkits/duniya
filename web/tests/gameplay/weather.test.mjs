import assert from "node:assert/strict";
import test from "node:test";
import {
  AIR,
  WEATHERS,
  createWeather,
  drawWeather,
} from "../../src/gameplay/weather.ts";

/** Repeatable chance. */
function dice(seed = 7) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

test("every kind of weather comes up, never twice in a row, clear most often", () => {
  const random = dice(),
    seen = {};
  let last;
  for (let i = 0; i < 4000; i++) {
    const next = drawWeather(random, last);
    assert.notEqual(next, last);
    seen[next] = (seen[next] ?? 0) + 1;
    last = next;
  }
  for (const w of WEATHERS) assert.ok(seen[w] > 200, w);
  assert.equal(Math.max(...Object.values(seen)), seen.clear);
  for (const edge of [0, 0.999999999])
    assert.ok(WEATHERS.includes(drawWeather(() => edge)));
});

test("random weather keeps changing, at different hours each day", () => {
  const weather = createWeather(dice()),
    changes = [];
  let last = weather.now;
  for (let minute = 0; minute < 20 * 1440; minute++) {
    const before = { ...weather.air };
    weather.advance(1);
    for (const key in before) {
      const v = weather.air[key];
      assert.ok(v >= 0 && v <= 1, key);
      assert.ok(Math.abs(v - before[key]) < 0.07, `${key} jumped`);
    }
    if (weather.air.rain > 0) assert.ok(weather.air.cloud > 0.5);
    if (weather.now !== last) changes.push(minute % 1440);
    last = weather.now;
  }
  assert.ok(changes.length > 90 && changes.length < 300, `${changes.length}`);
  assert.ok(new Set(changes).size > changes.length / 2);
});

test("a chosen weather applies at once and stays; time moves nothing", () => {
  const weather = createWeather(dice());
  for (const w of WEATHERS) {
    weather.choose(w);
    assert.deepEqual({ ...weather.air }, AIR[w]);
    for (let i = 0; i < 3000; i++) weather.advance(1);
    assert.equal(weather.now, w);
    assert.deepEqual({ ...weather.air }, AIR[w]);
  }
  const was = weather.now;
  weather.choose("random");
  assert.equal(weather.choice, "random");
  assert.notEqual(weather.now, was);
  const still = { ...weather.air };
  weather.advance(0);
  assert.deepEqual({ ...weather.air }, still);
});

test("the road dries slowly after a shower", () => {
  // Chance that always draws clear skies next.
  const weather = createWeather(() => 0);
  weather.choose("rain");
  weather.choose("random");
  assert.equal(weather.now, "clear");
  weather.choose("rain");
  const { air } = weather;
  assert.equal(air.wet, 1);
  // Random, but still raining: the first spell is what is left of the shower.
  while (weather.now !== "clear") weather.choose("random");
  assert.equal(air.rain, 0);
});
