// Gateway of India, Apollo Bunder plaza, Taj Mahal Palace hotel, landing
// steps, jetty, ferries and pigeons. Metres, on its own axes: world/sites.ts
// turns it round to face the harbour.
//
//   x  -125 (open sea) .. -13 (the city's side),  z  -245 .. -18
//   sea y = -1.55, plaza y = 0.14, camera yaw 0 looks -Z.
//
// Layout (plan, +z towards the bottom of this sketch):
//
//   z=-245  ┌ Taj Mahal Palace (x -48..-16, z -242..-184), forecourt to x -60
//           │ bay water x<-60 with the floating jetty and moored ferries
//   z=-178  ├ landing steps (x -96..-64) down to the jetty pontoon
//   z=-160  │ Gateway (x -96..-64, z -169..-151, plinth to 0.59)
//           │ Apollo Bunder plaza x -100..-13 (sea wall + balustrade at x=-100)
//   z=-24   └ north balustrade
//
// Everything static is merged into one mesh per material; repeated props
// (balusters, lamps, boats, pigeons) are InstancedMeshes.
import * as T from "three";
import { finished } from "../render/texture-budget.ts";
import { POLE, seeThrough } from "../render/see-through.ts";
import { cartCanopy, canvasDye } from "../world/cart-canopy.ts";
import { windDepth } from "../render/breeze.ts";
import { treeGeometry, treeMaterials } from "../world/trees.ts";
import { createPigeons } from "./pigeons.ts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { JEEP, JEEP_RECT, POSTS, policeJeep } from "./gateway-police.ts";
import { patchShader } from "../render/patch-shader.ts";
import { siteGLSL } from "../render/site-glsl.ts";
import { GATEWAY, toMapX, toMapZ } from "../world/sites.ts";
import type { XZ } from "../types/vehicles.ts";

export const SEA = -1.55;
export const PLAZA = 0.14;
const PI = Math.PI;

// ─────────────────────────────── layout data ───────────────────────────────
// Rects are [x0, x1, z0, z1].
const inRect = (r: number[], x: number, z: number, m = 0) =>
  x >= r[0] - m && x <= r[1] + m && z >= r[2] - m && z <= r[3] + m;

export const GATE = { x: -80, z: -160, y: 0.59 };
export const LAND = [
  [-100, -13, -178, -24], // Apollo Bunder plaza
  [-60, -13, -245, -178], // Taj forecourt and hotel site
];
const PLINTH: [rect: number[], top: number][] = [
  [[-98, -62, -172, -148], 0.29],
  [[-97, -63, -171, -149], 0.44],
  [[-96, -64, -170, -150], 0.59],
];
export const STEPS = { x0: -96, x1: -64, z0: -178, run: 1.2, rise: 0.28, n: 5 };
export const PONTOON_Y = -1.12;
export const PONTOON = [
  [-83, -77, -212, -184],
  [-90, -70, -216, -212],
];
export const OPENINGS = [
  [-172, -164],
  [-88, -80],
];
/** The balustrade between them, along the street. */
const STREET_WALLS = [
  [-245, -172],
  [-164, -88],
  [-80, -24],
];
const TAJ = [-48.2, -16, -242, -184];
const ANNEX = [-37.6, -16.5, -184.1, -149.5];

/** An arched opening in a facade. */
interface Opening {
  u: number; // m along the wall
  a: number; // half width
  hs: number; // springing height
  cx: number;
  n: number; // recessed orders
  y0: number;
  blind?: number; // closed with a panel
}

// Collision solids: rects [x0,x1,z0,z1] and circles [x,z,r].
const solidRects: number[][] = [];
const solidCircles: number[][] = [];
{
  // Gateway: four piers around the cross-shaped passage (8 m along z, 4 m along x).
  for (const [x0, x1] of [
    [-96.1, -84],
    [-76, -63.9],
  ])
    for (const [z0, z1] of [
      [-169.8, -162],
      [-158, -150.2],
    ])
      solidRects.push([x0, x1, z0, z1]);
  solidRects.push(TAJ, ANNEX);
  // Balustrades along every water edge.
  solidRects.push([-100, -99.45, -178, -24]); // west
  solidRects.push([-100, -13.4, -24.55, -24]); // north
  solidRects.push([-100, -96, -178, -177.45]); // bay edge, west of steps
  solidRects.push([-64, -60, -178, -177.45]); // bay edge, east of steps
  solidRects.push([-60, -59.45, -245, -178]); // Taj forecourt sea wall
  solidRects.push([-60, -13, -245, -244.45]); // south boundary
  // The same along the street, with two ways in.
  for (const [z0, z1] of STREET_WALLS) solidRects.push([-13.3, -12.7, z0, z1]);
  // Step cheek walls.
  solidRects.push([-96.45, -96, -184.2, -177.5]);
  solidRects.push([-64, -63.55, -184.2, -177.5]);
}
// Props (also used to build visuals).
export const LAMPS: Vec3[] = [];
for (let z = -170; z <= -32; z += 13.8) LAMPS.push([-99.72, z, 1]);
for (let x = -86; x <= -20; x += 13.2) LAMPS.push([x, -24.28, 0]);
for (let z = -238; z <= -186; z += 13) LAMPS.push([-59.72, z, 1]);
LAMPS.push([-96.25, -177.7, 2], [-63.75, -177.7, 2]);
for (const [x, z] of [
  [-99, -147],
  [-61, -147],
  [-61, -173],
  [-42, -150],
  [-42, -110],
  [-42, -70],
  [-70, -60],
])
  LAMPS.push([x, z, 3]);
for (const [x, z] of LAMPS) solidCircles.push([x, z, 0.3]);

export const CARTS = [
  [-82.4, -101.7, -0.4],
  [-71, -127, -0.22],
  [-52.5, -146, 0.35],
  [-58, -124, 0.4],
  [-41, -136, -0.9],
  [-72, -92, 1.2],
  [-30, -60, 0.1],
  [-52, -186, 1.6],
];
for (const [x, z] of CARTS) solidCircles.push([x, z, 1.15]);
export const BARRIERS = [
  // [x, z, yaw, modules]
  [-97.2, -141, 0, 22],
  [-86.4, -92.1, 0, 3],
  [-90, -146.2, PI / 2, 3],
];
for (const [x, z, yaw, n] of BARRIERS) {
  const len = n * 2.3;
  if (Math.abs(yaw) < 0.1) solidRects.push([x - 0.3, x + 0.3, z, z + len]);
  else solidRects.push([x, x + len, z - 0.3, z + 0.3]);
}
// x, z, species, horizontal scale. Reserve the widest crowns for the plaza.
export const TREES: [x: number, z: number, kind: string, scale: number][] = [
  [-53, -196, "badam", 0.96],
  [-53, -213, "gulmohar", 0.89],
  [-53, -230, "copperpod", 0.95],
  [-20, -40, "rain", 1.06],
  [-20, -60, "gulmohar", 1],
  [-40, -146, "badam", 0.9],
];
for (const [x, z] of TREES) solidCircles.push([x, z, 1.35]);
export const BENCHES = [
  [-56.5, -204.5, PI / 2],
  [-56.5, -221.5, PI / 2],
  [-56.5, -237, PI / 2],
  [-60, -27, PI],
  [-40, -27, PI],
  [-96.6, -60, -PI / 2],
  [-96.6, -86.2, -PI / 2],
];
for (const [x, z, yaw] of BENCHES)
  solidRects.push(
    Math.abs(Math.sin(yaw)) > 0.5
      ? [x - 0.4, x + 0.4, z - 1.1, z + 1.1]
      : [x - 1.1, x + 1.1, z - 0.4, z + 0.4],
  );
const BOOTH = [-58.6, -55.4, -175.6, -172.4];
solidRects.push(BOOTH, JEEP_RECT);
const FLAG = [-98, -175.5];
solidCircles.push([FLAG[0], FLAG[1], 0.35]);

// ───────────────────────────── ground queries ──────────────────────────────
/** Walkable ground height at (x, z); SEA where there is only water. */
export function height(x: number, z: number) {
  for (let i = PLINTH.length; i--;)
    if (inRect(PLINTH[i][0], x, z)) return PLINTH[i][1];
  const s = STEPS;
  if (x >= s.x0 && x <= s.x1 && z < s.z0 && z >= s.z0 - s.run * s.n) {
    const k = Math.min(s.n, Math.floor((s.z0 - z) / s.run) + 1);
    return PLAZA - s.rise * k;
  }
  for (const r of PONTOON) if (inRect(r, x, z)) return PONTOON_Y;
  for (const r of LAND) if (inRect(r, x, z)) return PLAZA;
  if (x > -13) return PLAZA; // promenade beyond our edge
  return SEA;
}

const inOpening = (z: number, m = 0) =>
  OPENINGS.some(([a, b]) => z >= a + m && z <= b - m);
function walkable(x: number, z: number) {
  if (x > -13.38) return x > -12.62 || inOpening(z);
  if (x < -125 || z > -18 || z < -245) return false;
  return height(x, z) > SEA + 0.2;
}

/** True when a body of radius r can stand at (x, z). */
export function clear(x: number, z: number, r = 0.35) {
  if (x - r > -12.62) return true; // fully on the promenade: not ours
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * 2 * PI,
      d = i === 8 ? 0 : r;
    if (!walkable(x + Math.cos(a) * d, z + Math.sin(a) * d)) return false;
  }
  for (const [x0, x1, z0, z1] of solidRects)
    if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) {
      const dx = Math.max(x0 - x, 0, x - x1),
        dz = Math.max(z0 - z, 0, z - z1);
      if (dx * dx + dz * dz < r * r) return false;
    }
  for (const [cx, cz, cr] of solidCircles)
    if ((x - cx) ** 2 + (z - cz) ** 2 < (r + cr) ** 2) return false;
  return true;
}

/** Nothing solid in the way of a swimmer, or of stepping off the quay. */
export function swim(x: number, z: number, r = 0.35) {
  for (const [x0, x1, z0, z1] of solidRects) {
    const dx = Math.max(x0 - x, 0, x - x1),
      dz = Math.max(z0 - z, 0, z - z1);
    if (dx * dx + dz * dz < r * r) return false;
  }
  return !solidCircles.some(
    ([cx, cz, cr]) => (x - cx) ** 2 + (z - cz) ** 2 < (r + cr) ** 2,
  );
}

const yawTo = (x: number, z: number, tx: number, tz: number) =>
  Math.atan2(-(tx - x), -(tz - z));
export const SPAWN = {
  x: -93,
  z: -90,
  yaw: yawTo(-93, -90, -80, -160) - 0.023,
};

// Deterministic pedestrian anchors in the busy spots of the plaza.
let seed = 1911;
const rnd = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
export const PEOPLE = (() => {
  const out: { x: number; z: number; yaw: number; role?: string }[] = [];
  // Constables first so the visitors keep their distance.
  for (const [x, z, fx, fz] of POSTS)
    out.push({ x, z, yaw: +yawTo(x, z, fx, fz).toFixed(3), role: "police" });
  const tryAdd = (x: number, z: number, yaw: number) => {
    if (!clear(x, z, 0.55)) return;
    if (out.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 1.4)) return;
    out.push({ x: +x.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(3) });
  };
  const cluster = (
    cx: number,
    cz: number,
    rad: number,
    n: number,
    face?: (x: number, z: number) => number,
  ) => {
    for (let i = 0; i < n * 3 && n > 0; i++) {
      const a = rnd() * 2 * PI,
        d = Math.sqrt(rnd()) * rad,
        x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d,
        before = out.length;
      tryAdd(x, z, face ? face(x, z) : rnd() * 2 * PI - PI);
      if (out.length > before) n--;
    }
  };
  const atGate = (x: number, z: number) => yawTo(x, z, GATE.x, GATE.z);
  // Small groups of visitors give the waterside and the cart a sense of scale.
  for (const [x, z] of [
    [-96, -95.6],
    [-95.1, -96.8],
    [-94.8, -95.3],
    [-96.3, -101.2],
    [-95, -104],
    [-93, -108.3],
    [-92, -108.1],
    [-85.7, -96.1],
    [-85.7, -94.3],
    [-84.1, -101.2],
    [-82.6, -103.3],
  ]) {
    tryAdd(x, z, yawTo(x, z, x < -92 ? -98 : -86, -99));
  }
  cluster(-88, -128, 8, 8);
  cluster(-80, -141, 7, 9, atGate); // photographers in front of the arch
  cluster(-62, -128, 6, 6); // round the pigeons
  cluster(-80, -174.5, 6, 6, (x, z) => yawTo(x, z, x, -190)); // top of the steps
  cluster(-66, -110, 9, 6);
  cluster(-45, -100, 12, 6);
  cluster(-40, -160, 10, 5);
  cluster(-80, -40, 12, 4);
  cluster(-55, -200, 4, 3, (x, z) => yawTo(x, z, -80, z));
  for (let z = -165; z < -40; z += 9.7) tryAdd(-98.6, z + rnd() * 3, PI / 2);
  for (let x = -94; x < -20; x += 14) tryAdd(x + rnd() * 3, -25.2, PI);
  for (let z = -205; z > -230; z -= 2.6)
    tryAdd(-80 + (z % 2 ? 1.6 : -1.6), z, rnd() * 6);
  for (const [x, z] of CARTS)
    tryAdd(x + 1.7, z + 0.6, yawTo(x + 1.7, z + 0.6, x, z));
  return out;
})();

// ───────────────────────────── geometry helpers ─────────────────────────────
const _q = new T.Quaternion(),
  _e = new T.Euler(),
  _v = new T.Vector3(),
  _s = new T.Vector3();
function M(
  x = 0,
  y = 0,
  z = 0,
  ry = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  rz = 0,
) {
  return new T.Matrix4().compose(
    _v.set(x, y, z),
    _q.setFromEuler(_e.set(rx, ry, rz, "YXZ")),
    _s.set(sx, sy, sz),
  );
}
const mul = (A: T.Matrix4, B: T.Matrix4) => A.clone().multiply(B);

// Assign UVs in metres from world position. Per triangle (geometry is
// non-indexed): floors/roofs project on xz, walls run u along the wall's own
// horizontal tangent so slanted faces (octagons, domes) are not stretched.
const _a = new T.Vector3(),
  _b = new T.Vector3(),
  _c = new T.Vector3();
function worldUV(g: T.BufferGeometry) {
  const p = g.attributes.position.array,
    uv = g.attributes.uv.array;
  for (let i = 0; i < p.length; i += 9) {
    _a.fromArray(p, i);
    _b.fromArray(p, i + 3).sub(_a);
    _c.fromArray(p, i + 6).sub(_a);
    _b.cross(_c);
    const len = _b.length() || 1,
      nx = _b.x / len,
      ny = _b.y / len,
      nz = _b.z / len,
      h = Math.hypot(nx, nz);
    for (let k = 0; k < 3; k++) {
      const o = i + k * 3,
        j = (o / 3) * 2;
      if (Math.abs(ny) > 0.72 || h < 1e-6)
        ((uv[j] = p[o]), (uv[j + 1] = -p[o + 2]));
      else ((uv[j] = (p[o] * -nz + p[o + 2] * nx) / h), (uv[j + 1] = p[o + 1]));
    }
  }
}

// Boxes of different materials often end in one plane, where the two would
// flicker through each other. Each material stands 2 mm prouder than the one
// before it, so the finer work is always the one that shows.
const LAYERS = [
  "lobby",
  "window",
  "dark",
  "facade",
  "basalt",
  "stone",
  "trim",
  "carve",
];
const proud = (material: string) =>
  0.002 * Math.max(0, LAYERS.indexOf(material));

class Batch {
  declare parts: T.BufferGeometry[];

  /** How far its boxes stand out beyond their size, in metres. */
  declare proud: number;

  declare world: boolean;
  declare colors: boolean;

  constructor({ world = true, colors = false, proud = 0 } = {}) {
    this.parts = [];
    this.proud = proud;
    this.world = world;
    this.colors = colors;
  }
  add(
    geo: T.BufferGeometry,
    m: T.Matrix4 | undefined = undefined,
    { world = this.world, color }: { world?: boolean; color?: number } = {},
  ) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes))
      if (!["position", "normal", "uv", "color"].includes(k))
        g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    if (!g.attributes.uv)
      g.setAttribute(
        "uv",
        new T.BufferAttribute(new Float32Array(count * 2), 2),
      );
    if (m) g.applyMatrix4(m);
    if (world) worldUV(g);
    if (this.colors) {
      if (!g.attributes.color || color) {
        const c = new T.Color(color ?? 0xffffff),
          a = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) a.set([c.r, c.g, c.b], i * 3);
        g.setAttribute("color", new T.BufferAttribute(a, 3));
      }
    } else if (g.attributes.color) g.deleteAttribute("color");
    this.parts.push(g);
    return this;
  }
  box(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    F?: T.Matrix4,
    opt?: { world?: boolean; color?: number },
  ) {
    const more = 2 * this.proud;
    const g = new T.BoxGeometry(x1 - x0 + more, y1 - y0 + more, z1 - z0 + more);
    const m = M((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, F ? mul(F, m) : m, opt);
  }
  geometry() {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
}

// Two-centred (pointed) arch. Half span a, springing height hs, arc centres at
// ±cx from the axis (cx < 0 → pointed). Returns right springing → apex → left.
function archPts(u0: number, a: number, hs: number, cx: number, n = 10) {
  const R = a - cx,
    th = Math.acos(Math.min(1, -cx / R)),
    pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (th * i) / n;
    pts.push([u0 + cx + R * Math.cos(t), hs + R * Math.sin(t)]);
  }
  for (let i = n - 1; i >= 0; i--) {
    const t = (th * i) / n;
    pts.push([u0 - cx - R * Math.cos(t), hs + R * Math.sin(t)]);
  }
  return pts;
}
const archApex = (a: number, hs: number, cx: number) =>
  hs + Math.sqrt((a - cx) ** 2 - cx * cx);
