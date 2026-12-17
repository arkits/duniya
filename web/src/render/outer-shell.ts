// The outside of a model, for a copy that is only seen from far away.
//
// The simplifier (simplify.ts) keeps every seam and every seat, so a car stays
// at tens of thousands of triangles however much the surface may move. From
// afar neither can be seen: vertices that share a small cell become one, and
// then only the triangles that show from somewhere outside are kept.

/**
 * Pure: one vertex per cell of `size` metres, for each part of the model.
 * @param part which one a vertex belongs to, so that skin does not show
 *   through a shirt
 * @returns triangles over the original vertices, without those that collapsed
 */
export function cluster(
  indices: Uint32Array,
  points: Float32Array,
  size: number,
  part: ArrayLike<number> = [],
): Uint32Array {
  const cells: Map<number, number>[] = [],
    to = new Uint32Array(points.length / 3),
    cell = (x: number) => Math.round(x / size) + 0x10000;
  for (let i = 0; i < to.length; i++) {
    const key =
      (cell(points[i * 3]) * 0x20000 + cell(points[i * 3 + 1])) * 0x4000 +
      ((cell(points[i * 3 + 2]) - 0x10000 + 0x2000) & 0x3fff);
    const own = (cells[part[i] ?? 0] ??= new Map<number, number>());
    let first = own.get(key);
    if (first === undefined) own.set(key, (first = i));
    to[i] = first;
  }
  const out: number[] = [],
    seen = new Set<string>();
  for (let i = 0; i < indices.length; i += 3) {
    const a = to[indices[i]],
      b = to[indices[i + 1]],
      c = to[indices[i + 2]];
    if (a === b || b === c || c === a) continue;
    // Sheets pressed together, and the two sides of one.
    const key = [a, b, c].sort((p, q) => p - q).join();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a, b, c);
  }
  return Uint32Array.from(out);
}

/** Pure: what is left of a model that is only seen from afar. */
export const outerShell = (
  indices: Uint32Array,
  points: Float32Array,
  size: number,
  part?: ArrayLike<number>,
) => visible(cluster(indices, points, size, part), points);

const SIDE = 192; // pixels of each view
const VIEWS: [number, number][] = []; // heading and elevation, rad
for (const up of [0.06, 0.45, 1.1])
  for (let k = 0; k < 8; k++) VIEWS.push([((k + up) * Math.PI) / 4, up]);

/**
 * Pure: the triangles that show in at least one view from around and above.
 */
export function visible(
  indices: Uint32Array,
  points: Float32Array,
): Uint32Array {
  const count = indices.length / 3,
    seen = new Uint8Array(count),
    depth = new Float32Array(SIDE * SIDE),
    who = new Int32Array(SIDE * SIDE),
    xs = new Float32Array(points.length / 3),
    ys = new Float32Array(xs.length),
    zs = new Float32Array(xs.length);
  for (const [heading, up] of VIEWS) {
    const ch = Math.cos(heading),
      sh = Math.sin(heading),
      cu = Math.cos(up),
      su = Math.sin(up);
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const i of indices) {
      const x = points[i * 3],
        y = points[i * 3 + 1],
        z = points[i * 3 + 2],
        away = sh * x + ch * z;
      xs[i] = ch * x - sh * z;
      ys[i] = cu * y - su * away;
      zs[i] = su * y + cu * away; // towards the eye
      x0 = Math.min(x0, xs[i]);
      x1 = Math.max(x1, xs[i]);
      y0 = Math.min(y0, ys[i]);
      y1 = Math.max(y1, ys[i]);
    }
    const scale = (SIDE - 1) / Math.max(x1 - x0, y1 - y0, 1e-6);
    depth.fill(-Infinity);
    who.fill(-1);
    for (let t = 0; t < count; t++) {
      const a = indices[t * 3],
        b = indices[t * 3 + 1],
        c = indices[t * 3 + 2],
        ax = (xs[a] - x0) * scale,
        ay = (ys[a] - y0) * scale,
        bx = (xs[b] - x0) * scale,
        by = (ys[b] - y0) * scale,
        cx = (xs[c] - x0) * scale,
        cy = (ys[c] - y0) * scale,
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-6) continue;
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        right = Math.min(SIDE - 1, Math.floor(Math.max(ax, bx, cx))),
        low = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        high = Math.min(SIDE - 1, Math.floor(Math.max(ay, by, cy)));
      for (let y = low; y <= high; y++)
        for (let x = left; x <= right; x++) {
          const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area,
            v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = u * zs[a] + v * zs[b] + (1 - u - v) * zs[c],
            at = y * SIDE + x;
          if (z <= depth[at]) continue;
          depth[at] = z;
          who[at] = t;
        }
    }
    for (const t of who) if (t >= 0) seen[t] = 1;
  }
  const out = new Uint32Array(seen.reduce((n, s) => n + s * 3, 0));
  let n = 0;
  for (let t = 0; t < count; t++)
    if (seen[t]) {
      out.set(indices.subarray(t * 3, t * 3 + 3), n);
      n += 3;
    }
  return out;
}
