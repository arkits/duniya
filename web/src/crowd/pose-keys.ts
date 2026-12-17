// Morph targets in two sizes only.
//
// three writes the number of morph targets into the shader, so a body with one
// pose, two, three, seven and eight would each have shaders of their own: for
// skin and for clothes, and again for their shadows. WebKit can only keep so
// many (see shared-shaders.ts). A target that weighs nothing costs next to
// nothing, so everyone gets three or eight.
import type { BufferGeometry, InstancedMesh } from "three";
import type { MorphWeights } from "../types/crowd.ts";

/** Pure: how many targets a body with `count` poses beside its own gets. */
export const keysFor = (count: number) =>
  count === 0 || count > 8 ? count : count > 3 ? 8 : 3;

/** Repeat the last target of `geometry` until it has as many as it should. */
export function padKeys(geometry: BufferGeometry) {
  for (const list of Object.values(geometry.morphAttributes))
    if (list?.length)
      while (list.length < keysFor(list.length)) list.push(list.at(-1)!);
  return geometry.morphAttributes.position?.length ?? 0;
}

/**
 * Give each instance of `mesh` room for the weight of every target. After this
 * setMorphAt() takes fewer weights too, and the rest are zero.
 */
export function weighKeys(mesh: InstancedMesh<any, any>) {
  const keys = padKeys(mesh.geometry);
  if (!keys) return 0;
  mesh.setMorphAt(0, { morphTargetInfluences: Array(keys).fill(0) });
  mesh.setMorphAt = ((index: number, weighed: MorphWeights) => {
    const weights = weighed.morphTargetInfluences;
    const { data, width } = mesh.morphTexture!.image as {
      data: Float32Array;
      width: number;
    };
    const row = index * width;
    let sum = 0;
    for (let i = 0; i < keys; i++) sum += data[row + 1 + i] = weights[i] ?? 0;
    data[row] = 1 - sum;
  }) as typeof mesh.setMorphAt;
  return keys;
}