// Half-width of an arch opening at height y (null when above the apex).
function archHalf(a: number, hs: number, cx: number, y: number) {
  if (y <= hs) return a;
  const R = a - cx,
    d = R * R - (y - hs) ** 2;
  if (d <= 0) return null;
  const h = cx + Math.sqrt(d);
  return h > 0 ? h : null;
}
const toV2 = (pts: number[][]) => pts.map(([x, y]) => new T.Vector2(x, y));
function archFill(u0: number, a: number, hs: number, cx: number, y0: number) {
  return new T.Shape(
    toV2([[u0 + a, y0], ...archPts(u0, a, hs, cx), [u0 - a, y0]]),
  );
}
function archRing(
  u0: number,
  a1: number,
  a2: number,
  hs: number,
  cx: number,
  y0: number,
) {
  const outer = archPts(u0, a2, hs, cx),
    inner = archPts(u0, a1, hs, cx).reverse();
  return new T.Shape(
    toV2([
      [u0 + a2, y0],
      ...outer,
      [u0 - a2, y0],
      [u0 - a1, y0],
      ...inner,
      [u0 + a1, y0],
    ]),
  );
}
const extrude = (shape: T.Shape, depth: number, seg = 6) =>
  new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: seg,
  });

// Tube following an arch (label moulding), with short drops below springing.
function archTube(
  u0: number,
  a: number,
  hs: number,
  cx: number,
  w: number,
  r: number,
  drop = 0.5,
) {
  const pts = archPts(u0, a, hs, cx, 14).map(
    ([x, y]) => new T.Vector3(x, y, w),
  );
  pts.unshift(new T.Vector3(u0 + a, hs - drop, w));
  pts.push(new T.Vector3(u0 - a, hs - drop, w));
  const path = new T.CurvePath() as T.CurvePath<T.Vector3>;
  for (let i = 1; i < pts.length; i++)
    path.add(new T.LineCurve3(pts[i - 1], pts[i]));
  return new T.TubeGeometry(path, pts.length * 2, r, 6, false);
}

function lathe(profile: number[][], seg = 16, smooth = 0) {
  let pts = profile.map(([r, y]) => new T.Vector2(r, y));
  if (smooth) pts = new T.SplineCurve(pts).getPoints(smooth);
  return new T.LatheGeometry(pts, seg);
}
const onionProfile = (r: number, h: number) => [
  [r * 0.96, 0],
  [r * 1.07, h * 0.16],
  [r * 1.04, h * 0.34],
  [r * 0.82, h * 0.56],
  [r * 0.46, h * 0.77],
  [r * 0.16, h * 0.92],
  [r * 0.03, h],
];
const finialProfile = [
  [0.001, 0],
  [0.28, 0],
  [0.3, 0.12],
  [0.12, 0.24],
  [0.22, 0.42],
  [0.08, 0.62],
  [0.13, 0.78],
  [0.04, 0.95],
  [0.03, 1.7],
  [0.001, 1.85],
];
function scaleUV(g: T.BufferGeometry, su: number, sv: number) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

// Stepped Indo-Saracenic merlon, base at y=0, depth along z centred.
const merlonShape = (s: number) =>
  new T.Shape(
    toV2(
      [
        [-0.3, 0],
        [0.3, 0],
        [0.3, 0.32],
        [0.2, 0.32],
        [0.2, 0.55],
        [0.09, 0.55],
        [0.0, 0.78],
        [-0.09, 0.55],
        [-0.2, 0.55],
        [-0.2, 0.32],
        [-0.3, 0.32],
      ].map(([x, y]) => [x * s, y * s]),
    ),
  );

// ───────────────────────────────── materials ────────────────────────────────
function textures() {
  const out: Record<string, T.Texture<HTMLImageElement>> = {};
  if (typeof document === "undefined") return Promise.resolve(out);
  const loader = new T.TextureLoader();
  const list = {
    ashlar: "/gateway/ashlar.jpg",
    bump: "/gateway/ashlar-bump.jpg",
    basalt: "/gateway/basalt.jpg",
    paving: "/plaza.jpg",
    frieze: "/gateway/frieze.jpg",
    jali: "/gateway/jali.png",
    dome: "/gateway/dome.jpg",
    hull: "/gateway/hull.jpg",
    planks: "/gateway/planks.jpg",
    facade: "/gateway/palace.jpg",
    boleroNose: "/gateway/bolero-nose.webp",
    boleroSide: "/gateway/bolero-side.webp",
    boleroRim: "/gateway/bolero-rim.webp",
    boleroRear: "/gateway/bolero-rear.webp",
  };
  return Promise.all(
    Object.entries(list).map(([k, url]) =>
      loader.loadAsync(url).then(
        (t) => {
          t.wrapS = t.wrapT = T.RepeatWrapping;
          t.anisotropy = 8;
          if (k !== "bump") t.colorSpace = T.SRGBColorSpace;
          out[k] = t;
        },
        () => {},
      ),
    ),
  ).then(() => out);
}

// Sea-air weathering on the Gateway's basalt-yellow stone: rain streaks
// hanging from every ledge, a damp band above the plinth and blotchy soot.
const GRIME = `
float gHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(gHash(i),gHash(i+vec2(1,0)),f.x),mix(gHash(i+vec2(0,1)),gHash(i+vec2(1,1)),f.x),f.y);}
vec3 grime(vec3 p,float y){
 float u=p.x+p.z;
 // Streaks: thin columns, strongest just under the cornice bands every ~3.6 m.
 float col=gNoise(vec2(u*3.1,0.))*gNoise(vec2(u*.7,4.));
 float hang=1.-fract((y+.4)/3.6);
 float streak=smoothstep(.35,.8,col)*hang*hang;
 float blot=gNoise(vec2(u*.45,y*.55))*.6+gNoise(vec2(u*1.7,y*1.9))*.4;
 float damp=1.-smoothstep(.0,1.6,y);
 float k=1.-.3*streak-.2*smoothstep(.45,.85,blot)-.22*damp;
 // Soot is cooler than the stone; damp is browner.
 return vec3(k)*mix(vec3(1.),vec3(.93,.95,1.),streak)*mix(vec3(1.),vec3(.95,.9,.84),damp);
}
`;

// The photographs are richer than the buildings are. Salt and sun leave the
// Gateway a pale buff with little between one block and the next, and the
// Taj grey between white dressings, not brick red.
const BUFF = `
  float tone=dot(diffuseColor.rgb,vec3(.3,.59,.11));
  diffuseColor.rgb=mix(diffuseColor.rgb,tone*(masonryP.x>-49.&&masonryP.z<-149.?vec3(1.03,1.,.93):vec3(1.13,.985,.75)),.6)*pow(.24/max(tone,.04),.42);`;
const FADE: Record<string, string> = {
  stone: BUFF,
  trim: BUFF,
  carve: BUFF,
  facade: `
  float tone=dot(diffuseColor.rgb,vec3(.3,.59,.11));
  float brick=smoothstep(.035,.1,diffuseColor.r-1.32*diffuseColor.g);
  diffuseColor.rgb=mix(
    mix(diffuseColor.rgb,tone*vec3(1.02,1.,.97),.8)*1.42,
    (.02+.75*tone)*vec3(1.05,1.,.92),brick);`,
  paving: `
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11)))*vec3(1.05,1.,.9),.34);`,
};

// Break up visible tiling by modulating with the same map at a much larger scale.
function antiTile(
  mat: T.MeshStandardMaterial,
  scale = 0.083,
  lo = 0.8,
  hi = 1.14,
) {
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = patchShader(s.fragmentShader, [
      "#include <map_fragment>",
      `#include <map_fragment>
      #ifdef USE_MAP
        float macro = texture2D(map, vMapUv * ${scale.toFixed(4)} + vec2(.37,.61)).g;
        float macro2 = texture2D(map, vMapUv * ${(scale * 0.31).toFixed(4)} + vec2(.13,.29)).r;
        diffuseColor.rgb *= mix(${lo.toFixed(3)}, ${hi.toFixed(3)}, smoothstep(.15,.85,macro*.6+macro2*.4));
      #endif`,
    ]);
  };
  mat.customProgramCacheKey = () => "antitile" + scale + lo + hi;
  return mat;
}

