import * as T from "three";
import { createAO } from "./post/ao.js";
import { createBloom } from "./post/bloom.js";
import { createBustedPass } from "./post/busted.js";
import { createComposite } from "./post/composite.js";
import { createAA, resolveAAMode } from "./post/aa.js";
import { createTAA } from "./post/taa.js";
import { createLens } from "./post/lens.js";
import { createSunShadows } from "./post/shadows.js";
import { resolveQuality } from "./post/pass.js";
import { createCulling } from "./culling.js";
import { precompile } from "./precompile.js";
import { createGpuTimer } from "./post/gpu-timer.js";
import { GRADES, LENS, blendGrades, zoneWeights } from "./post/grades.js";

// Frame pipeline: the scene renders into a multisampled linear HDR target,
// then half-res ambient occlusion, a bloom mip chain, one composite (AO,
// aerial haze, bloom, exposure, ACES, grade, vignette) into an 8-bit display
// target, anti-aliasing, and a lens pass (sharpen, fringe, grain) to the
// screen. Every stage lives in post/ behind createX(renderer, { quality }).
// Quality: options.quality or ?quality=low|high (default high).
// Anti-aliasing: options.aa or ?aa=taa|fxaa|off (default taa on high, fxaa
// on low). Under TAA the camera is jittered for the scene, AO and composite
// passes, and the resolved history feeds the lens pass directly.
// render.resetHistory(reason) drops TAA history (teleports, scene switches);
// camera cuts, resizes and stalls are also detected on their own.
export function createFilm(renderer, scene, camera, options = {}) {
  const quality = resolveQuality(options.quality);
  const high = quality === "high";
  const frame = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: high ? 4 : 0,
    // 32-bit float depth. With the renderer's reversed depth buffer this
    // keeps sub-millimetre precision out to the horizon despite the 8 cm
    // near plane; a 24-bit buffer z-fights decals and sign faces from ~40 m.
    depthTexture: new T.DepthTexture(1, 1, T.FloatType),
  });
  const display = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
  const aaMode = resolveAAMode(options.aa, quality);
  const taa = aaMode === "taa" ? createTAA(renderer, { quality }) : null;
  const graded =
    aaMode === "fxaa"
      ? new T.WebGLRenderTarget(1, 1, {
          depthBuffer: false,
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
        })
      : null;
  const ao = createAO(renderer, { quality });
  const bloom = createBloom(renderer, { quality });
  const composite = createComposite(renderer);
  const aa = graded ? createAA(renderer, { quality }) : null;
  const lens = createLens(renderer, {
    quality,
    lens: taa ? { ...LENS, sharpen: 0.38 } : LENS,
  });
  const timer = createGpuTimer(renderer);
  if (/[?&]debug=ao/.test(globalThis.location?.search ?? ""))
    composite.uniforms.debugView.value = 1;

  let sun = null;
  scene.traverse((o) => {
    if (!sun && o.isDirectionalLight && o.castShadow) sun = o;
  });
  const shadows = sun ? createSunShadows(sun, camera, { quality }) : null;
  const culling = createCulling(camera, shadows);
  // The wet road (monsoon.js), drawn ahead of the main pass.
  const { mirror = null } = options;

  // ?off=ao,bloom,fit disables stages (for profiling).
  const off = new Set(
    (
      /[?&]off=([\w,]+)/.exec(globalThis.location?.search ?? "")?.[1] ?? ""
    ).split(","),
  );
  const u = composite.uniforms;
  if (off.has("ao")) u.aoStrength.value = 0;
  if (off.has("bloom")) u.bloomMix.value = 0;
  const size = new T.Vector2(),
    sunDir = new T.Vector3();
  // The world's share of the canvas resolution; the lens pass scales it up.
  let scale = 1;
  let width = 0,
    height = 0;

  function resize(w, h) {
    width = w;
    height = h;
    frame.setSize(w, h);
    display.setSize(w, h);
    graded?.setSize(w, h);
    taa?.setSize(w, h);
    ao.setSize(w, h);
    bloom.setSize(w, h);
    u.aoPixel.value.set(1 / Math.ceil(w / 2), 1 / Math.ceil(h / 2));
    u.aspect.value = w / h;
  }

  function grade(dusk) {
    const z = sun?.userData.zones ?? { night: dusk };
    const g = scene.userData.filmGrade ?? blendGrades(zoneWeights(z), GRADES);
    u.exposure.value = 2 ** g.exposure * renderer.toneMappingExposure;
    u.wb.value.fromArray(g.wb);
    u.contrast.value = g.contrast;
    u.saturation.value = g.saturation;
    u.lift.value.fromArray(g.lift);
    u.gamma.value.fromArray(g.gamma);
    u.gain.value.fromArray(g.gain);
    u.shadowTint.value.fromArray(g.shadowTint);
    u.highlightTint.value.fromArray(g.highlightTint);
    u.hazeColor.value.fromArray(g.hazeColor);
    u.hazeSun.value.fromArray(g.hazeSun);
    u.haze.value.set(g.density, g.falloff, g.start, g.sunPower);
    u.hazeOpacity.value = g.opacity;
    if (!off.has("bloom")) u.bloomMix.value = g.bloom;
    u.vignette.value = LENS.vignette;
  }

  function render(dusk = 0) {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.round(size.x * scale)),
      h = Math.max(1, Math.round(size.y * scale));
    if (w !== width || h !== height) resize(w, h);
    if (!off.has("fit")) shadows?.update();
    grade(dusk);
    culling.begin(height);
    const now = performance.now();
    const wet = mirror?.inView(camera);
    const reflect = wet && mirror.stale(camera, now);
    if (reflect)
      culling.prepareMirror(
        mirror.position.y,
        mirror.reach,
        mirror.mirrorHeight,
      );
    // Every pass below shows the same instant: update the graph once.
    scene.updateMatrixWorld();
    const { matrixWorldAutoUpdate } = scene;
    scene.matrixWorldAutoUpdate = false;
    try {
      if (reflect) {
        timer.begin("mirror");
        culling.drawMirror(() => mirror.reflect(renderer, scene, camera, now));
        timer.end();
      } else if (wet) mirror.reproject(camera);
      if (!taa) return draw();
      // Jitter only after the shadow fit, which reads the camera frustum.
      taa.begin(camera, width, height);
      try {
        draw();
      } finally {
        taa.end(camera);
      }
    } finally {
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
    }
  }

  let resolved, bustedPass;
  function draw() {
    timer.begin("scene");
    renderer.setRenderTarget(frame);
    culling.drawMain(() => renderer.render(scene, camera));
    timer.end();

    timer.begin("ao");
    if (!off.has("ao")) ao.render(frame.depthTexture, camera);
    timer.end();
    timer.begin("bloom");
    if (!off.has("bloom")) bloom.render(frame.texture);
    timer.end();
    timer.begin("composite");
    u.source.value = frame.texture;
    u.depth.value = frame.depthTexture;
    u.ao.value = ao.texture;
    u.bloom.value = bloom.texture;
    u.bloomLevels.value = bloom.levels;
    u.projInv.value.copy(camera.projectionMatrixInverse);
    u.camWorld.value.copy(camera.matrixWorld);
    u.camY.value = camera.position.y;
    if (sun)
      u.sunDir.value.copy(
        sunDir.copy(sun.position).sub(sun.target.position).normalize(),
      );
    renderer.setRenderTarget(display);
    composite.render(renderer);
    timer.end();

    timer.begin("aa+lens");
    let out = display.texture;
    if (taa) out = taa.resolve(display.texture, frame.depthTexture, camera);
    else if (graded) {
      renderer.setRenderTarget(graded);
      aa.render(display.texture, width, height);
      out = graded.texture;
    }
    renderer.setRenderTarget(null);
    resolved = out;
    lens.render(out, width, height);
    timer.end();
  }

  render.aa = aaMode;
  render.busted = (seconds) => {
    bustedPass ??= createBustedPass(renderer);
    bustedPass(resolved, seconds);
  };
  // Resolves when everything within `reach` metres can draw without stalling.
  render.prepare = (reach = 2000) =>
    precompile(renderer, scene, camera, frame, reach);
  render.setScale = (share) => (scale = share);
  render.resetHistory = (reason) => taa?.reset(reason);
  return render;
}
