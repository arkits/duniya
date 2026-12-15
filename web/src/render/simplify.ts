// Mesh simplification on plain arrays, shared by the worker and the tests.
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";

/**
 * Pure: join vertices within `grid` of each other.
 * @returns the compact mesh, and the original vertex behind each of its vertices
 */
export function weld(
  indices: Uint32Array,
  points: Float32Array,
  grid = 0.001,
): { indices: Uint32Array; points: Float32Array; from: number[] } {
  const seen = new Map<string, number>(),
    from = [],
    to = new Uint32Array(points.length / 3);
  for (let i = 0; i < to.length; i++) {
    const key =
      Math.round(points[i * 3] / grid) +
      "," +
      Math.round(points[i * 3 + 1] / grid) +
      "," +
      Math.round(points[i * 3 + 2] / grid);
    if (!seen.has(key)) {
      seen.set(key, from.length);
      from.push(i);
    }
    to[i] = seen.get(key)!;
  }
  const packed = new Float32Array(from.length * 3);
  from.forEach((v, i) => packed.set(points.subarray(v * 3, v * 3 + 3), i * 3));
  return { indices: indices.map((i) => to[i]), points: packed, from };
}

/**
 * Simplified triangle list over the same vertices, or null when there is
 * little to gain.
 * @param points x, y, z per vertex
 * @param options share of the triangles to aim for, the largest shift of the
 *   surface, and whether to join seams first (only for uses that ignore
 *   normals and UVs)
 */
export async function simplify(
  indices: Uint32Array,
  points: Float32Array,
  { ratio, error, welded }: { ratio: number; error: number; welded?: boolean },
) {
  if (!MeshoptSimplifier.supported) return null;
  await MeshoptSimplifier.ready;
  const mesh: {
    indices: Uint32Array;
    points: Float32Array;
    from?: ArrayLike<number>;
  } = welded ? weld(indices, points) : { indices, points };
  const [out] = MeshoptSimplifier.simplify(
    mesh.indices,
    mesh.points,
    3,
    Math.ceil((indices.length * ratio) / 3) * 3,
    error,
    ["ErrorAbsolute"],
  );
  if (mesh.from) out.forEach((v, i) => (out[i] = mesh.from![v]));
  return out.length && out.length < indices.length * 0.8 ? out : null;
}
