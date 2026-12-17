// Mesh simplification on plain arrays, shared by the worker and the tests.
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import { outerShell } from "./outer-shell.ts";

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

/** What to aim for. */
export interface Aim {
  /** Share of the triangles. */
  ratio: number;
  /** Largest shift of the surface. */
  error: number;
  /** Join seams first; only for uses that ignore normals and UVs. */
  welded?: boolean;
  /** Keep just the outside, with one vertex per cell of this many metres. */
  shell?: number;
  /** The part of the model each vertex belongs to, for `shell`. */
  part?: Uint8Array;
}

/**
 * Simplified triangle list over the same vertices, or null when there is
 * little to gain.
 * @param points x, y, z per vertex
 */
export async function simplify(
  indices: Uint32Array,
  points: Float32Array,
  { ratio, error, welded, shell, part }: Aim,
) {
  if (!MeshoptSimplifier.supported) return null;
  await MeshoptSimplifier.ready;
  const mesh: {
    indices: Uint32Array;
    points: Float32Array;
    from?: ArrayLike<number>;
  } = welded
    ? weld(indices, points)
    : {
        indices: shell ? outerShell(indices, points, shell, part) : indices,
        points,
      };
  const [out] = MeshoptSimplifier.simplify(
    mesh.indices,
    mesh.points,
    3,
    Math.ceil((indices.length * ratio) / 3) * 3,
    error,
    shell ? ["ErrorAbsolute", "Prune"] : ["ErrorAbsolute"],
  );
  if (mesh.from) out.forEach((v, i) => (out[i] = mesh.from![v]));
  return out.length && out.length < indices.length * 0.8 ? out : null;
}
