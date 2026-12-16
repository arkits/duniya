import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  halton,
  jitterAt,
  jitterProjection,
  isCameraCut,
  createTemporalState,
  JITTER_PHASES,
  CUT_DISTANCE,
  STALL_SECONDS,
} from "../../src/render/post/taa-state.ts";
import { resolveAAMode, sceneSamples } from "../../src/render/post/aa.ts";
import { TAA_GLSL } from "../../src/render/post/taa.ts";

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

function camera() {
  const c = new T.PerspectiveCamera(50, 16 / 9, 0.08, 2500);
  c.position.set(3, 2, 10);
  c.lookAt(0, 1, 0);
  c.updateMatrixWorld();
  return c;
}

test("halton matches the textbook sequence", () => {
  assert.deepEqual(
    [1, 2, 3, 4].map((i) => halton(i, 2)),
    [0.5, 0.25, 0.75, 0.125],
  );
  assert.ok(near(halton(1, 3), 1 / 3));
  assert.ok(near(halton(2, 3), 2 / 3));
  assert.ok(near(halton(4, 3), 4 / 9));
});

test("jitter stays inside the pixel, cycles and averages near the centre", () => {
  let sx = 0,
    sy = 0;
  const seen = new Set();
  for (let f = 0; f < JITTER_PHASES; f++) {
    const [x, y] = jitterAt(f);
    assert.ok(Math.abs(x) < 0.5 && Math.abs(y) < 0.5);
    sx += x;
    sy += y;
    seen.add(`${x},${y}`);
    assert.deepEqual(jitterAt(f + JITTER_PHASES), [x, y]);
  }
  assert.equal(seen.size, JITTER_PHASES);
  assert.ok(Math.abs(sx / JITTER_PHASES) < 0.1);
  assert.ok(Math.abs(sy / JITTER_PHASES) < 0.1);
});

test("jittered projection shifts every point by exactly the jitter", () => {
  const c = camera();
  const w = 1920,
    h = 1080,
    jx = 0.375,
    jy = -0.2;
  const m = jitterProjection(c.projectionMatrix.clone(), jx, jy, w, h);
  for (const p of [
    [0, 1, 0],
    [5, 0, -40],
    [-30, 12, -600],
  ]) {
    const view = new T.Vector3(...p).applyMatrix4(c.matrixWorldInverse);
    const a = view.clone().applyMatrix4(c.projectionMatrix);
    const b = view.clone().applyMatrix4(m);
    assert.ok(near(((b.x - a.x) * w) / 2, jx, 1e-6));
    assert.ok(near(((b.y - a.y) * h) / 2, jy, 1e-6));
    assert.ok(near(b.z, a.z, 1e-9));
  }
});

test("camera cuts: teleports and snaps, not driving or turning", () => {
  const a = camera();
  const b = camera();
  b.position.x += 1.5; // 90 km/h at 60 fps
  b.rotateY(0.05);
  b.updateMatrixWorld();
  assert.equal(isCameraCut(a.matrixWorld, b.matrixWorld), false);
  b.position.x += CUT_DISTANCE + 1;
  b.updateMatrixWorld();
  assert.equal(isCameraCut(a.matrixWorld, b.matrixWorld), true);
  const c = camera();
  c.rotateY(1.2);
  c.updateMatrixWorld();
  assert.equal(isCameraCut(a.matrixWorld, c.matrixWorld), true);
});

