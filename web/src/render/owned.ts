// Takes single props out of shared instanced batches and puts them back.
// physics/props.ts knows which instance belongs to which prop.
//
//   lift(mesh, index)      hide an instance; returns it as a loose part, or
//                          null for the contact shadow painted under it
//   lower(mesh, index)     show it again
//   onPlaced(mesh, fn)     hear about either, to keep a baked copy in step
//   hideBroken(mesh)       for batches built while some of it lies in pieces

import * as T from "three";
import { ownersOf } from "../physics/props.ts";
import type { Part } from "../physics/props.ts";

const hidden = new WeakMap<T.InstancedMesh, Map<number, T.Matrix4>>();
const GONE = new T.Matrix4().makeScale(0, 0, 0);

/** Told when an instance is hidden (false) or back in its place (true). */
type Watcher = (index: number, there: boolean) => void;
const watchers = new WeakMap<T.InstancedMesh, Watcher>();
export const onPlaced = (mesh: T.InstancedMesh, fn: Watcher) =>
  watchers.set(mesh, fn);

const painted = (m: T.Material) => m.transparent && !m.depthWrite;

function place(mesh: T.InstancedMesh, index: number, matrix: T.Matrix4) {
  mesh.setMatrixAt(index, matrix);
  mesh.instanceMatrix.addUpdateRange(index * 16, 16);
  mesh.instanceMatrix.needsUpdate = true;
  watchers.get(mesh)?.(index, matrix !== GONE);
}

export function lift(mesh: T.InstancedMesh, index: number): Part | null {
  let away = hidden.get(mesh);
  if (!away) hidden.set(mesh, (away = new Map()));
  if (away.has(index)) return null;
  const was = new T.Matrix4(),
    material = mesh.material as T.Material;
  mesh.getMatrixAt(index, was);
  away.set(index, was);
  place(mesh, index, GONE);
  if (painted(material)) return null;
  let color: T.Color | null = null;
  if (mesh.instanceColor) {
    mesh.getColorAt(index, (color = new T.Color()));
    // Cut off from its supply, a light goes out.
    if ((material as T.MeshBasicMaterial).isMeshBasicMaterial)
      color.multiplyScalar(0.01);
  }
  mesh.updateWorldMatrix(true, false);
  return {
    geometry: mesh.geometry,
    material,
    matrix: new T.Matrix4().multiplyMatrices(mesh.matrixWorld, was),
    color,
  };
}

export function lower(mesh: T.InstancedMesh, index: number) {
  const away = hidden.get(mesh),
    was = away?.get(index);
  if (!was) return;
  away!.delete(index);
  place(mesh, index, was);
}

export function hideBroken(mesh: T.InstancedMesh) {
  ownersOf(mesh)?.forEach((prop, i) => {
    if (prop?.broken) lift(mesh, i);
  });
}
