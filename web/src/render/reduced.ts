// Reduced index buffers for passes and distances where full detail is wasted.
//
// A reduced index draws a subset of the triangles over the *same* vertices, so
// it costs a few kilobytes and works unchanged with skinning, morphs and
// instancing. It is swapped in just before a draw and restored after it, which
// leaves mesh.geometry alone for the damage, shooting and measuring code.
// Geometry that has been dented is a fresh copy without a reduced index and
// simply draws in full.
//
// The simplifier runs in a worker, so neither loading nor the first frames
// wait for it. Everything draws in full until its reduced index arrives.
import { BufferAttribute, BufferGeometry } from "three";
import type { Object3D } from "three";
import type { Aim, Simpler } from "./simplify.ts";
import type { InterleavedBufferAttribute } from "three";

const reduced: Lists = new WeakMap(); // geometry -> reduced index, or null
// An even shorter one for shadow maps only, where a pass may have both.
const casters: Lists = new WeakMap();
type Lists = WeakMap<BufferGeometry, Stretch | null>;

/** Part of an index, as a draw range. */
interface Stretch {
  start: number;
  count: number;
}
// All lists of a geometry one after another, the full one first. A draw picks
// its stretch. With an index each, three had to describe the vertices to the
// GPU anew whenever two draws of one geometry differed in detail, which was
// every seventh draw of a street.
const packs = new WeakMap<
  BufferGeometry,
  { index: BufferAttribute; full: Stretch }
>();

/** Append `list` to what `geometry` can draw. */
function pack(geometry: BufferGeometry, list: ArrayLike<number>): Stretch {
  const { index, attributes } = geometry,
    vertices = attributes.position.count,
    known = packs.get(geometry),
    before =
      known?.index.array ??
      index?.array ??
      Uint32Array.from({ length: vertices }, (_, i) => i),
    all = new (vertices > 65535 ? Uint32Array : Uint16Array)(
      before.length + list.length,
    );
  all.set(before);
  all.set(list, before.length);
  packs.set(geometry, {
    index: new BufferAttribute(all, 1),
    full: known?.full ?? { start: 0, count: before.length },
  });
  return { start: before.length, count: list.length };
}

/** Swaps the index of a geometry for the length of one draw. */
function swapper() {
  let index: BufferAttribute | null = null,
    range: Stretch | null = null; // of the geometry, while it is swapped
  return {
    swap(geometry: BufferGeometry, part?: Stretch | null) {
      const known = packs.get(geometry);
      if (!known) return;
      const { drawRange } = geometry;
      // Its owner draws some of it only.
      if (drawRange.start !== 0 || drawRange.count !== Infinity) return;
      ({ index } = geometry);
      range = drawRange;
      geometry.index = known.index;
      geometry.drawRange = part ?? known.full;
    },
    restore(geometry: BufferGeometry) {
      if (!range) return;
      geometry.index = index;
      geometry.drawRange = range;
      range = null;
    },
  };
}
const jobs = new Map<number, (out: any) => void>(); // id -> callback
let worker: Worker | null | undefined, // null where workers are missing
  nextId = 0,
  rest: ReturnType<typeof setTimeout> | undefined;
const IDLE = 5000; // ms

// The simplifier keeps the most memory it ever needed, some 90 MB once the districts
// have been through it. Stopping the worker is the one way to give it back.
function dismiss() {
  if (jobs.size) return;
  worker?.terminate();
  worker = undefined;
}

function simplifier() {
  clearTimeout(rest);
  if (worker !== undefined) return worker;
  worker = null;
  if (typeof Worker === "undefined") return worker;
  worker = new Worker(new URL("./simplify-worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data: { id, out } }) => {
    const done = jobs.get(id)!;
    jobs.delete(id);
    if (!jobs.size) rest = setTimeout(dismiss, IDLE);
    done(out);
  };
  worker.onerror = () => jobs.clear();
  return worker;
}

/** Decoded copies: quantized and interleaved attributes become plain arrays. */
function plain({ index, attributes: { position } }: BufferGeometry) {
  const indices = index
    ? new Uint32Array(index.array)
    : Uint32Array.from({ length: position.count }, (_, i) => i);
  if (
    position.array instanceof Float32Array &&
    !(position as unknown as InterleavedBufferAttribute)
      .isInterleavedBufferAttribute &&
    position.itemSize === 3
  )
    return { indices, points: position.array.slice() };
  const points = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    points[i * 3] = position.getX(i);
    points[i * 3 + 1] = position.getY(i);
    points[i * 3 + 2] = position.getZ(i);
  }
  return { indices, points };
}