function materials(tx: Record<string, T.Texture<HTMLImageElement>>) {
  const rep = (
    t: T.Texture<HTMLImageElement>,
    u: number,
    v = u,
    ox = 0,
    oy = 0,
  ) => {
    if (!t) return null;
    const c = t.clone();
    c.repeat.set(u, v);
    c.offset.set(ox, oy);
    c.needsUpdate = true;
    return c;
  };
  const S = (o: T.MeshStandardMaterialParameters) =>
    new T.MeshStandardMaterial(o);
  const m = {
    stone: antiTile(
      S({
        map: rep(tx.ashlar, 1 / 4),
        bumpMap: rep(tx.bump, 1 / 4),
        bumpScale: 0.58,
        color: 0xf2f1e9,
        roughness: 0.9,
      }),
    ),
    trim: S({
      map: rep(tx.ashlar, 1 / 4),
      bumpMap: rep(tx.bump, 1 / 4),
      bumpScale: 0.37,
      color: 0xfffcf4,
      roughness: 0.85,
    }),
    carve: S({
      map: tx.frieze ?? null,
      bumpMap: tx.frieze ?? null,
      bumpScale: 0.11,
      color: 0xf5ebd8,
      roughness: 0.9,
    }),
    jali: S({
      map: rep(tx.jali, 0.68),
      bumpMap: rep(tx.jali, 0.68),
      bumpScale: 0.065,
      alphaTest: 0.5,
      side: T.DoubleSide,
      color: 0xf2e4cf,
      roughness: 0.9,
    }),
    dark: S({ color: 0x1b1611, roughness: 1 }),
    lobby: S({
      color: 0x2a2018,
      emissive: 0x6b4520,
      emissiveIntensity: 0.45,
      roughness: 1,
    }),
    basalt: antiTile(
      S({ map: rep(tx.basalt, 1 / 3), color: 0xe8e4dc, roughness: 0.92 }),
    ),
    wet: S({ map: rep(tx.basalt, 1 / 3), color: 0x6d7357, roughness: 0.55 }),
    paving: antiTile(
      S({
        map: rep(tx.paving, 1 / 3.4, 1 / 5.1),
        bumpMap: rep(tx.paving, 1 / 3.4, 1 / 5.1),
        bumpScale: 0.064,
        color: 0xbfcdd9,
        roughness: 0.79,
      }),
      0.061,
      0.78,
      1.12,
    ),
    band: S({
      map: rep(tx.basalt, 1 / 3),
      color: 0xa8a39b,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    facade: antiTile(
      S({
        map: rep(tx.facade, 1 / 8.4, 1 / 7.2, 0, -5.64 / 7.2),
        color: 0xbabbb9,
        roughness: 0.88,
      }),
      0.17,
      0.86,
      1.08,
    ),
    dome: S({ map: tx.dome ?? null, color: 0xffffff, roughness: 0.7 }),
    gilt: S({ color: 0xc8a050, metalness: 0.75, roughness: 0.35 }),
    iron: seeThrough(
      S({ color: 0x23272a, metalness: 0.55, roughness: 0.5 }),
      POLE,
    ),
    steel: S({ color: 0x9da3a6, metalness: 0.6, roughness: 0.42 }),
    glass: S({
      color: 0xfff1d6,
      emissive: 0xffd49a,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    }),
    hull: S({ map: rep(tx.hull, 1 / 3, 1 / 3), roughness: 0.55 }),
    hullDark: S({ color: 0x1e2b3c, roughness: 0.6 }),
    blue: S({ color: 0x2c5f9c, roughness: 0.5 }),
    window: S({ color: 0x1b2730, metalness: 0.3, roughness: 0.18 }),
    wood: S({ map: rep(tx.planks, 1 / 2), color: 0xd8c2a8, roughness: 0.85 }),
    rubber: S({ color: 0x141414, roughness: 0.9 }),
    orange: S({ color: 0xe2571e, roughness: 0.6 }),
    vcol: S({ vertexColors: true, roughness: 0.75, side: T.DoubleSide }),
    pigeon: S({ vertexColors: true, roughness: 0.85 }),
    soil: S({ map: rep(tx.basalt, 1.3), color: 0x77442b, roughness: 1 }),
    paint: S({ color: 0xffffff, roughness: 0.6 }),
  };
  // Tiles bleached to a dusty terracotta.
  m.dome.onBeforeCompile = (s) => {
    s.fragmentShader = patchShader(s.fragmentShader, [
      "#include <color_fragment>",
      `#include <color_fragment>
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.102,.062),.6);`,
    ]);
  };
  // The camera's local shadow map cannot cover the full 200 m promenade.
  // Derive architectural occlusion from portico depth and cornice overhang.
  for (const key of [
    "stone",
    "carve",
    "trim",
    "jali",
    "paving",
    "band",
    "facade",
  ]) {
    const mat = m[key as keyof typeof m];
    const compile = mat.onBeforeCompile;
    const cacheKey = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => "harbour-ao-" + key + cacheKey;
    mat.onBeforeCompile = (
      s: T.WebGLProgramParametersWithUniforms,
      renderer: T.WebGLRenderer,
    ) => {
      compile.call(mat, s, renderer);
      s.vertexShader =
        `varying vec3 masonryP;\n${siteGLSL(GATEWAY)}\n` +
        patchShader(s.vertexShader, [
          "#include <project_vertex>",
          `
          vec4 localPoint = vec4(transformed,1.);
          #ifdef USE_INSTANCING
            localPoint = instanceMatrix * localPoint;
          #endif
          masonryP = toSite((modelMatrix*localPoint).xyz);
          #include <project_vertex>
        `,
        ]);
      if (key === "facade") {
        // The palace atlas has three bays and two storeys. Restrict the
        // sky tint and curtain colours to dark glazing inside each arch.
        s.fragmentShader = patchShader(s.fragmentShader, [
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          vec2 bay = vMapUv*vec2(3.,2.);
          vec2 uvBay=fract(bay);
          vec2 pane=abs(uvBay-vec2(.5,.52));
          float glass=(1.-smoothstep(.20,.26,pane.x))*
            (1.-smoothstep(.2,.29,pane.y+.35*pane.x))*
            (1.-smoothstep(.028,.074,diffuseColor.r));
          float curtain=gHash(floor(bay)+floor(masonryP.xz*.025));
          vec3 tint=mix(vec3(.013,.025,.034),vec3(.096,.057,.029),smoothstep(.72,.92,curtain));
          diffuseColor.rgb+=glass*tint*(.24+.76*curtain);
          roughnessFactor=mix(roughnessFactor,.26,glass);
          diffuseColor.rgb*=mix(1.,.75,smoothstep(.13,.34,uvBay.y)*(1.-smoothstep(.34,.45,uvBay.y)));`,
        ]);
      }
      if (key === "paving") {
        // Twelve courses per tile. Change the local weathering in broad
        // patches, with dampness lingering longest in the porous joints.
        s.fragmentShader = patchShader(s.fragmentShader, [
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          float row=floor(vMapUv.y*12.);
          float slab=gHash(vec2(floor(vMapUv.x*5.+.5*mod(row,2.)),row));
          float rain=gNoise(masonryP.xz*.27)+.35*gNoise(masonryP.xz*1.2);
          float joint=1.-smoothstep(.027,.12,diffuseColor.g);
          float wet=smoothstep(.77,1.11,rain+.14*joint);
          diffuseColor.rgb *= mix(vec3(.84,.87,.91),vec3(1.12,1.08,1.02),slab)*(1.-.19*wet);
          roughnessFactor=clamp(.72+.18*slab-.34*wet+.12*joint,.38,.97);`,
        ]);
      }
      s.fragmentShader =
        "varying vec3 masonryP;\n" +
        GRIME +
        patchShader(s.fragmentShader, [
          "#include <color_fragment>",
          `#include <color_fragment>
        vec3 gp = abs(masonryP-vec3(-80., .59, -160.));
        float y = masonryP.y - .59;
        ${FADE[key] ?? ""}
        ${key === "paving" ? "" : "if (gp.x < 18. && gp.z < 11.5) diffuseColor.rgb *= grime(masonryP, y);"}
        // Deep arch soffit and graduated shadow down the entrance reveal.
        if(gp.x < 17. && gp.z < 10.5) {
          float recess = min(8.94-gp.z,16.08-gp.x);
          float vault = (1.-smoothstep(12.6,14.3,y))*smoothstep(.01,1.45,recess);
          float ledge = mix(13.94,16.25,1.-smoothstep(6.9,7.5,gp.x));
          float lip = max((1.-smoothstep(.0,1.35,ledge-y))*step(y,ledge),
            (1.-smoothstep(0.,.71,6.3-y))*step(y,6.3));
          float rib = (1.-smoothstep(.5,1.2,abs(gp.x-7.)))*smoothstep(7.7,8.9,gp.z);
          float nose = smoothstep(.10,.82,max(gp.z-8.94,gp.x-16.08));
          diffuseColor.rgb *= (1.-.84*vault)*(1.-lip*(.82-.65*nose))*(1.-.62*rib);
        }
        if(masonryP.x > -49. && masonryP.z < -149. && y>4.6){
          float sill = 1.-smoothstep(.0,.84,mod(5.71-masonryP.y,3.6));
          float alcove = smoothstep(-186.,-181.,masonryP.z) * (1.-smoothstep(-152.,-149.9,masonryP.z));
          diffuseColor.rgb *= (1.-.66*sill)*(1.-.39*alcove);
        }
        if (masonryP.y < .16) {
          // Feathered pavement shadows below the building and railings.
          float farWall = max(-masonryP.x-36.,masonryP.z+150.);
          diffuseColor.rgb *= .54+.46*smoothstep(0.,3.,farWall);
          diffuseColor.rgb *= .57+.43*smoothstep(-99.5,-98.3,masonryP.x);
          float stoneShadow = max(gp.x-15.5,gp.z-8.5);
          diffuseColor.rgb *= .36+.64*smoothstep(.0,4.,stoneShadow);
        }
        `,
        ]);
    };
  }
  return m;
}

// ───────────────────────────── the Gateway itself ───────────────────────────
// Local frame: u along a face, y up from plinth top, w outward from the core.
// Long faces (±z) are 30 m wide, short faces (±x) 16 m.
function buildGateway(B: Record<string, Batch>) {
  const { x: X0, z: Z0, y: Y0 } = GATE;
  const base = M(X0, Y0, Z0);
  const frames = [
    { F: mul(base, M(0, 0, 8)), long: true },
    { F: mul(base, M(0, 0, -8, PI)), long: true },
    { F: mul(base, M(15, 0, 0, PI / 2)), long: false },
    { F: mul(base, M(-15, 0, 0, -PI / 2)), long: false },
  ];
  const SK = 0.9; // skin thickness in front of the core
  const T_ORDER = 0.3;

  // Core masses (local x along the long axis, z across).
  const core = (x0: number, x1: number, y1: number, z0: number, z1: number) =>
    B.stone.box(x0, x1, 0, y1, z0, z1, base);
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [
      [-8, -2],
      [2, 8],
    ]) {
      core(s > 0 ? 7 : -15, s > 0 ? 15 : -7, 14.3, z0, z1); // wing cores
      core(s > 0 ? 4 : -7, s > 0 ? 7 : -4, 19.4, z0, z1); // central piers
    }
    // Cross-passage vault lids (solid above a pointed arch, extruded along x).
    for (const [x0, x1, top] of s > 0
      ? [
          [7, 15, 14.3],
          [4, 7, 19.4],
        ]
      : [
          [-15, -7, 14.3],
          [-7, -4, 19.4],
        ]) {
      const sh = new T.Shape(
        toV2([...archPts(0, 2, 5.0, -0.7), [-2, top], [2, top]]),
      );
      B.stone.add(extrude(sh, x1 - x0), mul(base, M(x0, 0, 0, PI / 2)));
    }
  }
  {
    const sh = new T.Shape(
      toV2([...archPts(0, 4, 8.2, -1.4), [-4, 19.4], [4, 19.4]]),
    );
    B.stone.add(extrude(sh, 16), mul(base, M(0, 0, -8)));
    // Ribbed soffit: transverse ribs under the main vault.
    for (let z = -6; z <= 6; z += 3) {
      const rib = archRing(0, 3.82, 4.0, 8.2, -1.4, 7.7);
      B.trim.add(extrude(rib, 0.35), mul(base, M(0, 0, z - 0.17)));
    }
    // A pierced transom above the harbour end of the passage. Recess
    // the screen between the two faces of its stone frame.
    const screen = mul(base, M(0, 0, -6));
    // Carry the sill on a second pointed arch. Its spring line keeps
    // the whole width of the passage clear at street level.
    const spandrels = new T.Shape(
      toV2([...archPts(0, 4, 3.04, -0.4), [-4, 7.64], [4, 7.64]]),
    );
    B.stone.add(extrude(spandrels, 0.46), mul(screen, M(0, 0, -0.23)));
    B.trim.add(
      extrude(archRing(0, 3.82, 4, 3.04, -0.4, 2.95), 0.64),
      mul(screen, M(0, 0, -0.32)),
    );
    B.trim.add(
      extrude(archRing(0, 3.42, 3.85, 8.2, -1.4, 7.58), 0.46),
      mul(screen, M(0, 0, -0.23)),
    );
    B.trim.box(-4, 4, 7.45, 7.76, -0.29, 0.29, screen);
    B.jali.add(
      new T.ShapeGeometry(archFill(0, 3.44, 8.2, -1.4, 7.73)),
      screen,
      { world: false },
    );
    for (let y = 8.6; y < archApex(3.42, 8.2, -1.4); y += 1.04) {
      const w = archHalf(3.42, 8.2, -1.4, y);
      B.trim.box(-w!, w!, y - 0.068, y + 0.068, -0.1, 0.1, screen);
    }
    for (let i = -2; i <= 2; i++) {
      const x = i * 1.14;
      const top = 8.2 + Math.sqrt(4.82 ** 2 - (Math.abs(x) + 1.4) ** 2);
      B.trim.box(x - 0.073, x + 0.073, 7.76, top, -0.14, 0.14, screen);
    }
  }
  // Roof slabs over cores (slightly lower parapet sits on the skins).
  B.basalt.box(-15, 15, 14.3, 14.38, -8, 8, base);
  B.basalt.box(-7, 7, 19.4, 19.48, -8, 8, base);

  // The bracket bottoms are cut back in steps. Keep the stone noses
  // proud of the dark recess between them, even beyond the shadow map.
  const profile = new T.Shape(
    toV2([
      [0, 0],
      [0, -0.88],
      [-0.14, -0.88],
      [-0.19, -0.7],
      [-0.19, -0.62],
      [-0.33, -0.6],
      [-0.34, -0.51],
      [-0.42, -0.38],
      [-0.57, -0.32],
      [-0.57, -0.22],
      [-0.74, -0.22],
      [-0.74, 0],
    ]),
  );
  const bracket = extrude(profile, 0.24).rotateY(PI / 2);
  function cornice(
    F: T.Matrix4,
    left: number,
    right: number,
    y: number,
    scale: number,
  ) {
    const count = Math.round((right - left) / (0.72 * scale));
    const step = (right - left) / count;
    B.trim.box(
      left,
      right,
      y - 0.95 * scale,
      y - 0.88 * scale,
      SK - 0.13,
      SK + 0.17,
      F,
    );
    for (let i = 0; i < count; i++) {
      const x = left + (i + 0.5) * step;
      B.trim.add(
        bracket,
        mul(F, M(x - 0.12 * scale, y, SK - 0.035, 0, scale, scale, scale)),
      );
      B.trim.box(
        x - 0.21 * scale,
        x + 0.21 * scale,
        y - 0.135 * scale,
        y,
        SK + 0.07,
        SK + 0.77 * scale,
        F,
      );
    }
    B.trim.box(left - 0.08, right + 0.08, y, y + 0.24, 0, SK + 0.94 * scale, F);
    B.trim.box(
      left - 0.11,
      right + 0.11,
      y + 0.24,
      y + 0.33,
      SK - 0.08,
      SK + 1.02 * scale,
      F,
    );
    B.trim.box(
      left,
      right,
      y + 0.33,
      y + 0.43,
      SK - 0.12,
      SK + 0.82 * scale,
      F,
    );
  }

  for (const { F, long } of frames) {
    const W = long ? 15 : 8;
    const mains: Opening[] = long
      ? [{ u: 0, a: 4, hs: 8.2, cx: -1.4, n: 3, y0: 0 }]
      : [{ u: 0, a: 2, hs: 5.0, cx: -0.7, n: 2, y0: 0 }];
    const niches: Opening[] = long
      ? [-11, 11].map((u) => ({
          u,
          a: 0.95,
          hs: 4,
          cx: -0.33,
          n: 2,
          y0: 0,
          blind: 1,
        }))
      : [-5, 5].map((u) => ({
          u,
          a: 0.62,
          hs: 3.4,
          cx: -0.21,
          n: 1,
          y0: 0,
          blind: 1,
        }));
    const windows: Opening[] = long
      ? [-11, 11].map((u) => ({
          u,
          a: 1.3,
          hs: 10,
          cx: -0.45,
          n: 2,
          y0: 7.0,
        }))
      : [
          { u: 0, a: 1.0, hs: 10.2, cx: -0.35, n: 2, y0: 9.2 },
          ...[-5, 5].map((u) => ({
            u,
            a: 0.45,
            hs: 9.4,
            cx: -0.16,
            n: 1,
            y0: 8.1,
          })),
        ];
    const notches = [...mains, ...niches].sort((p, q) => p.u - q.u);
    // Skin outline with notches for ground-level openings, holes for windows.
    const out = [[-W, 0]];
    for (const o of notches) {
      const A = o.a + o.n * T_ORDER;
      out.push([o.u - A, 0], ...archPts(o.u, A, o.hs, o.cx).reverse(), [
        o.u + A,
        0,
      ]);
    }
    out.push([W, 0]);
    if (long)
      out.push(
        [W, 14.3],
        [7, 14.3],
        [7, 19.4],
        [-7, 19.4],
        [-7, 14.3],
        [-W, 14.3],
      );
    else out.push([W, 14.3], [-W, 14.3]);
    const skin = new T.Shape(toV2(out));
    for (const o of windows) {
      const A = o.a + o.n * T_ORDER;
      skin.holes.push(
        new T.Path(
          toV2([
            [o.u + A, o.y0],
            ...archPts(o.u, A, o.hs, o.cx),
            [o.u - A, o.y0],
          ]),
        ),
      );
    }
    B.stone.add(extrude(skin, SK, 8), F);

    // Recessed orders, roll and label mouldings, niche backs and jali.
    for (const o of [...notches, ...windows]) {
      for (let j = 0; j < o.n; j++) {
        const front = SK - 0.24 * (o.n - j);
        const ring = archRing(
          o.u,
          o.a + j * T_ORDER,
          o.a + (j + 1) * T_ORDER,
          o.hs,
          o.cx,
          o.y0,
        );
        B.stone.add(extrude(ring, front), F);
        B.trim.add(
          archTube(o.u, o.a + (j + 1) * T_ORDER, o.hs, o.cx, front, 0.055, 0),
          F,
        );
      }
      const A = o.a + o.n * T_ORDER;
      B.trim.add(
        archTube(
          o.u,
          A + 0.14,
          o.hs,
          o.cx,
          SK + 0.06,
          0.11,
          o.y0 > 0 ? 0.6 : 0.9,
        ),
        F,
      );
      if (o.blind || o.y0 > 0) {
        B.dark.add(
          new T.ShapeGeometry(archFill(o.u, o.a, o.hs, o.cx, o.y0)),
          mul(F, M(0, 0, 0.02)),
        );
      }
      if (o.y0 > 0) {
        B.jali.add(
          new T.ShapeGeometry(archFill(o.u, o.a, o.hs, o.cx, o.y0)),
          mul(F, M(0, 0, 0.3)),
          {
            world: false,
          },
        );
        B.trim.box(
          o.u - A - 0.15,
          o.u + A + 0.15,
          o.y0 - 0.16,
          o.y0,
          0,
          SK + 0.18,
          F,
        ); // sill
        // Projecting ribs divide the perforated screen into bays. Terminate
        // the ribs against the pointed opening, including the short faces.
        if (o.a > 0.7) {
          for (const side of [-1, 1]) {
            const x = o.a * 0.39,
              u = o.u + side * x;
            const top = o.hs + Math.sqrt((o.a - o.cx) ** 2 - (x - o.cx) ** 2);
            B.trim.box(u - 0.048, u + 0.048, o.y0, top, 0.24, 0.45, F);
          }
          for (let y = o.y0 + 0.84; y <= o.hs + 0.4; y += 0.87) {
            const span = archHalf(o.a, o.hs, o.cx, y)!;
            B.trim.box(
              o.u - span,
              o.u + span,
              y - 0.039,
              y + 0.039,
              0.25,
              0.437,
              F,
            );
          }
        }
      } else if (long && !o.blind) {
        // A stepped band of individual projecting voussoirs picks up side
        // light around the main opening. Leave thin mortar joints between.
        const inner = archPts(o.u, A + 0.25, o.hs, o.cx, 18);
        const outer = archPts(o.u, A + 0.54, o.hs, o.cx, 18);
        for (let j = 1; j < inner.length; j++) {
          const corners = toV2([
            inner[j - 1],
            inner[j],
            outer[j],
            outer[j - 1],
          ]);
          const centre = corners
            .reduce((p, q) => p.add(q), new T.Vector2())
            .multiplyScalar(0.25);
          for (const corner of corners) corner.lerp(centre, 0.06);
          const depth = j === 18 || j === 19 ? 0.21 : 0.115;
          B.trim.add(
            extrude(new T.Shape(corners), depth),
            mul(F, M(0, 0, SK - 0.025)),
          );
        }
      }
    }

    // Sandstone lintels and projecting corbel capitals on the main arch.
    if (long) {
      for (let s of [-1, 1]) {
        for (let x of [4.25, 4.58, 4.91]) {
          const u = s * x,
            w = 0.24 + (x - 4.25);
          B.trim.box(u - 0.14, u + 0.14, 8.12, 8.27, w - 0.19, w + 0.1, F);
          B.trim.box(u - 0.17, u + 0.17, 8.27, 8.39, w - 0.16, w + 0.13, F);
          B.trim.box(u - 0.2, u + 0.2, 8.39, 8.45, w - 0.12, w + 0.16, F);
        }
        for (let y = 0.92; y < 6.21; y += 1.08) {
          const u = s * 8.31;
          B.trim.box(u - 0.18, u + 0.18, y, y + 0.12, 0.78, 0.97, F);
        }
      }
      // Broad central inscription panel backed by a stone slab.
      B.stone.box(-5.97, 5.97, 16.69, 19.26, SK - 0.15, SK + 0.13, F);
      for (const y of [16.69, 19.26]) {
        B.trim.box(-6.13, 6.13, y - 0.09, y + 0.09, SK, SK + 0.29, F);
        B.trim.box(-6.13, 6.13, y - 0.17, y + 0.17, SK, SK + 0.21, F);
      }
      for (const s of [-1, 1]) {
        const u = s * 5.96;
        B.trim.box(u - 0.12, u + 0.12, 16.73, 19.2, SK, SK + 0.23, F);
        for (let j = 0; j < 6; j++)
          B.trim.add(
            new T.TorusGeometry(0.135, 0.032, 5, 12),
            mul(F, M(s * 5.58, 17.05 + j * 0.373, SK + 0.161)),
          );
      }
    }
    // Horizontal bands, interrupted by openings.
    const opens = [...notches, ...windows];
    const band = (
      b: Batch,
      y0: number,
      y1: number,
      w0: number,
      w1: number,
      uL = -W - 1.05,
      uR = W + 1.05,
    ) => {
      const ym = (y0 + y1) / 2;
      const cuts = [];
      for (const o of opens) {
        const h = archHalf(o.a + o.n * T_ORDER + 0.25, o.hs, o.cx, ym);
        if (h !== null && ym >= o.y0) cuts.push([o.u - h, o.u + h]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      let u = uL;
      for (const [c0, c1] of cuts) {
        if (c0 > u + 0.05) b.box(u, Math.min(c0, uR), y0, y1, w0, w1, F);
        u = Math.max(u, c1);
      }
      if (uR > u + 0.05) b.box(u, uR, y0, y1, w0, w1, F);
    };
    // Plinth mouldings.
    band(B.stone, 0, 0.55, 0, SK + 0.32);
    band(B.trim, 0.55, 0.72, 0, SK + 0.2);
    // String course at the window sills.
    band(B.trim, 6.3, 6.6, 0, SK + 0.22);
    // Flat coping and linked stone reliefs above the wing cornices.
    const wingSpans = long
      ? [
          [-W - 1.05, -7.9],
          [7.9, W + 1.05],
        ]
      : [[-W - 1.05, W + 1.05]];
    for (const [uL, uR] of wingSpans) {
      B.carve.add(
        scaleUV(new T.PlaneGeometry(uR - uL, 0.8), (uR - uL) / 4, 1),
        mul(F, M((uL + uR) / 2, 13.1, SK + 0.04)),
        { world: false },
      );
      B.trim.box(uL, uR, 12.6, 12.72, 0, SK + 0.12, F);
      cornice(F, uL, uR, 13.95, 0.89);
      B.stone.box(uL, uR, 14.3, 15.15, SK - 0.55, SK - 0.05, F);
      B.carve.add(
        scaleUV(new T.PlaneGeometry(uR - uL - 0.2, 0.6), (uR - uL) / 3.2, 0.75),
        mul(F, M((uL + uR) / 2, 14.72, SK - 0.03)),
        { world: false },
      );
      B.trim.box(uL, uR, 15.1, 15.25, SK - 0.6, SK + 0.12, F);
      const links = Math.round((uR - uL) / 0.53);
      const step = (uR - uL) / links;
      const relief = new T.TorusGeometry(0.244, 0.038, 4, 8);
      for (let i = 0; i < links; i++)
        B.trim.add(
          relief,
          mul(F, M(uL + step * (i + 0.5), 14.72, SK - 0.013, 0, 1.23, 1, 1)),
        );
    }
    if (long) {
      // Central attic: frieze, corbels, cornice and carved parapet.
      B.carve.add(
        scaleUV(new T.PlaneGeometry(14, 0.8), 3.5, 1),
        mul(F, M(0, 15.4, SK + 0.04)),
        {
          world: false,
        },
      );
      B.trim.box(-7.2, 7.2, 14.9, 15.0, 0, SK + 0.12, F);
      cornice(F, -7.35, 7.35, 16.25, 1.06);
      B.trim.box(-7.3, 7.3, 19.4, 19.72, 0, SK + 0.42, F);
      for (let u = -6.6; u <= 6.61; u += 0.4)
        B.stone.add(
          extrude(merlonShape(0.6), 0.36),
          mul(F, M(u, 19.72, SK - 0.4)),
        );
      // Spandrel roundels either side of the main arch.
      for (const s of [-1, 1]) {
        const disc = new T.CircleGeometry(0.72, 24);
        const uv = disc.attributes.uv,
          p = disc.attributes.position;
        for (let i = 0; i < uv.count; i++)
          uv.setXY(
            i,
            0.125 + (p.getX(i) / 0.72) * 0.105,
            0.54 + (p.getY(i) / 0.72) * 0.38,
          );
        B.carve.add(
          disc,
          mul(F, M(s * 5.35, 12.4, SK + 0.05, 0, 0.94, 0.94, 1)),
          { world: false },
        );
        B.trim.add(
          new T.TorusGeometry(0.72, 0.065, 6, 28),
          mul(F, M(s * 5.35, 12.4, SK + 0.05)),
        );
      }
      // Balconies under the wing windows.
      for (const u0 of [-11, 11]) {
        B.trim.box(u0 - 2.1, u0 + 2.1, 6.6, 6.82, 0, SK + 0.85, F);
        for (let k = -1; k <= 1; k++) {
          B.trim.box(
            u0 + k * 1.6 - 0.12,
            u0 + k * 1.6 + 0.12,
            5.9,
            6.6,
            SK,
            SK + 0.25,
            F,
          );
          B.trim.box(
            u0 + k * 1.6 - 0.1,
            u0 + k * 1.6 + 0.1,
            6.2,
            6.6,
            SK + 0.25,
            SK + 0.6,
            F,
          );
        }
        for (let u = u0 - 1.95; u <= u0 + 1.96; u += 0.26)
          B.trim.add(
            new T.CylinderGeometry(0.045, 0.06, 0.55, 6),
            mul(F, M(u, 7.1, SK + 0.72)),
          );
        B.trim.box(u0 - 2.05, u0 + 2.05, 7.38, 7.48, SK + 0.6, SK + 0.84, F);
        for (const s of [-1, 1])
          B.trim.box(
            u0 + s * 2.0 - 0.06,
            u0 + s * 2.0 + 0.06,
            6.82,
            7.38,
            SK,
            SK + 0.84,
            F,
          );
      }
      // Blank panels and inscription tablet between niches and the turrets.
      for (const s of [-1, 1]) {
        B.trim.box(s * 8.1 - 0.06, s * 8.1 + 0.06, 0.72, 6.3, SK, SK + 0.1, F);
        B.trim.box(
          s * 13.9 - 0.06,
          s * 13.9 + 0.06,
          0.72,
          6.3,
          SK,
          SK + 0.1,
          F,
        );
      }
      B.trim.box(-3.2, 3.2, 17.05, 17.1, SK, SK + 0.05, F);
    } else {
      for (const s of [-1, 1]) {
        B.trim.box(
          s * 3.0 - 0.07,
          s * 3.0 + 0.07,
          0.72,
          12.6,
          SK,
          SK + 0.12,
          F,
        );
        B.trim.box(
          s * 7.0 - 0.07,
          s * 7.0 + 0.07,
          0.72,
          12.6,
          SK,
          SK + 0.12,
          F,
        );
      }
    }
  }

  // Octagonal turret shafts at the corners of the central block, with chhatris.
  const kiosk = (F: T.Matrix4, r: number) => {
    B.stone.add(
      new T.CylinderGeometry(r * 1.2, r * 1.25, 0.8, 8),
      mul(F, M(0, 0.4, 0, PI / 8)),
    );
    B.trim.add(
      new T.CylinderGeometry(r * 1.3, r * 1.3, 0.12, 8),
      mul(F, M(0, 0.86, 0, PI / 8)),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * PI;
      B.stone.add(
        new T.CylinderGeometry(r * 0.075, r * 0.09, r * 2.1, 6),
        mul(F, M(Math.cos(a) * r, 0.92 + r * 1.05, Math.sin(a) * r)),
      );
      // Small cusped arch heads between columns.
      const a2 = a + PI / 8;
      B.trim.add(
        new T.TorusGeometry(r * 0.36, r * 0.045, 4, 10, PI),
        mul(
          F,
          M(
            Math.cos(a2) * r * 0.93,
            0.92 + r * 1.62,
            Math.sin(a2) * r * 0.93,
            -a2 + PI / 2,
          ),
        ),
      );
    }
    B.dark.add(
      new T.CylinderGeometry(r * 0.45, r * 0.45, r * 2.1, 8),
      mul(F, M(0, 0.92 + r * 1.05, 0)),
    );
    const top = 0.92 + r * 2.1;
    B.trim.add(
      new T.CylinderGeometry(r * 1.0, r * 1.55, 0.32, 8),
      mul(F, M(0, top + 0.16, 0, PI / 8)),
    );
    B.stone.add(
      new T.CylinderGeometry(r * 1.02, r * 1.02, 0.34, 8),
      mul(F, M(0, top + 0.49, 0, PI / 8)),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * PI + PI / 8;
      B.stone.add(
        extrude(merlonShape(0.42), 0.1),
        mul(
          F,
          M(
            Math.cos(a) * r * 1.05,
            top + 0.66,
            Math.sin(a) * r * 1.05,
            -a + PI / 2,
          ),
        ),
      );
    }
    const dome = lathe(onionProfile(r * 0.98, r * 1.9), 16, 18);
    B.stone.add(dome, mul(F, M(0, top + 0.66, 0)));
    for (let i = 0; i < 8; i++) {
      // ribs
      const a = (i / 8) * 2 * PI;
      B.trim.add(
        new T.TorusGeometry(r * 0.98, 0.03, 4, 12, PI / 2.2),
        mul(F, M(0, top + 0.72, 0, a, 1, 1.75, 1)),
      );
    }
    B.gilt.add(
      lathe(finialProfile, 10),
      mul(F, M(0, top + 0.66 + r * 1.88, 0, 0, r * 0.9, r * 0.9, r * 0.9)),
    );
  };
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const at = mul(base, M(sx * 7, 0, sz * 8.95));
      B.stone.add(
        new T.CylinderGeometry(0.82, 0.82, 19.4, 8),
        mul(at, M(0, 9.7, 0, PI / 8)),
      );
      for (const [y, h, r] of [
        [0.3, 0.6, 1.08],
        [0.62, 0.12, 1.0],
        [6.45, 0.3, 0.98],
        [12.66, 0.12, 0.95],
        [13.9, 0.4, 0.98],
        [15.4, 0.8, 0.9],
        [16.4, 0.36, 1.02],
        [19.55, 0.3, 1.02],
      ])
        B.trim.add(
          new T.CylinderGeometry(r, r, h, 8),
          mul(at, M(0, y, 0, PI / 8)),
        );
      // Fluting strips on the shaft.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 2 * PI + PI / 8;
        B.trim.add(
          new T.BoxGeometry(0.08, 5.5, 0.08),
          mul(at, M(Math.cos(a) * 0.79, 3.5, Math.sin(a) * 0.79)),
        );
        B.trim.add(
          new T.BoxGeometry(0.08, 5.8, 0.08),
          mul(at, M(Math.cos(a) * 0.79, 9.6, Math.sin(a) * 0.79)),
        );
      }
      kiosk(mul(at, M(0, 19.7, 0)), 1.05);
    }
  // Outer corner shafts with pinnacles.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const at = mul(base, M(sx * 15.45, 0, sz * 8.45));
      B.stone.add(
        new T.CylinderGeometry(0.62, 0.62, 15.3, 8),
        mul(at, M(0, 7.65, 0, PI / 8)),
      );
      for (const [y, h, r] of [
        [0.3, 0.6, 0.85],
        [6.45, 0.3, 0.76],
        [12.66, 0.12, 0.72],
        [14.1, 0.4, 0.82],
        [15.35, 0.16, 0.78],
      ])
        B.trim.add(
          new T.CylinderGeometry(r, r, h, 8),
          mul(at, M(0, y, 0, PI / 8)),
        );
      B.stone.add(
        lathe(onionProfile(0.55, 1.2), 12, 14),
        mul(at, M(0, 15.43, 0)),
      );
      B.gilt.add(
        lathe(finialProfile, 8),
        mul(at, M(0, 16.6, 0, 0, 0.55, 0.55, 0.55)),
      );
    }

  // Plinth: three stepped platforms in grey basalt, paved tops.
  for (const [[x0, x1, z0, z1], top] of PLINTH) {
    B.basalt.box(x0, x1, PLAZA - 0.02, top - 0.02, z0, z1);
    B.paving.add(
      new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2),
      M((x0 + x1) / 2, top, (z0 + z1) / 2),
    );
  }
  // Step nosings.
  for (const [[x0, x1, z0, z1], top] of PLINTH) {
    B.basalt.box(
      x0 - 0.03,
      x1 + 0.03,
      top - 0.06,
      top + 0.005,
      z0 - 0.03,
      z0 + 0.12,
    );
    B.basalt.box(
      x0 - 0.03,
      x1 + 0.03,
      top - 0.06,
      top + 0.005,
      z1 - 0.12,
      z1 + 0.03,
    );
  }
}

