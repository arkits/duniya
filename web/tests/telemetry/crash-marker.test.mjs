import test from "node:test";
import assert from "node:assert/strict";
import { createCrashMarker } from "../../src/telemetry/crash-marker.js";

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test("a page that dies while visible is reported once, by the next page", () => {
  const storage = fakeStorage();
  let time = 1000;
  const first = createCrashMarker({ storage, now: () => time });
  assert.equal(first.takePrevious(), null);
  first.start({ stage: "starting" });
  time = 9000;
  first.update({ stage: "playing" });

  const next = createCrashMarker({ storage });
  assert.deepEqual(next.takePrevious(), {
    stage: "playing",
    startedAt: 1000,
    seenAt: 9000,
  });
  assert.equal(next.takePrevious(), null);
});

test("a page that was hidden or closed is not a crash", () => {
  const storage = fakeStorage();
  const page = createCrashMarker({ storage });
  page.start({ stage: "loading" });
  page.pause();
  page.update({ stage: "playing" }); // still loading in the background
  assert.equal(createCrashMarker({ storage }).takePrevious(), null);

  page.resume();
  assert.equal(createCrashMarker({ storage }).takePrevious().stage, "playing");
});

test("blocked storage is harmless", () => {
  const deny = () => {
    throw new Error("denied");
  };
  const page = createCrashMarker({
    storage: { getItem: deny, setItem: deny, removeItem: deny },
  });
  assert.equal(page.takePrevious(), null);
  page.start();
  page.update();
  page.pause();
});
