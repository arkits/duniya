import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createGraphics, loadGraphics } from "../../src/render/graphics.ts";
import { createSunShadows } from "../../src/render/post/shadows.ts";

function memory(saved) {
  const kept = { value: saved ? JSON.stringify(saved) : null };
  return {
    kept,
    getItem: () => kept.value,
    setItem: (_key, value) => (kept.value = value),
  };
}

test("only valid saved graphics options are used", () => {
  assert.deepEqual(
    loadGraphics(
      memory({ shadows: "off", aa: "dlss", scale: 0.7, ao: "no", extra: 1 }),
    ),
    { shadows: "off", scale: 0.7 },
  );
  assert.deepEqual(
    loadGraphics({ getItem: () => "{broken", setItem() {} }),
    {},
  );
});

test("options follow the device until the player chooses", () => {
  const low = createGraphics({
    quality: "low",
    device: "low",
    storage: memory(),
  });
  assert.equal(low.values.aa, "fxaa");
  assert.equal(low.values.shadows, "low");
  assert.equal(low.values.traffic, "medium");
  const storage = memory();
  const high = createGraphics({ quality: "high", device: "high", storage });
  assert.equal(high.values.aa, "taa");
  high.set("shadows", "low");
  // Only the choice is stored, so later defaults still reach the player.
  assert.deepEqual(JSON.parse(storage.kept.value), { shadows: "low" });
});

test("changes are announced once, and nonsense is refused", () => {
  const graphics = createGraphics({
    quality: "high",
    device: "high",
    storage: memory(),
  });
  const seen = [];
  graphics.onChange((_values, keys) => seen.push(...keys));
  graphics.set("bloom", false);
  graphics.set("bloom", false);
  graphics.set("bloom", "maybe");
  graphics.set("nothing", true);
  assert.deepEqual(seen, ["bloom"]);
  graphics.reset();
  assert.deepEqual(seen, ["bloom", "bloom"]);
  assert.equal(graphics.values.bloom, true);
});

test("world detail waits for a reload; the URL wins without being saved", () => {
  const storage = memory({ detail: "high", aa: "off" });
  const graphics = createGraphics({
    quality: "low",
    device: "high",
    forced: { aa: "taa" },
    storage,
  });
  assert.equal(graphics.values.detail, "low");
  assert.equal(graphics.values.aa, "taa");
  assert.equal(graphics.needsReload, false);
  graphics.set("detail", "high");
  assert.equal(graphics.needsReload, true);
  assert.equal(JSON.parse(storage.kept.value).aa, "off");
});

test("sun shadows switch between two maps, one and none", () => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight(),
    camera = new T.PerspectiveCamera();
  scene.add(sun, sun.target);
  sun.position.set(10, 40, 5);
  const shadows = createSunShadows(sun, camera, { quality: "low" });
  assert.equal(shadows.maps.length, 1);
  shadows.setQuality("high");
  assert.equal(shadows.maps.length, 2);
  const far = shadows.farLight;
  assert.ok(far.layers.test(camera.layers));
  shadows.setQuality("off");
  assert.equal(sun.castShadow, false);
  assert.ok(!far.layers.test(camera.layers));
  assert.equal(shadows.casts(new T.Vector3(), 5), false);
  shadows.update();
  shadows.setQuality("high");
  assert.equal(sun.castShadow, true);
  assert.equal(shadows.farLight, far); // arenas keep references to it
});
