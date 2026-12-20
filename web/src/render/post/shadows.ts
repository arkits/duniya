// Sun shadows in two cascades. The game places the sun at player + offset
// every frame; just before rendering we fit each cascade's box ahead of the
// camera, snap it to whole shadow texels (no crawling edges when the camera
// moves) and set a PCF kernel per cascade. Maps to a UE directional light's
// Dynamic Shadow Distance + Cascade Count 2 + Shadow Sharpness.
//
//   near  the sun's own shadow map: a tight box for crisp contact shadows.
//   far   a black, shadow-only DirectionalLight sharing the sun's direction.
//         Its map covers the street out to ~240 m at a coarser texel and is
//         re-rendered only when its box has slid some 9 m (of 300), the sun
//         has turned, or every 4th frame (its matrix stays consistent with
//         its map, so static shadows never lag; only distant movers trail by
//         up to three frames). The patched lighting chunk below reads it wherever a
//         fragment falls outside the near box, cross-fading over a band, and
//         never lights with it.
//
// Quality low (or a shader patch that no longer matches three's chunks)
// keeps a single, wider near map. ?off=cascade disables the far cascade for
// profiling.
import * as T from "three";
import { createShadowReach } from "./shadow-reach.ts";
import { strained } from "../strain.ts";
import type { ShadowReach } from "./shadow-reach.ts";

export const SHADOW_SETTINGS: Readonly<
  Record<"low" | "high", { near: Cascade; far?: Cascade; single?: Cascade }>
> = Object.freeze({
  // Drawn every other frame, so that a phone has time for everything else.
  low: {
    near: {
      size: 2048,
      half: 42,
      radius: 1.5,
      ahead: 0.55,
      every: 2,
      slack: 64,
    },
  },
  high: {
    near: { size: 3072, half: 38, radius: 2, ahead: 0.5 },
    // Re-rendered when its box has slid `slack` texels or the sun turned,
    // otherwise every `every` frames so distant traffic keeps its shadow.
    far: {
      size: 2048,
      half: 150,
      radius: 1.2,
      ahead: 0.62,
      every: 4,
      slack: 64,
    },
    // Used when the far cascade is unavailable: one map has to reach further.
    single: { size: 3072, half: 54, radius: 2.2, ahead: 0.55 },
  },
});

// Fraction of the near box (per side) over which it fades into the far map.
export const CASCADE_FADE = 0.07;

/** Pure helper: snap a light-space coordinate to the shadow texel grid. */
export function snapToTexel(x: number, texel: number) {
  return Math.round(x / texel) * texel;
}

/**
 * Pure: should the far cascade be re-rendered this frame?
 * @param moved distance its snapped box centre moved since the last
 *   render, in metres
 * @param turned 1 - cos(angle) the sun turned since then
 * @param idle frames since the last render
 */
export function farRefreshDue(
  moved: number,
  turned: number,
  idle: number,
  c: Cascade,
) {
  return idle >= c.every! || moved > c.slack! * texelSize(c) || turned > 1e-6;
}

/** World-space size of one shadow texel for a cascade. */
export function texelSize({ size, half }: Cascade) {
  return (2 * half) / size;
}

export interface Cascade {
  size: number;
  half: number;
  radius: number;
  ahead: number;
  slack?: number;
  every?: number;
}

/**
 * Pure helper: the cascades to build for a quality level.
 */
export function cascadeLayout(
  quality: string,
  { cascade = true }: { cascade?: boolean } = {},
): { near: Cascade | null; far: Cascade | null } {
  if (quality === "off") return { near: null, far: null };
  const q =
    SHADOW_SETTINGS[quality as keyof typeof SHADOW_SETTINGS] ??
    SHADOW_SETTINGS.high;
  if (q.far && cascade) return { near: q.near, far: q.far };
  return { near: q.single ?? q.near, far: null };
}

// ---------------------------------------------------------------------------
// Shader chunk patch. Exported pure so it can be unit tested against three's
// real chunks. Returns null when three's chunk text no longer matches.

const SHADOW_LINE =
  /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \], directionalLightShadow\.shadowMapSize, [^;]*vDirectionalShadowCoord\[ i \] \) : 1\.0;/;
