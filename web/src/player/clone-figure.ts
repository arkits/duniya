// Copies of a skinned character.
import type { Object3D, Skeleton } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const same = (a: Skeleton, b: Skeleton) =>
  a.bones.length === b.bones.length &&
  a.bones.every(
    (bone, i) =>
      bone === b.bones[i] && a.boneInverses[i].equals(b.boneInverses[i]),
  );

/**
 * Clone a rigged model, with its bones. SkeletonUtils gives every mesh of the
 * copy a skeleton of its own over the same bones. A dressed commuter has
 * twelve meshes, so each frame worked out and uploaded the same pose twelve
 * times. Here they share one.
 */
export function cloneFigure(source: Object3D): Object3D {
  const figure = clone(source),
    skeletons: Skeleton[] = [];
  figure.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const shared = skeletons.find((s) => same(s, o.skeleton));
    if (shared) o.skeleton = shared;
    else skeletons.push(o.skeleton);
  });
  return figure;
}