// ─────────────────────────── Taj Mahal Palace hotel ─────────────────────────
function buildTaj(B: Record<string, Batch>) {
  const G0 = PLAZA,
    GF = G0 + 5.5, // first floor
    TOP = G0 + 23.5;
  const masses = [
    // [x0, x1, z0, z1, y0, y1]
    [-35.6, -16.5, -184.1, -150, GF, TOP],
    [-37.1, -28.7, -158.9, -150, GF, G0 + 26.7],
    [-36.7, -31, -175.9, -168.2, GF, TOP],
    [-46, -16, -242, -184, GF, TOP], // main block
    [-48, -39, -193, -184, GF, G0 + 29.4], // north tower
    [-48, -39, -242, -233, GF, G0 + 29.4], // south tower
    [-47.6, -40, -222, -204, GF, TOP], // central projection
    [-47.2, -44, -201.5, -195.5, GF, TOP], // north bay
    [-47.2, -44, -230.5, -224.5, GF, TOP], // south bay
    [-44, -27, -221.5, -204.5, TOP, G0 + 29.6], // dome base block
  ];
  for (const [x0, x1, z0, z1, y0, y1] of masses) {
    B.facade.box(x0, x1, y0, y1, z0, z1);
    // Give the projected window pattern actual relief on both plaza-facing
    // walls. Bay centres are in world metres, continuous around the wings.
    const sills = (lo: number, hi: number, frame: T.Matrix4) => {
      for (
        let i = Math.ceil((lo + 1.26) / 2.8 - 0.5);
        (i + 0.5) * 2.8 < hi - 1.26;
        i++
      ) {
        const u = (i + 0.5) * 2.8;
        for (let y = y0 + 1; y < y1 - 0.6; y += 3.6) {
          B.trim.box(
            u - 1.12,
            u + 1.12,
            y - 0.1,
            y + 0.035,
            -0.025,
            0.24,
            frame,
          );
          for (const side of [-1, 1]) {
            const x = u + side * 0.94;
            B.trim.box(x - 0.064, x + 0.064, y - 0.32, y - 0.1, 0, 0.16, frame);
          }
        }
      }
    };
    sills(z0, z1, M(x0, 0, 0, -PI / 2));
    sills(x0, x1, M(0, 0, z1));
    // Floor bands and cornices around every mass.
    const ring = (y: number, h: number, p: number, b = B.trim) => {
      b.box(x0 - p, x1 + p, y, y + h, z0 - p, z0 + 0.3);
      b.box(x0 - p, x1 + p, y, y + h, z1 - 0.3, z1 + p);
      b.box(x0 - p, x0 + 0.3, y, y + h, z0 - p, z1 + p);
      b.box(x1 - 0.3, x1 + p, y, y + h, z0 - p, z1 + p);
    };
    for (let y = y0 + 7.2; y < y1 - 1; y += 7.2) ring(y - 0.2, 0.32, 0.22);
    for (let y = y0 + 3.6; y < y1 - 1; y += 7.2) ring(y + 0.05, 0.1, 0.42); // sun shades
    ring(y1 - 0.5, 0.5, 0.55);
    ring(y1 - 0.85, 0.35, 0.28, B.carve);
    // Corbel table under the cornice (front and north/south faces only).
    for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.6)
      B.trim.box(x0 - 0.38, x0, y1 - 0.85, y1 - 0.5, z - 0.09, z + 0.09);
    for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.6) {
      B.trim.box(x - 0.09, x + 0.09, y1 - 0.85, y1 - 0.5, z1, z1 + 0.38);
      B.trim.box(x - 0.09, x + 0.09, y1 - 0.85, y1 - 0.5, z0 - 0.38, z0);
    }
    // Quoins: cream pilasters on the corners.
    for (const [x, z] of [
      [x0, z0],
      [x0, z1],
      [x1, z0],
      [x1, z1],
    ])
      B.trim.box(x - 0.32, x + 0.32, y0, y1, z - 0.32, z + 0.32);
    // Parapet with merlons.
    B.stone.box(x0 - 0.1, x0 + 0.35, y1, y1 + 0.9, z0, z1);
    B.stone.box(x0, x1, y1, y1 + 0.9, z1 - 0.35, z1 + 0.1);
    B.stone.box(x0, x1, y1, y1 + 0.9, z0 - 0.1, z0 + 0.35);
    B.stone.box(x1 - 0.35, x1 + 0.1, y1, y1 + 0.9, z0, z1);
    for (let z = z0 + 0.5; z < z1 - 0.3; z += 1.1)
      B.stone.add(
        extrude(merlonShape(0.95), 0.3),
        M(x0 + 0.1, y1 + 0.9, z, -PI / 2),
      );
    for (let x = x0 + 0.5; x < x1 - 0.3; x += 1.1) {
      B.stone.add(extrude(merlonShape(0.95), 0.3), M(x, y1 + 0.9, z1 - 0.2));
      B.stone.add(extrude(merlonShape(0.95), 0.3), M(x, y1 + 0.9, z0 - 0.1));
    }
    B.basalt.box(x0 + 0.3, x1 - 0.3, y1 - 0.02, y1 + 0.05, z0 + 0.3, z1 - 0.3);
  }
  // Jharokha balconies on the bays: projecting boxes with arched openings.
  for (const zc of [-198.5, -227.5, -209, -217])
    for (let y = GF + 1.2; y < TOP - 3; y += 3.6) {
      const x0 = zc === -209 || zc === -217 ? -48.6 : -48.2;
      B.trim.box(x0, x0 + 1.1, y - 0.12, y, zc - 1.25, zc + 1.25);
      B.trim.box(x0, x0 + 0.08, y, y + 0.12, zc - 1.2, zc + 1.2);
      for (let z = zc - 1.1; z <= zc + 1.11; z += 0.2)
        B.trim.add(
          new T.CylinderGeometry(0.028, 0.036, 0.72, 5),
          M(x0 + 0.06, y + 0.48, z),
        );
      for (const s of [-1, 1])
        B.trim.box(
          x0,
          x0 + 1.1,
          y,
          y + 0.98,
          zc + s * 1.2 - 0.05,
          zc + s * 1.2 + 0.05,
        );
      B.trim.box(
        x0 - 0.04,
        x0 + 0.14,
        y + 0.86,
        y + 0.96,
        zc - 1.25,
        zc + 1.25,
      );
      // Slim brackets under the balcony.
      for (const s of [-1, 0, 1]) {
        B.trim.box(
          x0 + 0.55,
          x0 + 1.1,
          y - 0.42,
          y - 0.12,
          zc + s * 1.05 - 0.05,
          zc + s * 1.05 + 0.05,
        );
        B.trim.box(
          x0 + 0.85,
          x0 + 1.1,
          y - 0.62,
          y - 0.42,
          zc + s * 1.05 - 0.05,
          zc + s * 1.05 + 0.05,
        );
      }
    }

  // Ground floor arcade along the sea front, with lit lobby behind.
  const arc = [];
  for (let z = -240.2; z <= -185.6; z += 3.64) arc.push(z);
  const out = [[0, 0]];
  const L = 58; // along -z from z=-184
  const arches = arc.map((z) => -184 - z).sort((a, b) => a - b);
  // Cut the wall to the middle of the sandstone rings (1.2 to 1.42). Cut to
  // their inner edge, the two soffits share a plane and flicker.
  const cut = 1.31;
  for (const u of arches)
    out.push([u - cut, 0], ...archPts(u, cut, 3.0, -0.42).reverse(), [
      u + cut,
      0,
    ]);
  out.push([L, 0], [L, 5.5], [0, 5.5]);
  // shape u runs along -z: rotate +90° about y so shape x → world -z, extrusion → +x
  const F = M(-48, G0, -184, PI / 2);
  B.basalt.add(extrude(new T.Shape(toV2(out)), 0.6), F);
  for (const u of arches) {
    B.trim.add(
      extrude(archRing(u, 1.2, 1.42, 3.0, -0.42, 0), 0.75),
      mul(F, M(0, 0, -0.08)),
    );
    B.trim.add(archTube(u, 1.48, 3.0, -0.42, 0.7, 0.07, 0.5), F);
    B.trim.box(u - 1.62, u - 1.38, 0, 5.4, -0.05, 0.75, F); // pilasters between arches
  }
  B.trim.box(-0.2, L + 0.2, 5.3, 5.64, -0.1, 0.95, F);
  B.trim.box(-0.2, L + 0.2, 0, 0.35, -0.1, 0.8, F);
  // Loggia behind: lit shopfronts.
  B.lobby.box(-46.05, -45.95, G0, G0 + 5.5, -242, -184);
  B.basalt.box(-48, -46, G0 + 5.45, G0 + 5.5, -242, -184);
  B.basalt.box(-46, -16, G0, G0 + 5.5, -242, -184);
  // Ground storey of the north and back faces in facade texture.
  B.facade.box(-46, -16, G0, GF, -184.6, -184);

  // Projecting bays, recessed sash glazing and painted cast iron guards.
  for (const x of [-43.5, -36, -26, -18.8]) {
    for (let i = 0; i < 5; i++) {
      const y = GF + i * 3.6;
      B.trim.box(x - 1.78, x + 1.78, y, y + 0.16, -184.1, -182.95);
      B.dark.box(x - 1.49, x + 1.49, y + 0.16, y + 2.77, -184, -183.94);
      for (const s of [-1, 0, 1]) {
        B.trim.box(
          x + s * 1.5 - 0.078,
          x + s * 1.5 + 0.078,
          y + 0.16,
          y + 3.6,
          -184,
          -183.14,
        );
        B.trim.box(
          x + s * 1.5 - 0.14,
          x + s * 1.5 + 0.14,
          y + 2.83,
          y + 3.19,
          -184,
          -183.11,
        );
      }
      for (let j = -7; j <= 7; j++)
        B.basalt.box(
          x + j * 0.203 - 0.024,
          x + j * 0.203 + 0.024,
          y + 0.16,
          y + 0.95,
          -183.18,
          -183.12,
        );
      B.trim.box(x - 1.61, x + 1.61, y + 0.95, y + 1.04, -183.23, -183.06);
    }
    B.trim.box(x - 1.86, x + 1.86, TOP, TOP + 0.34, -184, -182.85);
  }
  // Domes.
  const onion = (
    x: number,
    z: number,
    y: number,
    r: number,
    h: number,
    ribs = 12,
  ) => {
    B.dome.add(
      scaleUV(lathe(onionProfile(r, h), 28, 26), ribs / 8, 3),
      M(x, y, z),
      { world: false },
    );
    B.gilt.add(
      lathe(finialProfile, 10),
      M(x, y + h - 0.05, z, 0, r * 0.38, r * 0.38, r * 0.38),
    );
  };
  const chhatri = (x: number, z: number, y: number, r: number) => {
    B.stone.add(
      new T.CylinderGeometry(r * 1.15, r * 1.2, 0.5, 8),
      M(x, y + 0.25, z, PI / 8),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * PI;
      B.trim.add(
        new T.CylinderGeometry(r * 0.08, r * 0.08, r * 1.9, 5),
        M(x + Math.cos(a) * r, y + 0.5 + r * 0.95, z + Math.sin(a) * r),
      );
    }
    B.dark.add(
      new T.CylinderGeometry(r * 0.5, r * 0.5, r * 1.9, 8),
      M(x, y + 0.5 + r * 0.95, z),
    );
    B.trim.add(
      new T.CylinderGeometry(r * 1.0, r * 1.45, 0.25, 8),
      M(x, y + 0.5 + r * 1.9 + 0.12, z, PI / 8),
    );
    onion(x, z, y + 0.75 + r * 1.9, r * 0.95, r * 1.9, 8);
  };
  // Corner towers: octagonal drum, onion dome, corner chhatris.
  for (const zc of [-188.5, -237.5]) {
    const y = G0 + 29.4;
    B.facade.add(
      new T.CylinderGeometry(3.6, 3.6, 2.6, 8),
      M(-43.5, y + 1.3, zc, PI / 8),
    );
    B.trim.add(
      new T.CylinderGeometry(3.9, 3.9, 0.35, 8),
      M(-43.5, y + 2.75, zc, PI / 8),
    );
    onion(-43.5, zc, y + 2.9, 3.7, 7.4, 16);
    for (const [dx, dz] of [
      [-4, -4],
      [-4, 4],
      [4, -4],
      [4, 4],
    ])
      chhatri(-43.5 + dx * 0.92, zc + dz * 0.92, y + 0.9, 0.7);
  }
  // The east wing returns around the arrival court. Recessed arches,
  // deep balcony reveals and a projecting cupola continue the sea façade.
  B.basalt.box(-34.7, -16.5, G0, GF, -184.1, -150.2);
  for (const [x, z, w, a] of [
    [-36, -166.9, 34, -PI / 2],
    [-26.8, -150.2, 20.5, 0],
  ]) {
    const F = M(x, G0, z, a);
    B.trim.box(-w / 2, w / 2, 5.13, 5.58, -0.45, 0.42, F);
    for (let u = -w / 2 + 1.68; u < w / 2; u += 3.4) {
      B.lobby.box(u - 1.66, u + 1.66, 0, 5.13, -0.3, -0.24, F);
      B.trim.add(extrude(archRing(u, 1.36, 1.58, 3, -0.2, 0), 0.42), F);
      B.trim.box(u - 1.77, u - 1.51, 0, 5.14, -0.3, 0.38, F);
      B.trim.box(u - 1.87, u - 1.41, 2.8, 3.1, -0.25, 0.45, F);
      B.dark.box(u - 0.05, u + 0.05, 0.06, 3.97, -0.22, -0.14, F);
      B.dark.box(u - 1.3, u + 1.3, 2.9, 3.0, -0.22, -0.14, F);
    }
  }
  for (const z of [-154.4, -164.5, -172, -180.5]) {
    const plane = z === -154.4 ? -37.1 : z === -172 ? -36.7 : -35.6;
    for (let i = 0; i < 5; i++) {
      const y = GF + i * 3.6;
      B.trim.box(plane - 0.68, plane, y, y + 0.16, z - 1.66, z + 1.66);
      B.window.box(plane - 0.07, plane, y + 0.16, y + 2.8, z - 1.44, z + 1.44);
      for (const t of [-1, 0, 1]) {
        B.trim.box(
          plane - 0.58,
          plane,
          y + 0.16,
          y + 3.6,
          z + t * 1.45 - 0.07,
          z + t * 1.45 + 0.07,
        );
        B.trim.box(
          plane - 0.62,
          plane,
          y + 2.82,
          y + 3.2,
          z + t * 1.45 - 0.15,
          z + t * 1.45 + 0.15,
        );
      }
      B.trim.box(plane - 0.7, plane, y + 0.83, y + 0.94, z - 1.6, z + 1.6);
      for (let j = -7; j < 8; j++)
        B.iron.box(
          plane - 0.6,
          plane - 0.54,
          y + 0.14,
          y + 0.83,
          z + j * 0.21 - 0.03,
          z + j * 0.21 + 0.03,
        );
    }
  }
  B.trim.add(
    new T.CylinderGeometry(3.8, 3.9, 1, 8),
    M(-32.9, 27.48, -154.4, PI / 8),
  );
  onion(-32.9, -154.4, 27.92, 3.74, 6.74, 16);
  for (const s of [-1, 1]) chhatri(-32.9 + s * 3.5, -150.8, 27.75, 0.69);
  // Central dome on an octagonal drum, lantern on top.
  {
    const x = -35.5,
      z = -213,
      y = G0 + 30.5;
    B.facade.add(
      new T.CylinderGeometry(7.6, 7.6, 6.2, 8),
      M(x, y + 3.1, z, PI / 8),
    );
    B.trim.add(
      new T.CylinderGeometry(8.1, 8.1, 0.45, 8),
      M(x, y + 0.1, z, PI / 8),
    );
    B.trim.add(
      new T.CylinderGeometry(8.05, 8.05, 0.6, 8),
      M(x, y + 6.2, z, PI / 8),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * PI + PI / 8;
      B.stone.add(
        extrude(merlonShape(1.1), 0.3),
        M(x + Math.cos(a) * 7.7, y + 6.5, z + Math.sin(a) * 7.7, -a + PI / 2),
      );
      B.trim.add(
        new T.CylinderGeometry(0.4, 0.4, 6.2, 8),
        M(
          x + Math.cos(a - PI / 8) * 7.65,
          y + 3.1,
          z + Math.sin(a - PI / 8) * 7.65,
        ),
      );
    }
    onion(x, z, y + 6.5, 7.3, 11.8, 24);
    // Lantern.
    const ly = y + 6.5 + 11.4;
    B.stone.add(new T.CylinderGeometry(1.25, 1.35, 0.4, 8), M(x, ly + 0.2, z));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * PI;
      B.trim.add(
        new T.CylinderGeometry(0.08, 0.08, 1.6, 5),
        M(x + Math.cos(a) * 1.1, ly + 1.2, z + Math.sin(a) * 1.1),
      );
    }
    B.dark.add(new T.CylinderGeometry(0.7, 0.7, 1.6, 8), M(x, ly + 1.2, z));
    onion(x, z, ly + 2.0, 1.3, 2.6, 8);
    // Four corner chhatris on the dome base.
    for (const [dx, dz] of [
      [-7.8, -7.8],
      [-7.8, 7.8],
      [7.8, -7.8],
      [7.8, 7.8],
    ])
      chhatri(x + dx, z + dz, G0 + 29.6 + 0.9, 1.05);
  }
  // Small domes on the front bays and hipped red roofs over the wings.
  for (const zc of [-198.5, -227.5]) chhatri(-45.6, zc, TOP + 0.9, 1.15);
  for (const [zc, len] of [
    [-198.5, 9],
    [-227.5, 9],
  ]) {
    const roof = new T.ConeGeometry(1, 1, 4, 1, false, PI / 4);
    B.dome.add(
      scaleUV(roof, 6, 2),
      M(-29, TOP + 2.4, zc, 0, (13 / Math.SQRT2) * 1.0, 4.6, len / Math.SQRT2),
      { world: false },
    );
  }
}

