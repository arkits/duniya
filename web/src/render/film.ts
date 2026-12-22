import * as T from "three";
import { createAO } from "./post/ao.ts";
import { createBloom } from "./post/bloom.ts";
import { createBustedPass } from "./post/busted.ts";
import { createComposite } from "./post/composite.ts";
import { createLamplight } from "./post/lamplight.ts";
import { drawn as lampsDrawn } from "./lamp-glow.ts";
import {
  createAA,
  isTemporal,
  resolveAAMode,
  sceneSamples,
} from "./post/aa.ts";
import { createTAA } from "./post/taa.ts";
import { createLens } from "./post/lens.ts";
import { createSunShadows } from "./post/shadows.ts";
import { resolveQuality } from "./post/pass.ts";
import { createCulling, elsewhere } from "./culling.ts";
import { holdPoses } from "./bones.ts";
import { drawByProgram } from "./draw-order.ts";
import { shareShaders } from "./shared-shaders.ts";
import { patchIdleLights } from "./idle-lights.ts";
import { biasFor, patchMipBias, withMipBias } from "./mip-bias.ts";
import { precompile } from "./precompile.ts";
import { LOADING, PLAYING, createWarmUp } from "./warm-up.ts";
import { isHandheld } from "./device.ts";
import { createGpuTimer } from "./post/gpu-timer.ts";
import { GRADES, LENS, blendGrades, zoneWeights } from "./post/grades.ts";
import type { MirrorPart } from "./culling.ts";
import type { wetAsphalt } from "./monsoon.ts";

// Frame pipeline: the scene renders into a multisampled linear HDR target,
// then half-res ambient occlusion and street lamp light, a bloom mip chain, one composite (AO, lamps,
// aerial haze, bloom, exposure, ACES, grade, vignette) into an 8-bit display
// target, anti-aliasing, and a lens pass (sharpen, fringe, grain) to the
// screen. Every stage lives in post/ behind createX(renderer, { quality }).
// Quality: options.quality or ?quality=low|high (default high).
// Anti-aliasing: options.aa or ?aa=taa|taau|fxaa|off (default taa on high,
// fxaa on low). taau also scales the picture up to the canvas. Under both the
// camera is jittered for the scene, AO and composite passes, and the resolved
// history feeds the lens pass directly.
// render.resetHistory(reason) drops TAA history (teleports, scene switches);
// camera cuts, resizes and stalls are also detected on their own.
export interface FilmOptions {
  quality?: string; // low or high
  aa?: string; // taa, taau, fxaa or off
  shadows?: string; // high, low or off
  ao?: boolean;
  bloom?: boolean;
  /** The wet road (monsoon.ts). */
  mirror?: ReturnType<typeof wetAsphalt> | null;
}