test("temporal state jitters, restores and tracks history validity", () => {
  let t = 0;
  const s = createTemporalState({ now: () => t });
  const c = camera();
  const proj = c.projectionMatrix.clone();
  const step = () => {
    s.begin(c, 800, 600);
    const jittered = !c.projectionMatrix.equals(proj);
    const id = new T.Matrix4().multiplyMatrices(
      c.projectionMatrix,
      c.projectionMatrixInverse,
    ).elements;
    id.forEach((v, i) => assert.ok(near(v, i % 5 === 0 ? 1 : 0, 1e-6)));
    s.end(c);
    assert.ok(c.projectionMatrix.equals(proj), "projection restored");
    t += 16;
    return { valid: s.historyValid, reason: s.resetReason, jittered };
  };
  const first = step();
  assert.equal(first.valid, false);
  assert.equal(first.reason, "start");
  assert.ok(first.jittered);
  const second = step();
  assert.equal(second.valid, true);
  assert.equal(second.reason, null);
  // The previous view is last frame's camera, not this one.
  const before = new T.Matrix4().copy(c.matrixWorld).invert();
  c.position.x += 0.5;
  c.updateMatrixWorld();
  s.begin(c, 800, 600);
  assert.ok(s.prevView.equals(before));
  assert.ok(s.prevProj.equals(proj));
  s.end(c);
  t += 16;
  // Manual reset (teleport hook).
  s.reset("teleport");
  assert.equal(step().reason, "teleport");
  assert.equal(step().valid, true);
  // Resize.
  s.begin(c, 640, 480);
  assert.equal(s.resetReason, "resize");
  s.end(c);
  t += STALL_SECONDS * 1000 + 1;
  s.begin(c, 640, 480);
  assert.equal(s.resetReason, "stall");
  s.end(c);
  t += 16;
  // Teleport detected from the camera itself.
  c.position.z += 500;
  c.updateMatrixWorld();
  s.begin(c, 640, 480);
  assert.equal(s.resetReason, "cut");
  assert.ok(s.prevView.equals(new T.Matrix4().copy(c.matrixWorld).invert()));
  s.end(c);
});

test("a disabled jitter leaves the projection untouched", () => {
  const s = createTemporalState({ now: () => 0 });
  const c = camera();
  const proj = c.projectionMatrix.clone();
  s.begin(c, 800, 600, { jitter: false });
  assert.ok(c.projectionMatrix.equals(proj));
  assert.deepEqual(s.jitter.toArray(), [0, 0]);
  s.end(c);
});

test("aa mode: option, then ?aa=, then the quality default", () => {
  assert.equal(resolveAAMode(undefined, "high", ""), "taa");
  assert.equal(resolveAAMode(undefined, "low", ""), "fxaa");
  assert.equal(resolveAAMode(undefined, "high", "?aa=fxaa"), "fxaa");
  assert.equal(resolveAAMode(undefined, "low", "?x=1&aa=taa"), "taa");
  assert.equal(resolveAAMode(undefined, "high", "?aa=off"), "off");
  assert.equal(resolveAAMode(undefined, "high", "?aa=bogus"), "taa");
  assert.equal(resolveAAMode("fxaa", "high", "?aa=taa"), "fxaa");
});

test("the scene takes fewer samples when TAA adds its own", () => {
  assert.equal(sceneSamples("taa", "high"), 2);
  assert.equal(sceneSamples("fxaa", "high"), 4);
  assert.equal(sceneSamples("off", "high"), 4);
  assert.equal(sceneSamples("taa", "low"), 0);
  assert.equal(sceneSamples("fxaa", "low"), 0);
});

test("resolve shader writes depth to history alpha and guards history", () => {
  assert.match(TAA_GLSL, /gl_FragColor=vec4\(cur,z\);return;/);
  assert.match(TAA_GLSL, /historyValid<\.5/);
  assert.match(TAA_GLSL, /clipBox/);
  // GLSL ES 1.0-compatible: no texelFetch or integer textures.
  assert.doesNotMatch(TAA_GLSL, /texelFetch|textureSize/);
});

test("resolve shader drops history on independent motion", () => {
  // Constant-depth motion passes the depth tests; history outside the
  // current colour range must switch to a near-full current-frame blend.
  assert.match(TAA_GLSL, /float moving=smoothstep\(/);
  // Slow movers: a 1.5 sigma band lets lagged history pass as static.
  assert.match(
    TAA_GLSL,
    /out3=max\(max\(lo,mu-1\.1\*sig\)-hy,hy-min\(hi,mu\+1\.1\*sig\)\)/,
  );
  assert.match(TAA_GLSL, /\.92\*moving/);
  assert.match(TAA_GLSL, /mix\(\.75,1\.25,conf\)\*\(1\.-\.4\*moving\)/);
});

test("history kernel sharpens only with subpixel motion", () => {
  // Keys cubic with a=-.5 (Catmull-Rom) when still; deeper lobes scale with
  // the fractional reprojection offset once the pixel moves.
  assert.match(TAA_GLSL, /vec3 historyAt\(vec2 uv,float a\)/);
  assert.match(TAA_GLSL, /fract\(puv\/pixel-\.5\)/);
  assert.match(
    TAA_GLSL,
    /float a=-\.5-\.5\*max\(fr\.x,fr\.y\)\*smoothstep\(\.02,\.25,motion\)/,
  );
});
