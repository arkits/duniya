// One light mesh in place of a person or vehicle that is small on screen.
//
// A commuter is seven to nine skinned meshes and a car ten to twenty-five,
// each with its own material. From across the street that is a hundred pixels,
// yet a busy corner spent most of its draws, and most of the time of the
// processor on a phone, on them. Here all the parts are baked into one mesh.
// Paint is read from the original materials, so two cars of one model share
// the mesh and keep their own paint. It shines as they do, in the same
// reflections, and the glass is as clear: lit by the sky instead, a beige car
// turned white in plain view where the one takes over from the other. Textures
// go along in one small atlas: what is left has few large faces, whose corners
// alone would smear a stripe or a grille across the whole of them.
//
// culling.ts chooses between the two (standInFor).
import * as T from "three";
import { patchShader } from "./patch-shader.ts";
import { compactIndex, simplifyLater } from "./reduced.ts";

/** A mesh to bake, and where its vertices go. */
export interface Part {
  mesh: T.Object3D;
  /** In place of that of the mesh. */
  geometry?: T.BufferGeometry;
  matrix?: T.Matrix4;
  /** Vertex attributes besides position, normal and colour. */
  extra?: Record<string, T.BufferAttribute>;
  /** Which piece of it a vertex belongs to, never to be welded to another. */
  piece?: (vertex: number) => number;
}