/**
 * Simplify a geometry in the background and hand the new index to `done`, or
 * call `kept` when there is little to gain.
 * @returns false where that cannot be done at all
 */
export function simplifyLater(
  geometry: BufferGeometry,
  options: Aim,
  done: (index: BufferAttribute) => void,
  kept?: () => void,
): boolean {
  const to = simplifier();
  if (!to || !geometry.attributes.position) return false;
  const { indices, points } = plain(geometry);
  jobs.set(++nextId, (out: Uint32Array<ArrayBuffer> | null) =>
    out ? done(indexFor(out, geometry.attributes.position.count)) : kept?.(),
  );
  to.postMessage({ id: nextId, indices, points, options }, [
    indices.buffer,
    points.buffer,
  ]);
  return true;
}

const indexFor = (list: Uint32Array<ArrayBuffer>, vertices: number) =>
  new BufferAttribute(vertices > 65535 ? list : new Uint16Array(list), 1);

/**
 * Pure: a copy of `geometry` that draws `index` and holds no other vertices.
 * For copies that never draw in full, whose spare vertices would only take up
 * memory.
 */
export function compactIndex(
  geometry: BufferGeometry,
  index: BufferAttribute,
): BufferGeometry {
  const to = new Map<number, number>();
  for (const v of index.array) if (!to.has(v)) to.set(v, to.size);
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const { itemSize, normalized, array } = a as BufferAttribute;
    const copy = new BufferAttribute(
      new (array.constructor as Float32ArrayConstructor)(to.size * itemSize),
      itemSize,
      normalized,
    );
    for (const [v, i] of to) copy.copyAt(i, a as BufferAttribute, v);
    out.setAttribute(name, copy);
  }
  out.setIndex(
    indexFor(
      Uint32Array.from(index.array, (v) => to.get(v)!),
      to.size,
    ),
  );
  return out;
}

/**
 * Prepare (once) a reduced index for `geometry`.
 * @param ratio share of the triangles to aim for
 * @param error largest shift of the surface, in geometry units
 * @param loose also across hard edges
 * @param skip vertices whose triangles are left out from the start
 */
export function reduceIndex(
  geometry: BufferGeometry,
  ratio = 0.25,
  error = 0.012,
  lists = reduced,
  loose = false,
  skip?: (vertex: number) => boolean,
) {
  if (lists.has(geometry)) return;
  lists.set(geometry, null);
  let from = geometry;
  if (skip && geometry.index) {
    const { array } = geometry.index,
      kept: number[] = [];
    for (let i = 0; i < array.length; i += 3)
      if (!skip(array[i])) kept.push(array[i], array[i + 1], array[i + 2]);
    from = new BufferGeometry().setIndex(kept);
    from.setAttribute("position", geometry.attributes.position);
  }
  const use = (index: BufferAttribute) =>
    lists.set(geometry, pack(geometry, index.array));
  simplifyLater(from, { ratio, error, loose }, use, () => {
    if (from !== geometry) use(from.index!);
  });
}

/** The same, for shadow maps alone. Nothing else is drawn from it. */
export const reduceCaster = (
  geometry: BufferGeometry,
  ratio: number,
  error: number,
  skip?: (vertex: number) => boolean,
) => reduceIndex(geometry, ratio, error, casters, false, skip);

/**
 * Draw `mesh` from its reduced index in shadow maps (unless `shadows` is false)
 * and in colour passes for which `coarse()` is true. Otherwise its surface may
 * still shift by `allowed()`, if it has a ladder.
 */
export function drawReduced(
  mesh: Object3D,
  coarse: () => boolean,
  shadows = true,
  allowed = () => 0,
) {
  if (Array.isArray(mesh.material)) return; // groups index the full list
  const { swap, restore } = swapper();
  if (shadows) {
    mesh.onBeforeShadow = (_r, _o, _c, _s, geometry) =>
      swap(geometry, casters.get(geometry) ?? reduced.get(geometry));
    mesh.onAfterShadow = (_r, _o, _c, _s, geometry) => restore(geometry);
  }
  mesh.onBeforeRender = (_r, _s, _c, geometry) => {
    swap(
      geometry,
      coarse() ? reduced.get(geometry) : within(geometry, allowed()),
    );
  };
  mesh.onAfterRender = (_r, _s, _c, geometry) => restore(geometry);
}

