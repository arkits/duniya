import test from "node:test";
import assert from "node:assert/strict";
import { frameRate } from "../../src/render/frame-rate.ts";

test("FPS uses elapsed time, including slow frames, and drops hidden-tab gaps", () => {
  const label = {};
  const frame = frameRate(label);
  for (let i = 0; i <= 30; i++) frame((i * 1000) / 60);
  assert.equal(label.textContent, "60 FPS");
  for (let i = 1; i <= 5; i++) frame(500 + i * 100);
  assert.equal(label.textContent, "10 FPS");
  frame(null);
  for (let i = 0; i <= 60; i++) frame(60000 + (i * 1000) / 120);
  assert.equal(label.textContent, "120 FPS");
});
