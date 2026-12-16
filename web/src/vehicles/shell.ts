// Quick geometry work on a vehicle's body, for the frame of a crash. A taxi
// has some 180,000 vertices: everything here runs over plain arrays and
// leaves alone what the blow doesn't reach.
//
//   ownShape(geometry)            a copy to bend: its own positions, normals
//                                 and index, the rest shared
//   freeShape(geometry)           dispose of such a copy
//   measure(geometry)             its bounds, once it has been bent
//   boundsIn(geometry, m)         its box under m (a shared scratch box)
//   placed(geometry, m)           every position under m, as x, y, z, ...
//   smoothOver(geometry, moved)   new normals for the vertices that moved

import { Box3, BufferAttribute, BufferGeometry, Sphere } from "three";
import type { InterleavedBufferAttribute, Matrix4 } from "three";

type Attribute = BufferAttribute | InterleavedBufferAttribute;

const BENT = ["position", "normal"];

export function ownShape(geometry: BufferGeometry): BufferGeometry {
  const copy = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    copy.setAttribute(name, BENT.includes(name) ? twin(attribute) : attribute);
  if (geometry.index) copy.setIndex(geometry.index.clone());
  for (const { start, count, materialIndex } of geometry.groups)
    copy.addGroup(start, count, materialIndex);
  copy.setDrawRange(geometry.drawRange.start, geometry.drawRange.count);
  copy.boundingBox = geometry.boundingBox?.clone() ?? null;
  copy.boundingSphere = geometry.boundingSphere?.clone() ?? null;
  return copy;
}
function twin(from: Attribute) {
  if (!("isInterleavedBufferAttribute" in from)) return from.clone();
  const size = from.itemSize,
    to = new Float32Array(size * from.count);
  for (let i = 0; i < to.length; i++)
    to[i] = from.getComponent(Math.floor(i / size), i % size);
  return new BufferAttribute(to, size);
}
export function freeShape(geometry: BufferGeometry) {
  // Disposing frees the buffers of every attribute still on it, and the rest
  // of the fleet is drawn with the shared ones.
  for (const name of Object.keys(geometry.attributes))
    if (!BENT.includes(name)) geometry.deleteAttribute(name);
  geometry.dispose();
}

const _box = new Box3();
export function boundsIn(geometry: BufferGeometry, m: Matrix4) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return _box.copy(geometry.boundingBox!).applyMatrix4(m);
}

/** The attribute's own numbers when they can be read straight through. */
const plain = (a: Attribute) =>
  !("isInterleavedBufferAttribute" in a) &&
  !a.normalized &&
  a.array instanceof Float32Array
    ? a.array
    : null;

export function measure(geometry: BufferGeometry) {
  const p = plain(geometry.attributes.position);
  if (!p) {
    geometry.computeBoundingBox();
    return geometry.computeBoundingSphere();
  }
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let k = 0; k < p.length; k += 3) {
    const x = p[k],
      y = p[k + 1],
      z = p[k + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const box = (geometry.boundingBox ??= new Box3());
  box.min.set(x0, y0, z0);
  box.max.set(x1, y1, z1);
  geometry.boundingSphere = box.getBoundingSphere(new Sphere());
}

export function placed(
  { attributes: { position } }: BufferGeometry,
  { elements: e }: Matrix4,
) {
  const n = position.count,
    from = plain(position),
    out = new Float32Array(3 * n);
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    const x = from ? from[k] : position.getX(i),
      y = from ? from[k + 1] : position.getY(i),
      z = from ? from[k + 2] : position.getZ(i);
    out[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}

/** `moved` has a 1 for every vertex that did. */
export function smoothOver(geometry: BufferGeometry, moved: Uint8Array) {
  const { position, normal } = geometry.attributes;
  if (!normal) return geometry.computeVertexNormals();
  const index = geometry.index?.array,
    p = plain(position),
    corners = index ? index.length : position.count,
    sums = new Float32Array(3 * position.count);
  const read = (i: number, axis: number) =>
    p ? p[3 * i + axis] : position.getComponent(i, axis);
  for (let t = 0; t + 2 < corners; t += 3) {
    const a = index ? index[t] : t,
      b = index ? index[t + 1] : t + 1,
      c = index ? index[t + 2] : t + 2;
    if (!moved[a] && !moved[b] && !moved[c]) continue;
    const bx = read(b, 0),
      by = read(b, 1),
      bz = read(b, 2);
    const ux = read(c, 0) - bx,
      uy = read(c, 1) - by,
      uz = read(c, 2) - bz,
      vx = read(a, 0) - bx,
      vy = read(a, 1) - by,
      vz = read(a, 2) - bz;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const i = 3 * (k === 0 ? a : k === 1 ? b : c);
      sums[i] += nx;
      sums[i + 1] += ny;
      sums[i + 2] += nz;
    }
  }
  for (let i = 0; i < moved.length; i++) {
    if (!moved[i]) continue;
    const x = sums[3 * i],
      y = sums[3 * i + 1],
      z = sums[3 * i + 2],
      l = Math.sqrt(x * x + y * y + z * z);
    if (l) normal.setXYZ(i, x / l, y / l, z / l);
  }
  normal.needsUpdate = true;
}
