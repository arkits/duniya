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
import { BufferAttribute } from "three";
import type { BufferGeometry, Object3D } from "three";
import type { InterleavedBufferAttribute } from "three";

const reduced = new WeakMap<BufferGeometry, BufferAttribute | null>(); // geometry -> reduced index, or null
const jobs = new Map<number, (out: Uint32Array<ArrayBuffer>) => void>(); // id -> callback
let worker: Worker | null, // null where workers are missing
  nextId = 0;

function simplifier() {
  if (worker !== undefined) return worker;
  worker = null;
  if (typeof Worker === "undefined") return worker;
  worker = new Worker(new URL("./simplify-worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data: { id, out } }) => {
    const done = jobs.get(id)!;
    jobs.delete(id);
    if (out) done(out);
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
 * Simplify a geometry in the background and hand the new index to `done`. It
 * is never called when there is little to gain.
 */
export function simplifyLater(
  geometry: BufferGeometry,
  options: { ratio: number; error: number; welded?: boolean },
  done: (index: BufferAttribute) => void,
) {
  const to = simplifier();
  if (!to || !geometry.attributes.position) return;
  const { indices, points } = plain(geometry);
  jobs.set(++nextId, (out) =>
    done(
      new BufferAttribute(
        geometry.attributes.position.count > 65535 ? out : new Uint16Array(out),
        1,
      ),
    ),
  );
  to.postMessage({ id: nextId, indices, points, options }, [
    indices.buffer,
    points.buffer,
  ]);
}

/**
 * Prepare (once) a reduced index for `geometry`.
 * @param ratio share of the triangles to aim for
 * @param error largest shift of the surface, in geometry units
 */
export function reduceIndex(
  geometry: BufferGeometry,
  ratio = 0.25,
  error = 0.012,
) {
  if (reduced.has(geometry)) return;
  reduced.set(geometry, null);
  simplifyLater(geometry, { ratio, error }, (index) =>
    reduced.set(geometry, index),
  );
}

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
  const swap = (geometry: BufferGeometry) => {
    const low = reduced.get(geometry);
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
    mesh.onBeforeShadow = (_r, _o, _c, _s, geometry) => swap(geometry);
    mesh.onAfterShadow = (_r, _o, _c, _s, geometry) => restore(geometry);
  }
  mesh.onBeforeRender = (_r, _s, _c, geometry) => {
    if (coarse()) swap(geometry);
  };
  mesh.onAfterRender = (_r, _s, _c, geometry) => restore(geometry);
}
