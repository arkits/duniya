// Finds surfaces that fight for the same depth: two triangles in one plane,
// overlapping, both facing somebody who could be there, that do not look the
// same. The renderer picks between them pixel by pixel, which shows as jagged
// patches that crawl with the camera.
//
//   const { fights } = coplanar(objects, { label })
//
// Plain JavaScript over three.js objects, so it also runs in a page.
const CELL = 2, // m
  TOGETHER = 0.0015, // m between planes that depth cannot tell apart
  ALIKE = 2e-3, // the most that normals differ by
  CLEAR = 6, // m that a way out of a face must run
  FAR = 60,
  SPECK = 4e-4; // m², overlaps too small to notice

const cross = (a, b) => {
  const c = [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    l = Math.hypot(...c);
  return c.map((n) => n / l);
};

const cellKey = (i, j, k) => ((i + 4096) * 8192 + j + 4096) * 8192 + k + 4096;

/** Signed area, doubled, of a triangle seen along axis `w`. */
const flat = (p, q, r, u, v) =>
  (p[u] - r[u]) * (q[v] - r[v]) - (q[u] - r[u]) * (p[v] - r[v]);

/** The part of triangle `a` inside triangle `b`, on the plane of axes u, v. */
function overlap(a, b, u, v) {
  let ring = a;
  const turn = Math.sign(flat(...b, u, v));
  for (let i = 0; i < 3 && ring.length; i++) {
    const p = b[i],
      q = b[(i + 1) % 3],
      next = [];
    const side = (c) => turn * flat(p, q, c, u, v);
    for (let k = 0; k < ring.length; k++) {
      const c = ring[k],
        d = ring[(k + 1) % ring.length],
        s = side(c),
        t = side(d);
      if (s >= 0) next.push(c);
      if (s >= 0 !== t >= 0)
        next.push(c.map((n, j) => n + ((d[j] - n) * s) / (s - t)));
    }
    ring = next;
  }
  return ring;
}

function ringArea(ring, u, v) {
  let sum = 0;
  for (let k = 1; k + 1 < ring.length; k++)
    sum += flat(ring[0], ring[k], ring[k + 1], u, v);
  return Math.abs(sum) / 2;
}

/** A typed array that grows, `size` numbers at a time. */
function growing(Kind, size) {
  const g = {
    list: new Kind(size * 4096),
    set(i, ...values) {
      if ((i + 1) * size > g.list.length) {
        const more = new Kind(g.list.length * 2);
        more.set(g.list);
        g.list = more;
      }
      g.list.set(values, i * size);
    },
  };
  return g;
}

export function coplanar(
  objects,
  {
    origin = [0, 0, 0],
    bounds = null,
    label = (mesh) => mesh.name,
    ground = () => -1.55,
    skip = () => false,
  } = {},
) {
  const cells = new Map(),
    parts = [], // [mesh, material]
    // Millions of triangles, so numbers only: corners 9 and normal 3, then
    // part, copy and the three vertices.
    place = growing(Float64Array, 12),
    refer = growing(Uint32Array, 5);
  let count = 0;
  const corner = (i, k) => {
    const at = i * 12 + k * 3;
    return [place.list[at], place.list[at + 1], place.list[at + 2]];
  };
  /** A triangle as an object, for the few that are looked at closely. */
  function triangle(i) {
    const [part, copy, ...at] = refer.list.subarray(i * 5, i * 5 + 5),
      [mesh, mat] = parts[part];
    return {
      p: [corner(i, 0), corner(i, 1), corner(i, 2)],
      n: corner(i, 3),
      mesh,
      mat,
      copy,
      at,
    };
  }

  function collect(mesh) {
    const { geometry, material } = mesh,
      { position } = geometry.attributes,
      index = geometry.index,
      copies = mesh.isInstancedMesh ? mesh.count : 1,
      total = index ? index.count : position.count;
    const e = mesh.matrixWorld.elements;
    const from = geometry.drawRange.start,
      to = Math.min(total, from + geometry.drawRange.count);
    const groups = Array.isArray(material)
      ? geometry.groups.map((g) => [
          g.start,
          g.start + g.count,
          material[g.materialIndex],
        ])
      : [[from, to, material]];
    const raw = [],
      first = parts.length;
    for (let c = 0; c < copies; c++) {
      let m = e;
      if (mesh.isInstancedMesh) {
        const l = mesh.instanceMatrix.array.subarray(c * 16, c * 16 + 16);
        m = new Float64Array(16);
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++)
            for (let k = 0; k < 4; k++)
              m[j * 4 + i] += e[k * 4 + i] * l[j * 4 + k];
      }
      const flip =
        m[0] * (m[5] * m[10] - m[6] * m[9]) -
          m[4] * (m[1] * m[10] - m[2] * m[9]) +
          m[8] * (m[1] * m[6] - m[2] * m[5]) <
        0;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          y = position.getY(i),
          z = position.getZ(i);
        raw[i] = [
          m[0] * x + m[4] * y + m[8] * z + m[12] - origin[0],
          m[1] * x + m[5] * y + m[9] * z + m[13] - origin[1],
          m[2] * x + m[6] * y + m[10] * z + m[14] - origin[2],
        ];
      }
      for (const [start, end, mat] of groups) {
        if (
          !mat ||
          mat.visible === false ||
          mat.colorWrite === false ||
          skip(mesh, mat)
        )
          continue;
        let part = parts.findIndex((q, i) => i >= first && q[1] === mat);
        if (part < 0) part = parts.push([mesh, mat]) - 1;
        for (let i = start; i + 2 < end; i += 3) {
          const at = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
          if (flip) at.reverse();
          add(raw[at[0]], raw[at[1]], raw[at[2]], part, c, at);
        }
      }
    }
  }

  function add(a, b, c, part, copy, at) {
    if (bounds) {
      for (const k of [0, 2]) {
        const lo = Math.min(a[k], b[k], c[k]),
          hi = Math.max(a[k], b[k], c[k]);
        if (hi < bounds[k ? 2 : 0] || lo > bounds[k ? 3 : 1]) return;
      }
    }
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      l = Math.hypot(nx, ny, nz);
    if (!(l > 2 * SPECK)) return;
    const n = [nx / l, ny / l, nz / l],
      i = count++,
      lo = [0, 1, 2].map((k) => Math.min(a[k], b[k], c[k])),
      hi = [0, 1, 2].map((k) => Math.max(a[k], b[k], c[k]));
    place.set(i, ...a, ...b, ...c, ...n);
    refer.set(i, part, copy, ...at);
    if (bounds)
      for (const k of [0, 2]) {
        lo[k] = Math.max(lo[k], bounds[k ? 2 : 0]);
        hi[k] = Math.min(hi[k], bounds[k ? 3 : 1]);
      }
    const [from, to] = [lo, hi].map((e, s) =>
        e.map((n) => Math.floor((n + (s ? 0.01 : -0.01)) / CELL)),
      ),
      reach = (CELL / 2 + 0.01) * n.reduce((s, v) => s + Math.abs(v), 0);
    for (let x = from[0]; x <= to[0]; x++)
      for (let y = from[1]; y <= to[1]; y++)
        for (let z = from[2]; z <= to[2]; z++) {
          const off =
            n[0] * ((x + 0.5) * CELL - a[0]) +
            n[1] * ((y + 0.5) * CELL - a[1]) +
            n[2] * ((z + 0.5) * CELL - a[2]);
          if (Math.abs(off) > reach) continue;
          const key = cellKey(x, y, z),
            list = cells.get(key);
          if (list) list.push(i);
          else cells.set(key, [i]);
        }
  }

  /**
   * Whether a ray runs clear for some metres, and then meets the front of
   * something or nothing. Meeting a back means that it started in a solid.
   */
  function clear(o, d) {
    let last = NaN,
      best = FAR,
      back = false;
    for (let s = 0; s <= best + CELL; s += CELL / 4) {
      const key = cellKey(
        ...o.map((n, k) => Math.floor((n + d[k] * s) / CELL)),
      );
      if (key === last) continue;
      last = key;
      for (const i of cells.get(key) ?? []) {
        const { list } = place,
          e = i * 12,
          along =
            list[e + 9] * d[0] + list[e + 10] * d[1] + list[e + 11] * d[2];
        if (Math.abs(along) < 1e-6) continue;
        const t =
          (list[e + 9] * (list[e] - o[0]) +
            list[e + 10] * (list[e + 1] - o[1]) +
            list[e + 11] * (list[e + 2] - o[2])) /
          along;
        if (t < 0.002 || t > best) continue;
        const { p, n, mat } = triangle(i);
        if (mat.transparent || mat.alphaTest > 0) continue;
        const q = o.map((v, k) => v + d[k] * t),
          w = n.map(Math.abs),
          axis = w.indexOf(Math.max(...w)),
          u = (axis + 1) % 3,
          v = (axis + 2) % 3,
          s0 = flat(p[0], p[1], q, u, v),
          s1 = flat(p[1], p[2], q, u, v),
          s2 = flat(p[2], p[0], q, u, v);
        if (
          (s0 >= 0 && s1 >= 0 && s2 >= 0) ||
          (s0 <= 0 && s1 <= 0 && s2 <= 0)
        ) {
          if (t < CLEAR) return false;
          best = t;
          back = along > 0 && mat.side === 0;
        }
      }
    }
    return !back;
  }

  /**
   * Whether anybody could stand where they see a face: ways out of it must run
   * clear for some metres, not end at once in a solid, the ground or the sea.
   */
  function inView(q, n) {
    const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0],
      u = cross(n, up),
      w = cross(n, u);
    let ways = 0;
    for (const [tilt, turns] of [
      [0, 1],
      [0.6, 5],
      [1.1, 6],
      [1.4, 8],
    ])
      for (let k = 0; k < turns; k++) {
        const angle = (k / turns) * Math.PI * 2 + tilt,
          [c, s, o] = [Math.cos(angle), Math.sin(angle), Math.sin(tilt)],
          d = n.map((v, i) => v * Math.cos(tilt) + (u[i] * c + w[i] * s) * o),
          from = q.map((v, i) => v + n[i] * 0.004),
          end = from.map((v, i) => v + d[i] * CLEAR + origin[i]);
        if (end[1] > ground(end[0], end[2]) && clear(from, d)) ways++;
        if (ways > 1) return true;
      }
    return false;
  }

  /** What a triangle looks like at a point of it, as numbers. */
  function look(t, q) {
    const { mesh, mat, p, at, copy } = t,
      w = t.n.map(Math.abs),
      axis = w.indexOf(Math.max(...w)),
      u = (axis + 1) % 3,
      v = (axis + 2) % 3,
      all = flat(...p, u, v),
      share = [
        flat(q, p[1], p[2], u, v) / all,
        flat(p[0], q, p[2], u, v) / all,
        flat(p[0], p[1], q, u, v) / all,
      ];
    const out = [],
      custom =
        mat.isShaderMaterial ||
        mat.customProgramCacheKey?.toString().length > 60,
      mapped = Object.values(mat).some((x) => x?.isTexture);
    for (const [name, a] of Object.entries(mesh.geometry.attributes)) {
      if (["position", "normal", "tangent"].includes(name)) continue;
      if (name.startsWith("uv") && !mapped && !custom) continue;
      if (name === "color" && !mat.vertexColors) continue;
      for (let k = 0; k < a.itemSize; k++) {
        let n = 0;
        if (a.isInstancedBufferAttribute) n = a.getComponent(copy, k);
        else
          for (let c = 0; c < 3; c++) n += a.getComponent(at[c], k) * share[c];
        out.push(name.startsWith("uv") ? n - Math.floor(n) : n);
      }
    }
    if (mesh.instanceColor)
      for (let k = 0; k < 3; k++)
        out.push(mesh.instanceColor.getComponent(copy, k));
    return out;
  }

  for (const o of objects) {
    o.updateMatrixWorld?.(true);
    (function walk(x) {
      if (!x.visible) return;
      if (x.isMesh && !x.isSkinnedMesh && x.geometry?.attributes.position)
        collect(x);
      x.children.forEach(walk);
    })(o);
  }

  /** Whether the boxes round two triangles are clear of each other. */
  function apartAlong(e, f) {
    const { list } = place;
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [list[e + k], list[e + k + 3], list[e + k + 6]],
        [p, q, r] = [list[f + k], list[f + k + 3], list[f + k + 6]];
      if (Math.min(a, b, c) > Math.max(p, q, r) + 0.002) return true;
      if (Math.min(p, q, r) > Math.max(a, b, c) + 0.002) return true;
    }
    return false;
  }

  const found = new Map();
  for (const [key, list] of cells) {
    if (list.length < 2) continue;
    const cz = (key % 8192) - 4096,
      cy = (Math.floor(key / 8192) % 8192) - 4096,
      cx = Math.floor(key / 8192 / 8192) - 4096,
      mid = [cx, cy, cz].map((n) => (n + 0.5) * CELL);
    // Coplanar triangles are as far from the middle of the cell.
    const order = list
      .map((i) => {
        const { list } = place,
          e = i * 12,
          [x, y, z] = [list[e + 9], list[e + 10], list[e + 11]],
          [u, v, w] = [Math.abs(x), Math.abs(y), Math.abs(z)],
          s = Math.sign(u >= v && u >= w ? x : v >= w ? y : z);
        return {
          i,
          s,
          d:
            s *
            (x * (list[e] - mid[0]) +
              y * (list[e + 1] - mid[1]) +
              z * (list[e + 2] - mid[2])),
        };
      })
      .sort((a, b) => a.d - b.d);
    for (let g = 0; g < order.length; g++)
      for (
        let h = g + 1;
        h < order.length && order[h].d - order[g].d < 0.005;
        h++
      ) {
        const { list } = place,
          [e, f] = [order[g].i * 12 + 9, order[h].i * 12 + 9],
          dot =
            list[e] * list[f] +
            list[e + 1] * list[f + 1] +
            list[e + 2] * list[f + 2];
        if (Math.abs(dot) < 1 - ALIKE * ALIKE) continue;
        if (dot > 0 !== (order[g].s === order[h].s)) continue;
        if (apartAlong(e - 9, f - 9)) continue;
        const a = triangle(order[g].i),
          b = triangle(order[h].i);
        // 1 the front is drawn, 2 the back
        const sides = (m) => [1, 2, 3][m.side];
        const swap = (m) => ((m & 1) << 1) | (m >> 1);
        const seen =
          sides(a.mat) & (dot > 0 ? sides(b.mat) : swap(sides(b.mat)));
        if (!seen) continue;
        if (!a.mat.depthWrite && !b.mat.depthWrite) continue;
        if (!a.mat.depthTest || !b.mat.depthTest) continue;
        if (a.mat.polygonOffset !== b.mat.polygonOffset) continue;
        const w = a.n.map(Math.abs),
          axis = w.indexOf(Math.max(...w)),
          u = (axis + 1) % 3,
          v = (axis + 2) % 3;
        if (
          [u, v].some(
            (k) =>
              Math.min(a.p[0][k], a.p[1][k], a.p[2][k]) >=
                Math.max(b.p[0][k], b.p[1][k], b.p[2][k]) ||
              Math.min(b.p[0][k], b.p[1][k], b.p[2][k]) >=
                Math.max(a.p[0][k], a.p[1][k], a.p[2][k]),
          )
        )
          continue;
        const ring = overlap(a.p, b.p, u, v);
        if (ring.length < 3) continue;
        const area = ringArea(ring, u, v) / w[axis];
        if (area < SPECK) continue;
        const q = [0, 1, 2].map(
          (k) => ring.reduce((s, c) => s + c[k], 0) / ring.length,
        );
        // Each pair once, in the cell that the middle of it is in.
        if (q.some((n, k) => Math.floor(n / CELL) !== [cx, cy, cz][k]))
          continue;
        const apart = Math.abs(
          b.n.reduce((s, n, k) => s + n * (b.p[0][k] - q[k]), 0),
        );
        if (apart > TOGETHER) continue;
        if (a.mat === b.mat) {
          const x = look(a, q),
            y = look(b, q);
          if (
            x.length === y.length &&
            x.every((n, k) => Math.abs(n - y[k]) < 0.01)
          )
            continue;
        }
        const open = [1, 2].some(
          (side) =>
            seen & side && inView(q, side === 1 ? a.n : a.n.map((n) => -n)),
        );
        if (!open) continue;
        const names = [label(a.mesh, a.mat), label(b.mesh, b.mat)].sort(),
          id = names.join(" / ");
        if (!found.has(id)) found.set(id, { id, area: 0, count: 0, at: [] });
        const fight = found.get(id);
        fight.area += area;
        fight.count++;
        fight.at.push({
          area,
          x: q[0] + origin[0],
          y: q[1] + origin[1],
          z: q[2] + origin[2],
          n: a.n,
        });
      }
  }
  const fights = [...found.values()].sort((a, b) => b.area - a.area);
  for (const f of fights) f.at.sort((a, b) => b.area - a.area);
  return { fights, triangles: count };
}
