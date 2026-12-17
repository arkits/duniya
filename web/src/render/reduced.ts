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

const reduced = new WeakMap<BufferGeometry, BufferAttribute | null>(); // geometry -> reduced index, or null
// An even shorter one for shadow maps only, where a pass may have both.
const casters = new WeakMap<BufferGeometry, BufferAttribute | null>();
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
 */
export function reduceIndex(
  geometry: BufferGeometry,
  ratio = 0.25,
  error = 0.012,
  lists = reduced,
  loose = false,
) {
  if (lists.has(geometry)) return;
  lists.set(geometry, null);
  simplifyLater(geometry, { ratio, error, loose }, (index) =>
    lists.set(geometry, index),
  );
}

/** The same, for shadow maps alone. Nothing else is drawn from it. */
export const reduceCaster = (
  geometry: BufferGeometry,
  ratio: number,
  error: number,
) => reduceIndex(geometry, ratio, error, casters);

/**
 * Draw `mesh` from its reduced index in shadow maps (unless `shadows` is false)
 * and in colour passes for which `coarse()` is true.
 */
export function drawReduced(
  mesh: Object3D,
  coarse: () => boolean,
  shadows = true,
) {
  if (Array.isArray(mesh.material)) return; // groups index the full list
  let full: BufferAttribute | null = null,
    swapped = false;
  const swap = (geometry: BufferGeometry, low = reduced.get(geometry)) => {
    if (!low) return;
    full = geometry.index;
    swapped = true;
    geometry.index = low;
  };
  const restore = (geometry: BufferGeometry) => {
    if (swapped) geometry.index = full;
    swapped = false;
  };
  if (shadows) {
    mesh.onBeforeShadow = (_r, _o, _c, _s, geometry) =>
      swap(geometry, casters.get(geometry) ?? reduced.get(geometry));
    mesh.onAfterShadow = (_r, _o, _c, _s, geometry) => restore(geometry);
  }
  mesh.onBeforeRender = (_r, _s, _c, geometry) => {
    if (coarse()) swap(geometry);
  };
  mesh.onAfterRender = (_r, _s, _c, geometry) => restore(geometry);
}

// ---- Scenery ---------------------------------------------------------------

/** A simpler list for a geometry, and how far that shifts its surface. */
export interface Rung {
  index: BufferAttribute;
  error: number; // geometry units
}
const ladders = new WeakMap<BufferGeometry, Rung[]>(); // simplest first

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
 * normal and the colour of each, and where its texture is taken from.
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
    uv = textured && attributes.uv;
  triples(attributes.normal as BufferAttribute, from, looks, 8);
  triples(attributes.color as BufferAttribute, from, looks, 8, 3);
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
    const { count } = geometry.attributes.position;
    const rungs = (found ?? []).map(({ list, error }) => {
      list.forEach((v, k) => (list[k] = from[v]));
      return { index: indexFor(list, count), error };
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
  let full: BufferAttribute | null = null,
    swapped = false;
  const swap = (geometry: BufferGeometry, error: number) => {
    const rung = ladders.get(geometry)?.find((r) => r.error <= error);
    if (!rung) return;
    full = geometry.index;
    swapped = true;
    geometry.index = rung.index;
  };
  const restore = (geometry: BufferGeometry) => {
    if (swapped) geometry.index = full;
    swapped = false;
  };
  const { onBeforeRender } = mesh;
  mesh.onBeforeShadow = (_r, _o, _c, _s, geometry) => swap(geometry, shadow);
  mesh.onAfterShadow = (_r, _o, _c, _s, geometry) => restore(geometry);
  mesh.onBeforeRender = function (...args) {
    onBeforeRender.apply(this, args);
    swap(args[3], allowed());
  };
  mesh.onAfterRender = (_r, _s, _c, geometry) => restore(geometry);
}
