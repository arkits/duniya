import test from "node:test";
import assert from "node:assert/strict";
import { ShaderLib } from "three";
import {
  marketLight,
  lightMarketVisitor,
} from "../../src/render/market-light.ts";

test("market fill falls off with distance and faces the lamps on either side", () => {
  const night = { value: 1 };
  const light = marketLight([[-18.75, 2.25, 101.25, 7.5]], night);
  const { data, width, height } = light.marketIrradiance.value.image;
  assert.ok(width * height * 4 === data.length && data.length < 100000);
  const peak = Math.max(...data.filter((_, i) => i % 4 === 3));
  const i = data.findIndex((v, i) => i % 4 === 3 && v === peak) - 3;
  assert.ok(peak > 200 && data[i + 1] > 240);
  assert.ok(data[i - 8] > 180 && data[i + 8] < 76);
  assert.ok(data[i + 8 + 3] < peak && data[i + 16 * 4 + 3] === 0);
  assert.equal(data[i - 8 + 3], data[i + 8 + 3]);

  const shader = {
    uniforms: {},
    fragmentShader: ShaderLib.standard.fragmentShader,
  };
  lightMarketVisitor(shader, light);
  assert.equal(shader.uniforms.marketNight, night);
  assert.equal(
    shader.uniforms.marketIrradiance.value,
    light.marketIrradiance.value,
  );
  assert.match(shader.fragmentShader, /texture.*\(marketIrradiance,/);
});