// ─────────────────────── waterfront: walls, steps, jetty ────────────────────
function buildWaterfront(
  B: Record<string, Batch>,
  inst: (
    matName: string,
    geo: T.BufferGeometry,
    matrices: T.Matrix4[],
    d: { shadow: boolean },
  ) => void,
) {
  // Paved surfaces.
  for (const [x0, x1, z0, z1] of LAND)
    B.paving.add(
      new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2),
      M((x0 + x1) / 2, PLAZA, (z0 + z1) / 2),
    );
  // Dark basalt border bands and a grid of joints across the plaza.
  const strip = (x0: number, x1: number, z0: number, z1: number) =>
    B.band.add(
      new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2),
      M((x0 + x1) / 2, PLAZA + 0.003, (z0 + z1) / 2),
    );
  for (let x = -88; x < -14; x += 18) strip(x - 0.2, x + 0.2, -176.8, -25.2);
  for (let z = -142; z < -26; z += 18) strip(-98.8, -14, z - 0.2, z + 0.2);
  // Radiating approach to the arch.
  for (const x of [-84.2, -75.8]) strip(x - 0.2, x + 0.2, -147.8, -110);
  strip(-99.45, -98.25, -177.45, -24.55);
  strip(-99.45, -13.4, -25.75, -24.55);
  strip(-59.45, -58.25, -244.45, -178);
  // Retaining walls (basalt) with a wet algae band at the tide line.
  const wall = (x0: number, x1: number, z0: number, z1: number) => {
    B.basalt.box(x0, x1, -1.25, PLAZA - 0.004, z0, z1);
    B.wet.box(x0 - 0.02, x1 + 0.02, -3.2, -1.25, z0 - 0.02, z1 + 0.02);
  };
  wall(-100.4, -99.4, -178, -24);
  wall(-100.4, -13.4, -24.6, -23.6);
  wall(-100.4, -96, -178.4, -177.4);
  wall(-64, -59.6, -178.4, -177.4);
  wall(-60.4, -59.4, -245.4, -178);
  wall(-60.4, -13, -245.4, -244.4);
  // Balustrade on top of the sea walls.
  const balusters: T.Matrix4[] = [];
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0),
      yaw = Math.atan2(-(z1 - z0), x1 - x0),
      F = M(x0, PLAZA, z0, yaw);
    B.trim.box(0, len, 0, 0.42, -0.26, 0.26, F);
    B.trim.box(0, len, 0.42, 0.5, -0.2, 0.2, F);
    B.trim.box(-0.05, len + 0.05, 0.98, 1.1, -0.28, 0.28, F);
    B.basalt.box(0, len, 0, 0.105, -0.285, 0.285, F);
    B.trim.box(0, len, 0.93, 0.99, -0.218, 0.218, F);
    B.trim.box(0, len, 1.1, 1.127, -0.25, 0.25, F);
    const piers = Math.max(1, Math.round(len / 4.6));
    for (let i = 0; i <= piers; i++) {
      const u = (i / piers) * len;
      B.trim.box(u - 0.3, u + 0.3, 0, 1.2, -0.3, 0.3, F);
      B.trim.box(u - 0.34, u + 0.34, 1.2, 1.28, -0.34, 0.34, F);
      B.trim.box(u - 0.325, u + 0.325, 0.12, 0.19, -0.325, 0.325, F);
      B.trim.box(u - 0.315, u + 0.315, 1.13, 1.18, -0.315, 0.315, F);
      B.trim.box(u - 0.285, u + 0.285, 1.28, 1.32, -0.285, 0.285, F);
      for (const sign of [-1, 1]) {
        const z = sign * 0.308;
        B.basalt.box(u - 0.175, u + 0.175, 0.45, 0.94, z - 0.01, z + 0.01, F);
        B.trim.box(u - 0.15, u + 0.15, 0.48, 0.91, z - 0.018, z + 0.018, F);
      }
      if (i < piers)
        for (let k = 1, n = Math.floor(len / piers / 0.31); k < n; k++)
          balusters.push(
            mul(F, M(u + 0.3 + ((len / piers - 0.6) * k) / n, 0.5, 0)),
          );
    }
  };
  rail(-99.72, -177.4, -99.72, -24.3);
  rail(-99.72, -24.28, -13.6, -24.28);
  rail(-99.72, -177.72, -96.4, -177.72);
  rail(-63.6, -177.72, -59.72, -177.72);
  rail(-59.72, -177.72, -59.72, -244.72);
  rail(-59.72, -244.72, -13.2, -244.72);
  for (const [z0, z1] of STREET_WALLS) rail(-13, z0 + 0.3, -13, z1 - 0.3);
  // The plaza stands a step above the street.
  B.basalt.box(-13.3, -12.72, -0.6, PLAZA - 0.004, -245, -24);
  const bal = lathe(
    [
      [0.001, 0],
      [0.1, 0],
      [0.1, 0.045],
      [0.079, 0.056],
      [0.079, 0.073],
      [0.06, 0.1],
      [0.1, 0.2],
      [0.11, 0.26],
      [0.09, 0.303],
      [0.064, 0.339],
      [0.068, 0.351],
      [0.05, 0.37],
      [0.04, 0.42],
      [0.08, 0.44],
      [0.08, 0.48],
      [0.001, 0.48],
    ],
    10,
  );
  // The trim's material reads the shelter baked into its vertices.
  bal.setAttribute(
    "color",
    new T.Float32BufferAttribute(
      new Float32Array(bal.attributes.position.count * 3).fill(1),
      3,
    ),
  );
  inst("trim", bal, balusters, { shadow: false });

  // Landing steps down to the jetty.
  const s = STEPS;
  for (let k = 1; k <= s.n; k++) {
    const top = PLAZA - s.rise * k,
      z1 = s.z0 - s.run * (k - 1),
      z0 = s.z0 - s.run * k;
    (k >= 4 ? B.wet : B.basalt).box(s.x0, s.x1, -3.2, top, z0, z1);
    B.basalt.box(s.x0, s.x1, top - 0.05, top + 0.004, z0 - 0.04, z0 + 0.1);
  }
  for (const x of [s.x0 - 0.45, s.x1]) {
    B.basalt.box(
      x,
      x + 0.45,
      -3.2,
      PLAZA + 0.9,
      s.z0 - s.run * s.n - 0.2,
      s.z0,
    );
    B.trim.box(
      x - 0.04,
      x + 0.49,
      PLAZA + 0.9,
      PLAZA + 1.0,
      s.z0 - s.run * s.n - 0.24,
      s.z0,
    );
  }
  // Floating pontoon jetty: steel box, teak deck, bollards, rails, fenders.
  for (const [x0, x1, z0, z1] of PONTOON) {
    B.steel.box(x0, x1, -2.0, PONTOON_Y - 0.05, z0, z1);
    B.wood.add(
      new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2),
      M((x0 + x1) / 2, PONTOON_Y, (z0 + z1) / 2),
    );
    B.paint.box(
      x0 - 0.05,
      x1 + 0.05,
      PONTOON_Y - 0.22,
      PONTOON_Y - 0.02,
      z0 - 0.05,
      z1 + 0.05,
    );
  }
  const posts = [];
  for (const x of [-83, -77])
    for (let z = -210; z <= -186; z += 2) {
      if (z > -202 && z < -194) continue; // boarding gaps beside the ferries
      posts.push([x + (x < -80 ? 0.1 : -0.1), z]);
    }
  for (const [x, z] of posts)
    B.iron.add(
      new T.CylinderGeometry(0.035, 0.035, 1.0, 6),
      M(x, PONTOON_Y + 0.5, z),
    );
  for (const x of [-82.9, -77.1])
    for (const [z0, z1] of [
      [-210, -202],
      [-194, -186],
    ])
      for (const y of [0.5, 0.98])
        B.iron.add(
          new T.CylinderGeometry(0.025, 0.025, z1 - z0, 6).rotateX(PI / 2),
          M(x, PONTOON_Y + y, (z0 + z1) / 2),
        );
  for (const [x, z] of [
    [-82.6, -203],
    [-82.6, -193],
    [-77.4, -203],
    [-77.4, -193],
    [-89.5, -213],
    [-70.5, -213],
    [-80, -215.6],
  ]) {
    B.iron.add(
      lathe(
        [
          [0.001, 0],
          [0.18, 0],
          [0.14, 0.08],
          [0.12, 0.3],
          [0.2, 0.38],
          [0.2, 0.45],
          [0.001, 0.47],
        ],
        10,
      ),
      M(x, PONTOON_Y, z),
    );
  }
  for (const [x0, x1, z0, z1] of PONTOON) {
    for (let z = z0 + 1; z < z1; z += 3)
      for (const x of [x0 - 0.18, x1 + 0.18])
        B.rubber.add(
          new T.TorusGeometry(0.32, 0.12, 6, 12),
          M(x, PONTOON_Y - 0.35, z, PI / 2),
        );
  }
  // Tyre fenders on the sea wall where boats moor.
  for (let z = -170; z < -30; z += 6.5)
    B.rubber.add(
      new T.TorusGeometry(0.34, 0.13, 6, 12),
      M(-100.55, -0.6, z, PI / 2),
    );
  // Mooring rings in the steps' cheek walls.
  for (const x of [-96.5, -63.5])
    for (const z of [-180, -183])
      B.iron.add(
        new T.TorusGeometry(0.16, 0.025, 4, 10),
        M(x, -0.6, z, PI / 2),
      );

  // Ticket booth near the top of the steps.
  {
    const [x0, x1, z0, z1] = BOOTH;
    B.trim.box(x0, x1, PLAZA, PLAZA + 0.3, z0, z1);
    B.blue.box(
      x0 + 0.1,
      x1 - 0.1,
      PLAZA + 0.3,
      PLAZA + 1.1,
      z0 + 0.1,
      z1 - 0.1,
    );
    B.window.box(
      x0 + 0.05,
      x1 - 0.05,
      PLAZA + 1.1,
      PLAZA + 2.0,
      z0 + 0.05,
      z1 - 0.05,
    );
    for (const [x, z] of [
      [x0 + 0.12, z0 + 0.12],
      [x1 - 0.12, z0 + 0.12],
      [x0 + 0.12, z1 - 0.12],
      [x1 - 0.12, z1 - 0.12],
    ])
      B.paint.box(
        x - 0.08,
        x + 0.08,
        PLAZA + 1.1,
        PLAZA + 2.05,
        z - 0.08,
        z + 0.08,
      );
    B.blue.box(
      x0 - 0.3,
      x1 + 0.3,
      PLAZA + 2.05,
      PLAZA + 2.3,
      z0 - 0.3,
      z1 + 0.3,
    );
    B.dome.add(
      scaleUV(new T.ConeGeometry(2.6, 1.0, 4, 1, false, PI / 4), 3, 1),
      M((x0 + x1) / 2, PLAZA + 2.8, (z0 + z1) / 2),
      { world: false },
    );
  }
}

