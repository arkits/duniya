// Takes single things out of merged meshes and puts them back. render/owned.ts
// does the same for instanced batches.
//
//   cut(geometry, run)     the run by itself, for a mesh of its own
//   hide(mesh, run)        stop drawing it there
//   show(mesh, run)        draw it again
//
// Copies of a stall share one geometry. The first thing hidden in a mesh gives
// it an index of its own over the same vertices, and it goes back to the
// shared one when everything is in its place again.

import * as T from "three";
import type { Run } from "../physics/shelves.ts";

const cuts = new WeakMap<T.BufferGeometry, Map<Run, T.BufferGeometry>>();
const altered = new WeakMap<
  T.Mesh,
  { whole: T.BufferGeometry; runs: Set<Run> }
>();

const corner = (g: T.BufferGeometry, i: number) =>
  g.index ? g.index.getX(i) : i;

/** The geometry a mesh had when all of it was there. */
export const wholeOf = (mesh: T.Mesh): T.BufferGeometry =>
  altered.get(mesh)?.whole ?? mesh.geometry;

export function cut(whole: T.BufferGeometry, run: Run): T.BufferGeometry {
  let made = cuts.get(whole);
  if (!made) cuts.set(whole, (made = new Map()));
  let part = made.get(run);
  if (part) return part;
  part = new T.BufferGeometry();
  part.attributes = whole.attributes;
  part.setIndex(whole.index);
  part.setDrawRange(run.start, run.count);
  const box = (part.boundingBox = new T.Box3()),
    p = new T.Vector3();
  for (let i = run.start; i < run.start + run.count; i++)
    box.expandByPoint(
      p.fromBufferAttribute(whole.attributes.position, corner(whole, i)),
    );
  part.boundingSphere = box.getBoundingSphere(new T.Sphere());
  made.set(run, part);
  return part;
}

export function hide(mesh: T.Mesh, run: Run) {
  let state = altered.get(mesh);
  if (!state) {
    const whole = mesh.geometry,
      own = new T.BufferGeometry(),
      n = (whole.index ?? whole.attributes.position).count;
    own.attributes = whole.attributes;
    own.setIndex(
      new T.BufferAttribute(
        whole.index
          ? whole.index.array.slice()
          : Uint32Array.from({ length: n }, (_, i) => i),
        1,
      ),
    );
    own.boundingBox = whole.boundingBox;
    own.boundingSphere = whole.boundingSphere;
    altered.set(mesh, (state = { whole, runs: new Set() }));
    mesh.geometry = own;
  }
  if (state.runs.has(run)) return;
  state.runs.add(run);
  // Triangles with one corner three times cover nothing.
  const index = mesh.geometry.index!,
    first = index.getX(run.start);
  index.array.fill(first, run.start, run.start + run.count);
  index.addUpdateRange(run.start, run.count);
  index.needsUpdate = true;
}

export function show(mesh: T.Mesh, run: Run) {
  const state = altered.get(mesh);
  if (!state?.runs.delete(run)) return;
  const own = mesh.geometry,
    index = own.index!;
  if (!state.runs.size) {
    altered.delete(mesh);
    mesh.geometry = state.whole;
    // Only the index is its own. Let go of the vertices before disposing.
    own.attributes = {};
    own.dispose();
    return;
  }
  for (let i = run.start; i < run.start + run.count; i++)
    index.setX(i, corner(state.whole, i));
  index.addUpdateRange(run.start, run.count);
  index.needsUpdate = true;
}
