import * as T from "three";
import type { Object3D } from "three";

/** A weapon ready to be held: origin in the palm, barrel along -Z. */
export interface HeldModel {
  root: T.Group;
  /** Where the round leaves. */
  tip: Object3D;
}

/**
 * The weapons in public/models/arsenal.glb (scripts/arsenal.py). Copies share
 * their meshes and the one material.
 */
export function arsenalModels(scene: Object3D) {
  scene.updateMatrixWorld(true);
  function part(name: string) {
    const found = scene.getObjectByName(name);
    if (!found) throw new Error(`arsenal.glb has no ${name}`);
    return found;
  }
  /** A copy of one weapon, or null if the file has none by that name. */
  function copy(name: string): HeldModel | null {
    const source = scene.getObjectByName(name);
    if (!source) return null;
    const root = new T.Group();
    root.name = name;
    root.add(source.clone());
    root.traverse((o) => {
      if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true;
    });
    const tip = new T.Object3D();
    const end =
      scene.getObjectByName(name + "_muzzle") ??
      scene.getObjectByName(name + "_tip");
    if (end) end.getWorldPosition(tip.position);
    root.add(tip);
    return { root, tip };
  }
  return {
    copy,
    at: (name: string) => part(name).getWorldPosition(new T.Vector3()),
  };
}
export type ArsenalModels = ReturnType<typeof arsenalModels>;
