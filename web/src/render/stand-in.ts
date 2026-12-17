// One light mesh in place of a person or vehicle that is small on screen.
//
// A commuter is seven to nine skinned meshes and a car ten to twenty-five,
// each with its own material. From across the street that is a hundred pixels,
// yet a busy corner spent most of its draws, and most of the time of the
// processor on a phone, on them. Here all the parts are baked into one mesh.
// Textures and paint become a colour per vertex, read from the original
// materials, so two cars of one model share the mesh and keep their own paint.
//
// culling.ts chooses between the two (standInFor).
import * as T from "three";
import { patchShader } from "./patch-shader.ts";
import { compactIndex, simplifyLater } from "./reduced.ts";

/** A mesh to bake, and where its vertices go. */
export interface Part {
  mesh: T.Object3D;
  matrix?: T.Matrix4;
  /** Vertex attributes besides position, normal and colour. */
  extra?: Record<string, T.BufferAttribute>;
  /** A second paint that some of its vertices wear. */
  trim?: { paint: Paint; on: (vertex: number) => boolean };
}

/** As much of a material as shows from afar. */
interface Paint {
  color?: T.Color;
  transparent?: boolean;
  opacity?: number;
  metalness?: number;
  emissive?: T.Color;
  emissiveIntensity?: number;
}

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute;

export const TINTS = 24; // paints one mesh can tell apart
const SAMPLE = 128; // pixels a side a texture is read at

// ---- Colours ---------------------------------------------------------------

let pixels = new WeakMap<object, Uint8ClampedArray | null>(); // image -> RGBA
/** Once there is no more to bake for now. */
export const forgetPixels = () => void (pixels = new WeakMap());
function readImage(image: any) {
  if (pixels.has(image)) return pixels.get(image)!;
  let data = null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SAMPLE;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(image, 0, 0, SAMPLE, SAMPLE);
    ({ data } = c.getImageData(0, 0, SAMPLE, SAMPLE));
  } catch {
    // Not a picture: compressed, or still missing.
  }
  pixels.set(image, data);
  return data;
}

const wrap = (x: number) => x - Math.floor(x);
const point = new T.Vector2(),
  shade = new T.Color();

/**
 * The texture's colour at each vertex, as the square root of linear light:
 * eight bits are too few for the darks otherwise.
 */
function vertexColours(
  material: T.MeshStandardMaterial,
  attributes: Record<string, Attribute>,
  count: number,
) {
  const out = new Uint8Array(count * 3).fill(255),
    { map } = material,
    uv = attributes[map?.channel ? "uv" + map.channel : "uv"],
    data = map && uv && map.image ? readImage(map.image) : null;
  if (!data) return out;
  if (map!.matrixAutoUpdate) map!.updateMatrix();
  for (let i = 0; i < count; i++) {
    point.set(uv.getX(i), uv.getY(i)).applyMatrix3(map!.matrix);
    const x = Math.min(SAMPLE - 1, (wrap(point.x) * SAMPLE) | 0),
      v = map!.flipY ? 1 - wrap(point.y) : wrap(point.y),
      y = Math.min(SAMPLE - 1, (v * SAMPLE) | 0),
      at = (y * SAMPLE + x) * 4;
    shade.setRGB(
      data[at] / 255,
      data[at + 1] / 255,
      data[at + 2] / 255,
      map!.colorSpace === T.SRGBColorSpace
        ? T.SRGBColorSpace
        : T.LinearSRGBColorSpace,
    );
    out[i * 3] = Math.sqrt(shade.r) * 255;
    out[i * 3 + 1] = Math.sqrt(shade.g) * 255;
    out[i * 3 + 2] = Math.sqrt(shade.b) * 255;
  }
  return out;
}

/** What a material looks like from afar: glass goes dark, chrome dulls. */
function readPaint(paint: Paint, colour: T.Color, glow: T.Color) {
  if (paint.color) colour.copy(paint.color);
  else colour.setRGB(0.5, 0.5, 0.5);
  if (paint.transparent && paint.opacity! < 0.9) colour.multiplyScalar(0.35);
  else if (paint.metalness! > 0.6) colour.multiplyScalar(0.6);
  if (paint.emissive)
    glow.copy(paint.emissive).multiplyScalar(paint.emissiveIntensity ?? 1);
}

// ---- Geometry --------------------------------------------------------------

