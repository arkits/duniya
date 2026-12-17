// One light mesh in place of a person or vehicle that is small on screen.
//
// A commuter is seven to nine skinned meshes and a car ten to twenty-five,
// each with its own material. From across the street that is a hundred pixels,
// yet a busy corner spent most of its draws, and most of the time of the
// processor on a phone, on them. Here all the parts are baked into one mesh.
// Paint is read from the original materials, so two cars of one model share
// the mesh and keep their own paint. Textures become a colour per vertex, or,
// with `textured`, go along in one small atlas for the model: a vehicle's
// panels are few large faces, whose corners alone would smear a stripe or a
// grille across the whole of them.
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
const CELL = 256, // pixels a side of a texture in the atlas
  GUTTER = 4, // of them, repeating the edges beyond
  MAPS = 16; // textures in one atlas, the rest go to the vertices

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

// Materials whose metal is told by each vertex (vehicles/coachwork.ts).
const ownFinish = new WeakSet<object>();

/**
 * The colour at each vertex, of its texture unless `textured` is false and of
 * its own colour, as the square root of linear light: eight bits are too few
 * for the darks otherwise. Metal there dulls as readPaint() dulls a part.
 */
function vertexColours(
  material: T.MeshStandardMaterial,
  attributes: Record<string, Attribute>,
  count: number,
  textured = true,
) {
  const out = new Uint8Array(count * 3).fill(255),
    { map } = material,
    uv = attributes[map?.channel ? "uv" + map.channel : "uv"],
    data = textured && map && uv && map.image ? readImage(map.image) : null,
    painted = material.vertexColors ? attributes.color : undefined,
    finish = attributes.finish?.itemSize === 2 ? attributes.finish : undefined;
  if (!data && !painted && !finish) return out;
  if (finish) ownFinish.add(material);
  if (data && map!.matrixAutoUpdate) map!.updateMatrix();
  for (let i = 0; i < count; i++) {
    shade.setRGB(1, 1, 1);
    if (data) {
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
    }
    if (painted)
      shade.setRGB(
        shade.r * painted.getX(i),
        shade.g * painted.getY(i),
        shade.b * painted.getZ(i),
        T.LinearSRGBColorSpace,
      );
    if (finish && finish.getX(i) > 0.6) shade.multiplyScalar(0.6);
    out[i * 3] = Math.sqrt(Math.min(1, shade.r)) * 255;
    out[i * 3 + 1] = Math.sqrt(Math.min(1, shade.g)) * 255;
    out[i * 3 + 2] = Math.sqrt(Math.min(1, shade.b)) * 255;
  }
  return out;
}

/** What a material looks like from afar: glass goes dark, chrome dulls. */
function readPaint(paint: Paint, colour: T.Color, glow: T.Color) {
  if (paint.color) colour.copy(paint.color);
  else colour.setRGB(0.5, 0.5, 0.5);
  if (paint.transparent && paint.opacity! < 0.9) colour.multiplyScalar(0.35);
  else if (paint.metalness! > 0.6 && !ownFinish.has(paint))
    colour.multiplyScalar(0.6);
  if (paint.emissive)
    glow.copy(paint.emissive).multiplyScalar(paint.emissiveIntensity ?? 1);
}

// ---- Atlas -----------------------------------------------------------------

/** Where a texture went in the atlas, in its texture coordinates. */
type Cell = [x: number, y: number, width: number, height: number];

/** The textures of `parts` worth carrying, each in a cell of one canvas. */
function atlasOf(parts: Part[]) {
  const maps: T.Texture[] = [];
  for (const { mesh } of parts) {
    const map = (mesh.material as T.MeshStandardMaterial).map;
    if (
      map &&
      !maps.includes(map) &&
      maps.length < MAPS &&
      map.colorSpace === T.SRGBColorSpace &&
      readImage(map.image)
    )
      maps.push(map);
  }
  if (!maps.length) return null;
  const columns = Math.min(4, maps.length),
    rows = Math.ceil(maps.length / columns),
    canvas = document.createElement("canvas");
  canvas.width = columns * CELL;
  canvas.height = rows * CELL;
  const c = canvas.getContext("2d")!,
    inner = CELL - 2 * GUTTER,
    cells = new Map<T.Texture, Cell>();
  maps.forEach((map, i) => {
    const left = (i % columns) * CELL,
      top = Math.floor(i / columns) * CELL;
    c.save();
    c.beginPath();
    c.rect(left, top, CELL, CELL);
    c.clip();
    // Repeated around, so the gutter is what lies beyond each edge.
    for (const dx of [-inner, 0, inner])
      for (const dy of [-inner, 0, inner])
        c.drawImage(
          map.image as CanvasImageSource,
          left + GUTTER + dx,
          top + GUTTER + dy,
          inner,
          inner,
        );
    c.restore();
    // three turns the canvas over: its top is 1.
    cells.set(map, [
      (left + GUTTER) / canvas.width,
      1 - (top + GUTTER + inner) / canvas.height,
      inner / canvas.width,
      inner / canvas.height,
    ]);
  });
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.name = "Stand-in atlas";
  return { texture, cells };
}

