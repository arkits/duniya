// Self-contained lighting for the mill. enter() snapshots everything the city
// lighting owns (fog, background, environment, exposure, sun, sky, sea and
// any other scene lights) and applies a grey monsoon overcast; exit() puts
// every value back exactly.
import * as T from "three";
import { onRestored } from "../../render/restored.ts";
import type { ArenaContext } from "../../types/arenas.ts";
import type { XZ } from "../../types/vehicles.ts";

export const MILL_LIGHT = {
  fog: { color: 0x626e78, density: 0.014 },
  exposure: 1.05,
  sun: { color: 0xe0edff, intensity: 3.6, offset: [10, 48, -19] },
  hemi: { sky: 0xc3d4e6, ground: 0x877364, intensity: 1.39 },
  environmentIntensity: 0.67,
  evening: 0.44,
};

export function createLighting(
  ctx: ArenaContext,
  arenaGroup: T.Group,
  cfg = MILL_LIGHT,
) {
  const { scene, renderer, sun } = ctx;
  const fog = new T.FogExp2(cfg.fog.color, cfg.fog.density);
  const hemi = new T.HemisphereLight(
    cfg.hemi.sky,
    cfg.hemi.ground,
    cfg.hemi.intensity,
  );
  hemi.visible = false;
  scene.add(hemi);
  // Broad, unshadowed window light catches the front of the face under
  // the horns. Keep both ends within the group so travel hides it.
  const windowLight = new T.DirectionalLight(0xfff6e9, 1.83);
  windowLight.position.set(-12, 17, 13);
  arenaGroup.add(windowLight, windowLight.target);
  let env: T.CubeTexture | null = null,
    saved: { [detail: string]: any } | null = null;

  /** One-off reflection probe of the hall (lit) for the wet floor and metals. */
  function bakeEnvironment(origin: XZ) {
    const target = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType });
    const cam = new T.CubeCamera(0.5, 400, target);
    cam.position.set(origin.x, 4, origin.z);
    scene.add(cam);
    const prev = scene.environment;
    scene.environment = null;
    cam.update(renderer, scene);
    scene.environment = prev;
    scene.remove(cam);
    const pm = new T.PMREMGenerator(renderer);
    env = pm.fromCubemap(target.texture).texture;
    pm.dispose();
    target.dispose();
  }
  onRestored(renderer, () => {
    env = null;
    if (!saved) return; // baked on the way in
    bakeEnvironment(saved.origin);
    scene.environment = env;
  });

  function enter(origin: XZ) {
    if (saved) return;
    const others: [light: T.Object3D, intensity: number, visible: boolean][] =
      [];
    scene.traverse((o) => {
      if (o.isLight && o !== sun && o !== hemi && !isInside(o, arenaGroup))
        others.push([o, (o as T.Light).intensity, o.visible]);
    });
    saved = {
      origin,
      fog: scene.fog,
      background: scene.background,
      environment: scene.environment,
      environmentIntensity: scene.environmentIntensity,
      exposure: renderer.toneMappingExposure,
      sunColor: sun.color.clone(),
      sunIntensity: sun.intensity,
      sunOffset: sun.userData.offset?.clone(),
      skyVisible: sun.userData.sky?.visible,
      seaVisible: sun.userData.sea?.visible,
      others,
    };
    scene.fog = fog;
    scene.background = new T.Color(cfg.fog.color);
    renderer.toneMappingExposure = cfg.exposure;
    sun.color.set(cfg.sun.color);
    sun.intensity = cfg.sun.intensity;
    sun.userData.offset?.set(...cfg.sun.offset);
    if (sun.userData.sky) sun.userData.sky.visible = false;
    if (sun.userData.sea) sun.userData.sea.visible = false;
    for (const [o] of others) o.visible = false;
    hemi.visible = true;
    arenaGroup.visible = true;
    // The main loop moves the sun along later, but the probe is taken now.
    sun.position.set(origin.x, 0, origin.z).add(sun.userData.offset);
    sun.target.position.set(origin.x, 0, origin.z);
    if (!env) bakeEnvironment(origin);
    scene.environment = env;
    scene.environmentIntensity = cfg.environmentIntensity;
  }

  function exit() {
    if (!saved) return;
    const s = saved;
    scene.fog = s.fog;
    scene.background = s.background;
    scene.environment = s.environment;
    scene.environmentIntensity = s.environmentIntensity;
    renderer.toneMappingExposure = s.exposure;
    sun.color.copy(s.sunColor);
    sun.intensity = s.sunIntensity;
    if (s.sunOffset) sun.userData.offset.copy(s.sunOffset);
    if (sun.userData.sky) sun.userData.sky.visible = s.skyVisible;
    if (sun.userData.sea) sun.userData.sea.visible = s.seaVisible;
    for (const [o, intensity, visible] of s.others) {
      o.intensity = intensity;
      o.visible = visible;
    }
    hemi.visible = false;
    arenaGroup.visible = false;
    saved = null;
  }

  return {
    enter,
    exit,
    get active() {
      return !!saved;
    },
    hemi,
    cfg,
  };
}

function isInside(o: T.Object3D | null, group: T.Object3D) {
  for (let p = o; p; p = p.parent) if (p === group) return true;
  return false;
}