// ────────────────────────────────── props ───────────────────────────────────
function lampTemplates() {
  const iron = new Batch({ world: false }),
    glass = new Batch({ world: false });
  // Turned base mouldings, cast fluting and collars under the globe sockets.
  for (const [y, r] of [
    [0.115, 0.286],
    [0.205, 0.21],
    [0.54, 0.193],
    [0.715, 0.126],
    [0.88, 0.106],
    [3.68, 0.088],
  ])
    iron.add(
      new T.TorusGeometry(r, 0.017, 6, 18),
      M(0, y, 0, 0, 1, 1, 1, PI / 2),
    );
  for (let k = 0; k < 12; k++) {
    const a = (k * PI) / 6;
    iron.add(
      new T.CylinderGeometry(0.012, 0.017, 1.02, 6),
      M(0.074 * Math.sin(a), 1.48, 0.074 * Math.cos(a)),
    );
  }
  // Victorian cast-iron column with a three-globe crown.
  iron.add(
    lathe(
      [
        [0.001, 0],
        [0.3, 0],
        [0.3, 0.12],
        [0.22, 0.2],
        [0.2, 0.55],
        [0.13, 0.7],
        [0.1, 0.95],
        [0.001, 0.95],
      ],
      12,
    ),
  );
  iron.add(new T.CylinderGeometry(0.065, 0.08, 3.0, 10), M(0, 2.45, 0));
  for (const y of [1.0, 2.0, 3.0, 3.85])
    iron.add(
      new T.TorusGeometry(0.085, 0.03, 5, 12),
      M(0, y, 0, 0, 1, 1, 1, PI / 2),
    );
  iron.add(
    new T.CylinderGeometry(0.03, 0.03, 1.3, 6).rotateZ(PI / 2),
    M(0, 3.75, 0),
  );
  for (const s of [-1, 1]) {
    iron.add(
      new T.TorusGeometry(0.16, 0.022, 4, 10, PI),
      M(s * 0.5, 3.6, 0, 0, 1, 1, 1, 0, s > 0 ? PI : 0),
    );
    iron.add(new T.CylinderGeometry(0.07, 0.04, 0.12, 8), M(s * 0.62, 3.83, 0));
    glass.add(new T.SphereGeometry(0.17, 12, 8), M(s * 0.62, 4.04, 0));
    iron.add(new T.ConeGeometry(0.09, 0.12, 8), M(s * 0.62, 4.26, 0));
  }
  iron.add(new T.CylinderGeometry(0.08, 0.05, 0.16, 8), M(0, 4.0, 0));
  glass.add(new T.SphereGeometry(0.21, 14, 10), M(0, 4.28, 0));
  iron.add(new T.ConeGeometry(0.1, 0.22, 8), M(0, 4.58, 0));
  return { iron: iron.geometry(), glass: glass.geometry() };
}

function cartTemplates() {
  const wood = new Batch({ world: false }),
    iron = new Batch({ world: false }),
    glass = new Batch({ world: false });
  wood.box(-0.85, 0.85, 0.55, 0.95, -0.5, 0.5);
  wood.box(-0.9, 0.9, 0.95, 1.0, -0.55, 0.55);
  // Hot snack cart with a brass urn, metal tins, chai glasses and a
  // hinged timber crate of oranges. Hand rails and spoked castors below.
  glass.add(new T.CylinderGeometry(0.175, 0.186, 0.44, 18), M(-0.51, 1.235, 0));
  for (const y of [1.04, 1.4, 1.465])
    iron.add(
      new T.TorusGeometry(0.18, 0.011, 6, 18),
      M(-0.51, y, 0, 0, 1, 1, 1, PI / 2),
    );
  iron.add(new T.CylinderGeometry(0.068, 0.194, 0.082, 18), M(-0.51, 1.49, 0));
  iron.add(new T.SphereGeometry(0.042, 8, 5), M(-0.51, 1.55, 0));
  for (let i = 0; i < 5; i++) {
    const x = -0.15 + i * 0.175;
    glass.add(new T.CylinderGeometry(0.075, 0.065, 0.18, 12), M(x, 1.1, -0.36));
    iron.add(
      new T.CylinderGeometry(0.078, 0.078, 0.012, 12),
      M(x, 1.197, -0.36),
    );
  }
  for (const z of [-0.19, 0.41])
    wood.box(-0.23, 0.72, 1, 1.13, z - 0.019, z + 0.019);
  for (const x of [-0.23, 0.72])
    wood.box(x - 0.02, x + 0.02, 1, 1.13, -0.19, 0.41);
  for (let i = 0; i < 4; i++)
    wood.box(-0.85, 0.85, 0.56 + i * 0.095, 0.63 + i * 0.095, 0.5, 0.534);
  for (const x of [-0.8, 0, 0.8])
    for (const z of [-0.51, 0.51])
      iron.box(x - 0.025, x + 0.025, 0.55, 0.95, z - 0.028, z + 0.028);
  iron.box(-1.5, -0.85, 0.85, 0.89, -0.3, -0.26);
  iron.box(-1.5, -0.85, 0.85, 0.89, 0.26, 0.3);
  for (const x of [-0.5, 0.5])
    for (const z of [-0.57, 0.57]) {
      iron.add(new T.TorusGeometry(0.28, 0.03, 5, 16), M(x, 0.3, z));
      for (let k = 0; k < 4; k++)
        iron.add(
          new T.BoxGeometry(0.02, 0.52, 0.02),
          M(x, 0.3, z, 0, 1, 1, 1, 0, (k * PI) / 4),
        );
    }
  iron.add(new T.CylinderGeometry(0.02, 0.02, 1.4, 6), M(0.75, 1.65, 0));
  // Ribs under the fabric run from the central hub to each corner.
  const goods = new Batch({ world: false, colors: true });
  for (let k = 0; k < 12; k++) {
    const a = (k * PI) / 6;
    iron.add(
      new T.CylinderGeometry(0.009, 0.009, 1.31, 5),
      M(
        0.75 + 0.625 * Math.sin(a),
        2.516,
        0.625 * Math.cos(a),
        a,
        1,
        1,
        1,
        -1.268,
      ),
    );
  }
  iron.add(new T.SphereGeometry(0.045, 8, 5), M(0.75, 2.73, 0));
  const oranges = [0xd29339, 0x9f3621, 0xc1551f, 0xd9772c, 0x7c8d3b];
  const sphere = new T.IcosahedronGeometry(0.063, 1);
  for (let layer = 0; layer < 3; layer++)
    for (let i = 0; i < 7 - layer; i++)
      for (let j = 0; j < 4 - layer; j++)
        goods.add(
          sphere,
          M(
            -0.134 + (i + layer * 0.5) * 0.124,
            1.065 + layer * 0.098,
            -0.08 + (j + layer * 0.5) * 0.122,
          ),
          { color: oranges[(i * 3 + j * 7 + layer) % 5] },
        );
  return {
    wood: wood.geometry(),
    iron: iron.geometry(),
    glass: glass.geometry(),
    goods: goods.geometry(),
  };
}

function barrierTemplate() {
  const b = new Batch({ world: false });
  // One 2.3 m crowd-control module along +z.
  const tube = (y: number, len: number) =>
    b.add(
      new T.CylinderGeometry(0.022, 0.022, len, 6).rotateX(PI / 2),
      M(0, y, 1.15),
    );
  tube(1.08, 2.24);
  tube(0.24, 2.24);
  for (const z of [0.04, 2.26])
    b.add(new T.CylinderGeometry(0.024, 0.024, 1.08, 6), M(0, 0.6, z));
  for (let z = 0.2; z < 2.2; z += 0.15)
    b.add(new T.CylinderGeometry(0.009, 0.009, 0.84, 4), M(0, 0.66, z));
  for (const z of [0.1, 2.2])
    b.add(new T.BoxGeometry(0.62, 0.03, 0.05), M(0, 0.04, z));
  return b.geometry();
}

function ferryTemplates() {
  const parts = {
    hull: new Batch(),
    hullDark: new Batch(),
    blue: new Batch(),
    window: new Batch(),
    wood: new Batch(),
    rubber: new Batch({ world: false }),
    orange: new Batch({ world: false }),
    paint: new Batch(),
  };
  const L = 15,
    Bm = 4.3;
  const plan = (s = 1) => {
    const sh = new T.Shape();
    sh.moveTo((-Bm / 2) * s, (-L / 2) * s);
    sh.lineTo((Bm / 2) * s, (-L / 2) * s);
    sh.lineTo((Bm / 2) * s, (L / 2 - 4.5) * s);
    sh.quadraticCurveTo((Bm / 2) * s, (L / 2 - 1.2) * s, 0, (L / 2) * s);
    sh.quadraticCurveTo(
      (-Bm / 2) * s,
      (L / 2 - 1.2) * s,
      (-Bm / 2) * s,
      (L / 2 - 4.5) * s,
    );
    sh.closePath();
    return sh;
  };
  // Extruded plan shapes stand up via rotateX(-90°): shape y → -z, extrusion → +y.
  const up = (g: T.BufferGeometry, y: number) =>
    g
      .rotateX(-PI / 2)
      .rotateY(PI)
      .translate(0, y, 0);
  parts.hullDark.add(up(extrude(plan(0.95), 0.9, 10), -0.7));
  parts.hull.add(up(extrude(plan(1), 1.45, 10), 0.2));
  parts.blue.add(up(extrude(plan(1.012), 0.22, 10), 1.05));
  parts.wood.add(up(extrude(plan(1.03), 0.12, 10), 1.65));
  parts.wood.add(up(new T.ShapeGeometry(plan(0.97), 10), 1.6));
  // Main cabin.
  parts.paint.box(-1.95, 1.95, 1.6, 3.75, -6.1, 4.2);
  parts.window.box(-1.98, 1.98, 2.45, 3.2, -5.8, 3.9);
  for (let z = -5.6; z <= 3.8; z += 0.94)
    parts.paint.box(-2.01, 2.01, 2.45, 3.2, z - 0.06, z + 0.06);
  parts.blue.box(-2.0, 2.0, 3.3, 3.48, -6.12, 4.22);
  parts.window.box(-1.4, 1.4, 2.4, 3.3, 4.19, 4.22);
  // Upper deck, railings, canopy and wheelhouse.
  parts.paint.box(-2.12, 2.12, 3.75, 3.9, -6.4, 4.7);
  for (let z = -6.3; z <= 4.6; z += 1.09)
    for (const x of [-2.05, 2.05])
      parts.paint.box(x - 0.03, x + 0.03, 3.9, 4.85, z - 0.03, z + 0.03);
  for (const x of [-2.05, 2.05]) {
    parts.paint.box(x - 0.04, x + 0.04, 4.82, 4.88, -6.35, 4.65);
    parts.paint.box(x - 0.02, x + 0.02, 4.35, 4.39, -6.35, 4.65);
  }
  parts.paint.box(-2.05, 2.05, 4.82, 4.88, -6.38, -6.32);
  for (const [x, z] of [
    [-1.95, -6.2],
    [1.95, -6.2],
    [-1.95, -1],
    [1.95, -1],
    [-1.95, 3.3],
    [1.95, 3.3],
  ])
    parts.paint.box(x - 0.05, x + 0.05, 3.9, 5.75, z - 0.05, z + 0.05);
  parts.blue.box(-2.15, 2.15, 5.75, 5.88, -6.5, 3.5);
  parts.paint.box(-1.3, 1.3, 3.9, 5.5, 3.4, 4.6);
  parts.window.box(-1.32, 1.32, 4.7, 5.25, 3.6, 4.62);
  parts.blue.box(-1.4, 1.4, 5.5, 5.62, 3.3, 4.7);
  parts.paint.add(new T.CylinderGeometry(0.04, 0.05, 2.8, 6), M(0, 6.9, 4.0));
  parts.orange.add(new T.BoxGeometry(0.02, 0.35, 0.55), M(0, 8.0, 3.7));
  // Wheelhouse mullions, rescue rings, roof brow and foredeck rail.
  for (const x of [-1.25, -0.62, 0, 0.62, 1.25]) {
    parts.paint.box(x - 0.05, x + 0.05, 4.69, 5.28, 4.62, 4.67);
    parts.paint.box(x - 0.046, x + 0.046, 2.4, 3.29, 4.21, 4.25);
  }
  parts.hullDark.box(-1.49, 1.49, 5.36, 5.45, 4.58, 4.91);
  for (const s of [-1, 1]) {
    parts.orange.add(
      new T.TorusGeometry(0.29, 0.065, 7, 18),
      M(s * 0.93, 4.29, 4.72),
    );
    for (let i = 0; i < 3; i++) {
      const z = 4.62 + i * 1.2,
        x = s * (1.83 - 0.58 * i);
      parts.paint.box(x - 0.024, x + 0.024, 1.76, 2.53, z - 0.023, z + 0.023);
      parts.hullDark.box(x - 0.067, x + 0.067, 1.76, 1.9, z - 0.065, z + 0.065);
    }
    parts.paint.add(
      new T.CylinderGeometry(0.024, 0.024, 2.95, 6).rotateX(PI / 2),
      M(1.21 * s, 2.54, 5.87, -s * 0.46),
    );
  }
  parts.orange.box(-0.8, 0.8, 3.45, 3.63, 4.205, 4.287);
  // Benches visible on the upper deck.
  for (let z = -5.5; z < 2.5; z += 1.3)
    parts.wood.box(-1.2, 1.2, 4.2, 4.3, z - 0.2, z + 0.2);
  // Support the bench seats with powder-coated legs and teak back slats.
  for (let z = -5.5; z < 2.5; z += 1.3) {
    for (const x of [-0.95, 0.95]) {
      parts.hullDark.box(x - 0.036, x + 0.036, 3.9, 4.26, z + 0.09, z + 0.16);
      parts.hullDark.box(x - 0.036, x + 0.036, 3.9, 4.7, z - 0.23, z - 0.16);
    }
    for (const y of [4.4, 4.56])
      parts.wood.box(-1.2, 1.2, y, y + 0.119, z - 0.177, z - 0.137);
  }
  for (const s of [-1, 1]) {
    const x = 2.022 * s;
    for (const y of [2.4, 3.22])
      parts.blue.box(x - 0.018, x + 0.018, y, y + 0.047, -5.89, 3.98);
    for (let z = -5.12; z < 3.9; z += 0.94) {
      parts.hullDark.box(x - 0.012, x + 0.012, 2.45, 3.2, z - 0.014, z + 0.014);
      parts.paint.box(x - 0.013, x + 0.013, 3.02, 3.054, z - 0.42, z + 0.42);
    }
    for (const z of [-3.2, 1.4]) {
      parts.orange.add(
        new T.TorusGeometry(0.29, 0.064, 9, 28),
        M(2.09 * s, 4.39, z, PI / 2),
      );
      for (let i = 0; i < 4; i++) {
        const a = (i * PI) / 2;
        parts.paint.add(
          new T.CylinderGeometry(0.068, 0.068, 0.092, 10),
          M(
            2.09 * s,
            4.39 + 0.29 * Math.sin(a),
            z + 0.29 * Math.cos(a),
            0,
            1,
            1,
            1,
            -a,
          ),
        );
      }
    }
    for (let z = -6; z <= 3; z += 2.2) {
      parts.rubber.add(
        new T.CylinderGeometry(0.018, 0.018, 0.55, 6),
        M(s * 2.23, 1.43, z),
      );
      parts.blue.box(
        s * 2.15 - 0.103,
        s * 2.15 + 0.103,
        1.6,
        1.7,
        z - 0.071,
        z + 0.071,
      );
    }
  }
  // Tyre fenders and life rings.
  for (let z = -6; z <= 3; z += 2.2)
    for (const x of [-2.25, 2.25])
      parts.rubber.add(
        new T.TorusGeometry(0.3, 0.11, 8, 24),
        M(x, 0.9, z, PI / 2),
      );
  for (const x of [-1.97, 1.97])
    for (const z of [-3.2, 1.4])
      parts.orange.add(
        new T.TorusGeometry(0.28, 0.07, 6, 14),
        M(x * 1.01, 2.85, z, PI / 2),
      );
  const out: Record<string, T.BufferGeometry | null> = {};
  for (const [k, b] of Object.entries(parts)) out[k] = b.geometry();
  return out;
}