const MASK_LINE =
  /shadow \*= receiveShadow \? getShadow\( directionalShadowMap\[ i \], directionalLight\.shadowMapSize, [^;]*vDirectionalShadowCoord\[ i \] \) : 1\.0;/;
const DIR_BLOCK =
  /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/;
const MARK = "// duniya sun cascade";

const PARS = `
${MARK}
#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 1 ) && ( NUM_DIR_LIGHTS > 1 )
	#define SUN_CASCADE
	#define SUN_CASCADE_FADE ${CASCADE_FADE.toFixed(3)}
	// A black shadow-casting directional light in slot 1 is the far cascade
	// of the sun in slot 0 (shadow casters sort first, in scene order).
	bool sunCascadeLinked() {
		return dot( directionalLights[ 1 ].color, vec3( 1.0 ) ) <= 0.0;
	}
	float getSunCascadeShadow( DirectionalLightShadow nearShadow ) {
		vec4 nc = vDirectionalShadowCoord[ 0 ];
		float nearS = getShadow( directionalShadowMap[ 0 ], nearShadow.shadowMapSize, nearShadow.shadowIntensity, nearShadow.shadowBias, nearShadow.shadowRadius, nc );
		if ( ! sunCascadeLinked() ) return nearS;
		vec2 p = nc.xy / nc.w;
		vec2 edge = min( p, 1.0 - p );
		float inner = smoothstep( 0.0, SUN_CASCADE_FADE, min( edge.x, edge.y ) );
		if ( inner >= 1.0 ) return nearS;
		DirectionalLightShadow farShadow = directionalLightShadows[ 1 ];
		float farS = getShadow( directionalShadowMap[ 1 ], farShadow.shadowMapSize, farShadow.shadowIntensity, farShadow.shadowBias, farShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] );
		return mix( farS, nearS, inner );
	}
#endif
`;

export function patchShadowChunks(chunks: Record<string, string>) {
  const begin = chunks.lights_fragment_begin;
  const mask = chunks.shadowmask_pars_fragment;
  const pars = chunks.shadowmap_pars_fragment;
  if (pars.includes(MARK)) return null; // already patched
  const block = DIR_BLOCK.exec(begin)?.[0];
  if (!block || !SHADOW_LINE.test(block) || !MASK_LINE.test(mask)) return null;
  const info = "getDirectionalLightInfo( directionalLight, directLight );";
  const re = /RE_Direct\( directLight,[^;]*\);/;
  if (!block.includes(info) || !re.test(block)) return null;

  const lit = block
    .replace(
      info,
      `#if defined( SUN_CASCADE ) && ( UNROLLED_LOOP_INDEX == 1 )
		if ( ! sunCascadeLinked() ) {
		#else
		{
		#endif
		${info}`,
    )
    .replace(
      SHADOW_LINE,
      (line) => `#if defined( SUN_CASCADE ) && ( UNROLLED_LOOP_INDEX == 0 )
		directLight.color *= ( directLight.visible && receiveShadow ) ? getSunCascadeShadow( directionalLightShadow ) : 1.0;
		#else
		${line}
		#endif`,
    )
    .replace(re, (call) => `${call}\n\t\t}`);

  const masked = mask.replace(
    MASK_LINE,
    (line) => `#if defined( SUN_CASCADE ) && ( UNROLLED_LOOP_INDEX == 0 )
		shadow *= receiveShadow ? getSunCascadeShadow( directionalLight ) : 1.0;
		#elif defined( SUN_CASCADE ) && ( UNROLLED_LOOP_INDEX == 1 )
		if ( ! sunCascadeLinked() ) ${line}
		#else
		${line}
		#endif`,
  );

  // Append inside the outer USE_SHADOWMAP block's tail: getShadow and the
  // shadow structs are declared by then.
  const end = pars.lastIndexOf("#endif");
  return {
    lights_fragment_begin: begin.replace(block, lit),
    shadowmask_pars_fragment: masked,
    shadowmap_pars_fragment: pars.slice(0, end) + PARS + pars.slice(end),
  };
}

