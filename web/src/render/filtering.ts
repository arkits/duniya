// Renderer-aware texture filtering for ground surfaces. Roads, paving,
// kerbs and painted markings are seen at grazing angles where trilinear
// filtering smears them into the mip chain a few metres ahead; most loaders
// hard-code anisotropy 4 or 8. This pass raises textures on large, upward
// facing meshes to the device limit (16x on high, 8x on low) without
// touching walls, props or characters. Run once after the city is built and
// before the first frame, so no texture has to be uploaded twice.
import * as T from "three";
import { resolveQuality } from "./post/pass.ts";

export const GROUND_ANISOTROPY = Object.freeze({ high: 16, low: 8 });

// Texture slots that matter for the look of a ground material.
const SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "bumpMap",
  "emissiveMap",
  "alphaMap",
];

/** Pure: anisotropy to use for ground textures on this device. */
export function groundAnisotropy(maxAnisotropy: number, quality = "high") {
  const want =
    GROUND_ANISOTROPY[quality as "high" | "low"] ?? GROUND_ANISOTROPY.high;
  return Math.max(1, Math.min(want, maxAnisotropy || 1));
}

/**
 * Pure: is a mesh a ground surface? `up` is the world-space mean vertex
 * normal's y (1 = every vertex faces straight up, less when mixed with walls)
 * and `span` its largest horizontal extent in metres.
 */
export function isGroundSurface(up: number, span: number) {
  return up > 0.8 && span > 3;
}

const meanNormals = new WeakMap();
/** Mean object-space vertex normal (length < 1 when normals disagree). */
function meanNormal(geometry: T.BufferGeometry) {
  let mean = meanNormals.get(geometry);
  if (mean) return mean;
  mean = new T.Vector3();
  const n = geometry.attributes.normal;
  if (n) {
    // Sample large buffers sparsely: the mean only needs to be approximate.
    const step = Math.max(1, Math.floor(n.count / 4096));
    let k = 0;
    for (let i = 0; i < n.count; i += step, k++) {
      mean.x += n.getX(i);
      mean.y += n.getY(i);
      mean.z += n.getZ(i);
    }
    if (k) mean.multiplyScalar(1 / k);
  }
  meanNormals.set(geometry, mean);
  return mean;
}

const box = new T.Box3(),
  dir = new T.Vector3(),
  normalMatrix = new T.Matrix3();

/**
 * Raise anisotropy on ground textures under `root`.
 * @returns what was changed
 */
export function upgradeGroundFiltering(
  renderer: T.WebGLRenderer,
  root: T.Scene,
  options: { quality?: string } = {},
): { level: number; textures: number } {
  const quality = resolveQuality(options.quality);
  const level = groundAnisotropy(
    renderer.capabilities.getMaxAnisotropy(),
    quality,
  );
  const seen = new Set();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const textures = [];
    for (const m of mats)
      for (const s of SLOTS) if (m?.[s]?.isTexture) textures.push(m[s]);
    if (!textures.some((t) => t.anisotropy < level)) return;

    const mean = meanNormal(o.geometry);
    const len = mean.length();
    if (len < 0.5) return;
    normalMatrix.getNormalMatrix(o.matrixWorld);
    dir.copy(mean).applyMatrix3(normalMatrix).normalize();
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    let span = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    if (o.isInstancedMesh) span = Math.max(span, 3.1); // tiles, slabs
    if (!isGroundSurface(dir.y * len, span)) return;

    for (const t of textures) {
      if (t.anisotropy >= level || seen.has(t)) continue;
      seen.add(t);
      t.anisotropy = level;
      // Sampler state is set on upload: bump the version so a texture that
      // is already on the GPU is uploaded again (a no-op before frame one).
      if (t.image) t.needsUpdate = true;
    }
  });
  return { level, textures: seen.size };
}