function dinghyTemplate() {
  const paint = new Batch({ world: false }),
    wood = new Batch();
  const L = 6.2,
    Bm = 1.7;
  const sh = new T.Shape();
  sh.moveTo(0, -L / 2);
  sh.quadraticCurveTo(Bm / 2, -L / 4, Bm / 2, 0);
  sh.quadraticCurveTo(Bm / 2, L / 4, 0, L / 2);
  sh.quadraticCurveTo(-Bm / 2, L / 4, -Bm / 2, 0);
  sh.quadraticCurveTo(-Bm / 2, -L / 4, 0, -L / 2);
  // Open hull: walls are the plan outline minus an inset copy, plus a floor.
  const walls = new T.Shape(sh.getPoints(24));
  walls.holes.push(
    new T.Path(
      sh
        .getPoints(24)
        .map((p) => p.clone().multiply(new T.Vector2(0.86, 0.93)))
        .reverse(),
    ),
  );
  paint.add(
    extrude(walls, 0.8, 12)
      .rotateX(-PI / 2)
      .translate(0, -0.2, 0),
  );
  paint.add(
    extrude(sh, 0.25, 12)
      .scale(0.9, 0.96, 1)
      .rotateX(-PI / 2)
      .translate(0, -0.3, 0),
  );
  wood.add(
    new T.ShapeGeometry(sh, 12)
      .scale(0.84, 0.9, 1)
      .rotateX(-PI / 2)
      .translate(0, -0.02, 0),
  );
  wood.add(
    extrude(walls, 0.06, 12)
      .scale(1.02, 1.01, 1)
      .rotateX(-PI / 2)
      .translate(0, 0.6, 0),
  );
  for (const z of [-1.2, 0.3, 1.5])
    wood.box(-0.72, 0.72, 0.36, 0.42, z - 0.12, z + 0.12);
  wood.add(new T.CylinderGeometry(0.04, 0.05, 3.2, 6), M(0, 1.9, 1.0));
  return { paint: paint.geometry(), wood: wood.geometry() };
}

// Shared soft contact under the carts, benches and flock. This also
// grounds the small silhouettes outside the high-resolution shadow map.
function plazaContacts(root: T.Group, birdCount: number) {
  const disk = new T.RingGeometry(0, 1, 14, 4).rotateX(-PI / 2);
  const { position } = disk.attributes;
  const rgba = [];
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getZ(i));
    rgba.push(0.012, 0.007, 0.004, 0.64 * Math.max(0, 1 - r * r) ** 3);
  }
  disk.setAttribute("color", new T.Float32BufferAttribute(rgba, 4));
  const shade = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  const fixed = [];
  for (const [x, z, yaw] of CARTS) {
    const m = M(x, PLAZA + 0.009, z, yaw);
    fixed.push(mul(m, M(0, 0, 0, 0, 1.54, 1, 1.1)));
    for (const u of [-0.5, 0.5])
      for (const v of [-0.57, 0.57])
        fixed.push(mul(m, M(u, 0, v, 0, 0.31, 1, 0.19)));
  }
  for (const [x, z, yaw] of BENCHES)
    fixed.push(M(x, PLAZA + 0.009, z, yaw, 1.82, 1, 0.75));
  const contacts = new T.InstancedMesh(disk, shade, birdCount + fixed.length);
  fixed.forEach((m, i) => contacts.setMatrixAt(i, m));
  contacts.name = "Plaza contacts";
  overPlaza(contacts);
  contacts.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(contacts);
  return { contacts, fixedCount: fixed.length };
}

// The flock ranges over the plaza, so its batches are culled as one region
// (render/culling.ts) and by the size of a single bird.
const FLOCK = new T.Sphere(new T.Vector3(-70, PLAZA + 2, -133), 68);
// The same, on the map.
const FLOCK_REGION = new T.Sphere(
  new T.Vector3(
    toMapX(GATEWAY, FLOCK.center.x, FLOCK.center.z),
    FLOCK.center.y,
    toMapZ(GATEWAY, FLOCK.center.x, FLOCK.center.z),
  ),
  FLOCK.radius,
);
const FLOCK_SEEN = 230; // metres from its centre; a bird is under a pixel
function overPlaza(mesh: T.InstancedMesh) {
  mesh.boundingSphere = FLOCK.clone();
  mesh.userData.region = FLOCK_REGION;
  mesh.userData.detail = 0.21;
}

function pigeonTemplates() {
  const batch = () => new Batch({ world: false, colors: true });
  const body = batch(),
    head = batch(),
    foot = batch();
  body.add(
    new T.SphereGeometry(1, 9, 6),
    M(0, 0.111, 0.008, 0, 0.077, 0.083, 0.146, -0.18),
    { color: 0x747988 },
  );
  // Overlapping slate tail feathers with a charcoal terminal band.
  for (let i = -2; i <= 2; i++) {
    body.add(
      new T.IcosahedronGeometry(1, 0),
      M(
        0.018 * i,
        0.115 - Math.abs(i) * 0.004,
        -0.165,
        -i * 0.07,
        0.025,
        0.012,
        0.106,
        0.09,
      ),
      { color: Math.abs(i) === 2 ? 0x696b75 : 0x454956 },
    );
  }
  // Neck, head and bill hinge together at the front of the breast.
  const neck = new T.SphereGeometry(1, 8, 6);
  const sheen = [];
  for (let i = 0; i < neck.attributes.position.count; i++) {
    const h = neck.attributes.position.getY(i);
    const c = new T.Color(
      h < -0.4 ? 0x515261 : h < 0.1 ? 0x664769 : h < 0.7 ? 0x386560 : 0x4c515f,
    );
    sheen.push(c.r, c.g, c.b);
  }
  neck.setAttribute("color", new T.Float32BufferAttribute(sheen, 3));
  head.add(neck, M(0, 0.031, 0.034, 0, 0.057, 0.082, 0.056, 0.56));
  head.add(
    new T.SphereGeometry(1, 8, 6),
    M(0, 0.101, 0.073, 0, 0.039, 0.043, 0.047),
    { color: 0x515767 },
  );
  head.add(
    new T.ConeGeometry(0.012, 0.045, 5).rotateX(PI / 2),
    M(0, 0.095, 0.129, 0, 1, 1, 1, 0.15),
    { color: 0x292328 },
  );
  head.add(
    new T.IcosahedronGeometry(1, 0),
    M(0, 0.108, 0.119, 0, 0.009, 0.007, 0.013),
    { color: 0xd8cdbd },
  );
  for (const s of [-1, 1]) {
    head.add(new T.IcosahedronGeometry(0.009, 0), M(0.035 * s, 0.11, 0.087), {
      color: 0xcf792c,
    });
    head.add(new T.IcosahedronGeometry(0.005, 0), M(0.04 * s, 0.11, 0.087), {
      color: 0x16121a,
    });
    body.add(
      new T.SphereGeometry(1, 8, 5),
      M(s * 0.06, 0.13, -0.033, 0, 0.032, 0.053, 0.152, -0.13),
      { color: 0x9da4b1 },
    );
    for (let j = 0; j < 3; j++)
      body.add(
        new T.IcosahedronGeometry(1, 0),
        M(
          s * (0.072 - j * 0.01),
          0.127 + j * 0.013,
          -0.125 - j * 0.012,
          0,
          0.012,
          0.018,
          0.116,
          0.1,
        ),
        { color: [0x5c6270, 0x4b515d, 0x343843][j] },
      );
    for (let i = 0; i < 2; i++)
      body.add(
        new T.IcosahedronGeometry(1, 0),
        M(
          s * (0.09 - i * 0.004),
          0.128,
          -0.048 - i * 0.039,
          0,
          0.007,
          0.051,
          0.013,
          -0.47,
        ),
        { color: 0x303339 },
      );
  }
  // Local origin at the ankle. Splayed toes stay flat on the paving.
  foot.add(new T.CylinderGeometry(0.006, 0.004, 0.071, 5), M(0, 0.039, 0), {
    color: 0xad4b43,
  });
  for (let toe = -1; toe <= 1; toe++)
    foot.add(
      new T.BoxGeometry(0.005, 0.006, 0.042),
      M(toe * 0.01, 0.004, 0.017, toe * 0.58),
      { color: 0x973e33 },
    );

  // Cambered wing with swept primary feathers, hinged at the shoulder.
  const wing = new T.BufferGeometry();
  const vertices = [],
    colors = [],
    faces = [];
  for (let j = 0; j <= 12; j++) {
    const t = j / 12;
    const reach = 0.37 * (1 - (1 - t) ** 1.4);
    const bow = Math.sin(PI * t);
    const leading = 0.056 + 0.058 * bow - 0.077 * t;
    const chord = 0.15 + 0.068 * bow - 0.12 * t * t;
    const quill = j % 2 === 0 ? 0.019 : 0;
    vertices.push(
      reach,
      0.047 * bow,
      leading,
      reach,
      0.055 * bow,
      leading - chord * 0.38,
      reach - 0.018 * bow,
      0.018 * bow,
      leading - chord + quill,
    );
    const shade = 1 - t * t * 0.56;
    colors.push(
      shade,
      shade,
      shade,
      shade * 0.85,
      shade * 0.89,
      shade,
      0.26,
      0.28,
      0.33,
    );
    if (!j) continue;
    for (const i of [3 * j - 3, 3 * j - 2])
      faces.push(i, i + 3, i + 1, i + 1, i + 3, i + 4);
  }
  wing.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  wing.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  wing.setIndex(faces);
  wing.computeVertexNormals();
  return {
    body: body.geometry(),
    head: head.geometry(),
    foot: foot.geometry(),
    wing,
  };
}

// Basalt beds with a projecting sandstone seat, recessed soil and root space.
function planters(B: Record<string, Batch>) {
  const ring = (profile: number[][]) =>
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      48,
    );
  const wall = ring([
    [1.3, 0],
    [1.3, 0.08],
    [1.26, 0.11],
    [1.26, 0.38],
    [1.3, 0.4],
  ]);
  const seat = ring([
    [1.26, 0.38],
    [1.33, 0.38],
    [1.35, 0.4],
    [1.35, 0.48],
    [1.32, 0.51],
    [1.04, 0.51],
    [1.01, 0.48],
    [1.01, 0.32],
  ]);
  const soil = new T.CircleGeometry(1.035, 48).rotateX(-PI / 2);
  for (const [x, z] of TREES) {
    B.basalt.add(wall, M(x, PLAZA, z));
    B.trim.add(seat, M(x, PLAZA, z));
    B.soil.add(soil, M(x, PLAZA + 0.36, z));
  }
}

