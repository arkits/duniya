// Bandra–Worli Sea Link: a drivable cable-stayed crossing from the Worli
// promenade (x = -8, road level 0) west to a turning plaza on the Bandra shore
// (x = -850), with the Bandra skyline and Mahim shore beyond.
//
//   const link = await createSeaLink(scene);
//   link.height(x, z)    road-surface height (m) on the structure, else -Infinity
//   link.clear(x, z, r)  true when a disc of radius r at (x, z) is on the
//                        drivable surface and touches no barrier or median
//   link.update(dt, t)   per frame (aviation lights)
//   link.spawn           { x, z, yaw } westbound slow lane, yaw = PI/2 (-X)
//   link.lanes           lane centre lines (see LANES)
//   link.haze            { value } fog-density scale for sea-link materials
//
// Geometry is in metres, world axes. The road runs along -X on z = 0. India
// drives on the left, so westbound traffic (heading -X) uses z > 0.
//
// Cross-section (|z|):  0 .. 0.5 median kerb + double W-beam
//                       0.5 .. 9 carriageway (edge lines 0.85 / 8.1, divider 4.5)
//                       9 .. 9.45 striped kerb + double W-beam (face at 9)
//                       9.45 .. 10.7 service walk, lamp posts, cable anchors
//                       10.7 .. 11 concrete parapet with handrail
// Tower legs and pile caps straddle the deck out to |z| = 21 at x = TOWERS.
import * as T from "three";
import { createCableMesh } from "./sealink-cables.ts";
import { KERB_X, sandY } from "./chowpatty.ts";
import {
  armourSlope,
  createSpray,
  tetrapodGeometry,
  weatherTetrapods,
} from "./tetrapod.ts";
import { patchShader } from "../render/patch-shader.ts";

type Colour = number[];
type UV = number[];
interface SweepOptions {
  h?: (x: number) => number;
  uS?: number;
  vS?: number;
}
interface PrismOptions {
  ref?: T.Vector3;
  smooth?: boolean;
  caps?: "top" | boolean;
  uv?: number; // m per repeat
  alongU?: boolean;
  capUV?: UV | null;
  flatUV?: UV | null;
  rotY?: number;
  r2?: number; // radius at the far end of a tube
}

export const SEA = -1.55;
export const X0 = -8; // join with the city street (its west curb line)
export const X1 = -850; // far end barrier face
export const ROAD_HALF = 9;
export const DECK_HALF = 11;
export const PLAZA_X = -805; // Bandra turning plaza spans x X1 .. PLAZA_X
export const PLAZA_HALF = 10.6;
export const SEAWALL_X = -12.6; // barriers start where the city seawall stood
export const MEDIAN = { x0: -790, x1: -36, half: 0.5 };
export const H = 12; // deck rise above road level 0
export const CREST = 2; // extra camber of the main span
export const TOWERS = [-345, -555];
export const CABLES = 24; // stays per tower side and cable plane
const RAMP0 = -22,
  RAMP1 = -280,
  DESC0 = -620,
  DESC1 = PLAZA_X;

// Lane centre lines. dir is the travel direction along X. x0 -> x1 is the
// direction of travel; westbound lanes continue into the plaza, where a U-turn
// of radius 4.5..6.5 about (PLAZA_X - 22, 0) joins the eastbound lanes.
export const LANES = Object.freeze([
  { z: 2.7, dir: -1, x0: X0, x1: PLAZA_X, name: "westbound fast" },
  { z: 6.25, dir: -1, x0: X0, x1: PLAZA_X, name: "westbound slow" },
  { z: -2.7, dir: 1, x0: PLAZA_X, x1: X0, name: "eastbound fast" },
  { z: -6.25, dir: 1, x0: PLAZA_X, x1: X0, name: "eastbound slow" },
]);
export const SPAWN = Object.freeze({ x: -20, z: 6.25, yaw: Math.PI / 2 });

/** Outer face of the causeway retaining walls, |z|. */
export const WALL_FACE = 11;
/** Road-surface height (m) of the centre line at x. Smooth (C1) everywhere. */
export function deckHeight(x: number) {
  if (x >= RAMP0 || x <= DESC1) return 0;
  if (x > RAMP1)
    return (H * (1 - Math.cos((Math.PI * (RAMP0 - x)) / (RAMP0 - RAMP1)))) / 2;
  if (x > DESC0)
    return H + CREST * Math.sin((Math.PI * (RAMP1 - x)) / (RAMP1 - DESC0)) ** 2;
  return (H * (1 + Math.cos((Math.PI * (DESC0 - x)) / (DESC0 - DESC1)))) / 2;
}

/**
 * x spans [x0, x1] of the two causeways (deck below 3.4 m), whose walls carry
 * tetrapod armour on both sides.
 */
export const CAUSEWAYS = Object.freeze([
  Object.freeze([crossing(RAMP0, RAMP1, 3.4), SEAWALL_X]),
  Object.freeze([PLAZA_X, crossing(DESC1, DESC0, 3.4)]),
]);

/** Road height at (x, z) on the deck or plaza, -Infinity off the structure. */
export function seaLinkHeight(x: number, z: number) {
  if (x > X0 || x < X1 || Math.abs(z) > DECK_HALF) return -Infinity;
  return deckHeight(x);
}

// Obstacles as [x0, x1, z0, z1]: barriers, parapets, plaza walls, median.
const BLOCKS = [
  [PLAZA_X, SEAWALL_X, ROAD_HALF, 40],
  [PLAZA_X, SEAWALL_X, -40, -ROAD_HALF],
  [X1 - 10, X1, -40, 40],
  [X1, PLAZA_X, PLAZA_HALF, 40],
  [X1, PLAZA_X, -40, -PLAZA_HALF],
  [MEDIAN.x0, MEDIAN.x1, -MEDIAN.half, MEDIAN.half],
];

/**
 * True when a disc of radius r centred at (x, z) lies on the sea link's
 * drivable surface without touching a barrier, the median or the plaza walls.
 * The east edge (x = X0) and the old promenade strip (x > SEAWALL_X) are open:
 * there the city's own collision decides, so OR this with canMove.
 */
