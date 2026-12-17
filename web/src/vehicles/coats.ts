// The materials a vehicle came with. Fire chars copies of them and bullets
// crack copies of the glass, in either order and sometimes both on one pane,
// so the first of the two to touch a mesh records what was there and repair()
// puts it back once.
//
//   keepCoat(root, mesh)    call before giving the mesh a copy; false if it
//                           already wears one
//   restoreCoats(root)      undo every copy and free it (repair)

import type { Material, Object3D } from "three";
import type { Vehicle } from "../types/vehicles.ts";

type Coat = Material | Material[];

const coats = new WeakMap<Vehicle, Map<Object3D, Coat>>();

export function keepCoat(root: Vehicle, mesh: Object3D) {
  let saved = coats.get(root);
  if (!saved) coats.set(root, (saved = new Map()));
  if (saved.has(mesh)) return false;
  saved.set(mesh, mesh.material);
  return true;
}

export function restoreCoats(root: Vehicle) {
  const saved = coats.get(root);
  if (!saved) return;
  for (const [mesh, original] of saved) {
    const kept = new Set([original].flat());
    for (const m of [mesh.material].flat()) if (!kept.has(m)) m.dispose();
    mesh.material = original;
  }
  coats.delete(root);
}