let installed: boolean | null = null;
/** Patch three's ShaderChunk once; true when the far cascade can be used. */
export function installSunCascade(chunks = T.ShaderChunk) {
  if (installed !== null) return installed;
  if (chunks.shadowmap_pars_fragment.includes(MARK)) return (installed = true);
  const patched = patchShadowChunks(chunks);
  if (patched) Object.assign(chunks, patched);
  else console.warn("sun shadows: cascade patch did not apply, single map");
  return (installed = !!patched);
}
// Before any material compiles (film.ts imports this at startup).
installSunCascade();

// ---------------------------------------------------------------------------

const lightBox = () => ({
  center: new T.Vector3(),
  right: new T.Vector3(),
  up: new T.Vector3(),
});

function configure(
  shadow: T.DirectionalLightShadow,
  c: Cascade,
  depth: number,
) {
  if (shadow.mapSize.x !== c.size) {
    shadow.mapSize.set(c.size, c.size);
    shadow.map?.dispose();
    shadow.map = null;
  }
  shadow.radius = c.radius;
  // Normal offset scales with texel size; the small constant bias stops acne
  // on surfaces facing the sun without detaching contact shadows.
  const texel = texelSize(c);
  shadow.normalBias = texel * 1.4;
  shadow.bias = -0.00012;
  Object.assign(shadow.camera, {
    left: -c.half,
    right: c.half,
    top: c.half,
    bottom: -c.half,
    near: 1,
    far: depth,
  });
  shadow.camera.updateProjectionMatrix();
  return texel;
}

/** Shadow-only light carrying the far cascade (never lights anything). */
function farCascadeLight(sun: T.DirectionalLight) {
  const far = new T.DirectionalLight(0x000000, 0);
  far.name = "sun-far-cascade";
  far.castShadow = true;
  far.userData.sunCascade = true;
  // Rendered on demand (see farRefreshDue).
  far.shadow.autoUpdate = false;
  far.shadow.needsUpdate = true;
  sun.parent!.add(far, far.target);
  return far;
}

interface CascadeItem {
  light: T.DirectionalLight;
  c: Cascade;
  distance: number;
  texel: number;
  box: { center: T.Vector3; right: T.Vector3; up: T.Vector3 };
  /** What throws its shadow into view, as of when the map was drawn. */
  reach: ShadowReach;
}

// How far the camera may turn while a map is kept, in radians.
const TURN = 0.2;

