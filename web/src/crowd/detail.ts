import * as T from "three";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import { POSE } from "./crowd-ai.ts";
import { reduceDetail } from "../render/culling.ts";
import type { Commuter } from "../types/people.ts";

// Keep the previous choice in a three-metre band. A shoulder camera can
// cross the switch distance several times while orbiting a still player. Out
// there the simplified scans are within a pixel or so of the full ones.
export function distant(squared: number, wasDistant: boolean) {
  return squared > (wasDistant ? 13 : 16) ** 2;
}
// Curls are 22,000 triangles a head, more than everything else they wear.
const HAIR = 8; // m

// A single collapse order for every pose. Feed a seated pose as a second
// metric to retain bends at the knees and elbows of the standing scan.
// Compact the *same* subset in every frame, including the normal morphs.
export function distantFrames(frames: T.BufferGeometry[]) {
  const rest = frames[0];
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    rest.index!.array,
    rest.attributes.position.array,
    3,
    frames[POSE.sit].attributes.position.array,
    3,
    [0.35, 0.35, 0.35],
    null,
    12000,
    0.006,
  );
  const [remap, count] = MeshoptSimplifier.compactMesh(indices);
  const index = new T.BufferAttribute(indices, 1);
  const cache = new Map<
    T.InterleavedBufferAttribute | T.BufferAttribute,
    T.BufferAttribute
  >();
  const reduce = (a: T.BufferAttribute | T.InterleavedBufferAttribute) => {
    if (cache.has(a)) return cache.get(a)!;
    const b = new T.BufferAttribute(
      new Float32Array(count * a.itemSize),
      a.itemSize,
    );
    for (let j = 0; j < remap.length; j++)
      if (remap[j] < count) b.copyAt(remap[j], a as T.BufferAttribute, j);
    cache.set(a, b);
    return b;
  };
  return frames.map((frame) => {
    const g = new T.BufferGeometry().setIndex(index);
    for (const [key, a] of Object.entries(frame.attributes))
      g.setAttribute(key, reduce(a));
    for (const [key, list] of Object.entries(frame.morphAttributes))
      g.morphAttributes[key as "position"] = list.map(reduce);
    return g;
  });
}

// Garment topology encodes individually switchable panels and accessories.
// Keep those vertices intact, with separate instance buffers per batch.
export function sharedPanels(garment: T.BufferGeometry) {
  const g = new T.BufferGeometry().setIndex(garment.index);
  g.attributes = { ...garment.attributes };
  g.morphAttributes = garment.morphAttributes;
  return g;
}

// Fort commuters have individual skeletons but share geometry. Only swap
// the index buffer to preserve the original skin weights and clothing IDs.
function commuterDetail(commuters: Commuter[]) {
  const reduced = new Map<T.BufferGeometry, T.BufferGeometry | null>();
  const rigs = commuters.map(({ root }) => {
    const parts: {
      mesh: T.Object3D;
      full?: T.BufferGeometry;
      low?: T.BufferGeometry;
    }[] = [];
    root.traverseVisible((mesh) => {
      if (!mesh.isSkinnedMesh || mesh.userData.shadowOnly) return;
      const full = mesh.geometry;
      // The pack's metal buckles alone are over 10,000 triangles.
      if (mesh.material.name === "Buckles") {
        parts.push({ mesh });
        return;
      }
      if (full.index.count < 3000) return;
      if (!reduced.has(full)) {
        const hair = mesh.name === "Curls";
        const [indices] = MeshoptSimplifier.simplify(
          full.index.array,
          full.attributes.position.array,
          3,
          Math.ceil((full.index.count * (hair ? 0.09 : 0.26)) / 3) * 3,
          hair ? 0.065 : 0.007,
        );
        if (indices.length < full.index.count * 0.8) {
          const g = new T.BufferGeometry();
          g.attributes = full.attributes;
          g.setIndex(new T.BufferAttribute(indices, 1));
          reduced.set(full, g);
        } else reduced.set(full, null);
      }
      const low = reduced.get(full);
      if (!low) return;
      parts.push({ mesh, full, low });
      // Up close the shadow map and the puddles still take the short list.
      const hair = mesh.name === "Curls";
      reduceDetail(mesh, {
        distance: hair ? HAIR : Infinity,
        ratio: hair ? 0.09 : 0.26,
        error: hair ? 0.02 : 0.007,
      });
    });
    return { root, parts, far: false };
  });
  return (camera: T.Vector3) => {
    for (const rig of rigs) {
      if (!rig.root.visible) continue;
      const far = distant(rig.root.position.distanceToSquared(camera), rig.far);
      if (far === rig.far) continue;
      rig.far = far;
      for (const { mesh, full, low } of rig.parts) {
        if (low) mesh.geometry = far ? low : full;
        else mesh.visible = !far;
      }
    }
  };
}

export async function createCrowdDetail(commuters: Commuter[]) {
  if (!MeshoptSimplifier.supported) return null;
  try {
    await MeshoptSimplifier.ready;
  } catch {
    // WebAssembly can be unavailable under strict content security policies.
    return null;
  }
  return commuterDetail(commuters);
}