/** As much of a material as shows from afar. */
interface Paint {
  color?: T.Color;
  transparent?: boolean;
  opacity?: number;
  metalness?: number;
  metalnessMap?: T.Texture | null;
  roughness?: number;
  roughnessMap?: T.Texture | null;
  envMap?: T.Texture | null;
  envMapIntensity?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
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

/**
 * The colour at each vertex, of its texture unless `textured` is false and of
 * its own colour, as the square root of linear light: eight bits are too few
 * for the darks otherwise.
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
    painted = material.vertexColors ? attributes.color : undefined;
  if (!data && !painted) return out;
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
    out[i * 3] = Math.sqrt(Math.min(1, shade.r)) * 255;
    out[i * 3 + 1] = Math.sqrt(Math.min(1, shade.g)) * 255;
    out[i * 3 + 2] = Math.sqrt(Math.min(1, shade.b)) * 255;
  }
  return out;
}

const MATT = 0.62; // how rough a thing is that does not say so plainly

/** How much of what is behind it a material hides. */
const coverOf = ({ transparent, opacity }: Paint) =>
  transparent && opacity! < 0.9 ? opacity! : 1;

/**
 * What a material looks like from afar.
 * @param surface metalness, roughness, how much of the reflections it shows, and
 *   its lacquer
 */
function readPaint(
  paint: Paint,
  colour: T.Color,
  glow: T.Color,
  surface: T.Vector4,
) {
  if (paint.color) colour.copy(paint.color);
  else colour.setRGB(0.5, 0.5, 0.5);
  // A texture has the say there, and only the colours are carried.
  const plain = !paint.metalnessMap && !paint.roughnessMap;
  surface.set(
    plain ? (paint.metalness ?? 0) : 0,
    plain ? (paint.roughness ?? MATT) : MATT,
    paint.envMap ? paint.envMapIntensity! : 1,
    (paint.envMap && paint.clearcoat) || 0,
  );
  if (paint.emissive)
    glow.copy(paint.emissive).multiplyScalar(paint.emissiveIntensity ?? 1);
}

// ---- Atlas -----------------------------------------------------------------

/** Where a texture went in the atlas, in its texture coordinates. */
type Cell = [x: number, y: number, width: number, height: number];

type Atlas = { texture: T.Texture; cells: Map<T.Texture, Cell> };
const atlases = new Map<string, Atlas>(); // textures -> the atlas of them

/**
 * The textures of `parts` worth carrying, each in a cell of one canvas.
 * Commuters differ in their pieces, not in their textures: all share one.
 */
function atlasOf(parts: Part[]): Atlas | null {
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
  const key = maps.map((map) => map.uuid).join(),
    known = atlases.get(key);
  if (known) return known;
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
  const atlas = { texture, cells };
  atlases.set(key, atlas);
  return atlas;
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

const HUES = 48; // colours in one part, past which they are a gradient

/**
 * The colour of each vertex as a number, of a part painted in a few of them.
 * Welding a black seal to the red door beside it would blend the two.
 */
function coloured(
  material: T.MeshStandardMaterial,
  { color }: Record<string, Attribute>,
) {
  if (!material.vertexColors || !color) return null;
  const hues = Uint32Array.from({ length: color.count }, (_, i) =>
    shade
      .setRGB(color.getX(i), color.getY(i), color.getZ(i))
      .getHex(T.LinearSRGBColorSpace),
  );
  return new Set(hues).size > HUES ? null : hues;
}

// ---- Geometry --------------------------------------------------------------

function merged(
  parts: Part[],
  slots: number[],
  cells: Map<T.Texture, Cell> | null,
) {
  let count = 0,
    corners = 0;
  for (const { mesh, geometry = mesh.geometry } of parts) {
    const { index, attributes } = geometry;
    count += attributes.position.count;
    corners += (index ?? attributes.position).count;
  }
  const position = new Float32Array(count * 3),
    normal = new Int8Array(count * 4),
    tint = new Uint8Array(count * 4),
    // Metalness and roughness where a vertex tells its own
    // (vehicles/coachwork.ts), and whether it does.
    finish = new Uint8Array(count * 4),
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
    const { material } = piece.mesh,
      { geometry = piece.mesh.geometry } = piece,
      { attributes } = geometry,
      n = attributes.position.count,
      map = (material as T.MeshStandardMaterial).map,
      uv = map && attributes[map.channel ? "uv" + map.channel : "uv"],
      cell = map && uv ? cells?.get(map) : undefined,
      colours = vertexColours(material, attributes, n, !cell),
      own =
        uv && cell
          ? islands(geometry.index?.array ?? null, attributes.position, uv)
          : null,
      hues = coloured(material, attributes),
      names = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const name = `${own?.[i]} ${piece.piece?.(i)} ${hues?.[i]}`;
      if (!names.has(name)) names.set(name, pieces++);
      part[base + i] = names.get(name)!;
    }
    if (map && uv && cell) {
      if (map.matrixAutoUpdate) map.updateMatrix();
      for (let i = 0; i < n; i++) {
        flat.set(uv.getX(i), uv.getY(i)).applyMatrix3(map.matrix);
        atlasUv![(base + i) * 2] = flat.x;
        atlasUv![(base + i) * 2 + 1] = map.flipY ? flat.y : 1 - flat.y;
        atlasAt!.set(cell, (base + i) * 4);
      }
    }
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
      tint[to * 4 + 3] = slots[k];
      if (attributes.finish?.itemSize === 2) {
        finish[to * 4] = attributes.finish.getX(i) * 255;
        finish[to * 4 + 1] = attributes.finish.getY(i) * 255;
        finish[to * 4 + 2] = 255;
      }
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
  geometry.setAttribute("finish", new T.BufferAttribute(finish, 4, true));
  if (atlasUv && atlasAt) {
    geometry.setAttribute("atlasUv", new T.BufferAttribute(atlasUv, 2));
    geometry.setAttribute("atlasAt", new T.BufferAttribute(atlasAt, 4));
  }
  for (const [name, a] of Object.entries(extra)) geometry.setAttribute(name, a);
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return { geometry, part };
}

const CREASE = Math.cos(0.75); // edges sharper than this stay hard

/**
 * Turn the normals of a simplified geometry to the triangles it has left. A
 * vertex that stands for a whole cell came with the normal of any one face
 * there, and a door lit like the sill below it is a patch of another colour.
 */
export function faceTheFaces(geometry: T.BufferGeometry) {
  const index = Uint32Array.from(geometry.index!.array),
    { position, normal } = geometry.attributes,
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    faces: T.Vector3[] = [], // as long as twice the area
    around: number[][] = Array.from({ length: position.count }, () => []);
  for (let k = 0; k < index.length; k += 3) {
    const corners = index.subarray(k, k + 3);
    a.fromBufferAttribute(position, corners[0]);
    b.fromBufferAttribute(position, corners[1]).sub(a);
    c.fromBufferAttribute(position, corners[2]).sub(a);
    const face = new T.Vector3().crossVectors(b, c);
    // Some parts are wound the other way round, and drawn from both sides.
    a.set(0, 0, 0);
    for (const i of corners) a.add(b.fromBufferAttribute(normal, i));
    if (a.dot(face) < 0) face.negate();
    for (let j = 0; j < 3; j++) around[corners[j]].push(k + j);
    faces.push(face);
  }
  // One copy of a vertex for each smooth surface that meets there.
  const from: number[] = [],
    normals: number[] = [];
  around.forEach((corners, i) => {
    const sides: { sum: T.Vector3; corners: number[] }[] = [];
    corners.sort(
      (p, q) => faces[(q / 3) | 0].lengthSq() - faces[(p / 3) | 0].lengthSq(),
    );
    for (const corner of corners) {
      const face = faces[(corner / 3) | 0],
        side = sides.find(
          ({ sum }) => sum.dot(face) >= CREASE * sum.length() * face.length(),
        );
      if (side) {
        side.sum.add(face);
        side.corners.push(corner);
      } else sides.push({ sum: face.clone(), corners: [corner] });
    }
    for (const { sum, corners } of sides) {
      for (const corner of corners) index[corner] = from.length;
      from.push(i);
      sum.normalize();
      normals.push(sum.x * 127, sum.y * 127, sum.z * 127, 0);
    }
  });
  const out = new T.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of Object.entries(
    geometry.attributes as Record<string, T.BufferAttribute>,
  )) {
    const kept = new (array.constructor as Uint8ArrayConstructor)(
      from.length * itemSize,
    );
    from.forEach((i, to) => {
      for (let k = 0; k < itemSize; k++)
        kept[to * itemSize + k] = array[i * itemSize + k];
    });
    out.setAttribute(name, new T.BufferAttribute(kept, itemSize, normalized));
  }
  out.setAttribute(
    "normal",
    new T.BufferAttribute(Int8Array.from(normals), 4, true),
  );
  out.setIndex(new T.BufferAttribute(index, 1));
  return out;
}