export function createSunShadows(
  sun: T.DirectionalLight,
  camera: T.PerspectiveCamera,
  { quality = "high" } = {},
) {
  const off = /[?&]off=[\w,]*\bcascade\b/.test(
    globalThis.location?.search ?? "",
  );
  const cascade = !off && installSunCascade() && !!sun.parent;
  const cascades: CascadeItem[] = [];
  let farLight: T.DirectionalLight | null = null;
  const dir = new T.Vector3(),
    fwd = new T.Vector3(),
    anchor = new T.Vector3(),
    center = new T.Vector3(),
    offset = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3(),
    view = new T.Vector3();
  let puddles: number | undefined, // the height of those in view
    behind = false;
  const lastView = new T.Vector3(),
    nearView = new T.Vector3();
  const lastCenter = new T.Vector3(),
    lastDir = new T.Vector3();
  let idle = Infinity,
    rested = Infinity; // frames since the near map was drawn
  const nearCenter = new T.Vector3();

  function add(
    light: T.DirectionalLight,
    c: Cascade,
    distance: number,
    depth: number,
  ) {
    cascades.push({
      light,
      c,
      distance,
      texel: configure(light.shadow, c, depth),
      box: lightBox(),
      reach: createShadowReach(),
    });
  }
  function release({ shadow }: T.DirectionalLight) {
    shadow.map?.dispose();
    shadow.map = null;
  }
  /**
   * "high" | "low" | "off". Changes the number of lights, so materials need
   * new programs afterwards (film.ts prepare).
   */
  function setQuality(level: string) {
    const { near, far } = cascadeLayout(level, { cascade });
    cascades.length = 0;
    sun.castShadow = !!near;
    if (near) add(sun, near, 140, 320);
    else release(sun);
    if (far) {
      farLight ??= farCascadeLight(sun);
      add(farLight, far, 420, 900);
    } else if (farLight) release(farLight);
    // Layers, not `visible`: the arenas save and restore that one.
    if (far) farLight!.layers.enable(0);
    else farLight?.layers.disableAll();
    sun.shadow.autoUpdate = !near?.every;
    sun.shadow.needsUpdate = true;
    idle = rested = Infinity;
  }
  setQuality(quality);

  /** Texel-snapped box centre for a cascade, into `center`. */
  function fit({ c, texel }: CascadeItem) {
    // Centre the box ahead of the player so it covers the view trapezoid.
    center.copy(anchor).addScaledVector(fwd, c.half * c.ahead);
    const a = snapToTexel(center.dot(right), texel),
      b = snapToTexel(center.dot(up), texel),
      d = center.dot(dir);
    center
      .set(0, 0, 0)
      .addScaledVector(right, a)
      .addScaledVector(up, b)
      .addScaledVector(dir, d);
    return center;
  }

  /** @param kept whether the map will be used for more than this frame */
  function place(item: CascadeItem, kept: boolean) {
    const { light, distance, box, reach } = item;
    if (behind) reach.open();
    else if (kept) reach.aim(camera, dir, TURN * 1.25, 5, puddles);
    else reach.aim(camera, dir, 0.01, 0.3, puddles);
    light.target.position.copy(center);
    box.center.copy(center);
    box.right.copy(right);
    box.up.copy(up);
    light.position.copy(center).addScaledVector(dir, distance);
    light.target.updateMatrixWorld();
    light.updateMatrixWorld();
  }

  /** The near map, every frame unless its cascade says otherwise. */
  function updateNear(near: CascadeItem) {
    const { c, light } = near;
    fit(near);
    rested++;
    if (c.every) {
      const moved = center.distanceTo(nearCenter),
        turned = 1 - dir.dot(lastDir);
      if (
        !farRefreshDue(moved, turned, rested, c) &&
        view.angleTo(nearView) < TURN
      )
        return;
      light.shadow.needsUpdate = true;
      nearView.copy(view);
      nearCenter.copy(center);
      lastDir.copy(dir);
      rested = 0;
    }
    place(near, !!c.every);
  }

  /**
   * Call after the game has placed sun / sun.target for this frame.
   * @param water height of the puddles in view, if any
   * @param around whether something else than the camera looks at the shadows
   */
  function update(water?: number, around = false) {
    if (!cascades.length) return;
    dir.copy(sun.position).sub(sun.target.position);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    anchor.copy(sun.target.position);
    // Puddles that come into view, or a driver's mirrors, show more.
    const more =
      (water !== undefined && puddles === undefined) || (around && !behind);
    puddles = water;
    behind = around;
    camera.getWorldDirection(fwd);
    view.copy(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() > 1e-6) fwd.normalize();
    // Light basis for texel snapping.
    right
      .crossVectors(
        Math.abs(dir.y) > 0.99 ? T.Object3D.DEFAULT_UP : up.set(0, 1, 0),
        dir,
      )
      .normalize();
    up.crossVectors(dir, right).normalize();
    updateNear(cascades[0]);
    const far = cascades[1];
    if (!far) return;
    fit(far);
    idle++;
    const moved = center.distanceTo(lastCenter),
      turned = 1 - dir.dot(lastDir);
    if (
      !more &&
      !farRefreshDue(moved, turned, strained() ? idle / 2 : idle, far.c) &&
      view.angleTo(lastView) < TURN
    )
      return;
    place(far, true);
    lastView.copy(view);
    far.light.shadow.needsUpdate = true;
    lastCenter.copy(center);
    lastDir.copy(dir);
    idle = 0;
  }

  /** Could a sphere cast into a map that is rendered this frame? */
  function casts(point: T.Vector3Like, radius: number) {
    return cascades.some(({ light, c, box, reach }) => {
      if (!light.shadow.autoUpdate && !light.shadow.needsUpdate) return false;
      offset.subVectors(point, box.center);
      const wide = c.half + radius;
      return (
        Math.abs(offset.dot(box.right)) <= wide &&
        Math.abs(offset.dot(box.up)) <= wide &&
        reach.sphere(point, radius)
      );
    });
  }

  return {
    update,
    casts,
    /** Whether the far map, the larger half of the work, is drawn this frame. */
    get drawsFar() {
      return cascades.length > 1 && idle === 0;
    },
    setQuality,
    maps: cascades,
    get cascades() {
      return cascades.length;
    },
    get farLight() {
      return cascades[1]?.light ?? null;
    },
  };
}
