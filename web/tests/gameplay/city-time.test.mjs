import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceTime,
  clockText,
  weatherAt,
  forecast,
} from "../../src/gameplay/city-time.ts";

test("city time keeps fractional minutes, pauses and rolls over at midnight", () => {
  assert.equal(advanceTime(1439.75, 0), 1439.75);
  assert.equal(advanceTime(1439.75, 0.5), 0.25);
  assert.equal(advanceTime(390, 24 * 60), 390);
  assert.equal(clockText(390.9), "06:30");
  assert.equal(clockText(0), "00:00");
  assert.equal(clockText(1439.99), "23:59");
});

test("fog lifts in the morning and rain leaves wet roads after the cloud passes", () => {
  assert.equal(forecast(390), "Morning mist");
  assert.equal(forecast(720), "Clear skies");
  assert.equal(forecast(840), "Showers");
  assert.equal(forecast(1065), "Golden hour");
  assert.equal(forecast(0), "Clear night");
  assert.equal(weatherAt(900).rain, 0);
  assert.ok(weatherAt(900).wet > 0);
  assert.ok(weatherAt(22 * 60).rain > 0);
});

test("the whole forecast blends continuously across midnight", () => {
  for (let minute = 0; minute < 1440; minute++) {
    const { angle, height, ...w } = weatherAt(minute);
    const next = weatherAt(advanceTime(minute, 1));
    assert.ok(Math.abs(height - next.height) < 0.005);
    assert.ok(Math.abs(Math.cos(angle) - Math.cos(next.angle)) < 0.005);
    for (const [key, value] of Object.entries(w)) {
      assert.ok(value >= 0 && value <= 1, key);
      assert.ok(Math.abs(value - next[key]) < 0.05, key);
    }
  }
});
