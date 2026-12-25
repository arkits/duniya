import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { skyAt } from "../../src/gameplay/city-time.ts";
import { AIR } from "../../src/gameplay/weather.ts";
import {
  setupAtmosphere,
  SUN_DIR,
  SUN_OFFSET,
  skyRadiance,
  skyEnvironmentData,
} from "../../src/render/atmosphere.ts";

test("sun is a unit daylight direction over the sea (west)", () => {
  assert.ok(Math.abs(Math.hypot(...SUN_DIR) - 1) < 1e-9);
  const elevation = (Math.asin(SUN_DIR[1]) * 180) / Math.PI;
  assert.ok(elevation > 30 && elevation < 60, `elevation ${elevation}`);
  assert.ok(SUN_DIR[0] < 0, "sun should sit on the sea (west) side");
  // shadow camera far is 170: the light must stay inside it
  assert.ok(Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z) < 120);
});

test("sky is continuous across the horizon and bluer at zenith", () => {
  const above = skyRadiance([1, 0.0005, 0]);
  const below = skyRadiance([1, -0.0005, 0]);
  above.forEach((c, i) => assert.ok(Math.abs(c - below[i]) < 0.02));
  const zen = skyRadiance([0, 1, 0]);
  assert.ok(zen[2] > zen[0] * 2, "zenith should be clearly blue");
  const hor = skyRadiance([0, 0.01, 1]);
  assert.ok(hor[0] / hor[2] > zen[0] / zen[2], "horizon is paler than zenith");
});

test("sky has no harsh orange glow", () => {
  for (let i = 0; i < 400; i++) {
    const a = (i / 400) * 2 * Math.PI,
      y = ((i * 37) % 100) / 100;
    const c = Math.sqrt(1 - y * y);
    const [r, g, b] = skyRadiance([Math.cos(a) * c, y, Math.sin(a) * c]);
    assert.ok(r <= b * 1.25, `warm cast at ${a},${y}: ${r},${g},${b}`);
  }
});

test("environment map is finite, bright enough below the horizon", () => {
  const w = 32,
    h = 16,
    data = skyEnvironmentData(w, h);
  assert.equal(data.length, w * h * 4);
  for (let k = 0; k < data.length; k++) assert.ok(Number.isFinite(data[k]));
  let minLower = Infinity;
  for (let j = 0; j < h / 2; j++)
    for (let i = 0; i < w; i++)
      for (let n = 0; n < 3; n++)
        minLower = Math.min(minLower, data[(j * w + i) * 4 + n]);
  assert.ok(minLower > 0.2, `lower hemisphere too dark: ${minLower}`);
});

test("sky, street lights and water share a clock and the weather", () => {
  const scene = new T.Scene();
  const sun = setupAtmosphere(scene);
  const { sky, sea, evening, lightAt, offset } = sun.userData;
  const u = sky.material.uniforms;
  for (const name of ["SUN", "MOON", "night", "evening", "overcast", "wet"])
    assert.equal(u[name], sea.material.uniforms[name], name);
  function at(hour, air = AIR.clear) {
    lightAt({ x: 72, z: 56 }, null, 0, {}, skyAt(hour * 60, air));
    assert.ok(offset.y > 0);
    return sun.intensity;
  }
  at(8);
  assert.ok(u.SUN.value.x > 0);
  const noon = at(12);
  const haze = scene.fog.density;
  assert.equal(evening.value, 0);
  assert.ok(at(12, AIR.rain) < noon);
  assert.equal(u.overcast.value, 1);
  assert.ok(scene.fog.density > haze);
  assert.ok(sun.userData.zones.murk > 0.9);
  assert.equal(u.wet.value, 1);
  at(17);
  assert.ok(u.SUN.value.x < 0);
  assert.ok(at(0) < noon);
  assert.equal(evening.value, 1);
  assert.equal(u.night.value, 1);
  assert.ok(u.SUN.value.y < 0 && u.MOON.value.y > 0);
  assert.ok(offset.clone().normalize().dot(u.MOON.value) > 0.999);
});

test("clear air leaves the end of a long street in view, day and night", () => {
  const scene = new T.Scene();
  const { lightAt, zones } = setupAtmosphere(scene).userData;
  // What is left of something this far off, as three's FogExp2 has it.
  const seen = (metres) => Math.exp(-((scene.fog.density * metres) ** 2));
  for (const hour of [0, 6, 12, 15.5, 18])
    for (const x of [72, 900]) {
      lightAt({ x, z: 56 }, null, x > 500 ? 1 : 0, {}, skyAt(hour * 60));
      assert.equal(zones.murk, 0);
      assert.ok(seen(400) > 0.85, `${hour} h: ${seen(400)}`);
      assert.ok(seen(1800) < 0.15, "the edge of the map still fades out");
    }
  const woods = (air) =>
    lightAt({ x: 1848, z: -7898 }, null, 1, { forest: 1 }, skyAt(720, air));
  woods(AIR.clear);
  assert.ok(seen(400) > 0.7, `in the woods: ${seen(400)}`);
  woods(AIR.mist);
  assert.ok(seen(400) < 0.1, "they fill with mist");
  lightAt({ x: 72, z: 56 }, null, 0, {}, skyAt(720, AIR.mist));
  assert.ok(seen(400) < 0.3, "mist is still mist");
});

test("daylight carries into the shade of a street, but not onto open water", () => {
  const scene = new T.Scene();
  const { lightAt } = setupAtmosphere(scene).userData;
  const fill = scene.children.find((o) => o.isHemisphereLight);
  function shade(pos, open, hour, air = AIR.clear) {
    lightAt(pos, null, open, {}, skyAt(hour * 60, air));
    return fill.intensity + scene.environmentIntensity;
  }
  const fort = { x: 72, z: 56 },
    plaza = { x: 411, z: 409 }; // before the Gateway
  const day = shade(fort, 0, 12);
  assert.ok(day > shade(fort, 1, 12), "the streamed map is more open");
  assert.ok(shade(fort, 1, 12) > shade(plaza, 1, 12) + 0.3);
  assert.ok(day > shade(fort, 0, 12, AIR.rain));
  // After dark there is no daylight for the walls to pass on.
  assert.ok(Math.abs(shade(fort, 0, 0) - shade(plaza, 0, 0)) < 1e-9);
});
