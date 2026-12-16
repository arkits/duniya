// Window openings in bodies that were modelled as closed shells.
//
//   cutOpening(geometry, outline, project)
//
// `outline` is a convex polygon in a projection of the body, such as [z, y]
// for a side window. `project` maps a point of the shell into it, or returns
// null for points at another depth, whose triangles are left alone. Triangles
// across the edge are split, so the opening has a clean rim.
import { BufferAttribute, BufferGeometry } from "three";
import type { InterleavedBufferAttribute } from "three";

type Flat = readonly [number, number];
type Corner = { at: Flat; weights: Vec3 };
export type Project = (x: number, y: number, z: number) => Flat | null;

const SLIVER = 1e-9; // m², less than this is not worth a cut

const mix = (a: Corner, b: Corner, t: number): Corner => ({
  at: [a.at[0] + t * (b.at[0] - a.at[0]), a.at[1] + t * (b.at[1] - a.at[1])],
  weights: a.weights.map((w, i) => w + t * (b.weights[i] - w)) as Vec3,
});
function area(points: readonly Flat[]) {
  let sum = 0;
  for (const [i, [x, y]] of points.entries()) {
    const [u, v] = points[(i + 1) % points.length];
    sum += x * v - u * y;
  }
  return sum / 2;
}

/** The parts of a convex polygon on either side of the line from a to b. */
function split(polygon: Corner[], [ax, ay]: Flat, [bx, by]: Flat) {
  const left: Corner[] = [],
    right: Corner[] = [];
  const side = ({ at: [x, y] }: Corner) =>
    (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  for (const [i, p] of polygon.entries()) {
    const q = polygon[(i + 1) % polygon.length],
      s = side(p),
      t = side(q);
    if (s >= 0) left.push(p);
    if (s <= 0) right.push(p);
    if (s * t < 0) {
      const cut = mix(p, q, s / (s - t));
      left.push(cut);
      right.push(cut);
    }
  }
  return { left, right };
}

function extended(
  from: BufferAttribute | InterleavedBufferAttribute,
  corners: { triangle: Vec3; weights: Vec3 }[],
) {
  const size = from.itemSize,
    Numbers = from.array.constructor as Float32ArrayConstructor;
  const to = new BufferAttribute(
    new Numbers(size * (from.count + corners.length)),
    size,
    from.normalized,
  );
  for (let i = 0; i < from.count; i++)
    for (let k = 0; k < size; k++)
      to.setComponent(i, k, from.getComponent(i, k));
  for (const [i, { triangle, weights }] of corners.entries())
    for (let k = 0; k < size; k++)
      to.setComponent(
        from.count + i,
        k,
        triangle.reduce(
          (v, j, n) => v + weights[n] * from.getComponent(j, k),
          0,
        ),
      );
  return to;
}

export function cutOpening(
  geometry: BufferGeometry,
  outline: readonly Flat[],
  project: Project,
) {
  const rim = area(outline) < 0 ? outline.toReversed() : outline;
  const xs = rim.map((p) => p[0]),
    ys = rim.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const { position } = geometry.attributes,
    { index } = geometry;
  const count = index?.count ?? position.count;
  const kept: number[] = [],
    corners: { triangle: Vec3; weights: Vec3 }[] = [];
  const flat = Array.from({ length: position.count }, (_, i) =>
    project(position.getX(i), position.getY(i), position.getZ(i)),
  );
  for (let t = 0; t < count; t += 3) {
    const triangle = [0, 1, 2].map((k) => index?.getX(t + k) ?? t + k) as Vec3;
    const [a, b, c] = triangle.map((i) => flat[i]);
    if (
      !a ||
      !b ||
      !c ||
      Math.max(a[0], b[0], c[0]) <= x0 ||
      Math.min(a[0], b[0], c[0]) >= x1 ||
      Math.max(a[1], b[1], c[1]) <= y0 ||
      Math.min(a[1], b[1], c[1]) >= y1
    ) {
      kept.push(...triangle);
      continue;
    }
    let inside: Corner[] = [
      { at: a, weights: [1, 0, 0] },
      { at: b, weights: [0, 1, 0] },
      { at: c, weights: [0, 0, 1] },
    ];
    const outside: Corner[][] = [];
    for (const [i, p] of rim.entries()) {
      const { left, right } = split(inside, p, rim[(i + 1) % rim.length]);
      if (right.length > 2) outside.push(right);
      inside = left;
      if (inside.length < 3) break;
    }
    if (inside.length < 3 || Math.abs(area(inside.map((p) => p.at))) < SLIVER) {
      kept.push(...triangle);
      continue;
    }
    for (const piece of outside) {
      if (Math.abs(area(piece.map((p) => p.at))) < SLIVER) continue;
      const first = position.count + corners.length;
      for (const { weights } of piece) corners.push({ triangle, weights });
      for (let k = 2; k < piece.length; k++)
        kept.push(first, first + k - 1, first + k);
    }
  }
  const out = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    out.setAttribute(name, extended(attribute, corners));
  out.setIndex(kept);
  return out;
}
