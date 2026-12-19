import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { POLE, keepInSight, seeThrough } from "../../src/render/see-through.ts";
import { cartCanopy } from "../../src/world/cart-canopy.ts";

const compiled = (material, type) => {
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib[type].vertexShader,
    fragmentShader: T.ShaderLib[type].fragmentShader,
  };
  material.onBeforeCompile(shader);
  return shader;
};

test("what stands in the line of sight is cut out of any material", () => {
  for (const [material, type] of [
    [new T.MeshStandardMaterial(), "physical"],
    [new T.MeshBasicMaterial(), "basic"],
  ]) {
    const { uniforms, fragmentShader } = compiled(seeThrough(material), type);
    assert.match(fragmentShader, /vSeen[^]*discard/);
    keepInSight(4.4);
    assert.equal(uniforms.sight.value, 4.4);
    keepInSight(0);
    assert.equal(uniforms.sight.value, 0);
  }
});

test("a see-through material keeps its own shader edits and cache key", () => {
  const edited = () => {
    const m = new T.MeshStandardMaterial();
    m.onBeforeCompile = (s) => (s.fragmentShader += "// mine");
    m.customProgramCacheKey = () => "mine";
    return m;
  };
  const pole = seeThrough(edited(), POLE);
  assert.match(compiled(pole, "physical").fragmentShader, /\/\/ mine$/);
  const keys = [edited(), pole, seeThrough(edited())].map((m) =>
    m.customProgramCacheKey(),
  );
  assert.equal(new Set(keys).size, 3);
});

test("parasols still move with the wind", () => {
  const shader = compiled(cartCanopy().fabric, "physical");
  assert.ok(shader.uniforms.windTime && shader.uniforms.sight);
});
