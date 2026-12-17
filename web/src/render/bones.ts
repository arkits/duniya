// Skeletons in the scene graph, at less cost.
//
// A figure has some seventy bones. three walks through all of them in every
// pass that draws the city, up to four a frame, only to find that there is
// nothing to draw, and works their pose out again for the puddles and for the
// camera although neither moved in between.
import { Skeleton } from "three";
import { nextTurn } from "./turns.ts";
import type { Object3D } from "three";

/**
 * Keep the bones under `root` out of the walk. Their matrices are updated as
 * before. A bone that something hangs from stays in, now or whenever that is
 * put there.
 */
export function skipBones(root: Object3D) {
  const bones: Object3D[] = [];
  root.traverse((o) => {
    if (o.isBone) bones.push(o);
  });
  for (const bone of bones) {
    bone.visible = false;
    bone.addEventListener("childadded", ({ child }) => {
      if (!child.isBone) show(bone);
    });
  }
  for (const bone of bones)
    if (bone.children.some((o) => !o.isBone)) show(bone);
}
function show(bone: Object3D) {
  for (let o: Object3D | null = bone; o?.isBone; o = o.parent) o.visible = true;
}

const posed = new Set<Skeleton>();
let still = false;
/** Skeletons whose bones stay as they are this frame. */
export const held = new WeakSet<Skeleton>();
const update = Skeleton.prototype.update;
Skeleton.prototype.update = function () {
  if (held.has(this) && this.boneTexture) return;
  if (still) {
    if (posed.has(this)) return;
    posed.add(this);
  }
  if (this.boneTexture) this.boneTexture = nextTurn(this.boneTexture);
  update.call(this);
};

/** Nothing moves while `draw` runs: each skeleton is worked out only once. */
export function holdPoses(draw: () => void) {
  still = true;
  try {
    draw();
  } finally {
    still = false;
    posed.clear();
  }
}
