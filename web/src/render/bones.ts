// Skeletons in the scene graph, at less cost.
//
// A figure has some seventy bones. three walks through all of them in every
// pass that draws the city, up to four a frame, only to find that there is
// nothing to draw, and works their pose out again for the puddles and for the
// camera although neither moved in between.
import { Matrix4, Skeleton } from "three";
import { nextTurn } from "./turns.ts";
import type { Euler, Object3D, Quaternion } from "three";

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
    turnLazily(bone);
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

const lazy = new WeakSet<Object3D>();
/**
 * three works out the Euler angles of an object whenever its quaternion
 * changes. An animation changes those of every bone in every frame, and next to
 * nobody asks for the angles of a bone: work them out when somebody does.
 */
export function turnLazily(bone: Object3D) {
  if (lazy.has(bone)) return;
  lazy.add(bone);
  const { quaternion, rotation } = bone as unknown as {
    quaternion: Quaternion & { _onChange(then: () => void): void };
    rotation: Euler & Record<"_x" | "_y" | "_z", number>;
  };
  let stale = false;
  const angles = { _x: rotation._x, _y: rotation._y, _z: rotation._z };
  const settle = () => {
    if (!stale) return;
    stale = false;
    rotation.setFromQuaternion(quaternion, rotation.order, false);
  };
  for (const axis of ["_x", "_y", "_z"] as const)
    Object.defineProperty(rotation, axis, {
      get() {
        settle();
        return angles[axis];
      },
      set(value: number) {
        settle();
        angles[axis] = value;
      },
    });
  quaternion._onChange(() => (stale = true));
}

/** Skeleton.update() without a detour through a matrix of its own. */
const REST = new Matrix4();
export function flattenBones({
  bones,
  boneInverses,
  boneMatrices,
}: Pick<Skeleton, "bones" | "boneInverses"> & {
  boneMatrices: Float32Array | number[];
}) {
  for (let i = 0; i < bones.length; i++) {
    const a = (bones[i]?.matrixWorld ?? REST).elements,
      b = boneInverses[i].elements,
      at = i * 16;
    // Both are affine: the last row is always 0, 0, 0, 1.
    for (let k = 0; k < 16; k += 4) {
      const x = b[k],
        y = b[k + 1],
        z = b[k + 2];
      boneMatrices[at + k] = a[0] * x + a[4] * y + a[8] * z;
      boneMatrices[at + k + 1] = a[1] * x + a[5] * y + a[9] * z;
      boneMatrices[at + k + 2] = a[2] * x + a[6] * y + a[10] * z;
    }
    boneMatrices[at + 12] += a[12];
    boneMatrices[at + 13] += a[13];
    boneMatrices[at + 14] += a[14];
    boneMatrices[at + 3] = boneMatrices[at + 7] = boneMatrices[at + 11] = 0;
    boneMatrices[at + 15] = 1;
  }
}

const posed = new Set<Skeleton>();
let still = false;
/** Skeletons whose bones stay as they are this frame. */
export const held = new WeakSet<Skeleton>();
Skeleton.prototype.update = function () {
  if (held.has(this) && this.boneTexture) return;
  if (still) {
    if (posed.has(this)) return;
    posed.add(this);
  }
  flattenBones(this as unknown as Parameters<typeof flattenBones>[0]);
  if (this.boneTexture) this.boneTexture = nextTurn(this.boneTexture);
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
