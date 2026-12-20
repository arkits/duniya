import assert from "node:assert/strict";
import test from "node:test";
import { createStrain } from "../../src/render/strain.ts";

/** Frames of `work` ms at 60 Hz from `now`; returns the time after them. */
const run = (strain, work, frames, now) => {
  for (let i = 0; i < frames; i++) strain.note(work, (now += 16.7));
  return now;
};

test("work that fits into a frame is no strain, nor is one hitch", () => {
  const strain = createStrain();
  const now = run(strain, 12, 600, 0);
  strain.note(120, now);
  run(strain, 12, 600, now);
  assert.equal(strain.strained, false);
});

test("too much work is noticed within a second", () => {
  const strain = createStrain();
  let now = run(strain, 12, 100, 0);
  run(strain, 18, 60, now);
  assert.equal(strain.strained, true);
});

test("relief stays while it is what makes the work fit", () => {
  const strain = createStrain();
  let now = run(strain, 18, 100, 0);
  now = run(strain, 14, 1200, now);
  assert.equal(strain.strained, true);
  run(strain, 9, 300, now);
  assert.equal(strain.strained, false);
});
