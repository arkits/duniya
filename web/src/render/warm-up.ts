// Nothing is drawn for the first time in the middle of a drive.
//
// The first draw of a material waits for its shader to link, for the shadow
// shader that goes with it, and for its textures to be decoded and sent to the
// GPU: 20 to 140 ms each, whenever something new came round the corner. So
// what is new waits here for a moment, out of sight, until
//   1. its shaders have compiled in the background,
//   2. its textures are on the GPU, a few a frame,
//   3. a stand-in without any size has been drawn with them, which gets the
//      driver to finish what it puts off until the first draw.
//
// Almost everything shares its materials with something seen before, and passes
// straight through.
import * as T from "three";
import { compileFor } from "./precompile.ts";

interface Budget {
  /** ms a frame for textures. At least one is sent. */
  upload: number;
  /** Materials to start on a frame. Most share a shader, and cost nothing. */
  start: number;
  /** Stand-ins to draw for the first time in one frame. */
  draw: number;
}
export const PLAYING: Budget = { upload: 2, start: 6, draw: 2 };
/** Behind the loading screen. */
export const LOADING: Budget = { upload: 60, start: 400, draw: 48 };
// The sun's far shadow map is drawn every fourth frame (post/shadows.ts).
const STAY = 5;

interface Program {
  isReady(): boolean;
  getUniforms(): unknown;
}
type Drawable = T.Object3D;

/** Pure: what picks the shader of a drawable, besides its material. */
export function kindOf(o: Drawable) {
  const { attributes } = o.geometry,
    batch = o as T.InstancedMesh;
  return [
    batch.isInstancedMesh ? (batch.instanceColor ? "tinted" : "batch") : "",
    (o as Drawable).isSkinnedMesh ? "skin" : "",
    Object.keys(attributes).sort().join(),
    attributes.color?.itemSize,
    Object.keys(o.geometry.morphAttributes).join(),
  ].join("|");
}

/** Pure: the same for its shadow. Null when it casts none. */
export function shadowKindOf(o: Drawable) {
  if (!o.castShadow) return null;
  const { material } = o,
    cut = !Array.isArray(material) && material.alphaTest > 0,
    batch = o as T.InstancedMesh;
  return [
    o.customDepthMaterial?.uuid ?? (cut ? material.uuid : ""),
    batch.isInstancedMesh ? "batch" : "",
    (o as Drawable).isSkinnedMesh ? "skin" : "",
  ].join("|");
}

const isDrawable = (o: Drawable) =>
  !!(o.isMesh || o.isPoints || o.isLine || o.isSprite) && !!o.geometry;
const each = <V>(value: V | V[]): V[] =>
  Array.isArray(value) ? value : [value];

