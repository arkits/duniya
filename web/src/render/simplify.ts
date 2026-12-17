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
  part?: ArrayLike<number>;
  /** Collapse across hard edges too; only for shapes a few pixels across. */
  loose?: boolean;
}

/**
 * Simplified triangle list over the same vertices, or null when there is
 * little to gain.
 * @param points x, y, z per vertex
 */
export async function simplify(
  indices: Uint32Array,
  points: Float32Array,
  { ratio, error, welded, shell, part, loose }: Aim,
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
    shell
      ? ["ErrorAbsolute", "Prune"]
      : loose
        ? ["ErrorAbsolute", "Permissive"]
        : ["ErrorAbsolute"],
  );
  if (mesh.from) out.forEach((v, i) => (out[i] = mesh.from![v]));
  return out.length && out.length < indices.length * 0.8 ? out : null;
}

const SHARE = 0.2; // of the triangles, which is enough to save at a time
// Change of a normal and of a vertex colour that counts as all of the error.
const TURN = 0.5,
  TINGE = 0.25;

/** A triangle list, and how far it is from the surface it stands for. */
export interface Simpler {
  list: Uint32Array<ArrayBuffer>;
  error: number;
}

/**
 * Ever simpler triangle lists over the same vertices, at most one for each of
 * `errors`: none that would hardly be shorter than the list before it. Creases
 * do not hold them up, unlike simplify(), so the light on an edge may be off a
 * little: for scenery whose error is under a pixel or so.
 * @param looks normal, colour and texture coordinates per vertex, which stay
 * about where they are
 */
export async function ladder(
  indices: Uint32Array,
  points: Float32Array,
  errors: number[],
  looks: Float32Array,
): Promise<Simpler[]> {
  if (!MeshoptSimplifier.supported) return [];
  await MeshoptSimplifier.ready;
  const found: Simpler[] = [];
  let from = indices;
  const size = extent(points),
    pull = texelSize(indices, points, looks) / size;
  for (const error of errors) {
    const target = Math.ceil((from.length * SHARE) / 3) * 3,
      // Attributes are weighed against positions scaled to a size of 1.
      turn = error / (TURN * size),
      tinge = error / (TINGE * size);
    const [list, shift] = MeshoptSimplifier.simplifyWithAttributes(
      from,
      points,
      3,
      looks,
      8,
      [turn, turn, turn, tinge, tinge, tinge, pull, pull],
      null,
      target,
      error,
      ["ErrorAbsolute", "Permissive"],
    );
    if (!list.length || list.length > from.length * 0.75) continue;
    // Each is made from the one before, so their errors add up.
    const before = found.at(-1)?.error ?? 0;
    found.push({ list, error: before + shift });
    from = list;
  }
  return found;
}

/** How far a texture moves over the surface per unit of its coordinates. */
function texelSize(
  indices: Uint32Array,
  points: Float32Array,
  looks: Float32Array,
) {
  let surface = 0,
    texture = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const side = (v: number, k: number) =>
        points[v * 3 + k] - points[a * 3 + k],
      uv = (v: number, k: number) => looks[v * 8 + k] - looks[a * 8 + k];
    surface += Math.hypot(
      side(b, 1) * side(c, 2) - side(b, 2) * side(c, 1),
      side(b, 2) * side(c, 0) - side(b, 0) * side(c, 2),
      side(b, 0) * side(c, 1) - side(b, 1) * side(c, 0),
    );
    texture += Math.abs(uv(b, 6) * uv(c, 7) - uv(b, 7) * uv(c, 6));
  }
  return texture > 0 ? Math.sqrt(surface / texture) : 0;
}

/** Length of the longest side of their bounding box. */
function extent(points: Float32Array) {
  let size = 0;
  for (let k = 0; k < 3; k++) {
    let least = Infinity,
      most = -Infinity;
    for (let i = k; i < points.length; i += 3) {
      least = Math.min(least, points[i]);
      most = Math.max(most, points[i]);
    }
    size = Math.max(size, most - least);
  }
  return size || 1;
}