/**
 * Pure: one number for each piece of a part that is drawn from one stretch
 * of its texture. Corners in the same place with the same texture
 * coordinates are one; elsewhere a seam parts them.
 */
export function islands(
  index: ArrayLike<number> | null,
  position: {
    count: number;
    getX(i: number): number;
    getY(i: number): number;
    getZ(i: number): number;
  },
  uv: { getX(i: number): number; getY(i: number): number },
) {
  const n = position.count,
    up = Int32Array.from({ length: n }, (_, i) => i),
    root = (i: number) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    join = (a: number, b: number) => void (up[root(a)] = root(b)),
    same = new Map<string, number>(),
    q = (x: number) => Math.round(x * 1e4);
  for (let i = 0; i < n; i++) {
    const key = [
      q(position.getX(i)),
      q(position.getY(i)),
      q(position.getZ(i)),
      q(uv.getX(i)),
      q(uv.getY(i)),
    ].join();
    const first = same.get(key);
    if (first === undefined) same.set(key, i);
    else join(i, first);
  }
  const corners = index ? index.length : n,
    at = (k: number) => (index ? index[k] : k);
  for (let k = 0; k + 2 < corners; k += 3) {
    join(at(k), at(k + 1));
    join(at(k), at(k + 2));
  }
  const names = new Map<number, number>();
  return Uint32Array.from({ length: n }, (_, i) => {
    const r = root(i);
    if (!names.has(r)) names.set(r, names.size);
    return names.get(r)!;
  });
}

// ---- Geometry --------------------------------------------------------------