// ───────────────────────────────── assembly ─────────────────────────────────
export async function createGateway(scene: T.Scene) {
  const [tx, treeMat] = await Promise.all([textures(), treeMaterials()]);
  const mat: Record<string, T.MeshStandardMaterial> = materials(tx);
  const root = new T.Group();
  root.name = "gateway";
  root.position.set(GATEWAY.x, 0, GATEWAY.z);
  root.rotation.y = GATEWAY.yaw;
  const B: Record<string, Batch> = {};
  for (const k of Object.keys(mat))
    B[k] = new Batch({
      world: !["carve", "jali"].includes(k),
      proud: proud(k),
    });
  const instanced = [];
  const inst = (
    matName: string,
    geo: T.BufferGeometry | null,
    matrices: T.Matrix4[],
    { shadow = true, colors }: { shadow?: boolean; colors?: any[] } = {},
  ) => {
    const m = new T.InstancedMesh(geo!, mat[matName], matrices.length);
    matrices.forEach((x, i) => m.setMatrixAt(i, x));
    if (colors)
      colors.forEach((c: string | number | T.Color, i) =>
        m.setColorAt(i, new T.Color(c)),
      );
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    root.add(m);
    instanced.push(m);
    return m;
  };

  buildGateway(B);
  buildTaj(B);
  buildWaterfront(B, inst);
  planters(B);

  // Benches.
  for (const [x, z, yaw] of BENCHES) {
    const F = M(x, PLAZA, z, yaw);
    B.trim.box(-1.1, 1.1, 0.38, 0.5, -0.32, 0.32, F);
    for (const u of [-0.85, 0.85])
      B.basalt.box(u - 0.12, u + 0.12, 0, 0.38, -0.25, 0.25, F);
  }
  // Flagpole with the tricolour (animated in update).
  B.paint.add(
    new T.CylinderGeometry(0.05, 0.1, 13, 8),
    M(FLAG[0], PLAZA + 6.5, FLAG[1]),
  );
  B.basalt.box(
    FLAG[0] - 0.4,
    FLAG[0] + 0.4,
    PLAZA,
    PLAZA + 0.5,
    FLAG[1] - 0.4,
    FLAG[1] + 0.4,
  );
  B.gilt.add(
    new T.SphereGeometry(0.12, 10, 8),
    M(FLAG[0], PLAZA + 13.1, FLAG[1]),
  );

  // Small wind-blown leaves and paper collect against seams on the plaza.
  {
    const bits = [],
      colors = [];
    const tones = [
      0x765032, 0x81522a, 0x64563d, 0x3a3125, 0xc2b895, 0xc4b7a1, 0x4c3827,
    ];
    let seed = 217;
    const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
    for (let n = 0; n < 102; n++) {
      const x = -98 + rand() * 68,
        z = -144 + rand() * 105;
      const count = 3 + rand() * 12;
      for (let i = 0; i < count; i++) {
        const size = 0.024 + 0.044 * rand();
        bits.push(
          M(
            x + rand() * 1.53,
            PLAZA + 0.012,
            z + rand() * 2.11,
            rand() * PI,
            size,
            0.004,
            size * 1.8,
            0.08,
            -0.04,
          ),
        );
        colors.push(tones[Math.floor(rand() * tones.length)]);
      }
    }
    inst("paint", new T.IcosahedronGeometry(1), bits, {
      colors,
      shadow: false,
    });
  }
  // Lamp pedestals have to be in the batch before merging it.
  const onRail = (kind: number) => kind < 3;
  for (const [x, z, kind] of LAMPS)
    if (onRail(kind)) {
      B.trim.box(x - 0.34, x + 0.34, PLAZA, PLAZA + 1.22, z - 0.34, z + 0.34);
      B.trim.box(
        x - 0.4,
        x + 0.4,
        PLAZA + 1.22,
        PLAZA + 1.32,
        z - 0.4,
        z + 0.4,
      );
    }
  // Vendor carts.
  {
    const c = cartTemplates();
    const ms = CARTS.map(([x, z, yaw]) => M(x, PLAZA, z, yaw));
    for (const m of ms) B.wood.add(c.wood!, m);
    inst("iron", c.iron, ms);
    inst("steel", c.glass, ms, { shadow: false });
    const { panel, fabric } = cartCanopy();
    const panels: T.Matrix4[] = [],
      dyes: number[] = [];
    ms.forEach((m, i) => {
      for (let k = 0; k < 12; k++) {
        panels.push(mul(m, M(0.75, 2.33, 0, (k * PI) / 6, 1.25, 1, 1.25)));
        dyes.push(canvasDye(i, k));
      }
    });
    const umbrellas = inst("vcol", panel, panels, { colors: dyes });
    umbrellas.material = fabric as T.MeshStandardMaterial;
    umbrellas.customDepthMaterial = windDepth;
    inst("vcol", c.goods, ms, { shadow: false });
  }
  // Merge static batches.
  for (const [k, b] of Object.entries(B)) {
    const g = b.geometry();
    if (!g) continue;
    const mesh = new T.Mesh(g, mat[k]);
    // Bake ambient shelter into the stone inside the two vaulted passages.
    if (["stone", "trim", "carve", "basalt", "paving"].includes(k)) {
      const p = g.attributes.position,
        shade = [];
      for (let i = 0; i < p.count; i++) {
        const dx = Math.abs(p.getX(i) - GATE.x),
          dz = Math.abs(p.getZ(i) - GATE.z),
          y = p.getY(i);
        const enclosure =
          T.MathUtils.smoothstep(8.95 - dz, 0, 2.4) *
          T.MathUtils.smoothstep(16.1 - dx, 0, 2.4) *
          (1 - T.MathUtils.smoothstep(y, 12.4, 14.6));
        const base =
          (1 - T.MathUtils.smoothstep(y, 0.25, 2.8)) *
          (1 - T.MathUtils.smoothstep(Math.max(dx - 15, dz - 9), 0, 2.2));
        const v = (1 - 0.82 * enclosure) * (1 - 0.39 * base);
        shade.push(v, v, v);
      }
      g.setAttribute("color", new T.Float32BufferAttribute(shade, 3));
      mat[k].vertexColors = true;
    }
    mesh.name = "gateway-" + k;
    mesh.castShadow = ![
      "paving",
      "band",
      "dark",
      "lobby",
      "jali",
      "wet",
    ].includes(k);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
  }

  // Lamps.
  const lamp = lampTemplates();
  const lampM = LAMPS.map(([x, z, kind]) =>
    M(
      x,
      PLAZA + (onRail(kind) ? 1.32 : 0),
      z,
      kind === 1 ? PI / 2 : 0,
      1,
      kind === 3 ? 1.12 : 0.9,
      1,
    ),
  );
  inst("iron", lamp.iron, lampM);
  inst("glass", lamp.glass, lampM, { shadow: false });
  // Festoon lights between the sea-wall lamps.
  {
    const wire = [],
      bulbs = [];
    const tops = LAMPS.filter((l) => l[2] === 1 && l[0] < -90).map(
      ([x, z]) => new T.Vector3(x, PLAZA + 1.32 + 3.45, z),
    );
    tops.sort((a, b) => a.z - b.z);
    for (let i = 1; i < tops.length; i++) {
      const a = tops[i - 1],
        b = tops[i];
      let prev = a;
      for (let k = 1; k <= 24; k++) {
        const t = k / 24,
          p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * PI) * 0.9;
        wire.push(prev, p);
        if (k % 2 === 0 && k < 24) bulbs.push(M(p.x, p.y - 0.06, p.z));
        prev = p;
      }
    }
    const lg = new T.BufferGeometry().setFromPoints(wire);
    const lines = new T.LineSegments(
      lg,
      new T.LineBasicMaterial({ color: 0x222222 }),
    );
    root.add(lines);
    inst("glass", new T.SphereGeometry(0.06, 6, 4), bulbs, { shadow: false });
  }
  // Patrol SUV by the sea-wall barricades.
  {
    const jeep = policeJeep(tx);
    jeep.position.set(JEEP[0], PLAZA, JEEP[1]);
    jeep.rotation.y = JEEP[2];
    root.add(jeep);
  }
  // Crowd barriers.
  {
    const g = barrierTemplate();
    const ms = [];
    for (const [x, z, yaw, n] of BARRIERS)
      for (let i = 0; i < n; i++)
        ms.push(
          Math.abs(yaw) < 0.1
            ? M(x, PLAZA, z + i * 2.3)
            : M(x + i * 2.3, PLAZA, z, yaw),
        );
    inst("steel", g, ms);
  }
  TREES.forEach(([x, z, kind, scale], i) => {
    const tree = treeGeometry(kind, 2197 + 331 * i);
    const m = M(x, PLAZA + 0.36, z, i * 1.7, scale, 1, scale);
    for (const [part, geometry] of Object.entries(tree)) {
      const mesh = new T.Mesh(geometry, treeMat[part]);
      if (geometry.attributes.flex) mesh.customDepthMaterial = windDepth;
      mesh.name = kind + "-" + part;
      mesh.applyMatrix4(m);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
  });

  // Boats: ferries along the jetty and off the sea wall, dinghies further out.
  const boats: {
    x: number;
    z: number;
    yaw: number;
    kind: string;
    phase?: number;
  }[] = [
    { x: -87.4, z: -199, yaw: 0, kind: "ferry" },
    { x: -72.6, z: -197, yaw: PI, kind: "ferry" },
    { x: -80, z: -222.5, yaw: PI / 2, kind: "ferry" },
    { x: -105, z: -140, yaw: 0.07, kind: "ferry" },
    { x: -112, z: -141, yaw: 0.2, kind: "ferry" },
    { x: -122, z: -155, yaw: 0.41, kind: "ferry" },
    { x: -105.5, z: -62, yaw: PI + 0.08, kind: "ferry" },
    { x: -96, z: -232, yaw: 1.2, kind: "ferry" },
    { x: -116, z: -170, yaw: 0.6, kind: "dinghy" },
    { x: -104, z: -88, yaw: 0.1, kind: "dinghy" },
    { x: -103.5, z: -40, yaw: -0.15, kind: "dinghy" },
    { x: -70, z: -238, yaw: 2.2, kind: "dinghy" },
    { x: -118, z: -30, yaw: 0.9, kind: "dinghy" },
  ];
  boats.forEach((b, i) => (b.phase = i * 1.37));
  const ferryGeo = ferryTemplates();
  const ferries = boats.filter((b) => b.kind === "ferry");
  const dinghies = boats.filter((b) => b.kind === "dinghy");
  const ferryMeshes = Object.entries(ferryGeo).map(([k, g]) =>
    inst(
      k,
      g,
      ferries.map(() => new T.Matrix4()),
    ),
  );
  const dg = dinghyTemplate();
  const dinghyColors = [0x2f7d9b, 0xd9a02b, 0x3f8f4f, 0xc2462b, 0x6d4ea0];
  const dinghyMeshes = [
    inst(
      "paint",
      dg.paint,
      dinghies.map(() => new T.Matrix4()),
      { colors: dinghies.map((_, i) => dinghyColors[i % 5]) },
    ),
    inst(
      "wood",
      dg.wood,
      dinghies.map(() => new T.Matrix4()),
    ),
  ];
  const placeBoats = (time: number) => {
    const m = new T.Matrix4();
    const set = (
      list: { x: number; z: number; yaw: number; phase?: number }[],
      meshes: T.InstancedMesh<any, any>[],
    ) =>
      list.forEach((b, i) => {
        const t = time + b.phase!;
        m.compose(
          _v.set(b.x, SEA + Math.sin(t * 0.9) * 0.08, b.z),
          _q.setFromEuler(
            _e.set(
              Math.sin(t * 0.7) * 0.015,
              b.yaw + Math.sin(t * 0.21) * 0.01,
              Math.sin(t * 1.1) * 0.03,
              "YXZ",
            ),
          ),
          _s.set(1, 1, 1),
        );
        for (const mesh of meshes) mesh.setMatrixAt(i, m);
      });
    set(ferries, ferryMeshes);
    set(dinghies, dinghyMeshes);
    for (const mesh of [...ferryMeshes, ...dinghyMeshes])
      mesh.instanceMatrix.needsUpdate = true;
  };
  placeBoats(0);
  for (const mesh of [...ferryMeshes, ...dinghyMeshes]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.computeBoundingSphere();
  }

  // A carved inscription above the arch. Transparent texels leave the
  // existing sandstone grain visible through the weathered lettering.
  if (typeof document !== "undefined") {
    const sheet = document.createElement("canvas");
    sheet.width = 2048;
    sheet.height = 384;
    const ink = sheet.getContext("2d")!;
    ink.font = "bold 67px Georgia, serif";
    ink.textAlign = "center";
    ink.textBaseline = "middle";
    const lines = [
      "ERECTED TO COMMEMORATE THE LANDING IN INDIA",
      "OF THEIR IMPERIAL MAJESTIES KING GEORGE V",
      "AND QUEEN MARY ON THE SECOND OF DECEMBER MCMXI",
    ];
    lines.forEach((line, i) => {
      ink.fillStyle = "rgba(255,228,186,.62)";
      ink.fillText(line, 1026, 104 + i * 93, 1970);
      ink.fillStyle = "rgba(43,28,20,.79)";
      ink.fillText(line, 1024, 100 + i * 93, 1970);
    });
    const words = finished(new T.CanvasTexture(sheet));
    words.colorSpace = T.SRGBColorSpace;
    words.anisotropy = 8;
    const letters = new T.Mesh(
      new T.PlaneGeometry(10.62, 2.02),
      new T.MeshStandardMaterial({
        map: words,
        transparent: true,
        depthWrite: false,
        roughness: 1,
      }),
    );
    letters.position.set(GATE.x, GATE.y + 17.975, GATE.z + 9.038);
    letters.receiveShadow = true;
    root.add(letters);
  }

  // Flag cloth.
  const flagGeo = new T.PlaneGeometry(2.7, 1.8, 18, 12);
  {
    const p = flagGeo.attributes.position,
      cols = new Float32Array(p.count * 3);
    const sa = new T.Color(0xff8a1e),
      wh = new T.Color(0xf6f4ee),
      gr = new T.Color(0x1f7a2a),
      nv = new T.Color(0x1d2a7a);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getY(i);
      let c = v > 0.3 ? sa : v < -0.3 ? gr : wh;
      const rr = Math.hypot(u, v);
      if (rr < 0.27 && rr > 0.17) c = nv;
      cols.set([c.r, c.g, c.b], i * 3);
    }
    flagGeo.setAttribute("color", new T.BufferAttribute(cols, 3));
    flagGeo.translate(1.35, 0, 0);
  }
  const flagRest = flagGeo.attributes.position.array.slice();
  const flag = new T.Mesh(
    flagGeo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.8,
    }),
  );
  flag.position.set(FLAG[0] + 0.06, PLAZA + 11.9, FLAG[1]);
  flag.rotation.y = -0.6;
  flag.castShadow = true;
  root.add(flag);

  const pg = pigeonTemplates();
  const flock = createPigeons(
    (x, z) => height(x, z) === PLAZA && clear(x, z, 0.2),
    rnd,
  );
  const { birds } = flock;
  const { contacts, fixedCount } = plazaContacts(root, birds.length);
  const pigeonColors = birds.map(() => {
    const k = rnd();
    return k < 0.12
      ? 0xfaf1dd
      : k < 0.3
        ? 0x84756c
        : k < 0.45
          ? 0x9a9aa0
          : 0xffffff;
  });
  const pigeonPart = (
    name: string,
    geo: T.BufferGeometry | null,
    colors: number[],
  ) => {
    const mesh = inst(
      "pigeon",
      geo,
      colors.map(() => new T.Matrix4()),
      { colors },
    );
    mesh.name = name;
    overPlaza(mesh);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    return mesh;
  };
  const pigeonBody = pigeonPart("Pigeons", pg.body, pigeonColors);
  const heads = pigeonPart("Pigeon heads", pg.head, pigeonColors);
  const feet = pigeonPart(
    "Pigeon feet",
    pg.foot,
    pigeonColors.flatMap((c) => [c, c]),
  );
  const wings = new T.InstancedMesh(
    pg.wing,
    new T.MeshStandardMaterial({
      color: 0x999fab,
      side: T.DoubleSide,
      roughness: 0.85,
      vertexColors: true,
    }),
    birds.length * 2,
  );
  wings.name = "Pigeon wings";
  wings.castShadow = wings.receiveShadow = true;
  overPlaza(wings);
  // Coloured from the start, or the first take-off compiles another shader.
  wings.setColorAt(0, new T.Color(0xffffff));
  root.add(wings);
  const base = new T.Matrix4(),
    bm = new T.Matrix4(),
    part = new T.Matrix4();
  const tint = new T.Color();
  const sides = [-1, 1];
  const placeBirds = (dt: number, player?: XZ | null) => {
    flock.update(dt, player);
    wings.count = 0;
    contacts.count = fixedCount;
    birds.forEach((b, i) => {
      const air = T.MathUtils.smoothstep(b.height, 0, 0.53);
      const size = 0.73 + (0.14 * (b.stride - 0.14)) / 0.18;
      const peck = b.flight ? 0 : b.pitch / 0.73;
      const pitch = b.flight ? b.pitch : peck * 0.31;
      const step = (b.distance * PI) / (size * 0.083);
      const bob = b.walk * Math.sin(step * 2);
      base.compose(
        _v.set(b.x, PLAZA + b.height, b.z),
        _q.setFromEuler(_e.set(0, b.yaw, 0)),
        _s.setScalar(size),
      );
      if (air < 1) {
        const radius = size * (1 - air);
        part
          .makeRotationY(b.yaw)
          .scale(_s.set(0.211 * radius, 1, 0.32 * radius))
          .setPosition(b.x, PLAZA + 0.009, b.z);
        contacts.setMatrixAt(contacts.count++, part);
      }
      // Rotate around the breast instead of tipping the feet into the stone.
      bm.makeRotationFromEuler(_e.set(pitch, 0, b.bank, "YXZ"));
      _v.set(0, -0.11, 0).applyMatrix4(bm);
      _v.y += 0.11 + 0.006 * bob;
      bm.setPosition(_v).premultiply(base);
      pigeonBody.setMatrixAt(i, bm);
      const glance =
        (1 - air) * (1 - peck) * 0.48 * Math.tanh(3 * Math.sin(b.phase * 2.2));
      part
        .makeRotationFromEuler(
          _e.set(0.92 * peck + 0.45 * air, glance, 0, "YXZ"),
        )
        .setPosition(0, 0.13, 0.075 + 0.017 * bob)
        .premultiply(bm);
      heads.setMatrixAt(i, part);
      for (const side of sides) {
        const swing = side * b.walk;
        const rise = 0.022 * Math.max(0, swing * Math.sin(step));
        part
          .makeRotationX(air * 1.33)
          .setPosition(
            side * 0.028,
            rise + 0.058 * air,
            -0.041 * swing * Math.cos(step) - 0.024 * air,
          )
          .premultiply(base);
        feet.setMatrixAt(2 * i + (side > 0 ? 1 : 0), part);
      }
      if (!b.flight) return;
      pigeonBody.getColorAt(i, tint);
      const beat = Math.sin(b.phase * (28 + b.stride * 27));
      const flap = beat * (b.flight < 1 ? 1.15 : 0.76);
      // Sweep the primaries back alongside the tail on landing. On launch
      // the first downstroke waits until the tips can clear the paving.
      const spread = T.MathUtils.smoothstep(b.height, 0, 0.34);
      for (const side of sides) {
        part.compose(
          _v.set(side * 0.061, 0.15, 0.02),
          _q.setFromEuler(
            _e.set(0, side * (1 - spread) * 1.32, side * flap * spread, "YXZ"),
          ),
          _s.set(side * (0.48 + 0.52 * spread), 1, 0.45 + 0.55 * spread),
        );
        wings.setMatrixAt(wings.count, part.premultiply(bm));
        wings.setColorAt(wings.count++, tint);
      }
    });
    pigeonBody.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    contacts.instanceMatrix.needsUpdate = true;
    feet.instanceMatrix.needsUpdate = true;
    wings.visible = wings.count > 0;
    if (wings.visible) {
      wings.instanceMatrix.needsUpdate = true;
      wings.instanceColor!.needsUpdate = true;
    }
  };
  placeBirds(0);

  root.updateMatrixWorld(true);
  scene.add(root);

  let clock = 0;
  function update(dt = 0.016, time: number, player?: XZ | null) {
    clock = time ?? clock + dt;
    placeBoats(clock);
    // Far away they hold still: nobody can see them or scare them.
    const { x, z } = FLOCK.center;
    if (!player || Math.hypot(player.x - x, player.z - z) < FLOCK_SEEN)
      placeBirds(Math.min(dt, 0.1), player);
    // Flag ripple.
    const p = flagGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = flagRest[i * 3],
        y = flagRest[i * 3 + 1];
      const amp = (x / 2.7) * 0.32;
      p.setZ(i, Math.sin(x * 2.6 - clock * 6.5 + y * 0.6) * amp);
      p.setY(i, y - (x / 2.7) ** 2 * 0.12);
    }
    p.needsUpdate = true;
    flagGeo.computeVertexNormals();
  }

  return {
    root,
    height,
    clear,
    swim,
    update,
    // Chase boom blockers. Ignore low rails, steps, and furniture.
    blocks: [...solidRects.slice(0, 4), TAJ, ANNEX, BOOTH].map(
      ([x0, x1, z0, z1]) => [x0, z0, x1 - x0, z1 - z0],
    ),
    feedPigeons: flock.feed,
    spawn: { ...SPAWN },
    people: PEOPLE.map((p) => ({ ...p })),
  };
}
