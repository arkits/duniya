import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceTime,
  clockText,
  skyAt,
  describeSky,
} from "../../src/gameplay/city-time.ts";
import { AIR, WEATHERS } from "../../src/gameplay/weather.ts";

test("city time keeps fractional minutes, pauses and rolls over at midnight", () => {
  assert.equal(advanceTime(1439.75, 0), 1439.75);
  assert.equal(advanceTime(1439.75, 0.5), 0.25);
  assert.equal(advanceTime(390, 24 * 60), 390);
  assert.equal(clockText(390.9), "06:30");
  assert.equal(clockText(0), "00:00");
  assert.equal(clockText(1439.99), "23:59");
});

test("the weather is the same at any hour, and the sun in any weather", () => {
  const names = [360, 720, 1065, 0].map((m) => describeSky(m, AIR.clear));
  assert.deepEqual(names, [
    "Twilight",
    "Clear skies",
    "Golden hour",
    "Clear night",
  ]);
  for (let minute = 0; minute < 1440; minute += 30) {
    assert.equal(describeSky(minute, AIR.rain), "Showers");
    assert.equal(describeSky(minute, AIR.cloudy), "Overcast");
    assert.equal(describeSky(minute, AIR.mist), "Mist");
    for (const w of WEATHERS) {
      const { cloud, rain, mist, wet, ...sun } = skyAt(minute, AIR[w]);
      assert.deepEqual({ cloud, rain, mist, wet }, AIR[w]);
      const clear = skyAt(minute);
      for (const key in sun) assert.equal(sun[key], clear[key], key);
    }
  }
});

test("daylight blends continuously across midnight", () => {
  for (let minute = 0; minute < 1440; minute++) {
    const { angle, height, ...w } = skyAt(minute);
    const next = skyAt(advanceTime(minute, 1));
    assert.ok(Math.abs(height - next.height) < 0.005);
    assert.ok(Math.abs(Math.cos(angle) - Math.cos(next.angle)) < 0.005);
    for (const [key, value] of Object.entries(w)) {
      assert.ok(value >= 0 && value <= 1, key);
      assert.ok(Math.abs(value - next[key]) < 0.05, key);
    }
  }
});
