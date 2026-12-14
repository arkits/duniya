import {
  BufferGeometry,
  Float32BufferAttribute,
  Uint16BufferAttribute,
  CatmullRomCurve3,
  Vector3,
  MathUtils,
} from "three";

// Kabir's lash strips and the old cutout hairstyle share a primitive. Keep
// the lashes for the eyelid morph and rebuild the scalp in head bind space.
// Coordinates below are millimetres, Y up, +Z towards the face.
const cache = new WeakMap();
export function sweptHair(source) {
  if (cache.has(source)) return cache.get(source);
  const { position, uv, skinIndex } = source.attributes;
  const points = [],
    tex = [],
    indices = [],
    lashes = new Map();
  const add = (p, u, v) => {
    points.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
    tex.push(u, v);
    return tex.length / 2 - 1;
  };
  for (const i of source.index.array) {
    if (uv.getY(i) < 0.94) continue;
    if (!lashes.has(i))
      lashes.set(
        i,
        add(
          new Vector3().fromBufferAttribute(position, i).multiplyScalar(1000),
          uv.getX(i),
          uv.getY(i),
        ),
      );
    indices.push(lashes.get(i));
  }

  const { sin, cos, PI, abs } = Math;
  const ramp = MathUtils.smoothstep;
  // The continuous underlayer follows the temples, ears and nape. The
  // locks overlap it, so mip selection can never open gaps to the skull.
  function scalp(a, t) {
    const side = abs(a);
    const edge =
      1704 +
      3 * sin(5 * a) -
      22 * ramp(side, 0.4, 0.93) -
      39 * ramp(side, 0.89, 1.32) -
      20 * Math.exp(-(((side - 1.22) / 0.1) ** 2)) -
      75 * ramp(side, 1.68, 2.42);
    const b = Math.acos((edge - 1652) / 104) * t;
    const r = sin(b) * (1 - 0.038 * ramp(t, 0.92, 1));
    return new Vector3(
      84 * r * sin(a),
      1652 + 104 * cos(b),
      7 + (110 + 6 * ramp(cos(a), 0.5, 1)) * r * cos(a),
    );
  }
  function grid(rows, cols, point) {
    const start = points.length / 3;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        point(i / cols, j / rows);
        const k = start + j * (cols + 1) + i;
        if (i && j)
          indices.push(k - cols - 2, k - 1, k, k - cols - 2, k, k - cols - 1);
      }
  }
  grid(20, 96, (u, t) => add(scalp((2 * u - 1) * PI, t), u * 15, -1 - t));

  let seed = 43;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  function lock(path, width, thickness) {
    const curve = new CatmullRomCurve3(path);
    const shift = rand() * 8;
    let across;
    grid(width < 1 ? 12 : 17, width < 1 ? 4 : 7, (u, t) => {
      const p = curve.getPoint(t),
        tangent = curve.getTangent(t);
      const out = new Vector3(p.x, p.y - 1650, p.z - 6).normalize();
      const w = new Vector3().crossVectors(tangent, out).normalize();
      if (across && w.dot(across) < 0) w.negate();
      across = w;
      const normal = new Vector3().crossVectors(w, tangent);
      const r =
        (0.32 + 0.68 * ramp(t, 0, 0.26)) * (1 - 0.994 * ramp(t, 0.46, 1));
      p.addScaledVector(w, cos(2 * PI * u) * width * r).addScaledVector(
        normal,
        sin(2 * PI * u) * thickness * r,
      );
      add(p, shift + u, -3 - t);
    });
  }
  for (const side of [-1, 1]) {
    // Combed-back waves with shorter, finer tips above the ears.
    for (let i = 0; i < 55; i++) {
      const a = 0.78 + rand() * 2.42,
        end = 0.62 + 0.38 * rand();
      const path = [];
      for (let j = 0; j < 5; j++) {
        const t = j / 4;
        const p = scalp(
          side * (a - 0.32 + 0.43 * t + 0.05 * sin(6 * t)),
          end * (0.36 + 0.64 * t),
        );
        const lift = (3 + rand() * 5) * sin(PI * t) - 1.8 * t;
        p.addScaledVector(new Vector3(p.x, p.y - 1652, p.z).normalize(), lift);
        path.push(p);
      }
      lock(path, 6 + rand() * 8, 2 + rand() * 3);
    }
    // A short return on the right of the part, a longer wave on the left.
    for (let i = 0; i < 54; i++) {
      const f = (i % 27) / 26,
        s = side,
        long = s < 0;
      const fine = i >= 27,
        lift = (long ? 7 : -6) + rand() * 10 + (fine ? 4 : 0),
        offset = rand() * 16 - 8;
      const z = 92 - 62 * f,
        x = long ? 17 - 41 * f : 24 + 15 * f;
      const path = [
        [x, 1696 + 14 * f, z - 11],
        [x + s * 6, 1718 + lift, z + 3],
        [s * (long ? 17 : 51) + offset, 1741 + lift + 12 * f, z - 4],
        [s * (long ? 53 : 65) + offset, 1728 + lift * 0.5 + 14 * f, z - 19],
        [s * (68 + f * 10), 1700 + 25 * f + offset, z - 38],
        [s * (73 + rand() * 8), 1674 + 25 * f + offset, z - 63],
      ];
      lock(
        path.map((v) => new Vector3(...v)),
        fine ? 0.85 : 6 + rand() * 6,
        fine ? 0.5 : 4 + rand() * 3,
      );
    }
  }
  // Layer fine, low roots over the front rim, sweeping across the brow.
  for (let i = 0; i < 56; i++) {
    const x = -52 + 99 * (i / 55),
      s = (x < 23 ? -1 : 1) * (1 - (0.87 * Math.abs(x)) / 55);
    const z = 99 - 0.0055 * x * x,
      h = 1697 + rand() * 5 + 3 * sin(0.086 * x);
    lock(
      [
        [x, h, z - 8],
        [x + 4 * s, h + 9, z + 1],
        [x + 16 * s, h + 25, z + 1],
        [x + 32 * s, h + 37, z - 10],
        [x + 39 * s, h + 40, z - 36],
      ].map((v) => new Vector3(...v)),
      3 + rand() * 2,
      3.6,
    );
  }
  // Short overlapping curls at the temples continue the wave behind the ears.
  for (const s of [-1, 1])
    for (let i = 0; i < 30; i++) {
      const x = 41 + rand() * 14,
        h = 1690 + rand() * 28,
        z = 84 - rand() * 21;
      lock(
        [
          [s * x, h, z - 7],
          [s * (x + 8), h + 11, z],
          [s * 73, h + 3, z - 18],
          [s * 81, h - 14, z - 38],
          [s * (77 + rand() * 7), h - 35, z - 62],
        ].map((v) => new Vector3(...v)),
        3 + rand() * 4,
        1 + rand() * 2,
      );
    }
  // Fine arcs catch the rim light across the part and break up its silhouette.
  for (let i = 0; i < 44; i++) {
    const f = rand(),
      d = rand() * 9,
      z = 102 - 38 * f;
    lock(
      [
        [14, 1705, z - 8],
        [8 - d, 1729 + d, z + 4],
        [-19 - d, 1746 + d + 11 * f, z + 1],
        [-50 - d, 1735 + d, z - 18],
        [-65 - d, 1712 + d, z - 29],
        [-74 - d, 1693 + d, z - 59],
      ].map((v) => new Vector3(...v)),
      0.32 + rand() * 0.65,
      0.31,
    );
  }
  for (let i = 0; i < 9; i++) {
    const d = rand() * 6;
    lock(
      [
        [13, 1717, 94],
        [-12, 1732 + d, 106],
        [-41, 1720 + d, 97],
        [-51 - d, 1699, 88],
        [-49 - d, 1680 + d, 90],
      ].map((v) => new Vector3(...v)),
      1 + rand() * 2,
      0.8,
    );
  }
  const g = new BufferGeometry(),
    joints = [],
    weights = [];
  for (let i = 0; i < points.length / 3; i++) {
    joints.push(skinIndex.getX(0), 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  g.setAttribute("position", new Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new Float32BufferAttribute(tex, 2));
  g.setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4));
  g.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  g.setIndex(indices);
  g.computeVertexNormals();
  cache.set(source, g);
  cache.set(g, g);
  return g;
}