// ---- Scenery ---------------------------------------------------------------

/** A simpler list for a geometry, and how far that shifts its surface. */
interface Rung extends Stretch {
  error: number; // geometry units
}
const ladders = new WeakMap<BufferGeometry, Rung[]>(); // simplest first
/** The simplest list of `geometry` that shifts its surface by no more. */
const within = (geometry: BufferGeometry, error: number) =>
  ladders.get(geometry)?.find((r) => r.error <= error);

/** Write the first three numbers of `a` for the vertices in `from` to `out`. */
function triples(
  a: BufferAttribute | undefined,
  from: number[],
  out: Float32Array,
  stride = 3,
  offset = 0,
) {
  if (a)
    from.forEach((v, i) => {
      out[i * stride + offset] = a.getX(v);
      out[i * stride + offset + 1] = a.getY(v);
      out[i * stride + offset + 2] = a.getZ(v);
    });
  return out;
}

/**
 * The vertices `geometry` draws, `from` being which ones those are: a chunk of
 * a district shares its vertices with the whole district. `looks` holds the
 * normal and the colour of each, and where its texture is taken from. A
 * stand-in (stand-in.ts) has names of its own for those.
 */
function used(geometry: BufferGeometry, textured: boolean) {
  const { index, attributes } = geometry,
    position = attributes.position as BufferAttribute;
  const count = (index ?? position).count,
    to = new Map<number, number>(),
    indices = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const v = index ? index.getX(i) : i;
    if (!to.has(v)) to.set(v, to.size);
    indices[i] = to.get(v)!;
  }
  const from = [...to.keys()],
    points = triples(position, from, new Float32Array(from.length * 3)),
    looks = new Float32Array(from.length * 8),
    uv = textured && (attributes.uv ?? attributes.atlasUv),
    tint = attributes.tint as BufferAttribute | undefined;
  triples(attributes.normal as BufferAttribute, from, looks, 8);
  triples(attributes.color as BufferAttribute, from, looks, 8, 3);
  // Its paints may be of any colour, so they are told apart by number.
  if (tint)
    from.forEach((v, i) => {
      looks[i * 8 + 3] = tint.getX(v) / 255;
      looks[i * 8 + 4] = tint.getY(v) / 255;
      looks[i * 8 + 5] = tint.getW(v);
    });
  if (uv)
    from.forEach((v, i) => {
      looks[i * 8 + 6] = uv.getX(v);
      looks[i * 8 + 7] = uv.getY(v);
    });
  return { from, indices, points, looks };
}

/** Prepare (once) simpler lists of `geometry` in the background. */
export function buildLadder(
  geometry: BufferGeometry,
  errors: number[],
  textured: boolean,
) {
  if (ladders.has(geometry)) return;
  ladders.set(geometry, []);
  const to = simplifier();
  if (!to || !geometry.attributes.position) return;
  const { from, indices, points, looks } = used(geometry, textured);
  jobs.set(++nextId, (found: Simpler[] | null) => {
    const rungs = (found ?? []).map(({ list, error }) => {
      list.forEach((v, k) => (list[k] = from[v]));
      return { ...pack(geometry, list), error };
    });
    ladders.set(geometry, rungs.reverse());
  });
  to.postMessage({ id: nextId, indices, points, errors, looks }, [
    indices.buffer,
    points.buffer,
    looks.buffer,
  ]);
}

/**
 * Draw `mesh` from the simplest list within the error allowed, in geometry
 * units: `shadow` in shadow maps and `allowed()` elsewhere.
 */
export function drawLadder(
  mesh: Object3D,
  allowed: () => number,
  shadow: number,
) {
  const { swap, restore } = swapper();
  const { onBeforeRender } = mesh;
  mesh.onBeforeShadow = (_r, _o, _c, _s, geometry) =>
    swap(geometry, within(geometry, shadow));
  mesh.onAfterShadow = (_r, _o, _c, _s, geometry) => restore(geometry);
  mesh.onBeforeRender = function (...args) {
    onBeforeRender.apply(this, args);
    swap(args[3], within(args[3], allowed()));
  };
  mesh.onAfterRender = (_r, _s, _c, geometry) => restore(geometry);
}
