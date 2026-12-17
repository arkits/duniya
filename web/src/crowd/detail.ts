import * as T from "three";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import { POSE } from "./crowd-ai.ts";
import { lowDetail, pixelsPerMetre, reduceDetail } from "../render/culling.ts";
import type { Commuter } from "../types/people.ts";

// Out here the simplified scans are within a pixel or so of the full ones. A
// phone gets there sooner than a large screen: what counts is how many pixels
// a metre still covers. At low detail a pixel and a half will do: posing people
// costs more for each triangle than anything else in the street.
const FULL = { reach: 16, pixels: 95, low: 130 };
/** Beyond this they are a few dozen pixels tall. */
const SMALL = { reach: 55, pixels: 30, low: 45 };
const reachOf = ({ reach, pixels, low }: typeof FULL) =>
  Math.min(reach, pixelsPerMetre() / (lowDetail() ? low : pixels));

/**
 * Keep the previous choice in a band of a fifth. A shoulder camera can cross
 * the switch distance several times while orbiting a still player.
 */
export function distant(
  squared: number,
  wasDistant: boolean,
  reach = FULL.reach,
) {
  return squared > (wasDistant ? reach * 0.82 : reach) ** 2;
}

/** What distantFrames() takes for the last of these levels. */
export const FIGURINE = { corners: 2100, error: 0.02 };
/** For shadows: a texel of the sharpest sun map is 2.5 cm. */
export const CASTER = { ratio: 0.06, error: 0.025 };

/** 0 up close, 1 simplified, 2 a small figure down the road. */
export function levelFor(squared: number, was = 0) {
  if (distant(squared, was > 1, reachOf(SMALL))) return 2;
  return +distant(squared, was > 0, reachOf(FULL));
}

// Curls are 22,000 triangles a head, more than everything else they wear.
const HAIR = 8; // m

// A single collapse order for every pose. Feed a seated pose as a second
// metric to retain bends at the knees and elbows of the standing scan.
// Compact the *same* subset in every frame, including the normal morphs.
export function distantFrames(
  frames: T.BufferGeometry[],
  { corners = 12000, error = 0.006 } = {},
) {
  const rest = frames[0];
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    rest.index!.array,
    rest.attributes.position.array,
    3,
    frames[POSE.sit].attributes.position.array,
    3,
    [0.35, 0.35, 0.35],
    null,
    Math.min(corners, rest.index!.count),
    error,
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
      const far = distant(
        rig.root.position.distanceToSquared(camera),
        rig.far,
        reachOf(FULL),
      );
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
