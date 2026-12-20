import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { CHOICES } from "../../src/render/graphics.ts";
import {
  AA_MODES,
  resolveAAMode,
  sceneSamples,
} from "../../src/render/post/aa.ts";
import {
  JITTER_PHASES,
  createTemporalState,
  jitterAt,
  phasesFor,
} from "../../src/render/post/taa-state.ts";
import { TAAU_GLSL, TAA_GLSL } from "../../src/render/post/taa.ts";
import {
  biasFor,
  biasedChunks,
  patchMipBias,
  withMipBias,
} from "../../src/render/mip-bias.ts";

test("the menu, the URL and the passes know the same modes", () => {
  assert.deepEqual([...CHOICES.aa].sort(), [...AA_MODES].sort());
  assert.equal(resolveAAMode(undefined, "high", "?aa=taau"), "taau");
  assert.equal(sceneSamples("taau", "high"), 2);
});

test("scaling up takes enough jitter to reach every output pixel", () => {
  assert.equal(phasesFor(1), JITTER_PHASES);
  assert.equal(phasesFor(0.9), JITTER_PHASES);
  assert.equal(phasesFor(2), 32); // as FSR 2 does
  // At half the size each drawn pixel covers 2 x 2 of the output.
  const hit = new Set();
  for (let f = 0; f < phasesFor(2); f++) {
    const [x, y] = jitterAt(f, phasesFor(2));
    hit.add(`${x < 0},${y < 0}`);
  }
  assert.equal(hit.size, 4);
});

test("history outlives a change of the drawing size, not of the canvas", () => {
  let t = 0;
  const s = createTemporalState({ now: () => (t += 16) }),
    c = new T.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  const step = (w, h, width, height) => {
    s.begin(c, w, h, { history: { width, height } });
    s.end(c);
    return s.resetReason;
  };
  assert.equal(step(960, 540, 1920, 1080), "start");
  assert.equal(step(960, 540, 1920, 1080), null);
  assert.equal(step(1344, 756, 1920, 1080), null);
  assert.equal(step(1344, 756, 1280, 720), "resize");
});

test("only the pass that scales up knows two sizes", () => {
  assert.match(TAAU_GLSL, /uniform vec2 texel;/);
  assert.doesNotMatch(TAA_GLSL, /texel/);
  for (const glsl of [TAA_GLSL, TAAU_GLSL])
    assert.equal(glsl.match(/void main\(\)/g).length, 1);
});

test("textures are read as finely as a full-size picture would", () => {
  assert.equal(biasFor(1), 0);
  assert.equal(biasFor(0.5), -1);
  assert.equal(biasFor(2), 0);
  const chunks = biasedChunks(T.ShaderChunk);
  assert.match(chunks.map_fragment, /texture2D\( map, vMapUv, MIP_BIAS \)/);
  assert.equal(
    chunks.normal_fragment_maps.match(/vNormalMapUv, MIP_BIAS/g).length,
    2,
  );
  assert.match(chunks.emissivemap_fragment, /MIP_BIAS/);
  assert.throws(() => biasedChunks({ ...T.ShaderChunk, map_fragment: "" }));
});

test("every material shares one bias, set for the main pass only", () => {
  patchMipBias();
  const own = () =>
    T.UniformsUtils.clone(T.ShaderLib.standard.uniforms).mipBias.value;
  const a = own(),
    b = own();
  withMipBias(-1, () => assert.deepEqual([a[0], b[0]], [-1, -1]));
  assert.equal(a[0], 0);
  assert.throws(() =>
    withMipBias(-1, () => {
      throw new Error("lost");
    }),
  );
  assert.equal(a[0], 0);
});