export function createWarmUp(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  target: T.WebGLRenderTarget,
  {
    /** Leave textures until they are seen. Phones are short of memory. */
    frugal = false,
  } = {},
) {
  let known = new WeakMap<T.Material, Set<string>>(),
    shadows = new Set<string>(),
    used = new WeakSet<Program>();
  /** New looks, by how far along they are. */
  const fresh: Drawable[] = [],
    compiling: Drawable[] = [];
  const textures = new Set<T.Texture>();
  const mounted: { proxy: T.Object3D; left: number }[] = [];
  /** Who waits for a look, and whether its shadow is new as well. */
  const orders = new Map<
    Drawable,
    { group: { waits: number }; cast: boolean }
  >();
  const groups = new WeakMap<object, { waits: number }>();
  const booth = new T.Group();
  booth.name = "warm-up";
  booth.matrixAutoUpdate = false;
  scene.add(booth);
  const { properties } = renderer,
    ahead = new T.Vector3();

  /** Note a look. Null if it is like something drawn before. */
  function look(o: Drawable): { cast: boolean } | null {
    const kind = kindOf(o),
      shadow = shadowKindOf(o);
    let found = false,
      cast = false;
    for (const m of each(o.material)) {
      if (!m) continue;
      let kinds = known.get(m);
      if (!kinds) known.set(m, (kinds = new Set()));
      if (!kinds.has(kind)) {
        kinds.add(kind);
        found = true;
      }
    }
    if (shadow !== null && !shadows.has(shadow)) {
      shadows.add(shadow);
      cast = true;
    }
    return found || cast ? { cast } : null;
  }

  /**
   * Whether all of `roots` can be drawn without a wait. Ask again every frame
   * until it is so, and keep them hidden.
   */
  function admit(...roots: T.Object3D[]): boolean {
    const [key] = roots;
    if (!key) return true;
    const asked = groups.get(key);
    if (asked) return asked.waits === 0;
    const group = { waits: 0 };
    for (const root of roots)
      root.traverse((o) => {
        const found = isDrawable(o) && look(o);
        if (!found) return;
        group.waits++;
        fresh.push(o);
        orders.set(o, { group, cast: found.cast });
      });
    groups.set(key, group);
    return group.waits === 0;
  }

  function* texturesOf(material: T.Material): Generator<T.Texture> {
    const held = properties.get(material) as {
      uniforms?: Record<string, T.IUniform>;
    };
    for (const value of Object.values<any>(material))
      if (value?.isTexture) yield value;
    for (const uniform of Object.values(held.uniforms ?? {}))
      for (const value of each<any>(uniform?.value))
        if (value?.isTexture) yield value;
  }
  const isWaiting = (t: T.Texture) =>
    t.version > 0 &&
    !(t as { isRenderTargetTexture?: boolean }).isRenderTargetTexture &&
    !(t as { isVideoTexture?: boolean }).isVideoTexture &&
    (properties.get(t) as { __version?: number }).__version !== t.version;

  const programsOf = (o: Drawable) =>
    each(o.material).flatMap((m) => [
      ...((properties.get(m) as { programs?: Map<string, Program> }).programs ??
        []),
    ]);

  /** Something without any size that is drawn the way `o` is. */
  function proxyOf(o: Drawable): T.Object3D {
    const { material } = o;
    let { geometry } = o,
      proxy: any;
    // Skid marks, sparks and the like, before there are any: lend it a
    // triangle, or one instance.
    if ((geometry as T.InstancedBufferGeometry).instanceCount === 0) {
      const { attributes, index } = geometry;
      geometry = Object.assign(new T.InstancedBufferGeometry(), {
        attributes,
        index,
        instanceCount: 1,
      });
    }
    if (geometry.drawRange.count === 0) {
      const { attributes, index, morphAttributes } = geometry;
      geometry = Object.assign(new T.BufferGeometry(), {
        attributes,
        index,
        morphAttributes,
      });
      geometry.setDrawRange(0, 3);
    }
    if ((o as T.InstancedMesh).isInstancedMesh) {
      proxy = new T.InstancedMesh(geometry, material, 1);
      if ((o as T.InstancedMesh).instanceColor)
        proxy.setColorAt(0, new T.Color());
      proxy.morphTexture = (o as T.InstancedMesh).morphTexture;
    } else if (o.isSkinnedMesh) {
      const skin = o as unknown as T.SkinnedMesh;
      proxy = new T.SkinnedMesh(geometry, material);
      proxy.bind(skin.skeleton, skin.bindMatrix);
    } else if (o.isPoints) proxy = new T.Points(geometry, material);
    else if ((o as Partial<T.LineSegments>).isLineSegments)
      proxy = new T.LineSegments(geometry, material);
    else if (o.isLine) proxy = new T.Line(geometry, material);
    else if (o.isSprite) proxy = new T.Sprite(material);
    else proxy = new T.Mesh(geometry, material);
    if (o.morphTargetInfluences)
      proxy.morphTargetInfluences = o.morphTargetInfluences;
    proxy.frustumCulled = false;
    proxy.matrixAutoUpdate = false;
    proxy.castShadow = o.castShadow;
    proxy.receiveShadow = o.receiveShadow;
    if (o.customDepthMaterial)
      proxy.customDepthMaterial = o.customDepthMaterial;
    return proxy;
  }

  /** Move along whatever waits. Call ahead of each frame. */
  function begin(budget: Budget = PLAYING) {
    for (let i = mounted.length; i--;) {
      const item = mounted[i];
      if (--item.left > 0) continue;
      booth.remove(item.proxy);
      mounted.splice(i, 1);
    }
    if (!orders.size && !textures.size) return;
    const start = performance.now();
    for (const t of textures) {
      textures.delete(t);
      if (isWaiting(t)) renderer.initTexture(t);
      if (performance.now() - start > budget.upload) break;
    }
    // The textures of what is drawn next go first.
    if (!textures.size)
      for (let i = 0, n = 0; i < compiling.length && n < budget.draw;) {
        const o = compiling[i],
          programs = programsOf(o).map(([, p]) => p);
        if (!programs.every((p) => p.isReady())) {
          i++;
          continue;
        }
        compiling.splice(i, 1);
        const { group, cast } = orders.get(o)!;
        if (frugal) for (const p of programs) p.getUniforms();
        else if (programs.some((p) => !used.has(p)) || cast) {
          const proxy = proxyOf(o);
          n++;
          mounted.push({ proxy, left: STAY });
          booth.add(proxy);
        }
        for (const p of programs) used.add(p);
        group.waits--;
        orders.delete(o);
      }
    const next = fresh.splice(0, budget.start);
    if (next.length) {
      compileFor(renderer, scene, camera, target, next);
      compiling.push(...next);
      if (!frugal)
        for (const o of next)
          for (const m of each(o.material))
            if (m)
              for (const t of texturesOf(m)) if (isWaiting(t)) textures.add(t);
    }
    // Behind the camera, so that points, which have a size of their own, are
    // clipped as well.
    ahead.set(0, 0, 4).applyMatrix4(camera.matrixWorld);
    booth.matrix.makeScale(0, 0, 0).setPosition(ahead);
    booth.matrixWorldNeedsUpdate = true;
  }

  return {
    admit,
    begin,
    /** Send these to the GPU ahead of their first use. */
    upload(list: Iterable<T.Texture>) {
      if (!frugal) for (const t of list) if (isWaiting(t)) textures.add(t);
    },
    get busy() {
      return orders.size > 0 || textures.size > 0 || mounted.length > 0;
    },
    /** After the number of lights changed: every lit shader is another one. */
    reset() {
      known = new WeakMap();
      shadows = new Set();
      used = new WeakSet();
    },
  };
}