function merged(parts: Part[], slots: { main: number; trim: number }[]) {
  let count = 0,
    corners = 0;
  for (const { mesh } of parts) {
    const { index, attributes } = mesh.geometry;
    count += attributes.position.count;
    corners += (index ?? attributes.position).count;
  }
  const position = new Float32Array(count * 3),
    normal = new Int8Array(count * 4),
    tint = new Uint8Array(count * 4),
    part = new Uint8Array(count),
    index = new Uint32Array(corners),
    v = new T.Vector3(),
    turn = new T.Matrix3();
  const extra: Record<string, T.BufferAttribute> = {};
  let base = 0,
    at = 0;
  parts.forEach((piece, k) => {
    const { geometry, material } = piece.mesh,
      { attributes } = geometry,
      n = attributes.position.count,
      colours = vertexColours(material, attributes, n);
    part.fill(k, base, base + n);
    if (piece.matrix) turn.getNormalMatrix(piece.matrix);
    for (let i = 0; i < n; i++) {
      const to = base + i;
      v.fromBufferAttribute(attributes.position, i);
      if (piece.matrix) v.applyMatrix4(piece.matrix);
      v.toArray(position, to * 3);
      if (attributes.normal) v.fromBufferAttribute(attributes.normal, i);
      else v.set(0, 1, 0);
      if (piece.matrix) v.applyMatrix3(turn).normalize();
      normal[to * 4] = v.x * 127;
      normal[to * 4 + 1] = v.y * 127;
      normal[to * 4 + 2] = v.z * 127;
      tint.set(colours.subarray(i * 3, i * 3 + 3), to * 4);
      tint[to * 4 + 3] = piece.trim?.on(i) ? slots[k].trim : slots[k].main;
    }
    for (const [name, a] of Object.entries(piece.extra ?? {})) {
      extra[name] ??= new T.BufferAttribute(
        new (a.array.constructor as Uint8ArrayConstructor)(count * a.itemSize),
        a.itemSize,
        a.normalized,
      );
      extra[name].array.set(a.array, base * a.itemSize);
    }
    const from = geometry.index;
    const m = (from ?? attributes.position).count;
    for (let i = 0; i < m; i++) index[at++] = base + (from ? from.getX(i) : i);
    base += n;
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.BufferAttribute(normal, 4, true));
  geometry.setAttribute("tint", new T.BufferAttribute(tint, 4));
  for (const [name, a] of Object.entries(extra)) geometry.setAttribute(name, a);
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return { geometry, part };
}

// ---- Mesh ------------------------------------------------------------------

/** Paints by slot, then the light everything else is drawn with. */
function materialFor(paints: T.Color[], glows: T.Color[]) {
  const material = new T.MeshStandardMaterial({
    roughness: 0.62,
    side: T.DoubleSide,
  });
  material.name = "Stand-in";
  material.onBeforeCompile = (s) => {
    s.uniforms.paints = { value: paints };
    s.uniforms.glows = { value: glows };
    s.vertexShader =
      `attribute vec4 tint;uniform vec3 paints[${TINTS}];uniform vec3 glows[${TINTS}];
      varying vec3 vTint;varying vec3 vGlow;\n` +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        int paint=int(tint.a+.5);
        vec3 shade=tint.rgb/255.;vTint=shade*shade*paints[paint];vGlow=glows[paint];`,
      ]);
    s.fragmentShader =
      "varying vec3 vTint;varying vec3 vGlow;\n" +
      patchShader(
        s.fragmentShader,
        [
          "#include <color_fragment>",
          "#include <color_fragment>\ndiffuseColor.rgb*=vTint;",
        ],
        [
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vGlow;",
        ],
      );
  };
  material.customProgramCacheKey = () => "stand-in";
  return material;
}

const shared = new Map<string, Promise<T.BufferGeometry | null>>();

export interface StandIn {
  mesh: T.Mesh | T.SkinnedMesh;
  /** Read the paint again. */
  repaint: () => void;
}

/**
 * Bake `parts` into one mesh. Those baked under the same `key` share their
 * geometry. Comes to null where nothing can be simplified.
 * @param triangles how many to aim for
 * @param size of the smallest detail to keep, m
 * @param own a paint for every part, even if some share theirs just now
 */
export async function bakeStandIn(
  key: string,
  parts: Part[],
  {
    triangles,
    size,
    own = false,
  }: { triangles: number; size: number; own?: boolean },
  make: (geometry: T.BufferGeometry, material: T.Material) => T.Mesh = (
    geometry,
    material,
  ) => new T.Mesh(geometry, material),
): Promise<StandIn | null> {
  // Who wears each paint. Looked up afresh, since a mesh may be repainted.
  const worn: (() => Paint)[] = [],
    known: Paint[] = [],
    slot = (paint: Paint, wearer: () => Paint) => {
      const at = own ? -1 : known.indexOf(paint);
      if (at >= 0) return at;
      worn.push(wearer);
      return known.push(paint) - 1;
    },
    slots = parts.map(({ mesh, trim }) => ({
      main: slot(mesh.material, () => mesh.material),
      trim: trim ? slot(trim.paint, () => trim.paint) : 0,
    }));
  if (!parts.length || known.length > TINTS) return null;
  if (!shared.has(key))
    shared.set(
      key,
      new Promise((done) => {
        const { geometry, part } = merged(parts, slots),
          ratio = Math.min(1, (3 * triangles) / geometry.index!.count);
        simplifyLater(
          geometry,
          { ratio, error: size * 0.6, shell: size, part },
          (index) => done(compactIndex(geometry, index)),
          () => done(compactIndex(geometry, geometry.index!)),
        ) || done(null);
      }),
    );
  // The mesh below remembers its parts, and with them these.
  for (const part of parts) delete part.extra;
  const geometry = await shared.get(key)!;
  if (!geometry) return null;
  const black = () => Array.from({ length: TINTS }, () => new T.Color(0)),
    paints = black(),
    glows = black();
  const repaint = () => {
    worn.forEach((wearer, i) => readPaint(wearer(), paints[i], glows[i]));
  };
  repaint();
  const mesh = make(geometry, materialFor(paints, glows));
  mesh.name = "Stand-in";
  mesh.receiveShadow = true;
  return { mesh, repaint };
}