export function seaLinkClear(x: number, z: number, r = 0) {
  if (!(x <= X0 && x >= X1)) return false;
  if (Math.abs(z) > (x < PLAZA_X ? PLAZA_HALF : ROAD_HALF)) return false;
  for (const [a, b, c, d] of BLOCKS) {
    const dx = Math.max(a - x, 0, x - b),
      dz = Math.max(c - z, 0, z - d);
    if (dx * dx + dz * dz < r * r || (dx === 0 && dz === 0)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const V = T.Vector3,
  UP = new V(0, 1, 0),
  AX = new V(1, 0, 0);

function mulberry(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Merged triangle soup for one material: positions, normals, uvs, colours.
class Batch {
  declare p: number[];
  declare n: number[];
  declare uv: number[];
  declare c: number[];
  declare idx: number[];

  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.idx = [];
  }
  get count() {
    return this.p.length / 3;
  }
  vert(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    c: Colour,
  ) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.uv.push(u, v);
    this.c.push(c[0], c[1], c[2]);
    return this.count - 1;
  }
  // Quad q[0..3] around its edge; the winding is flipped so it faces `out`.
  quad(
    q: T.Vector3[],
    uvs: UV[],
    c: Colour,
    out: T.Vector3 | null,
    normals?: T.Vector3[] | null,
  ) {
    const a = new V().subVectors(q[1], q[0]),
      b = new V().subVectors(q[2], q[0]),
      n = new V().crossVectors(a, b);
    if (n.lengthSq() < 1e-12) n.crossVectors(b, new V().subVectors(q[3], q[0]));
    const flip = out && n.dot(out) < 0;
    if (flip) n.negate();
    n.normalize();
    const s = this.count;
    for (let k = 0; k < 4; k++) {
      const m = normals ? normals[k] : n;
      this.vert(q[k].x, q[k].y, q[k].z, m.x, m.y, m.z, uvs[k][0], uvs[k][1], c);
    }
    if (flip) this.idx.push(s, s + 2, s + 1, s, s + 3, s + 2);
    else this.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  // Convex polygon fan facing `out`.
  fan(ring: T.Vector3[], out: T.Vector3, c: Colour, uvs: UV[]) {
    const s = this.count,
      n = out.clone().normalize();
    ring.forEach((p, k) =>
      this.vert(p.x, p.y, p.z, n.x, n.y, n.z, uvs[k][0], uvs[k][1], c),
    );
    const a = new V().subVectors(ring[1], ring[0]),
      b = new V().subVectors(ring[2], ring[0]),
      flip = new V().crossVectors(a, b).dot(n) < 0;
    for (let k = 1; k < ring.length - 1; k++)
      if (flip) this.idx.push(s, s + k + 1, s + k);
      else this.idx.push(s, s + k, s + k + 1);
  }
  /**
   * Prism from A to B with convex cross-sections sa (at A) and sb (at B),
   * given as [a, b] offsets along e1 (ref projected off the axis) and e2.
   * uv: v runs along the axis, u around the perimeter (swap with alongU).
   */
  prism(
    A: T.Vector3,
    B: T.Vector3,
    sa: number[][],
    sb: number[][] | null,
    c: Colour,
    o: PrismOptions = {},
  ) {
    sb = sb || sa;
    const axis = new V().subVectors(B, A),
      L = axis.length();
    axis.divideScalar(L);
    const ref = o.ref || (Math.abs(axis.y) < 0.9 ? UP : AX),
      e1 = ref.clone().addScaledVector(axis, -ref.dot(axis)).normalize(),
      e2 = new V().crossVectors(axis, e1),
      at = (P: T.Vector3, [a, b]: number[]) =>
        P.clone().addScaledVector(e1, a).addScaledVector(e2, b),
      ra = sa.map((s) => at(A, s)),
      rb = sb.map((s) => at(B, s)),
      sc = o.uv || 4,
      n = sa.length;
    let per = 0;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n,
        len = Math.hypot(sa[k2][0] - sa[k][0], sa[k2][1] - sa[k][1]),
        mid = new V()
          .addScaledVector(e1, sa[k][0] + sa[k2][0])
          .addScaledVector(e2, sa[k][1] + sa[k2][1]);
      let uvs: UV[] = [
        [per / sc, 0],
        [(per + len) / sc, 0],
        [(per + len) / sc, L / sc],
        [per / sc, L / sc],
      ];
      if (o.alongU) uvs = uvs.map(([u, v]) => [v, u]);
      if (o.flatUV) uvs = uvs.map(() => o.flatUV!);
      let normals;
      if (o.smooth) {
        const nk = new V()
            .addScaledVector(e1, sa[k][0])
            .addScaledVector(e2, sa[k][1])
            .normalize(),
          nk2 = new V()
            .addScaledVector(e1, sa[k2][0])
            .addScaledVector(e2, sa[k2][1])
            .normalize();
        normals = [nk, nk2, nk2, nk];
      }
      this.quad([ra[k], ra[k2], rb[k2], rb[k]], uvs, c, mid, normals);
      per += len;
    }
    if (o.caps !== false) {
      const cu = (sec: number[][]) =>
        sec.map(([a, b]) => o.capUV || o.flatUV || [a / sc, b / sc]);
      if (o.caps !== "top") this.fan(ra, axis.clone().negate(), c, cu(sa));
      this.fan(rb, axis, c, cu(sb));
    }
  }
  /** Axis-aligned box (optionally turned about Y), centre + size. */
  box(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    c: Colour,
    o: PrismOptions = {},
  ) {
    const r = o.rotY || 0,
      ref = new V(Math.cos(r), 0, -Math.sin(r));
    this.prism(
      new V(x, y - sy / 2, z),
      new V(x, y + sy / 2, z),
      rect(sx, sz),
      null,
      c,
      {
        ...o,
        ref,
      },
    );
  }
  tube(
    A: T.Vector3,
    B: T.Vector3,
    r: number,
    c: number[],
    sides = 6,
    o: PrismOptions = {},
  ) {
    this.prism(A, B, ngon(r, sides), o.r2 ? ngon(o.r2, sides) : null, c, {
      smooth: true,
      ...o,
    });
  }
  /**
   * Sweep polyline runs ([z, y, absolute?], CCW about the solid seen with z
   * right and y up) along x from x0 to x1, riding y on deckHeight(x).
   */
  sweep(
    runs: number[][][],
    x0: number,
    x1: number,
    step: number,
    c: Colour,
    o: SweepOptions = {},
  ) {
    const hf = o.h || deckHeight,
      us = o.uS || 4,
      vs = o.vS || 4,
      xs = [];
    for (let x = x0; x < x1 - 1e-6; x += step) xs.push(x);
    xs.push(x1);
    const hs = xs.map(hf);
    for (const run of runs) {
      let per = 0;
      for (let j = 0; j < run.length - 1; j++) {
        const [z0, y0, a0] = run[j],
          [z1, y1, a1] = run[j + 1],
          dz = z1 - z0,
          dy = y1 - y0,
          len = Math.hypot(dz, dy),
          ny = -dz / len,
          nz = dy / len,
          s = this.count;
        xs.forEach((x, k) => {
          this.vert(
            x,
            a0 ? y0 : y0 + hs[k],
            z0,
            0,
            ny,
            nz,
            x / us,
            per / vs,
            c,
          );
          this.vert(
            x,
            a1 ? y1 : y1 + hs[k],
            z1,
            0,
            ny,
            nz,
            x / us,
            (per + len) / vs,
            c,
          );
        });
        for (let k = 0; k < xs.length - 1; k++) {
          const A0 = s + 2 * k;
          this.idx.push(A0, A0 + 2, A0 + 1, A0 + 1, A0 + 2, A0 + 3);
        }
        per += len;
      }
    }
  }
  /** Append a BufferGeometry transformed by matrix m, coloured by fn(p, n). */
  geometry3(
    geo: T.BufferGeometry,
    m: T.Matrix4,
    color: Colour | ((p: T.Vector3, n: T.Vector3, i: number) => Colour),
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    g.computeVertexNormals();
    const p = g.attributes.position,
      nn = g.attributes.normal,
      uv = g.attributes.uv,
      s = this.count,
      tmp = new V(),
      tn = new V();
    for (let i = 0; i < p.count; i++) {
      tmp.fromBufferAttribute(p, i);
      tn.fromBufferAttribute(nn, i);
      const c = typeof color === "function" ? color(tmp, tn, i) : color;
      this.vert(
        tmp.x,
        tmp.y,
        tmp.z,
        tn.x,
        tn.y,
        tn.z,
        uv ? uv.getX(i) : 0,
        uv ? uv.getY(i) : 0,
        c,
      );
      this.idx.push(s + i);
    }
  }
  geometry({ srgb = false } = {}) {
    const g = new T.BufferGeometry(),
      c = srgb ? this.c.map((v) => Math.pow(v, 2.2)) : this.c;
    g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(c, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
  mesh(
    material: T.Material,
    { cast = true, receive = true, srgb = false } = {},
  ) {
    const g = this.geometry({ srgb });
    const m = new T.Mesh(g, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.matrixAutoUpdate = false;
    return m;
  }
}

const rect = (w: number, d: number, ch = 0) =>
  ch
    ? [
        [-w / 2 + ch, -d / 2],
        [w / 2 - ch, -d / 2],
        [w / 2, -d / 2 + ch],
        [w / 2, d / 2 - ch],
        [w / 2 - ch, d / 2],
        [-w / 2 + ch, d / 2],
        [-w / 2, d / 2 - ch],
        [-w / 2, -d / 2 + ch],
      ]
    : [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ];
const ngon = (r: number, n: number) =>
  Array.from({ length: n }, (_, k) => [
    r * Math.cos((k / n) * Math.PI * 2),
    r * Math.sin((k / n) * Math.PI * 2),
  ]);
const mirror = (run: number[][]): number[][] =>
  run.map(([z, y, a]) => [-z, y, a]).reverse();
const col = (hex: number, k = 1) => {
  const c = new T.Color(hex);
  return [c.r * k, c.g * k, c.b * k];
};

// --- Canvas textures -------------------------------------------------------

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function texture(
  c: HTMLCanvasElement,
  o: { clamp?: boolean; linear?: boolean; nearest?: boolean } = {},
) {
  const t = new T.CanvasTexture(c);
  t.colorSpace = o.linear ? T.NoColorSpace : T.SRGBColorSpace;
  t.wrapS = t.wrapT = o.clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  t.anisotropy = 8;
  if (o.nearest) t.magFilter = T.NearestFilter;
  return t;
}
function valueNoise(w: number, h: number, cell: number, r: () => number) {
  const gw = Math.ceil(w / cell),
    gh = Math.ceil(h / cell),
    g = Float32Array.from({ length: gw * gh }, r),
    at = (i: number, j: number) =>
      g[(((j % gh) + gh) % gh) * gw + (((i % gw) + gw) % gw)];
  return (x: number, y: number) => {
    const fx = x / cell,
      fy = y / cell,
      ix = Math.floor(fx),
      iy = Math.floor(fy),
      tx = fx - ix,
      ty = fy - iy,
      sx = tx * tx * (3 - 2 * tx),
      sy = ty * ty * (3 - 2 * ty);
    return (
      (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) +
      (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy
    );
  };
}
// Grainy asphalt base with large weathering blotches.
function asphaltBase(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  r: () => number,
  lum = 74,
) {
  const img = g.createImageData(w, h),
    d = img.data,
    n1 = valueNoise(w, h, 96, r),
    n2 = valueNoise(w, h, 20, r);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4,
        v =
          lum + (n1(x, y) - 0.5) * 20 + (n2(x, y) - 0.5) * 8 + (r() - 0.5) * 20;
      d[k] = v;
      d[k + 1] = v;
      d[k + 2] = v * 1.03 + 1;
      d[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
}
function crack(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  ang: number,
  r: () => number,
  width = 1.4,
) {
  g.strokeStyle = `rgba(18,18,20,${0.35 + r() * 0.35})`;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  for (let i = 0; i < len; i++) {
    ang += (r() - 0.5) * 0.9;
    x += Math.cos(ang) * 6;
    y += Math.sin(ang) * 6;
    g.lineTo(x, y);
  }
  g.stroke();
}
function blob(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rgba: string,
) {
  const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
  gr.addColorStop(0, rgba);
  gr.addColorStop(1, rgba.replace(/[\d.]+\)$/, "0)"));
  g.fillStyle = gr;
  g.save();
  g.translate(x, y);
  g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
  g.translate(-x, -y);
  g.beginPath();
  g.arc(x, y, Math.max(rx, ry), 0, Math.PI * 2);
  g.fill();
  g.restore();
}
// Erase paint in specks so markings look worn.
function wearPaint(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: () => number,
  n: number,
) {
  for (let i = 0; i < n; i++) {
    const v = 55 + r() * 40;
    g.fillStyle = `rgba(${v},${v},${v + 2},${0.25 + r() * 0.6})`;
    g.fillRect(x + r() * w, y + r() * h, 1 + r() * 4, 1 + r() * 5);
  }
}

const TILE = 64; // metres of road per texture repeat
/**
 * Road texture: 22 m across (u = (z + 11) / 22) by TILE m along (v = x / TILE).
 * Canvas row = metres westward inside the tile * 32.
 */
function paintRoad() {
  const W = 1024,
    Hh = 2048,
    c = canvas(W, Hh),
    g = c.getContext("2d")!,
    r = mulberry(11),
    pz = (z: number) => ((z + 11) / 22) * W,
    py = (t: number) => t * (Hh / TILE),
    m = W / 22; // px per metre across
  asphaltBase(g, W, Hh, r, 86);
  // Repairs: rectangular patches of slightly darker, newer asphalt.
  for (let i = 0; i < 4; i++) {
    const z0 = (r() < 0.5 ? -1 : 1) * (1 + r() * 6),
      w = (1 + r() * 2.5) * m,
      t = r() * 56,
      l = py(2 + r() * 6);
    g.fillStyle = `rgba(48,48,50,${0.14 + r() * 0.1})`;
    g.fillRect(pz(z0), py(t), w, l);
    g.strokeStyle = "rgba(25,25,27,.35)";
    g.lineWidth = 2;
    g.strokeRect(pz(z0), py(t), w, l);
  }
  // Ravelled, lighter oxidised areas on the shoulders.
  for (let i = 0; i < 40; i++) {
    const s = r() < 0.5 ? -1 : 1;
    blob(
      g,
      pz(s * (8.2 + r() * 0.8)),
      py(r() * TILE),
      20 + r() * 40,
      30 + r() * 80,
      "rgba(140,134,122,.22)",
    );
  }
  // Cracks: longitudinal along the lane joints, random map cracking.
  for (const s of [-1, 1]) {
    crack(g, pz(s * 4.5) + 9, py(r() * 20), 60, Math.PI / 2, r);
    crack(g, pz(s * 8.05) - 6, py(20 + r() * 30), 80, Math.PI / 2, r, 1.2);
  }
  for (let i = 0; i < 26; i++)
    crack(g, r() * W, r() * Hh, 4 + r() * 14, r() * 6.3, r, 1 + r());
  // Wheel paths: polished, rubber-darkened bands; oil drips between them.
  for (const lane of [2.7, 6.25, -2.7, -6.25])
    for (const off of [-0.85, 0.85]) {
      const x = pz(lane + off);
      for (let t = 0; t < TILE; t += 0.5) {
        g.fillStyle = `rgba(22,22,25,${0.1 + r() * 0.08})`;
        g.fillRect(
          x - 0.32 * m + (r() - 0.5) * 3,
          py(t),
          0.64 * m,
          py(0.5) + 1,
        );
      }
      for (let i = 0; i < 4; i++) {
        // Skid marks.
        const t = r() * TILE;
        g.fillStyle = "rgba(15,15,16,.28)";
        g.fillRect(x - 0.1 * m, py(t), 0.2 * m, py(2 + r() * 6));
      }
    }
  // Long tyre streaks: thin rubber lines and polished light lines that
  // wander slightly across each lane.
  for (const lane of [2.7, 6.25, -2.7, -6.25])
    for (let i = 0; i < 70; i++) {
      const dark = r() < 0.6,
        z = lane + (r() - 0.5) * 3,
        t0 = r() * TILE,
        len = 6 + r() * 30;
      g.strokeStyle = dark
        ? `rgba(20,20,22,${0.05 + r() * 0.12})`
        : `rgba(170,168,160,${0.04 + r() * 0.08})`;
      g.lineWidth = 1 + r() * 4;
      g.beginPath();
      let x = pz(z);
      g.moveTo(x, py(t0));
      for (let t = t0; t < t0 + len; t += 2) {
        x += (r() - 0.5) * 1.5;
        g.lineTo(x, py(t));
      }
      g.stroke();
      if (t0 + len > TILE) {
        g.save();
        g.translate(0, -Hh);
        g.stroke();
        g.restore();
      }
    }
  for (const lane of [2.7, 6.25, -2.7, -6.25])
    for (let i = 0; i < 26; i++)
      blob(
        g,
        pz(lane + (r() - 0.5) * 0.5),
        py(r() * TILE),
        5 + r() * 12,
        8 + r() * 30,
        `rgba(14,13,12,${0.15 + r() * 0.25})`,
      );
  // Dust and grit swept against kerbs and the median.
  for (const [a, b] of [
    [9, 8.25],
    [-9, -8.25],
    [0.5, 1.3],
    [-0.5, -1.3],
  ]) {
    const gr = g.createLinearGradient(pz(a), 0, pz(b), 0);
    gr.addColorStop(0, "rgba(150,140,124,.55)");
    gr.addColorStop(1, "rgba(150,140,124,0)");
    g.fillStyle = gr;
    g.fillRect(Math.min(pz(a), pz(b)), 0, Math.abs(pz(a) - pz(b)), Hh);
  }
  for (let i = 0; i < 900; i++) {
    const s = r() < 0.5 ? -1 : 1,
      z = r() < 0.6 ? s * (8.3 + r() * 0.7) : s * (0.5 + r() * 0.6),
      v = 90 + r() * 80;
    g.fillStyle = `rgba(${v},${v - 6},${v - 14},${0.4 + r() * 0.5})`;
    g.fillRect(pz(z), r() * Hh, 1 + r() * 3, 1 + r() * 3);
  }
  // Thermoplastic markings, then wear.
  const paint = "rgba(232,230,218,.92)";
  const line = (z: number, w: number, t0: number, t1: number) => {
    g.fillStyle = paint;
    g.fillRect(pz(z) - (w * m) / 2, py(t0), w * m, py(t1 - t0));
    wearPaint(
      g,
      pz(z) - (w * m) / 2,
      py(t0),
      w * m,
      py(t1 - t0),
      r,
      (t1 - t0) * 12,
    );
  };
  for (const s of [-1, 1]) {
    line(s * 0.85, 0.15, 0, TILE);
    line(s * 8.1, 0.2, 0, TILE);
    for (let t = 1; t < TILE; t += 8) line(s * 4.5, 0.15, t, t + 3);
  }
  // Raised pavement markers: white on the divider gaps, amber on edge lines.
  for (const s of [-1, 1])
    for (let t = 6; t < TILE; t += 8) {
      g.fillStyle = "#f4f2ea";
      g.fillRect(pz(s * 4.5) - 4, py(t) - 3, 8, 6);
      g.fillStyle = "#e5a425";
      g.fillRect(pz(s * 7.85) - 4, py(t) - 3, 8, 6);
      g.fillRect(pz(s * 1.1) - 4, py(t) - 3, 8, 6);
      g.fillStyle = "rgba(0,0,0,.5)";
      g.fillRect(pz(s * 4.5) - 4, py(t) + 3, 8, 2);
    }
  // Modular expansion joint across the deck mid-tile, rubber build-up around it.
  const jt = TILE / 2;
  g.fillStyle = "rgba(15,15,16,.35)";
  g.fillRect(0, py(jt - 1.2), W, py(2.8));
  g.fillStyle = "#2d2e30";
  g.fillRect(0, py(jt), W, py(0.4));
  g.fillStyle = "#8a8c8c";
  for (let k = 0; k < 4; k++) g.fillRect(0, py(jt) + 1 + k * 3.2, W, 1.2);
  g.fillStyle = "#565858";
  g.fillRect(0, py(jt) - 2, W, 2);
  g.fillRect(0, py(jt + 0.4), W, 2);
  // Overall grime.
  for (let i = 0; i < 120; i++)
    blob(
      g,
      r() * W,
      r() * Hh,
      30 + r() * 90,
      40 + r() * 160,
      `rgba(30,28,25,${r() * 0.08})`,
    );
  return c;
}

/** Plaza texture: u = (x + 850) / 45, v = 1 - (z + 11) / 22. */
function paintPlaza() {
  const W = 1024,
    Hh = 512,
    c = canvas(W, Hh),
    g = c.getContext("2d")!,
    r = mulberry(23),
    px = (x: number) => ((x - X1) / (PLAZA_X - X1)) * W,
    pz = (z: number) => ((z + 11) / 22) * Hh,
    m = W / (PLAZA_X - X1);
  asphaltBase(g, W, Hh, r, 70);
  for (let i = 0; i < 30; i++)
    crack(g, r() * W, r() * Hh, 5 + r() * 15, r() * 6.3, r, 1 + r());
  // Tyre arcs from U-turns, oil where buses wait.
  for (let i = 0; i < 26; i++) {
    const rad = (3.6 + r() * 3.2) * m;
    g.strokeStyle = `rgba(15,15,16,${0.12 + r() * 0.18})`;
    g.lineWidth = 3 + r() * 6;
    g.beginPath();
    g.arc(
      px(PLAZA_X - 22 + (r() - 0.5) * 3),
      pz((r() - 0.5) * 2),
      rad,
      Math.PI / 2 + r() * 0.3,
      Math.PI * 1.5 - r() * 0.3,
    );
    g.stroke();
  }
  for (let i = 0; i < 30; i++)
    blob(
      g,
      r() * W,
      r() * Hh,
      6 + r() * 20,
      6 + r() * 20,
      `rgba(14,13,12,${0.15 + r() * 0.2})`,
    );
  // Dust against the walls.
  for (const [a, b] of [
    [10.6, 9.9],
    [-10.6, -9.9],
  ]) {
    const gr = g.createLinearGradient(0, pz(a), 0, pz(b));
    gr.addColorStop(0, "rgba(150,140,124,.6)");
    gr.addColorStop(1, "rgba(150,140,124,0)");
    g.fillStyle = gr;
    g.fillRect(0, Math.min(pz(a), pz(b)), W, Math.abs(pz(a) - pz(b)));
  }
  const gr = g.createLinearGradient(0, 0, px(X1 + 0.8), 0);
  gr.addColorStop(0, "rgba(150,140,124,.6)");
  gr.addColorStop(1, "rgba(150,140,124,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, px(X1 + 0.8), Hh);
  // Edge lines, continued centre / lane lines from the deck for a few metres.
  g.fillStyle = "rgba(232,230,218,.9)";
  for (const s of [-1, 1]) {
    g.fillRect(px(X1 + 0.6), pz(s * 10.25) - 3, W, 6);
    g.fillRect(px(PLAZA_X - 6), pz(s * 0.85) - 2, W, 4);
  }
  g.fillRect(px(X1 + 0.6) - 3, pz(10.25), 6, pz(-10.25) - pz(10.25));
  // Big painted U-turn arrow from the westbound lanes into the eastbound ones.
  const cx = px(PLAZA_X - 22),
    cz = pz(0),
    rad = 4.5 * m;
  g.strokeStyle = "rgba(236,234,222,.9)";
  g.lineWidth = 0.45 * m;
  g.beginPath();
  g.moveTo(px(PLAZA_X - 9), pz(4.5));
  g.lineTo(cx, pz(4.5));
  g.arc(cx, cz, rad, Math.PI / 2, Math.PI * 1.5, false);
  g.lineTo(px(PLAZA_X - 12), pz(-4.5));
  g.stroke();
  g.fillStyle = "rgba(236,234,222,.9)";
  g.beginPath();
  g.moveTo(px(PLAZA_X - 9), pz(-4.5));
  g.lineTo(px(PLAZA_X - 12.5), pz(-4.5) - 0.9 * m);
  g.lineTo(px(PLAZA_X - 12.5), pz(-4.5) + 0.9 * m);
  g.fill();
  g.save();
  g.translate(px(PLAZA_X - 15), pz(7.6));
  g.rotate(-Math.PI / 2);
  g.font = `bold ${1.3 * m}px Arial`;
  g.textAlign = "center";
  g.fillText("U TURN", 0, 0);
  g.restore();
  wearPaint(g, 0, 0, W, Hh, r, 2500);
  return c;
}

// Decal atlas: 4 cells of 256 px: chevron hatch, arrow, SLOW, 80.
function paintDecals() {
  const c = canvas(1024, 256),
    g = c.getContext("2d")!,
    r = mulberry(5);
  g.fillStyle = "rgba(236,234,222,.92)";
  // 0: hatch with border
  g.save();
  g.beginPath();
  g.rect(8, 8, 240, 240);
  g.clip();
  for (let k = -256; k < 256; k += 44) {
    g.beginPath();
    g.moveTo(k, 256);
    g.lineTo(k + 20, 256);
    g.lineTo(k + 276, 0);
    g.lineTo(k + 256, 0);
    g.fill();
  }
  g.restore();
  g.fillRect(8, 8, 14, 240);
  g.fillRect(234, 8, 14, 240);
  // 1: straight arrow pointing to canvas top
  g.beginPath();
  g.moveTo(384, 8);
  g.lineTo(440, 90);
  g.lineTo(402, 90);
  g.lineTo(402, 248);
  g.lineTo(366, 248);
  g.lineTo(366, 90);
  g.lineTo(328, 90);
  g.fill();
  // 2: SLOW, 3: 80 (text is stretched along the road on the quad)
  g.font = "bold 92px Arial";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("SLOW", 640, 128);
  g.font = "bold 170px Arial";
  g.fillText("80", 896, 132);
  // The arrow stretches to six metres. Short chips in the direction of
  // travel keep it legible without punching large square holes in the paint.
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 3900; i++) {
    g.fillStyle = `rgba(0,0,0,${0.12 + r() * 0.46})`;
    g.fillRect(r() * 1024, r() * 256, 0.6 + r() * 2.2, 0.35 + r() * 0.9);
  }
  return c;
}

// Sign atlas (1024x1024).
function paintSigns() {
  const c = canvas(1024, 1024),
    g = c.getContext("2d")!;
  const board = (y: number, title: string, sub: string, arrow: boolean) => {
    g.fillStyle = "#0d6b3a";
    g.fillRect(0, y, 1024, 256);
    g.strokeStyle = "#f2f2ee";
    g.lineWidth = 10;
    g.strokeRect(12, y + 12, 1000, 232);
    g.fillStyle = "#f6f6f2";
    g.font = "bold 104px Arial";
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillText(title, 190, y + 132);
    g.font = "52px Arial";
    g.fillText(sub, 190, y + 210);
    if (arrow) {
      g.beginPath();
      g.moveTo(96, y + 40);
      g.lineTo(150, y + 112);
      g.lineTo(114, y + 112);
      g.lineTo(114, y + 214);
      g.lineTo(78, y + 214);
      g.lineTo(78, y + 112);
      g.lineTo(42, y + 112);
      g.fill();
    }
    // Grime along the bottom edge.
    const gr = g.createLinearGradient(0, y + 160, 0, y + 256);
    gr.addColorStop(0, "rgba(40,35,25,0)");
    gr.addColorStop(1, "rgba(40,35,25,.35)");
    g.fillStyle = gr;
    g.fillRect(0, y + 160, 1024, 96);
  };
  board(0, "BANDRA", "Western Express Hwy · Mahim", true);
  board(256, "WORLI", "Haji Ali · Nariman Point", true);
  // Speed limit 80
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(128, 640, 120, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#c8102e";
  g.lineWidth = 26;
  g.beginPath();
  g.arc(128, 640, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#111";
  g.font = "bold 110px Arial";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("80", 128, 646);
  // No stopping
  g.fillStyle = "#1d4fa0";
  g.beginPath();
  g.arc(384, 640, 118, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#c8102e";
  g.lineWidth = 24;
  g.beginPath();
  g.arc(384, 640, 106, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(384 - 75, 640 - 75);
  g.lineTo(384 + 75, 640 + 75);
  g.moveTo(384 + 75, 640 - 75);
  g.lineTo(384 - 75, 640 + 75);
  g.stroke();
  // Chevron board
  g.fillStyle = "#f1c31a";
  g.fillRect(512, 512, 512, 256);
  g.fillStyle = "#111";
  for (let k = 0; k < 4; k++) {
    const x = 560 + k * 118;
    g.beginPath();
    g.moveTo(x, 540);
    g.lineTo(x + 60, 540);
    g.lineTo(x + 110, 640);
    g.lineTo(x + 60, 740);
    g.lineTo(x, 740);
    g.lineTo(x + 50, 640);
    g.fill();
  }
  // Welcome board
  g.fillStyle = "#1d4fa0";
  g.fillRect(0, 768, 1024, 256);
  g.strokeStyle = "#fff";
  g.lineWidth = 8;
  g.strokeRect(14, 782, 996, 228);
  g.fillStyle = "#fff";
  g.font = "bold 92px Arial";
  g.fillText("WELCOME TO BANDRA", 512, 870);
  g.font = "48px Arial";
  g.fillText("Drive slow · U-turn ahead", 512, 952);
  return c;
}

// Repeating 12 m x 12 m residential facade: 4 floors x 4 bays, plain band on top.
function paintFacade() {
  const c = canvas(512, 512),
    g = c.getContext("2d")!,
    r = mulberry(91);
  g.fillStyle = "#ddd7ca";
  g.fillRect(0, 0, 512, 512);
  for (let f = 0; f < 4; f++) {
    const y0 = 8 + f * 126;
    g.fillStyle = "#c2baa9";
    g.fillRect(0, y0 + 118, 512, 8);
    for (let b = 0; b < 4; b++) {
      const x0 = b * 128,
        v = 50 + r() * 40,
        open = r() < 0.2;
      g.fillStyle = "#b9b2a3";
      g.fillRect(x0 + 14, y0 + 24, 100, 76);
      const gr = g.createLinearGradient(0, y0 + 28, 0, y0 + 96);
      gr.addColorStop(0, `rgb(${v + 40},${v + 52},${v + 62})`);
      gr.addColorStop(1, `rgb(${v - 20},${v - 12},${v - 4})`);
      g.fillStyle = open ? "#2b2a28" : gr;
      g.fillRect(x0 + 18, y0 + 28, 92, 68);
      g.fillStyle = "#cfc8b9";
      g.fillRect(x0 + 62, y0 + 28, 4, 68);
      g.fillRect(x0 + 18, y0 + 58, 92, 3);
      if (r() < 0.55) {
        // Split AC outdoor unit on a ledge.
        g.fillStyle = "#e9e7e0";
        g.fillRect(x0 + 30 + r() * 50, y0 + 100, 34, 18);
        g.fillStyle = "#8d8b86";
        g.fillRect(x0 + 34, y0 + 104, 14, 10);
      }
      if (r() < 0.3) {
        g.fillStyle = `rgb(${120 + r() * 120},${80 + r() * 100},${60 + r() * 80})`;
        g.fillRect(x0 + 20, y0 + 30, 40, 64); // curtain
      }
    }
  }
  // Monsoon streaks.
  for (let i = 0; i < 70; i++) {
    const x = r() * 512,
      y = r() * 512,
      gr = g.createLinearGradient(0, y, 0, y + 160);
    gr.addColorStop(0, `rgba(70,62,48,${0.12 + r() * 0.2})`);
    gr.addColorStop(1, "rgba(70,62,48,0)");
    g.fillStyle = gr;
    g.fillRect(x, y, 3 + r() * 14, 160);
  }
  g.fillStyle = "#d4cdbf";
  g.fillRect(0, 0, 512, 8);
  return c;
}

// Weathered grey pylon concrete, 6 m square per repeat: v runs up the leg.
// Formwork lift joints every 1.5 m, panel seams, rain streaks and grime.
function paintTower(concreteImg: HTMLImageElement) {
  const S = 1024,
    c = canvas(S, S),
    g = c.getContext("2d")!,
    r = mulberry(303),
    n = valueNoise(S, S, 140, r);
  g.drawImage(concreteImg, 0, 0, S, S);
  g.fillStyle = "rgba(178,178,172,.62)";
  g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S),
    d = img.data;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4,
        m = (n(x, y) - 0.5) * 34;
      d[k] += m;
      d[k + 1] += m;
      d[k + 2] += m * 0.9;
    }
  g.putImageData(img, 0, 0);
  // Rain streaks running down the faces.
  for (let i = 0; i < 160; i++) {
    const x = r() * S,
      y = r() * S,
      len = 120 + r() * 520,
      w = 2 + r() * 16,
      gr = g.createLinearGradient(0, y, 0, y + len),
      a = 0.05 + r() * 0.14;
    gr.addColorStop(0, `rgba(58,56,52,${a})`);
    gr.addColorStop(1, "rgba(58,56,52,0)");
    g.fillStyle = gr;
    g.fillRect(x, y, w, len);
    if (y + len > S) {
      g.fillStyle = gr;
      g.save();
      g.translate(0, -S);
      g.fillRect(x, y, w, len);
      g.restore();
    }
  }
  // Light efflorescence washes.
  for (let i = 0; i < 18; i++)
    blob(
      g,
      r() * S,
      r() * S,
      40 + r() * 120,
      80 + r() * 200,
      "rgba(222,220,212,.16)",
    );
  // Lift joints and vertical panel seams.
  for (let y = 0; y < S; y += S / 4) {
    g.fillStyle = "rgba(70,68,64,.45)";
    g.fillRect(0, y, S, 2);
    g.fillStyle = "rgba(235,233,226,.25)";
    g.fillRect(0, y + 2, S, 1);
  }
  for (let x = 0; x < S; x += S / 3) {
    g.fillStyle = "rgba(80,78,74,.25)";
    g.fillRect(x, 0, 2, S);
  }
  // Form-tie holes in a grid.
  for (let y = S / 8; y < S; y += S / 4)
    for (let x = S / 6; x < S; x += S / 3) {
      g.fillStyle = "rgba(60,58,54,.5)";
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
    }
  return c;
}

function stripes() {
  const c = canvas(256, 32),
    g = c.getContext("2d")!;
  g.fillStyle = "#d6d3ca";
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = "#29292b";
  g.fillRect(0, 0, 128, 32);
  const r = mulberry(77);
  for (let i = 0; i < 900; i++) {
    const v = 60 + r() * 90;
    g.fillStyle = `rgba(${v},${v - 4},${v - 10},${r() * 0.14})`;
    g.fillRect(r() * 256, r() * 32, 1 + r() * 6, 1 + r() * 3);
  }
  // Road grime splashed up the lower edge.
  for (const [a, b] of [
    [32, 20],
    [0, 12],
  ]) {
    const gr = g.createLinearGradient(0, a, 0, b);
    gr.addColorStop(0, "rgba(70,64,56,.6)");
    gr.addColorStop(1, "rgba(70,64,56,0)");
    g.fillStyle = gr;
    g.fillRect(0, Math.min(a, b), 256, 12);
  }
  return c;
}

// --- Materials -------------------------------------------------------------

const haze = { value: 0.3 };
// k scales the haze further for one material (distant skyline, land).
function hazy(
  mat: T.MeshStandardMaterial,
  extra?: (sh: T.WebGLProgramParametersWithUniforms) => void,
  k = 1,
) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.hazeScale = haze;
    sh.uniforms.hazeK = { value: k };
    sh.fragmentShader =
      "uniform float hazeScale;\nuniform float hazeK;\n" +
      patchShader(sh.fragmentShader, [
        "#include <fog_fragment>",
        `#ifdef USE_FOG
#ifdef FOG_EXP2
  float hz = fogDensity * hazeScale * hazeK * vFogDepth;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(-hz * hz));
#else
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar * 3.0, vFogDepth));
#endif
#endif`,
      ]);
    extra?.(sh);
  };
  return mat;
}
function asphaltMaterial(
  map: T.CanvasTexture<any>,
  detail: T.Texture<HTMLImageElement>,
  scale: T.Vector2,
) {
  return hazy(new T.MeshStandardMaterial({ map, roughness: 0.9 }), (sh) => {
    sh.uniforms.detailMap = { value: detail };
    sh.uniforms.detailScale = { value: scale };
    sh.fragmentShader = patchShader(
      sh.fragmentShader,
      [
        "uniform float hazeScale;",
        "uniform float hazeScale;\nuniform sampler2D detailMap;\nuniform vec2 detailScale;",
      ],
      [
        "#include <map_fragment>",
        `#include <map_fragment>
  vec3 dtex = texture2D(detailMap, vMapUv * detailScale).rgb;
  float dl = dot(dtex, vec3(0.3333)) / 0.3;
  diffuseColor.rgb *= mix(1.0, dl, 0.55);`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.15 - 0.22 * dl), 0.45, 1.0);`,
      ],
    );
  });
}

async function loadImage(url: string) {
  return new T.ImageLoader().loadAsync(url);
}

// --- Construction ------------------------------------------------------------

/** First x (walking from `from` towards `to`) where the deck reaches `h`. */
function crossing(from: number, to: number, h: number) {
  let a = from,
    b = to;
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (deckHeight(m) < h) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

// `open`: the streamed map supplies the land north of z = -600, so the painted
// Bandra shore stops short of it and the Mahim shore is left out.
export async function createSeaLink(
  scene: T.Scene,
  { base = "/", open = false } = {},
) {
  const NORTH = open ? -560 : -1100;
  const [asphaltImg, concreteImg] = await Promise.all([
    loadImage(base + "asphalt.jpg"),
    loadImage(base + "concrete.jpg"),
  ]);
  const group = new T.Group();
  group.name = "sealink";

  // Pale, low-contrast version of the shared concrete texture for the deck
  // and towers (the real sea link is a light grey).
  const cc = canvas(1024, 1024),
    cg = cc.getContext("2d")!;
  cg.drawImage(concreteImg, 0, 0, 1024, 1024);
  cg.fillStyle = "rgba(206,203,195,.58)";
  cg.fillRect(0, 0, 1024, 1024);
  const concreteTex = texture(cc);
  const towerTex = texture(paintTower(concreteImg));
  const detail = new T.Texture(asphaltImg);
  detail.wrapS = detail.wrapT = T.RepeatWrapping;
  detail.colorSpace = T.NoColorSpace;
  detail.anisotropy = 8;
  detail.needsUpdate = true;

  const roadTex = texture(paintRoad()),
    plazaTex = texture(paintPlaza()),
    decalTex = texture(paintDecals(), { clamp: true }),
    signTex = texture(paintSigns(), { clamp: true }),
    facadeTex = texture(paintFacade()),
    stripeTex = texture(stripes());

  const mats = {
    road: asphaltMaterial(roadTex, detail, new T.Vector2(22 / 3, TILE / 3)),
    plaza: asphaltMaterial(plazaTex, detail, new T.Vector2(45 / 3, 22 / 3)),
    decal: hazy(
      new T.MeshStandardMaterial({
        map: decalTex,
        transparent: true,
        depthWrite: false,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
    concrete: hazy(
      new T.MeshStandardMaterial({
        map: concreteTex,
        vertexColors: true,
        roughness: 0.9,
      }),
    ),
    tower: hazy(
      new T.MeshStandardMaterial({
        map: towerTex,
        vertexColors: true,
        roughness: 0.92,
      }),
    ),
    steel: hazy(
      new T.MeshStandardMaterial({
        color: 0x9fa3a5,
        vertexColors: true,
        metalness: 0.7,
        roughness: 0.36,
        side: T.DoubleSide,
      }),
    ),
    cable: hazy(
      new T.MeshStandardMaterial({
        color: 0xb4b5b1,
        roughness: 0.28,
        metalness: 0.55,
        side: T.DoubleSide,
      }),
    ),
    paint: hazy(
      new T.MeshStandardMaterial({
        map: stripeTex,
        vertexColors: true,
        roughness: 0.7,
      }),
    ),
    lens: hazy(
      new T.MeshStandardMaterial({
        color: 0xfff6e6,
        emissive: 0xffdcaa,
        emissiveIntensity: 0.35,
        roughness: 0.2,
      }),
    ),
    reflector: hazy(
      new T.MeshStandardMaterial({
        vertexColors: true,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
        roughness: 0.25,
      }),
      (sh) => {
        sh.fragmentShader = patchShader(sh.fragmentShader, [
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;",
        ]);
      },
    ),
    beacon: hazy(
      new T.MeshStandardMaterial({
        color: 0x400000,
        emissive: 0xff2010,
        emissiveIntensity: 3,
      }),
    ),
    sign: hazy(
      new T.MeshStandardMaterial({
        map: signTex,
        roughness: 0.45,
        alphaTest: 0.5,
        side: T.DoubleSide,
      }),
    ),
    building: hazy(
      new T.MeshStandardMaterial({
        map: facadeTex,
        vertexColors: true,
        roughness: 0.85,
      }),
      null!,
      1.42,
    ),
    land: hazy(
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
      null!,
      1.5,
    ),
    foliage: hazy(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        side: T.DoubleSide,
      }),
      null!,
      1.5,
    ),
    rock: hazy(
      new T.MeshStandardMaterial({
        map: concreteTex,
        roughness: 0.92,
        color: 0x96999a,
      }),
      (sh) => weatherTetrapods(sh, SEA),
    ),
  };

  const road = new Batch(),
    plaza = new Batch(),
    decal = new Batch(),
    conc = new Batch(),
    tow = new Batch(),
    refl = new Batch(),
    steel = new Batch(),
    paint = new Batch(),
    lens = new Batch(),
    beacon = new Batch(),
    sign = new Batch(),
    bld = new Batch(),
    land = new Batch(),
    fol = new Batch(),
    rocks = [],
    armour = [];
  const r = mulberry(1977);
  const WHITE = [1, 1, 1],
    PALE = col(0xffffff),
    PIER = [0.86, 0.85, 0.82],
    WET = [0.42, 0.44, 0.38],
    STEEL = [1, 1, 1],
    DARK_STEEL = [0.45, 0.46, 0.47];

  const xa = crossing(RAMP0, RAMP1, 3.4), // causeway -> viaduct (city side)
    xb = crossing(DESC1, DESC0, 3.4); // viaduct -> causeway (Bandra side)

  // ---- Road surface (one strip on the deck, plus a visual continuation) ----
  {
    const strip = (
      x0: number,
      x1: number,
      step: number,
      hf: (x: number) => number,
      y0 = 0,
    ) => {
      const s = road.count,
        xs = [];
      for (let x = x0; x < x1 - 1e-6; x += step) xs.push(x);
      xs.push(x1);
      for (const x of xs) {
        const h = hf(x) + y0,
          slope = (hf(x + 0.5) - hf(x - 0.5)) / 1,
          n = new V(-slope, 1, 0).normalize();
        for (const z of [-9.6, 9.6])
          road.vert(x, h, z, n.x, n.y, n.z, (z + 11) / 22, x / TILE, WHITE);
      }
      for (let k = 0; k < xs.length - 1; k++) {
        const a = s + 2 * k;
        road.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    };
    strip(PLAZA_X, X0, 2, deckHeight);
    strip(-1150, X1 - 0.8, 8, () => 0, 0.004);
  }
  // Plaza slab
  {
    const s = plaza.count;
    for (const [x, z] of [
      [X1 - 0.5, -11.2],
      [PLAZA_X + 0.02, -11.2],
      [PLAZA_X + 0.02, 11.2],
      [X1 - 0.5, 11.2],
    ])
      plaza.vert(
        x,
        0.002,
        z,
        0,
        1,
        0,
        (x - X1) / (PLAZA_X - X1),
        1 - (z + 11) / 22,
        WHITE,
      );
    plaza.idx.push(s, s + 2, s + 1, s, s + 3, s + 2);
  }

  // ---- Decals ----
  // cell 0 hatch, 1 arrow, 2 SLOW, 3 "80". Quad top (v=1) points along travel.
  const decalQuad = (
    cell: number,
    cx: number,
    cz: number,
    len: number,
    wid: number,
    dir: number,
  ) => {
    const xf = cx + (dir * len) / 2,
      xn = cx - (dir * len) / 2,
      zl = cz + (dir < 0 ? wid / 2 : -wid / 2), // driver's left edge
      zr = cz - (dir < 0 ? wid / 2 : -wid / 2),
      y = (x: number) => deckHeight(x) + 0.012,
      u0 = cell / 4 + 0.002,
      u1 = (cell + 1) / 4 - 0.002;
    decal.quad(
      [
        new V(xn, y(xn), zl),
        new V(xn, y(xn), zr),
        new V(xf, y(xf), zr),
        new V(xf, y(xf), zl),
      ],
      [
        [u0, 0],
        [u1, 0],
        [u1, 1],
        [u0, 1],
      ],
      WHITE,
      UP,
    );
  };
  for (let x = MEDIAN.x1 + 15; x > MEDIAN.x1; x -= 5)
    decalQuad(
      0,
      x - 2.5,
      0,
      5,
      1.25 * (1 - (x - MEDIAN.x1 - 5) / 15) + 0.15,
      -1,
    );
  for (let x = MEDIAN.x0 - 15; x < MEDIAN.x0; x += 5)
    decalQuad(
      0,
      x + 2.5,
      0,
      5,
      1.25 * (1 - (MEDIAN.x0 - x - 5) / 15) + 0.15,
      1,
    );
  for (const x of [-60, -240, -470, -700])
    for (const z of [2.7, 6.25]) decalQuad(1, x, z, 6, 1.6, -1);
  for (const x of [-120, -400, -650])
    for (const z of [-2.7, -6.25]) decalQuad(1, x, z, 6, 1.6, 1);
  for (const z of [2.7, 6.25]) {
    decalQuad(2, -760, z, 5, 2.6, -1);
    decalQuad(3, -180, z, 4.5, 2.6, -1);
  }
  for (const z of [-2.7, -6.25]) decalQuad(2, -45, z, 5, 2.6, 1);

  // ---- Deck structure ----
  const deckRun = [
    [-9.45, 0],
    [-9.45, 0.25],
    [-11, 0.25],
    [-11, -0.55],
    [-10.6, -0.68],
    [-8.6, -0.48],
    [-6, -0.62],
    [-4.8, -3],
    [4.8, -3],
    [6, -0.62],
    [8.6, -0.48],
    [10.6, -0.68],
    [11, -0.55],
    [11, 0.25],
    [9.45, 0.25],
    [9.45, 0],
  ];
  conc.sweep([deckRun], xb, xa, 2, PALE, { vS: 4 });
  // Drip-stained web panels: darker strips under the cantilevers.
  conc.sweep(
    [
      [
        [6.0, -0.64],
        [8.6, -0.5],
      ],
      mirror([
        [6.0, -0.64],
        [8.6, -0.5],
      ]),
    ],
    xb,
    xa,
    4,
    [0.78, 0.77, 0.74],
  );
  // Causeway retaining walls (to below sea level).
  const wallRight = [
      [11, -3, true],
      [11, 0.25],
      [9.45, 0.25],
      [9.45, 0],
    ],
    walls = [wallRight, mirror(wallRight as number[][])] as number[][][];
  conc.sweep(walls, xa, SEAWALL_X, 2, [0.9, 0.89, 0.86]);
  conc.sweep(walls, PLAZA_X, xb, 2, [0.9, 0.89, 0.86]);
  // Abutments where the girder meets the causeways.
  for (const x of [xa, xb]) {
    const h = deckHeight(x),
      s = Math.sign(x - (xa + xb) / 2);
    conc.box(
      x + s * 0.8,
      (h - 0.1 + SEA - 1.5) / 2,
      0,
      1.6,
      h - 0.1 - SEA + 1.5,
      22.2,
      PIER,
    );
  }
  // Parapets with handrails.
  const parapet = [
    [11, 0.25],
    [11, 1.05],
    [10.85, 1.12],
    [10.7, 1.0],
    [10.7, 0.25],
  ];
  conc.sweep(
    [parapet, mirror(parapet)],
    PLAZA_X,
    SEAWALL_X,
    4,
    [0.95, 0.94, 0.91],
  );
  const rail = (z: number, y: number, rad: number) =>
    ngon(rad, 6)
      .map(([a, b]) => [z + a, y + b])
      .concat([[z + rad, y]]);
  steel.sweep(
    [rail(10.86, 1.32, 0.045), rail(-10.86, 1.32, 0.045)],
    PLAZA_X,
    SEAWALL_X,
    4,
    STEEL,
  );
  for (let x = PLAZA_X + 1; x < SEAWALL_X; x += 3)
    for (const s of [-1, 1])
      steel.box(x, deckHeight(x) + 1.2, s * 10.86, 0.06, 0.24, 0.06, STEEL);

  // ---- Kerbs (black/white), W-beam barriers ----
  const kerb = [
    [9.45, 0.25],
    [9.45, 0.32],
    [9.08, 0.32],
    [9.0, 0.24],
    [9.0, 0],
  ];
  paint.sweep([kerb, mirror(kerb)], PLAZA_X, SEAWALL_X, 2, WHITE, {
    uS: 2,
    vS: 0.95,
  });
  const medianKerb = [
    [0.5, 0],
    [0.5, 0.17],
    [0.42, 0.25],
    [-0.42, 0.25],
    [-0.5, 0.17],
    [-0.5, 0],
  ];
  paint.sweep([medianKerb], MEDIAN.x0, MEDIAN.x1, 2, WHITE, { uS: 2, vS: 1.2 });
  // Median noses: half-round kerb ends.
  for (const x of [MEDIAN.x1, MEDIAN.x0])
    paint.prism(
      new V(x, deckHeight(x), 0),
      new V(x, deckHeight(x) + 0.25, 0),
      ngon(0.5, 12),
      null,
      WHITE,
      { smooth: true, flatUV: [0.75, 0.5] },
    );

  // W-beam profile: peaks at the face (offset 0), valley 7 cm back.
  const W_OFF = [0.09, 0.03, 0, 0.03, 0.07, 0.03, 0, 0.03, 0.09],
    W_Y = [0.155, 0.13, 0.085, 0.04, 0, -0.04, -0.085, -0.13, -0.155],
    wbeam = (face: number, s: number, yc: number) =>
      W_Y.map((dy, i) => [s * (face + W_OFF[i]), yc + dy]);
  const beams = [];
  for (const s of [-1, 1])
    for (const yc of [0.62, 0.98]) {
      const b = wbeam(9.0, s, yc);
      beams.push(s > 0 ? b : b.reverse());
    }
  steel.sweep(beams, PLAZA_X + 4, SEAWALL_X - 3.5, 4, STEEL);
  // Flared, outward-bent terminals at both ends of the outer barriers.
  for (const [x0, x1] of [
    [PLAZA_X + 4, PLAZA_X + 0.2],
    [SEAWALL_X - 3.5, SEAWALL_X - 0.2],
  ])
    for (const s of [-1, 1])
      for (const yc of [0.62, 0.98])
        steel.prism(
          new V(x0, deckHeight(x0) + yc, s * 9.05),
          new V(x1, deckHeight(x1) + yc, s * 9.38),
          rect(0.31, 0.04),
          null,
          STEEL,
          { ref: UP },
        );
  const mBeams = [];
  for (const s of [-1, 1])
    for (const yc of [0.6, 0.96]) {
      mBeams.push(W_Y.map((dy, i) => [s * (MEDIAN.half - W_OFF[i]), yc + dy]));
    }
  steel.sweep(mBeams, MEDIAN.x0 + 0.6, MEDIAN.x1 - 0.6, 4, STEEL);
  for (let x = PLAZA_X + 1.5; x < SEAWALL_X; x += 2.5) {
    const h = deckHeight(x);
    for (const s of [-1, 1]) {
      steel.box(x, h + 0.75, s * 9.32, 0.1, 0.86, 0.15, DARK_STEEL);
      for (const yc of [0.62, 0.98])
        steel.box(x, h + yc, s * 9.2, 0.1, 0.2, 0.18, DARK_STEEL);
    }
    // Retro-reflective delineators every fourth post, amber on the outer
    // barriers, white on the median.
    const delineate = Math.round((x - PLAZA_X - 1.5) / 2.5) % 4 === 0;
    if (delineate)
      for (const sd of [-1, 1])
        refl.box(x, h + 0.8, sd * 8.985, 0.09, 0.14, 0.012, [1, 0.62, 0.12]);
    if (x > MEDIAN.x0 + 1 && x < MEDIAN.x1 - 1) {
      if (delineate)
        for (const sd of [-1, 1])
          refl.box(x, h + 0.78, sd * 0.515, 0.09, 0.14, 0.012, [1, 1, 0.95]);
      steel.box(x, h + 0.7, 0, 0.1, 0.9, 0.15, DARK_STEEL);
      for (const yc of [0.6, 0.96])
        steel.box(x, h + yc, 0, 0.1, 0.2, 0.75, DARK_STEEL);
    }
  }
  // Flared terminal ends on the median.
  for (const [x, s] of [
    [MEDIAN.x1 - 0.6, 1],
    [MEDIAN.x0 + 0.6, -1],
  ]) {
    const h = deckHeight(x);
    for (const z of [-0.45, 0.45])
      steel.prism(
        new V(x, h + 0.78, z),
        new V(x + s * 1.2, h + 0.62, z * 0.2),
        rect(0.42, 0.05),
        null,
        STEEL,
        { ref: UP },
      );
  }

  // ---- Piers ----
  const nearTower = (x: number, d: number) =>
    TOWERS.some((t) => Math.abs(x - t) < d);
  for (let x = xa - 16; x > xb + 8; x -= 30) {
    if (nearTower(x, 24)) continue;
    const h = deckHeight(x),
      top = h - 3.35;
    conc.box(x, SEA - 0.3, 0, 6.5, 1.8, 11, PIER); // pile cap
    conc.prism(
      new V(x, SEA + 0.6, 0),
      new V(x, SEA + 1.9, 0),
      rect(2.5, 7.6, 1.1),
      null,
      WET,
      { ref: AX, caps: "top" },
    );
    if (top > SEA + 1.9) {
      conc.prism(
        new V(x, SEA + 1.9, 0),
        new V(x, top, 0),
        rect(2.4, 7.4, 1.1),
        rect(2.4, 8.2, 1.1),
        PIER,
        { ref: AX },
      );
      conc.box(x, top + 0.18, 0, 3.2, 0.36, 9.6, PIER);
      for (const z of [-3, 3])
        steel.box(x, top + 0.42, z, 0.8, 0.12, 0.8, DARK_STEEL);
    }
    for (let i = 0; i < 18; i++)
      rocks.push([
        x + (r() - 0.5) * 10,
        SEA - 0.35 + r() * 0.3,
        (r() - 0.5) * 15,
        0.55 + r() * 0.6,
      ]);
  }

  // ---- Towers (inverted Y) and cable fans ----
  const beaconSpots = [],
    stays = [];
  for (const xt of TOWERS) {
    const hd = deckHeight(xt),
      ya = hd + 38,
      yt = hd + 92,
      foot = 18;
    tow.box(xt, SEA - 1, 0, 18, 3.6, 48, PIER);
    tow.box(xt, SEA + 1.2, 0, 16, 0.8, 46, WET);
    for (const s of [-1, 1]) {
      // Legs from the pile cap to the apex, outside the deck edges.
      tow.prism(
        new V(xt, SEA + 1.6, s * foot),
        new V(xt, ya + 2, s * 1.4),
        rect(7.2, 3.8, 0.6),
        rect(5.4, 2.6, 0.5),
        PALE,
        { ref: AX, uv: 6 },
      );
      // Groove lines down the outer faces.
      tow.prism(
        new V(xt + 3.62, SEA + 3, s * (foot - 0.1)),
        new V(xt + 2.72, ya - 2, s * 1.6),
        rect(0.12, 0.5),
        null,
        [0.7, 0.7, 0.68],
        { ref: AX },
      );
      tow.prism(
        new V(xt - 3.62, SEA + 3, s * (foot - 0.1)),
        new V(xt - 2.72, ya - 2, s * 1.6),
        rect(0.12, 0.5),
        null,
        [0.7, 0.7, 0.68],
        { ref: AX },
      );
    }
    // Cross beam under the deck between the legs.
    const legZ = (y: number) =>
      foot + ((1.4 - foot) * (y - SEA - 1.6)) / (ya + 2 - SEA - 1.6);
    const yb = hd - 2.6,
      zl = legZ(yb);
    tow.box(xt, yb, 0, 6, 2.4, 2 * zl, PALE);
    // Shaft above the apex.
    tow.prism(
      new V(xt, ya - 0.5, 0),
      new V(xt, yt, 0),
      rect(6.2, 5, 0.7),
      rect(4.4, 3.4, 0.5),
      PALE,
      { ref: AX, uv: 6 },
    );
    for (const s of [-1, 1])
      tow.prism(
        new V(xt + s * 3.15, ya + 1, 0),
        new V(xt + s * 2.25, yt - 1, 0),
        rect(0.24, 1.2),
        null,
        [0.78, 0.78, 0.75],
        { ref: AX },
      );
    tow.box(xt, yt + 0.9, 0, 5, 1.8, 4, PALE);
    tow.box(xt, yt + 2.1, 0, 3.6, 0.6, 2.8, [0.75, 0.75, 0.72]);
    steel.tube(new V(xt, yt + 2.4, 0), new V(xt, yt + 8, 0), 0.08, STEEL, 5);
    for (const [dx, dz] of [
      [-1.8, -1.3],
      [1.8, -1.3],
      [-1.8, 1.3],
      [1.8, 1.3],
    ])
      beaconSpots.push(new V(xt + dx, yt + 2.6, dz));
    beaconSpots.push(
      new V(xt, yt + 8.2, 0),
      new V(xt + 3.3, ya, 0),
      new V(xt - 3.3, ya, 0),
    );
    // Cables: CABLES per side and plane, fanning from the shaft to anchors
    // 4 m apart; the top anchor goes to the farthest deck point.
    for (const s of [-1, 1])
      for (const p of [-1, 1])
        for (let k = 0; k < CABLES; k++) {
          const f = k / (CABLES - 1),
            yk = yt - 3 - k * 1.5,
            dx = 12 + (CABLES - 1 - k) * 4,
            xd = xt + s * dx,
            top = new V(xt + s * 1.7, yk, p * 1.2),
            bot = new V(xd, deckHeight(xd) + 0.6, p * 10.25),
            dir = new V().subVectors(top, bot).normalize(),
            rad = 0.055 + 0.035 * (1 - f),
            sleeve = bot.clone().addScaledVector(dir, 2.6);
          stays.push({
            a: sleeve.toArray(),
            b: top.toArray(),
            r: rad,
            sag: 0.02 * top.distanceTo(bot) * 0.1,
          });
          steel.tube(
            bot.clone().addScaledVector(dir, -0.3),
            sleeve,
            rad + 0.045,
            STEEL,
            8,
          );
          steel.tube(
            sleeve,
            bot.clone().addScaledVector(dir, 2.68),
            rad + 0.065,
            DARK_STEEL,
            8,
          );
          conc.box(xd, deckHeight(xd) + 0.4, p * 10.25, 0.7, 0.5, 0.7, PALE);
          steel.tube(
            top.clone().addScaledVector(dir, -0.2),
            top.clone().addScaledVector(dir, 1.0),
            rad + 0.07,
            DARK_STEEL,
            6,
          );
        }
    for (let i = 0; i < 72; i++)
      rocks.push([
        xt + (r() - 0.5) * 26,
        SEA - 0.4 + r() * 0.5,
        (r() < 0.5 ? -1 : 1) * (13 + r() * 16),
        0.7 + r() * 0.8,
      ]);
  }

  // ---- Lamp posts (between cable anchors: x = tower + 3.5 + 7n) ----
  const lampXs = [];
  for (let x = TOWERS[0] + 3.5 + 28 * 12; x > PLAZA_X + 4; x -= 28) {
    if (
      x > SEAWALL_X - 4 ||
      nearTower(x, 10) ||
      Math.abs(x + 70) < 4 ||
      Math.abs(x + 765) < 4
    )
      continue;
    lampXs.push(x);
  }
  for (const x of lampXs) {
    const h = deckHeight(x);
    for (const s of [-1, 1]) {
      const zb = s * 10.05,
        topY = h + 11.5,
        tip = new V(x, h + 11.9, s * 7.6);
      steel.box(x, h + 0.3, zb, 0.5, 0.1, 0.5, DARK_STEEL);
      steel.prism(
        new V(x, h + 0.25, zb),
        new V(x, topY, zb),
        ngon(0.14, 8),
        ngon(0.07, 8),
        STEEL,
        { smooth: true },
      );
      steel.prism(
        new V(x, topY - 0.2, zb),
        tip,
        ngon(0.06, 6),
        ngon(0.045, 6),
        STEEL,
        { smooth: true },
      );
      steel.prism(
        tip.clone().add(new V(0, 0, s * 0.35)),
        tip.clone().add(new V(0, -0.02, -s * 0.5)),
        rect(0.36, 0.16, 0.05),
        rect(0.3, 0.12, 0.04),
        [0.55, 0.57, 0.58],
        { ref: AX },
      );
      lens.quad(
        [
          new V(x - 0.13, tip.y - 0.085, tip.z + s * 0.25),
          new V(x + 0.13, tip.y - 0.085, tip.z + s * 0.25),
          new V(x + 0.13, tip.y - 0.085, tip.z - s * 0.4),
          new V(x - 0.13, tip.y - 0.085, tip.z - s * 0.4),
        ],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        WHITE,
        new V(0, -1, 0),
      );
    }
  }

  // ---- Gantries and roadside signs ----
  const signQuad = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    facing: number,
  ) => {
    // facing +1: face looks towards +X (read by westbound drivers).
    const zl = cz + (facing > 0 ? w / 2 : -w / 2),
      zr = cz - (facing > 0 ? w / 2 : -w / 2);
    sign.quad(
      [
        new V(cx, cy - h / 2, zl),
        new V(cx, cy - h / 2, zr),
        new V(cx, cy + h / 2, zr),
        new V(cx, cy + h / 2, zl),
      ],
      [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ],
      WHITE,
      new V(facing, 0, 0),
    );
  };
  for (const [gx, facing, cz, v0] of [
    [-70, 1, 4.6, 0.75],
    [-765, -1, -4.6, 0.5],
  ]) {
    const h = deckHeight(gx);
    for (const s of [-1, 1]) {
      steel.box(gx, h + 0.35, s * 10.05, 0.9, 0.2, 0.9, DARK_STEEL);
      steel.tube(
        new V(gx, h + 0.3, s * 10.05),
        new V(gx, h + 7.6, s * 10.05),
        0.2,
        STEEL,
        10,
      );
    }
    for (const y of [6.4, 7.4])
      steel.tube(
        new V(gx, h + y, -10.3),
        new V(gx, h + y, 10.3),
        0.11,
        STEEL,
        8,
      );
    for (let z = -10; z < 10; z += 1)
      steel.tube(
        new V(gx, h + 6.4, z),
        new V(gx, h + 7.4, z + 1),
        0.04,
        STEEL,
        4,
      );
    steel.box(gx - facing * 0.12, h + 6.9, cz, 0.12, 2.3, 8.2, DARK_STEEL);
    signQuad(
      0,
      v0,
      1,
      v0 + 0.25,
      gx + facing * 0.01,
      h + 6.9,
      cz,
      8,
      2,
      facing,
    );
  }
  for (const [x, facing, cell] of [
    [-150, 1, 0],
    [-420, 1, 1],
    [-610, -1, 0],
    [-300, -1, 1],
  ]) {
    const h = deckHeight(x),
      z = facing > 0 ? 10.1 : -10.1;
    steel.tube(new V(x, h + 0.25, z), new V(x, h + 3.2, z), 0.05, STEEL, 6);
    signQuad(
      cell * 0.25,
      0.25,
      cell * 0.25 + 0.25,
      0.5,
      x + facing * 0.06,
      h + 3.1,
      z,
      0.9,
      0.9,
      facing,
    );
  }
  // Welcome board at the plaza, chevron boards on the end barrier.
  steel.tube(new V(-780, 0.25, 10.1), new V(-780, 4.6, 10.1), 0.07, STEEL, 6);
  steel.tube(new V(-780, 0.25, 10.4), new V(-780, 4.6, 10.4), 0.07, STEEL, 6);
  signQuad(0, 0, 1, 0.25, -779.94, 4.2, 9.2, 3.6, 0.9, 1);
  for (const z of [-6, 0, 6]) {
    steel.tube(
      new V(X1 - 0.4, 0.8, z),
      new V(X1 - 0.4, 2.2, z),
      0.05,
      STEEL,
      6,
    );
    signQuad(0.5, 0.25, 1, 0.5, X1 - 0.3, 1.9, z, 2.4, 1.2, 1);
  }

  // ---- Plaza walls: jersey barriers ----
  // [height, lateral] so that e1 = UP carries the height.
  const jersey = [
    [0, -0.31],
    [0, 0.31],
    [0.08, 0.31],
    [0.33, 0.18],
    [0.82, 0.075],
    [0.82, -0.075],
    [0.33, -0.18],
    [0.08, -0.31],
  ];
  for (const s of [-1, 1])
    for (let x = X1; x < PLAZA_X - 0.1; x += 4)
      paint.prism(
        new V(x + 0.05, 0, s * 10.91),
        new V(Math.min(x + 3.95, PLAZA_X), 0, s * 10.91),
        jersey,
        null,
        WHITE,
        { ref: UP, alongU: true, uv: 2 },
      );
  for (let z = -11.2; z < 11.2; z += 4)
    paint.prism(
      new V(X1 - 0.31, 0, z + 0.05),
      new V(X1 - 0.31, 0, Math.min(z + 3.95, 11.2)),
      jersey,
      null,
      WHITE,
      { ref: UP, alongU: true, uv: 2 },
    );

  // ---- Causeway rock armour ----
  // Tetrapods heaped in five staggered rows down to below low water. On the
  // Chowpatty side the city end lies on the beach (and stops short of the
  // promenade paving), so those rest on the sand.
  const beach = (x: number, z: number) =>
      z > 0 && x > -92 ? sandY(x, z) : -Infinity,
    spray = [];
  for (const [x0, x1] of CAUSEWAYS)
    for (const side of [-1, 1]) {
      const end = side > 0 && x1 > KERB_X ? KERB_X - 0.6 : x1 - 0.5;
      armour.push(
        ...armourSlope({
          x0: x0 + 0.5,
          x1: end,
          face: WALL_FACE,
          side,
          sea: SEA,
          rnd: r,
          ground: beach,
        }),
      );
      for (let x = x0 + 1; x < end; x += 2.6) {
        const z = side * (WALL_FACE + 3.3 + r() * 1.2);
        if (beach(x, z) < SEA - 0.25) spray.push([x, SEA + 0.15, z, side]);
      }
    }

  // ---- Bandra shore: land, promenade, headland, skyline ----
  const SHORE = PLAZA_X - 1;
  const landPlane = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    nx: number,
    nz: number,
    colour: Colour | ((p: T.Vector3) => Colour),
  ) => {
    const g = new T.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    land.geometry3(g, new T.Matrix4(), colour);
  };
  const ln = valueNoise(4000, 4000, 60, mulberry(4));
  landPlane(-1900, SHORE, NORTH, 1100, -0.06, 60, 60, (p) => {
    const n = ln(p.x + 2000, p.z + 2000),
      g = Math.max(0, n - 0.45) * 1.4;
    return [0.42 - g * 0.15, 0.4 + g * 0.05, 0.36 - g * 0.12];
  });
  // Promenade along the Bandra shore (|z| > 12).
  for (const s of [-1, 1]) {
    landPlane(
      SHORE - 7,
      SHORE,
      s > 0 ? 11.5 : -420,
      s > 0 ? 420 : -11.5,
      -0.02,
      2,
      40,
      [0.72, 0.66, 0.56],
    );
  }
  for (const s of [-1, 1])
    for (let z = 13; z < 420; z += 2.5) {
      steel.box(SHORE - 0.4, 0.55, s * z, 0.05, 1.1, 0.05, STEEL);
      steel.box(SHORE - 0.4, 1.05, s * (z + 1.25), 0.05, 0.05, 2.5, STEEL);
      steel.box(SHORE - 0.4, 0.6, s * (z + 1.25), 0.04, 0.04, 2.5, STEEL);
    }
  for (const s of [-1, 1])
    for (let z = 11.5; z < 430; z += 1.6)
      for (const [dx, y] of [
        [0.8, SEA + 0.8],
        [2.2, SEA + 0.2],
        [3.6, SEA - 0.4],
      ])
        rocks.push([
          SHORE + dx + (r() - 0.5) * 1.2,
          y + (r() - 0.5) * 0.3,
          s * (z + (r() - 0.5) * 1.2),
          0.85 + r() * 0.3,
        ]);
  // Bandra headland (Land's End) with fort ruins.
  {
    const g = new T.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      pn = valueNoise(400, 400, 9, mulberry(8)),
      pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i),
        k = 0.85 + pn(x * 60 + 200, z * 60 + 200) * 0.3;
      pos.setXYZ(
        i,
        x * k,
        y * (0.9 + pn(z * 50 + 100, x * 50 + 100) * 0.25),
        z * k,
      );
    }
    const m = new T.Matrix4().compose(
      new V(-905, -3, -250),
      new T.Quaternion(),
      new V(80, 30, 62),
    );
    land.geometry3(g, m, (p, n) =>
      n.y > 0.75
        ? [0.27, 0.36, 0.2]
        : n.y > 0.45
          ? [0.38, 0.4, 0.27]
          : [0.42, 0.37, 0.31],
    );
    for (let a = 0; a < 6.28; a += 0.5) {
      const x = -905 + Math.cos(a) * 13,
        z = -250 + Math.sin(a) * 11;
      conc.box(x, 25, z, 6.5, 5, 1.6, [0.74, 0.6, 0.45], {
        rotY: -a + Math.PI / 2,
      });
    }
    conc.box(-905, 27, -250, 7, 4, 7, [0.7, 0.57, 0.43]);
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.28,
        d = 15 + r() * 50,
        x = -905 + Math.cos(a) * d,
        z = -250 + Math.sin(a) * d * 0.78;
      tree(
        x,
        30 * Math.sqrt(Math.max(0, 1 - (d / 70) ** 2)) - 3.5,
        z,
        3 + r() * 2.5,
      );
    }
  }

  // Trees and palms (foliage batch).
  function tree(x: number, y: number, z: number, s: number) {
    const g = new T.IcosahedronGeometry(1, 1),
      m = new T.Matrix4().compose(
        new V(x, y + s * 1.2, z),
        new T.Quaternion(),
        new V(s, s * 0.8, s),
      ),
      tone = 0.75 + r() * 0.4;
    fol.geometry3(g, m, (p, n) => [
      0.2 * tone * (0.8 + n.y * 0.3),
      0.33 * tone * (0.8 + n.y * 0.3),
      0.15 * tone,
    ]);
    fol.tube(
      new V(x, y, z),
      new V(x, y + s * 0.9, z),
      s * 0.08,
      [0.3, 0.24, 0.18],
      5,
    );
  }
  function palm(x: number, y: number, z: number, h: number) {
    const lean = new V((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize();
    let p = new V(x, y, z);
    for (let i = 0; i < 4; i++) {
      const q = p
        .clone()
        .addScaledVector(lean, h / 4)
        .add(new V(0, 0, 0));
      lean.lerp(UP, 0.3).normalize();
      fol.tube(p, q, 0.22 - i * 0.03, [0.42, 0.36, 0.28], 6, {
        r2: 0.19 - i * 0.03,
      });
      p = q;
    }
    for (let f = 0; f < 9; f++) {
      const a = (f / 9) * Math.PI * 2 + r(),
        dir = new V(Math.cos(a), 0, Math.sin(a)),
        side = new V(-dir.z, 0, dir.x);
      let prev = p.clone(),
        w0 = 0.05;
      for (let k = 1; k <= 4; k++) {
        const t = k / 4,
          q = p
            .clone()
            .addScaledVector(dir, t * 3.4)
            .add(new V(0, 0.8 * t - 2.1 * t * t, 0)),
          w = 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 0.04,
          c = [0.22 + r() * 0.06, 0.36 + r() * 0.08, 0.14];
        fol.quad(
          [
            prev.clone().addScaledVector(side, -w0),
            prev.clone().addScaledVector(side, w0),
            q.clone().addScaledVector(side, w),
            q.clone().addScaledVector(side, -w),
          ],
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          c,
          UP,
        );
        prev = q;
        w0 = w;
      }
    }
  }
  for (const s of [-1, 1])
    for (let z = 16; z < 400; z += 9 + r() * 4) {
      if (s < 0 && z > 170 && z < 330) continue;
      palm(SHORE - 5, 0, s * z, 7 + r() * 3);
    }
  for (let i = 0; i < 90; i++) {
    const x = SHORE - 15 - r() * 260,
      z = (r() - 0.5) * 900;
    if (Math.abs(z) < 26 || Math.hypot(x + 905, z + 250) < 80) continue;
    r() < 0.5 ? palm(x, 0, z, 8 + r() * 5) : tree(x, 0, z, 3 + r() * 3);
  }

  // Buildings: residential blocks with water tanks, a few glassy towers.
  const tints = [
    [1, 0.97, 0.9],
    [1, 1, 1],
    [1, 0.88, 0.84],
    [0.82, 0.82, 0.8],
    [0.96, 0.92, 0.78],
    [0.86, 0.9, 0.96],
  ];
  const ROOF = [0.5, 0.996];
  function building(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    tint: number[],
    rot: number,
  ) {
    bld.box(x, h / 2, z, w, h, d, tint, { rotY: rot, uv: 12, capUV: ROOF });
    // Parapet + rooftop clutter.
    bld.box(
      x,
      h + 0.5,
      z,
      w * 0.98,
      1,
      d * 0.98,
      tint.map((v) => v * 0.9),
      { rotY: rot, uv: 12, flatUV: ROOF },
    );
    const c = Math.cos(rot),
      sn = Math.sin(rot);
    // Step the residential towers back from the street and vary their
    // rooflines. Use local coordinates so the lift core follows the facade.
    if (h > 36) {
      const variant = Math.floor(Math.abs(x * 3 + z)) % 4;
      const block = (
        dx: number,
        y: number,
        dz: number,
        width: number,
        height: number,
        depth: number,
        shade: number,
        solid = false,
      ) =>
        bld.box(
          x + dx * c + dz * sn,
          y,
          z - dx * sn + dz * c,
          width,
          height,
          depth,
          tint.map((v) => v * shade),
          { rotY: rot, uv: 12, capUV: ROOF, flatUV: solid ? ROOF : null },
        );
      const side = variant % 2 ? -1 : 1;
      const crown = 3 + variant * 3;
      block(
        -side * w * 0.095,
        h + crown * 0.5,
        0,
        w * 0.68,
        crown,
        d * 0.72,
        0.76,
      );
      block(
        -side * w * 0.095,
        h + crown + 0.45,
        0,
        w * 0.71,
        0.9,
        d * 0.75,
        0.96,
        true,
      );
      block(
        side * w * 0.39,
        h * 0.5 + 1.7,
        d * 0.11,
        w * 0.23,
        h + 3.4,
        d * 0.4,
        0.52,
        true,
      );
      block(0, h * 0.25, -d * 0.32, w * 1.17, h * 0.5, d * 0.6, 0.7);
      if (variant === 1) {
        for (let j = 0; j < 3; j++)
          block(
            -w * 0.24 + j * w * 0.21,
            h * 0.5,
            d * 0.5,
            1.05,
            h + 2,
            1.43,
            0.96,
            true,
          );
      } else {
        for (let y = 9; y < h - 1; y += variant === 2 ? 6 : 12) {
          block(0, y, 0, w + 1.7, 0.78, d + 1.7, 1.04, true);
          block(0, y - 0.78, 0, w + 0.26, 0.86, d + 0.26, 0.38, true);
        }
      }
    }
    for (let i = 0; i < 1 + r() * 3; i++) {
      const ox = (r() - 0.5) * w * 0.6,
        oz = (r() - 0.5) * d * 0.6,
        sz = 2 + r() * 3;
      bld.box(
        x + ox * c + oz * sn,
        h + sz / 2,
        z - ox * sn + oz * c,
        sz,
        sz,
        sz,
        [0.55, 0.53, 0.5],
        { rotY: rot, flatUV: ROOF },
      );
    }
    if (r() < 0.6)
      steel.tube(
        new V(x, h, z),
        new V(x, h + 4 + r() * 4, z),
        0.06,
        DARK_STEEL,
        4,
        { caps: false },
      );
  }
  function skyline(
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    n: number,
    near: number,
    far: number,
    skip: (x: number, z: number) => boolean,
  ) {
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0),
        z = z0 + r() * (z1 - z0);
      if (skip(x, z)) continue;
      const depth = (x0 - x) / (x0 - x1 || 1),
        tall = Math.abs(z) > 220 && r() < 0.1,
        h = tall ? 55 + r() * 60 : near + r() * (far - near) * (0.4 + depth),
        w = tall ? 18 + r() * 12 : 14 + r() * 26,
        d = tall ? 18 + r() * 12 : 12 + r() * 22,
        tint = (
          tall && r() < 0.5
            ? [0.62, 0.72, 0.82]
            : tints[Math.floor(r() * tints.length)]
        ).map(
          (v, _, a, k = 0.7 + ((((x * 7.3 + z * 3.1) % 1) + 1) % 1) * 0.28) =>
            v * k,
        );
      building(x, z, w, d, h, tint, (r() - 0.5) * 0.4);
    }
  }
  const clearOfLanding = (x: number, z: number) =>
    (Math.abs(z) < 34 && x > -1180) ||
    Math.hypot(x + 905, z + 250) < 90 ||
    (open && z < NORTH + 20);
  skyline(SHORE - 30, SHORE - 140, -700, 700, 70, 9, 28, clearOfLanding);
  skyline(SHORE - 140, -1650, -950, 950, 170, 25, 75, clearOfLanding);
  // Mahim shore across the bay (-z side).
  if (!open) {
    landPlane(-1700, -120, -1500, -640, -0.7, 24, 12, () => [0.36, 0.37, 0.32]);
    for (let x = -140; x > -1680; x -= 6 + r() * 6)
      tree(x, -0.9, -640 - r() * 8, 3 + r() * 1.5); // mangrove fringe
    skyline(-160, -1600, -680, -980, 140, 12, 60, () => false);
  }

  // Fishing boats moored off the link.
  for (let i = 0; i < 9; i++) {
    const x = -120 - r() * 650,
      z = (r() < 0.65 ? 1 : -1) * (40 + r() * 260),
      a = r() * Math.PI,
      hull = [
        [1.1, -1.3],
        [-0.1, -0.5],
        [-0.1, 0.5],
        [1.1, 1.3],
      ],
      dir = new V(Math.cos(a), 0, Math.sin(a)),
      A = new V(x, SEA, z).addScaledVector(dir, -4.5),
      B = new V(x, SEA, z).addScaledVector(dir, 3.5),
      paintC = [
        [0.15, 0.35, 0.7],
        [0.75, 0.2, 0.15],
        [0.15, 0.55, 0.35],
        [0.9, 0.75, 0.2],
      ][i % 4];
    land.prism(A, B, hull, null, paintC, { ref: UP });
    land.prism(
      B,
      B.clone()
        .addScaledVector(dir, 1.8)
        .add(new V(0, 0.5, 0)),
      hull,
      hull.map(([y, lat]) => [y + 0.2, lat * 0.15]),
      paintC,
      { ref: UP },
    );
    land.box(x - dir.x, SEA + 1.7, z - dir.z, 2.2, 1.3, 2, [0.9, 0.88, 0.82], {
      rotY: -a,
    });
    steel.tube(
      new V(x + dir.x * 1.5, SEA + 1, z + dir.z * 1.5),
      new V(x + dir.x * 1.5, SEA + 6.5, z + dir.z * 1.5),
      0.06,
      [0.4, 0.32, 0.25],
      4,
    );
    for (let f = 0; f < 3; f++)
      fol.quad(
        [
          new V(x + dir.x * 1.5, SEA + 6.3 - f * 0.6, z + dir.z * 1.5),
          new V(x + dir.x * 2.5, SEA + 6.2 - f * 0.6, z + dir.z * 2.5),
          new V(x + dir.x * 2.5, SEA + 5.9 - f * 0.6, z + dir.z * 2.5),
          new V(x + dir.x * 1.5, SEA + 5.9 - f * 0.6, z + dir.z * 1.5),
        ],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        [
          [0.9, 0.4, 0.1],
          [0.95, 0.85, 0.2],
          [0.8, 0.15, 0.2],
        ][f],
        UP,
      );
  }

  // ---- Assemble ----
  const add = (
    b: Batch,
    mat: T.Material,
    o?: { cast?: boolean; receive?: boolean; srgb?: boolean },
  ) => {
    if (!b.count) return null;
    const m = b.mesh(mat, o);
    group.add(m);
    return m;
  };
  const meshes: Record<string, any> = {
    road: add(road, mats.road, { cast: false }),
    plaza: add(plaza, mats.plaza, { cast: false }),
    decal: add(decal, mats.decal, { cast: false }),
    concrete: add(conc, mats.concrete),
    tower: add(tow, mats.tower),
    steel: add(steel, mats.steel),
    paint: add(paint, mats.paint),
    lens: add(lens, mats.lens, { cast: false, receive: false }),
    reflector: add(refl, mats.reflector, { cast: false }),
    sign: add(sign, mats.sign),
    building: add(bld, mats.building, { cast: false, receive: false }),
    land: add(land, mats.land, { cast: false, srgb: true }),
    foliage: add(fol, mats.foliage, {
      cast: false,
      receive: false,
      srgb: true,
    }),
  };
  if (meshes.decal) meshes.decal.renderOrder = 1;
  meshes.cable = createCableMesh(stays, mats.cable);
  group.add(meshes.cable);
  for (const p of beaconSpots)
    beacon.box(p.x, p.y, p.z, 0.45, 0.45, 0.45, WHITE);
  meshes.beacon = add(beacon, mats.beacon, { cast: false, receive: false });
  // Concrete tetrapods, as armour the Mumbai sea faces: the causeway armour
  // in full detail (in ~40 m chunks so it culls and casts shadows cheaply),
  // pier and shore heaps seen from afar in a lighter cut.
  {
    const m = new T.Matrix4(),
      q = new T.Quaternion(),
      e = new T.Euler(),
      c = new T.Color(),
      p = new V(),
      k = new V();
    const instanced = (
      geometry: T.BufferGeometry,
      list: number[][],
      cast: boolean,
    ) => {
      const im = new T.InstancedMesh(geometry, mats.rock, list.length);
      list.forEach(([x, y, z, s], i) => {
        q.setFromEuler(e.set(r() * 6.28, r() * 6.28, r() * 6.28));
        im.setMatrixAt(i, m.compose(p.set(x, y, z), q, k.set(s, s, s)));
        const v = 0.78 + r() * 0.34,
          t = r() * 0.05;
        im.setColorAt(i, c.setRGB(v * (1 + t), v, v * (0.97 - t)));
      });
      im.castShadow = cast;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
      return im;
    };
    const chunks = new Map();
    for (const a of armour) {
      const key = Math.floor(a[0] / 40) * 2 + (a[2] > 0 ? 1 : 0);
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key).push(a);
    }
    const fine = tetrapodGeometry();
    meshes.armour = [...chunks.values()].map((list: number[][]) =>
      instanced(fine, list, true),
    );
    meshes.rocks = instanced(
      tetrapodGeometry({ sides: 7, fine: false }),
      rocks,
      false,
    );
    meshes.spray = createSpray(spray);
    group.add(meshes.spray);
  }
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  scene.add(group);

  return {
    height: seaLinkHeight,
    clear: seaLinkClear,
    update(dt: number, time: number) {
      // Medium-intensity obstacle lights: 40 flashes a minute.
      const ph = (time * (40 / 60)) % 1;
      mats.beacon.emissiveIntensity =
        ph < 0.35 ? 4 * Math.sin((ph / 0.35) * Math.PI) + 0.15 : 0.15;
      meshes.spray.material.uniforms.time.value = time;
    },
    spawn: { ...SPAWN },
    lanes: LANES,
    towers: TOWERS,
    plaza: {
      x0: X1,
      x1: PLAZA_X,
      half: PLAZA_HALF,
      turn: { x: PLAZA_X - 22, z: 0 },
    },
    haze,
    group,
    meshes,
    materials: mats,
  };
}