function merged(
  parts: Part[],
  slots: { main: number; trim: number }[],
  cells: Map<T.Texture, Cell> | null,
) {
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
    // Which piece of which part, never to be welded to another (outer-shell.ts).
    part = new Uint32Array(count),
    atlasUv = cells ? new Float32Array(count * 2) : null,
    atlasAt = cells ? new Float32Array(count * 4) : null,
    flat = new T.Vector2(),
    index = new Uint32Array(corners),
    v = new T.Vector3(),
    turn = new T.Matrix3();
  const extra: Record<string, T.BufferAttribute> = {};
  let base = 0,
    at = 0,
    pieces = 0;
  parts.forEach((piece, k) => {
    const { geometry, material } = piece.mesh,
      { attributes } = geometry,
      n = attributes.position.count,
      map = (material as T.MeshStandardMaterial).map,
      uv = map && attributes[map.channel ? "uv" + map.channel : "uv"],
      cell = map && uv ? cells?.get(map) : undefined,
      colours = vertexColours(material, attributes, n, !cell);
    if (map && uv && cell) {
      const own = islands(
        geometry.index?.array ?? null,
        attributes.position,
        uv,
      );
      let most = 0;
      for (let i = 0; i < n; i++) {
        part[base + i] = pieces + own[i];
        most = Math.max(most, own[i]);
      }
      pieces += most + 1;
      if (map.matrixAutoUpdate) map.updateMatrix();
      for (let i = 0; i < n; i++) {
        flat.set(uv.getX(i), uv.getY(i)).applyMatrix3(map.matrix);
        atlasUv![(base + i) * 2] = flat.x;
        atlasUv![(base + i) * 2 + 1] = map.flipY ? flat.y : 1 - flat.y;
        atlasAt!.set(cell, (base + i) * 4);
      }
    } else part.fill(pieces++, base, base + n);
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
  if (atlasUv && atlasAt) {
    geometry.setAttribute("atlasUv", new T.BufferAttribute(atlasUv, 2));
    geometry.setAttribute("atlasAt", new T.BufferAttribute(atlasAt, 4));
  }
  for (const [name, a] of Object.entries(extra)) geometry.setAttribute(name, a);
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return { geometry, part };
}

// ---- Mesh ------------------------------------------------------------------

/** Paints by slot, then the light everything else is drawn with. */
function materialFor(
  paints: T.Color[],
  glows: T.Color[],
  atlas: T.Texture | null,
) {
  const material = new T.MeshStandardMaterial({
    roughness: 0.62,
    side: T.DoubleSide,
  });
  material.name = "Stand-in";
  if (atlas) material.defines = { STAND_IN_ATLAS: "" };
  material.onBeforeCompile = (s) => {
    s.uniforms.paints = { value: paints };
    s.uniforms.glows = { value: glows };
    s.uniforms.atlas = { value: atlas };
    s.vertexShader =
      `attribute vec4 tint;uniform vec3 paints[${TINTS}];uniform vec3 glows[${TINTS}];
      varying vec3 vTint;varying vec3 vGlow;
      #ifdef STAND_IN_ATLAS
        attribute vec2 atlasUv;attribute vec4 atlasAt;
        varying vec2 vAtlasUv;varying vec4 vAtlasAt;
      #endif\n` +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        int paint=int(tint.a+.5);
        vec3 shade=tint.rgb/255.;vTint=shade*shade*paints[paint];vGlow=glows[paint];
        #ifdef STAND_IN_ATLAS
          vAtlasUv=atlasUv;vAtlasAt=atlasAt;
        #endif`,
      ]);
    s.fragmentShader =
      `varying vec3 vTint;varying vec3 vGlow;
      #ifdef STAND_IN_ATLAS
        uniform sampler2D atlas;varying vec2 vAtlasUv;varying vec4 vAtlasAt;
      #endif\n` +
      patchShader(
        s.fragmentShader,
        [
          "#include <color_fragment>",
          `#include <color_fragment>
          diffuseColor.rgb*=vTint;
          #ifdef STAND_IN_ATLAS
            if(vAtlasAt.z>0.){
              // Repeat within its cell, at the detail of the coordinates
              // before they wrap, and never so coarse that cells run together.
              vec2 texels=vAtlasUv*vAtlasAt.zw*vec2(textureSize(atlas,0)),
                dx=dFdx(texels),dy=dFdy(texels);
              float lod=clamp(.5*log2(max(dot(dx,dx),dot(dy,dy))),0.,${Math.log2(CELL) - 3}.);
              diffuseColor.rgb*=textureLod(atlas,vAtlasAt.xy+fract(vAtlasUv)*vAtlasAt.zw,lod).rgb;
            }
          #endif`,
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

const shared = new Map<
  string,
  Promise<{ geometry: T.BufferGeometry; atlas: T.Texture | null } | null>
>();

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
 * @param textured carry the textures, not just their colour at each corner
 */
export async function bakeStandIn(
  key: string,
  parts: Part[],
  {
    triangles,
    size,
    own = false,
    textured = false,
  }: { triangles: number; size: number; own?: boolean; textured?: boolean },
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
        const atlas = textured ? atlasOf(parts) : null,
          { geometry, part } = merged(parts, slots, atlas?.cells ?? null),
          ratio = Math.min(1, (3 * triangles) / geometry.index!.count),
          texture = atlas?.texture ?? null;
        simplifyLater(
          geometry,
          { ratio, error: size * 0.6, shell: size, part },
          (index) =>
            done({ geometry: compactIndex(geometry, index), atlas: texture }),
          () =>
            done({
              geometry: compactIndex(geometry, geometry.index!),
              atlas: texture,
            }),
        ) || done(null);
      }),
    );
  // The mesh below remembers its parts, and with them these.
  for (const part of parts) delete part.extra;
  const baked = await shared.get(key)!;
  if (!baked) return null;
  const { geometry, atlas } = baked;
  const black = () => Array.from({ length: TINTS }, () => new T.Color(0)),
    paints = black(),
    glows = black();
  const repaint = () => {
    worn.forEach((wearer, i) => readPaint(wearer(), paints[i], glows[i]));
  };
  repaint();
  const mesh = make(geometry, materialFor(paints, glows, atlas));
  mesh.name = "Stand-in";
  mesh.receiveShadow = true;
  return { mesh, repaint };
}
