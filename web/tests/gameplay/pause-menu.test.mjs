import test from "node:test";
import assert from "node:assert/strict";
import { defaults, loadSettings } from "../../src/gameplay/pause-menu.ts";

const store = (value) => ({ getItem: () => value });

test("settings fall back to defaults when nothing or junk is stored", () => {
  assert.deepEqual(loadSettings(store(null)), defaults);
  assert.deepEqual(loadSettings(store("{not json")), defaults);
  assert.deepEqual(loadSettings(undefined), defaults);
});

test("stored settings are kept, and sensitivity is held in range", () => {
  const s = loadSettings(
    store(
      '{"sensitivity": 9, "invertY": true, "showFps": "yes", "sound": false}',
    ),
  );
  assert.equal(s.sensitivity, 2.5);
  assert.equal(s.invertY, true);
  assert.equal(s.showFps, true);
  assert.equal(s.sound, false);
});