export function createFilm(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  options: FilmOptions = {},
) {
  const quality = resolveQuality(options.quality);
  const frame = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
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
  // Each anti-aliasing pass is built when first chosen.
  const temporal: Record<string, ReturnType<typeof createTAA>> = {};
  let aaMode: string,
    aa: {
      render: (input: T.Texture, width: number, height: number) => void;
    } | null = null,
    graded: T.WebGLRenderTarget | null = null;
  patchIdleLights();
  patchMipBias();
  drawByProgram(renderer);
  shareShaders(renderer, elsewhere);
  const ao = createAO(renderer, { quality });
  const bloom = createBloom(renderer, { quality });
  const lamplight = createLamplight(renderer);
  const composite = createComposite(renderer);
  const lens = createLens(renderer, { quality, lens: LENS });
  const timer = createGpuTimer(renderer);
  const frugal = isHandheld(),
    warmUp = createWarmUp(renderer, scene, camera, frame, { frugal });
  let budget = PLAYING;
  if (/[?&]debug=ao/.test(globalThis.location?.search ?? ""))
    composite.uniforms.debugView.value = 1;

  // A scene that works out its own matrix makes everything in it do the same,
  // every frame: scenery that never moves, and groups that culling let sleep.
  scene.matrixAutoUpdate = false;

  let sun: T.DirectionalLight | null = null;
  scene.traverse((o) => {
    if (!sun && o.isDirectionalLight && o.castShadow)
      sun = o as T.DirectionalLight;
  });
  const shadows = sun
    ? createSunShadows(sun, camera, { quality: options.shadows ?? quality })
    : null;
  // The wet road (monsoon.ts), drawn ahead of the main pass.
  const { mirror = null } = options;

  // ?off=ao,bloom,fit,occlusion disables stages (for profiling).
  const off = new Set(
    (
      /[?&]off=([\w,]+)/.exec(globalThis.location?.search ?? "")?.[1] ?? ""
    ).split(","),
  );
  const culling = createCulling(camera, shadows, {
    occlusion: !off.has("occlusion"),
    sparseMirror: quality === "low",
  });
  const u = composite.uniforms;
  let aoOn = true,
    bloomOn = true;
  const size = new T.Vector2(),
    canvas = new T.Vector2(), // the size last time
    fogColor = new T.Vector3(),
    sunDir = new T.Vector3();
  // The world's share of the canvas resolution; the lens pass scales it up.
  let scale = 1;
  let width = 0,
    height = 0;

  function resize(w: number, h: number) {
    width = w;
    height = h;
    frame.setSize(w, h);
    display.setSize(w, h);
    // Passes that are switched off give their memory back.
    const share = (on: boolean) => (on ? [w, h] : [1, 1]) as [number, number];
    graded?.setSize(...share(aaMode === "fxaa"));
    for (const [mode, pass] of Object.entries(temporal))
      if (mode === "taau" && mode === aaMode) pass.setSize(size.x, size.y);
      else pass.setSize(...share(mode === aaMode));
    ao.setSize(...share(aoOn));
    bloom.setSize(...share(bloomOn));
    lamplight.setSize(w, h);
    u.aoPixel.value.set(1 / Math.ceil(w / 2), 1 / Math.ceil(h / 2));
    u.aspect.value = w / h;
  }

  /**
   * Change the picture while playing. After `shadows`, prepare() avoids a
   * stall.
   */
  function configure(next: FilmOptions) {
    if (next.aa) {
      aaMode = next.aa;
      if (isTemporal(aaMode))
        temporal[aaMode] ??= createTAA(renderer, {
          quality,
          upsample: aaMode === "taau",
        });
      if (aaMode === "fxaa") {
        aa ??= createAA(renderer, { quality });
        graded ??= new T.WebGLRenderTarget(1, 1, {
          depthBuffer: false,
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
        });
      }
      const samples = sceneSamples(aaMode, quality);
      if (samples !== frame.samples) {
        frame.samples = samples;
        frame.dispose(); // allocated again with the new count
      }
      mirror?.matchSamples(samples);
      lens.sharpen = isTemporal(aaMode) ? 0.38 : LENS.sharpen;
      (render as any).aa = aaMode;
    }
    if (next.shadows && shadows) {
      shadows.setQuality(next.shadows);
      culling.readShadows();
    }
    aoOn = (next.ao ?? aoOn) && !off.has("ao");
    bloomOn = (next.bloom ?? bloomOn) && !off.has("bloom");
    u.aoStrength.value = aoOn ? 1 : 0;
    if (!bloomOn) u.bloomMix.value = 0;
    width = height = 0; // size the passes again
  }

  function grade(dusk: number) {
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
    // The grade includes a warm solar halo. It must disappear behind
    // cloud and fade into blue haze after twilight.
    if (!scene.userData.filmGrade && sun?.userData.zones && scene.fog) {
      const { cloud, dark } = sun.userData.zones;
      u.hazeSun.value.multiplyScalar((1 - cloud) * (1 - dark));
      const { r, g, b } = scene.fog.color;
      u.hazeColor.value.lerp(fogColor.set(r, g, b), Math.max(cloud, dark));
    }
    u.haze.value.set(
      // The grades are set for murky weather. Clear air has a third of it.
      g.density *
        (1 - 0.62 * (z.lookout ?? 0)) *
        (scene.userData.filmGrade ? 1 : 0.35 + 0.65 * (z.murk ?? 0)),
      g.falloff,
      g.start,
      g.sunPower,
    );
    u.hazeOpacity.value = g.opacity;
    if (bloomOn) u.bloomMix.value = g.bloom;
    u.vignette.value = LENS.vignette;
  }

  /**
   * @param around whether the shadows are also seen from elsewhere, such as in
   *   the mirrors of a car
   */
  function render(dusk = 0, around = false) {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.round(size.x * scale)),
      h = Math.max(1, Math.round(size.y * scale));
    if (w !== width || h !== height || !size.equals(canvas)) {
      canvas.copy(size);
      resize(w, h);
    }
    camera.updateMatrixWorld();
    const wet = mirror?.inView(camera);
    if (!off.has("fit"))
      shadows?.update(wet ? mirror!.position.y : undefined, around);
    grade(dusk);
    warmUp.begin(budget);
    culling.begin(height);
    const now = performance.now();
    let reflect: MirrorPart | null = wet
      ? mirror!.due(camera, now, shadows?.drawsFar)
      : null;
    if (reflect && off.has("split")) reflect = "all";
    if (reflect)
      culling.prepareMirror(
        reflect,
        mirror!.position.y,
        mirror!.reach,
        mirror!.mirrorHeight,
      );
    // Every pass below shows the same instant: update the graph once.
    scene.updateMatrixWorld();
    const { matrixWorldAutoUpdate } = scene;
    scene.matrixWorldAutoUpdate = false;
    try {
      holdPoses(passes);
    } finally {
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
    }
    function passes() {
      if (reflect) {
        timer.begin("mirror");
        culling.drawMirror(() =>
          mirror!.reflect(renderer, scene, camera, now, reflect),
        );
        timer.end();
      }
      if (wet && reflect !== "all") mirror!.reproject(camera);
      const taa = temporal[aaMode];
      if (!taa) return draw();
      // Jitter only after the shadow fit, which reads the camera frustum.
      taa.begin(camera, width, height);
      try {
        draw();
      } finally {
        taa.end(camera);
      }
    }
  }

  let resolved: T.Texture, bustedPass;
  function draw() {
    timer.begin("scene");
    renderer.setRenderTarget(frame);
    lampsDrawn.length = 0;
    withMipBias(aaMode === "taau" ? biasFor(height / size.y) : 0, () =>
      culling.drawMain(() => renderer.render(scene, camera)),
    );
    timer.end();

    timer.begin("ao");
    if (aoOn) ao.render(frame.depthTexture, camera);
    timer.end();
    timer.begin("lamps");
    const fog = scene.fog as T.FogExp2 | null;
    u.lampsOn.value = lamplight.render(
      frame.depthTexture,
      camera,
      fog?.density ?? 0,
    );
    timer.end();
    timer.begin("bloom");
    if (bloomOn) bloom.render(frame.texture);
    timer.end();
    timer.begin("composite");
    u.source.value = frame.texture;
    u.depth.value = frame.depthTexture;
    u.ao.value = ao.texture;
    u.lamps.value = lamplight.texture;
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
    if (temporal[aaMode])
      out = temporal[aaMode].resolve(
        display.texture,
        frame.depthTexture,
        camera,
      );
    else if (aaMode === "fxaa") {
      renderer.setRenderTarget(graded);
      aa!.render(display.texture, width, height);
      out = graded!.texture;
    }
    renderer.setRenderTarget(null);
    resolved = out;
    if (aaMode === "taau") lens.render(out, size.x, size.y);
    else lens.render(out, width, height);
    timer.end();
  }

  render.configure = configure;
  configure({
    ...options,
    shadows: undefined,
    aa: resolveAAMode(options.aa, quality),
  });
  render.busted = (seconds: number, wasted: boolean) => {
    bustedPass ??= createBustedPass(renderer);
    bustedPass(resolved, seconds, wasted);
  };
  /**
   * For another set of lights. Resolves when everything around can draw without
   * stalling.
   */
  render.prepare = () => {
    warmUp.reset();
    return precompile(renderer, scene, camera, frame, 2000);
  };
  /**
   * Behind the loading screen: the same for the whole scene, what is hidden or
   * far off included, and then draw a bit of all of it (warm-up.ts).
   * @param samples makes one of each thing that only turns up later
   */
  render.rehearse = async (
    textures: Iterable<T.Texture>,
    samples: () => T.Object3D[] = () => [],
  ) => {
    const reach = frugal ? 2000 : Infinity;
    await precompile(renderer, scene, camera, frame, reach);
    if (frugal) return;
    warmUp.admit(...scene.children, ...samples());
    warmUp.upload(textures);
    budget = LOADING;
    const end = performance.now() + 20000; // a lost context never gets ready
    while (warmUp.busy && performance.now() < end) {
      render();
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve));
    }
    budget = PLAYING;
  };
  /** Whether all of these can be drawn without stalling (warm-up.ts). */
  render.admit = warmUp.admit;
  /** 0..1, how fast the player feels they are going. */
  render.setRush = (amount: number) => (lens.rush = amount);
  render.setScale = (share: number) => (scale = share);
  render.resetHistory = (reason: string) => {
    for (const pass of Object.values(temporal)) pass.reset(reason);
  };
  return render;
}