/** Draw the triangles of the slots that are `clear` over all the others. */
export function glassLast(geometry: T.BufferGeometry, clear: boolean[]) {
  const { index, attributes } = geometry,
    solid: number[] = [],
    glass: number[] = [];
  for (let k = 0; k < index!.count; k += 3) {
    const corners = [0, 1, 2].map((j) => index!.getX(k + j));
    (clear[attributes.tint.getW(corners[0])] ? glass : solid).push(...corners);
  }
  index!.array.set(solid.concat(glass));
  return geometry;
}

// ---- Mesh ------------------------------------------------------------------

/** Paints by slot, then the light everything else is drawn with. */
function materialFor(
  paints: T.Color[],
  glows: T.Color[],
  surfaces: T.Vector4[],
  covers: number[],
  atlas: T.Texture | null,
  sight: number,
  { envMap = null, clearcoatRoughness }: Paint = {},
) {
  // Lacquer takes a shader of its own, which people do without.
  const lacquered = surfaces.some(({ w }) => w > 0),
    material = lacquered
      ? new T.MeshPhysicalMaterial({
          envMap,
          clearcoat: 1,
          clearcoatRoughness: clearcoatRoughness ?? 0,
          side: T.DoubleSide,
        })
      : new T.MeshStandardMaterial({ envMap, side: T.DoubleSide });
  material.name = "Stand-in";
  // In one draw all the same: the glass is last (glassLast).
  material.transparent = sight > 0 || covers.some((cover) => cover < 1);
  material.forceSinglePass = true;
  // Not assigned as a whole: a lacquered one has defines of its own.
  material.defines ??= {};
  if (atlas) material.defines.STAND_IN_ATLAS = "";
  if (sight) material.defines.STAND_IN_SIGHT = sight.toFixed(1);
  material.onBeforeCompile = (s) => {
    s.uniforms.paints = { value: paints };
    s.uniforms.glows = { value: glows };
    s.uniforms.surfaces = { value: surfaces };
    s.uniforms.covers = { value: covers };
    s.uniforms.atlas = { value: atlas };
    s.vertexShader =
      `attribute vec4 tint;attribute vec4 finish;
      uniform vec3 paints[${TINTS}];uniform vec3 glows[${TINTS}];uniform vec4 surfaces[${TINTS}];uniform float covers[${TINTS}];
      varying vec3 vTint;varying vec4 vGlow;varying vec4 vSurface;
      #ifdef STAND_IN_ATLAS
        attribute vec2 atlasUv;attribute vec4 atlasAt;
        varying vec2 vAtlasUv;varying vec4 vAtlasAt;
      #endif\n` +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        int paint=int(tint.a+.5);
        vec3 shade=tint.rgb/255.;vTint=shade*shade*paints[paint];vGlow=vec4(glows[paint],covers[paint]);
        vSurface=surfaces[paint];
        if(finish.z>.5)vSurface.xy=finish.xy;
        #ifdef STAND_IN_ATLAS
          vAtlasUv=atlasUv;vAtlasAt=atlasAt;
        #endif`,
      ]);
    s.fragmentShader =
      `varying vec3 vTint;varying vec4 vGlow;varying vec4 vSurface;
      #ifdef STAND_IN_ATLAS
        uniform sampler2D atlas;varying vec2 vAtlasUv;varying vec4 vAtlasAt;
      #endif\n` +
      patchShader(
        s.fragmentShader,
        [
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
          float cover=vGlow.a;
          #ifdef STAND_IN_SIGHT
            // Comes out of the haze by and by.
            cover*=1.-smoothstep(.84,.97,length(vViewPosition)/STAND_IN_SIGHT);
            if(cover<.004) discard;
          #endif`,
        ],
        [
          "#include <color_fragment>",
          `#include <color_fragment>
          diffuseColor=vec4(diffuseColor.rgb*vTint,cover);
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
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor=vSurface.y;",
        ],
        [
          "#include <metalnessmap_fragment>",
          "#include <metalnessmap_fragment>\nmetalnessFactor=vSurface.x;",
        ],
        [
          "#include <lights_physical_fragment>",
          `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat=vSurface.w;
          #endif`,
        ],
        [
          "#include <lights_fragment_maps>",
          `#include <lights_fragment_maps>
          #ifdef USE_ENVMAP
            iblIrradiance*=vSurface.z;radiance*=vSurface.z;
            #ifdef USE_CLEARCOAT
              clearcoatRadiance*=vSurface.z;
            #endif
          #endif`,
        ],
        [
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vGlow.rgb;",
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
 * @param sight m from the eye at which it has dissolved, if it ever does
 * @param own a paint for every part, even if some share theirs just now
 */
export async function bakeStandIn(
  key: string,
  parts: Part[],
  {
    triangles,
    size,
    own = false,
    sight = 0,
  }: { triangles: number; size: number; own?: boolean; sight?: number },
  make: (geometry: T.BufferGeometry, material: T.Material) => T.Mesh = (
    geometry,
    material,
  ) => new T.Mesh(geometry, material),
): Promise<StandIn | null> {
  // Who wears each paint. Looked up afresh, since a mesh may be repainted.
  const worn: (() => Paint)[] = [],
    known: Paint[] = [],
    slots = parts.map(({ mesh }) => {
      const at = own ? -1 : known.indexOf(mesh.material);
      if (at >= 0) return at;
      worn.push(() => mesh.material);
      return known.push(mesh.material) - 1;
    });
  if (!parts.length || known.length > TINTS) return null;
  if (!shared.has(key))
    shared.set(
      key,
      new Promise((done) => {
        const atlas = atlasOf(parts),
          { geometry, part } = merged(parts, slots, atlas?.cells ?? null),
          ratio = Math.min(1, (3 * triangles) / geometry.index!.count),
          texture = atlas?.texture ?? null,
          clear = known.map((paint) => coverOf(paint) < 1);
        simplifyLater(
          geometry,
          { ratio, error: size * 0.6, shell: size, part },
          (index) =>
            done({
              geometry: glassLast(
                faceTheFaces(compactIndex(geometry, index)),
                clear,
              ),
              atlas: texture,
            }),
          () =>
            done({
              geometry: glassLast(
                compactIndex(geometry, geometry.index!),
                clear,
              ),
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
    glows = black(),
    surfaces = paints.map(() => new T.Vector4()),
    covers = paints.map(() => 1);
  const repaint = () => {
    worn.forEach((wearer, i) => {
      const paint = wearer();
      covers[i] = coverOf(paint);
      readPaint(paint, paints[i], glows[i], surfaces[i]);
    });
  };
  repaint();
  const shiniest =
      known.find((paint) => paint.envMap && paint.clearcoat) ??
      known.find((paint) => paint.envMap),
    mesh = make(
      geometry,
      materialFor(paints, glows, surfaces, covers, atlas, sight, shiniest),
    );
  mesh.name = "Stand-in";
  mesh.receiveShadow = true;
  return { mesh, repaint };
}
