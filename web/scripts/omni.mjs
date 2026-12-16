// Build the kaali-peeli microvan, in metres, nose towards -Z.
// node web/scripts/omni.mjs
import { writeFileSync } from "node:fs";
import { createCanvas, ImageData } from "@napi-rs/canvas";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";

const pi = Math.PI,
  V = T.Vector3;
const sides = [-1, 1];
const W = 2048,
  H = 1024;
const black = "#10141a",
  yellow = "#ffbd13",
  ivory = "#fff3ce";
const atlas = createCanvas(W, H);
const ctx = atlas.getContext("2d");
function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function text(s, x, y, size, color, weight = "bold") {
  ctx.font = weight + " " + size + "px Arial";
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(s, x, y);
}

// Separate UV strips so that the permit and hand lettering read on both doors.
const flankUV = (side, y, z) => [
  0.5 - (side * z) / 3.6,
  ((side === 1 ? 0 : 444) + 10 + 535 * (1.02 - y)) / H,
];
rect(0, 0, W, H, black);
let seed = 474;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const s of sides) {
  const [u, v] = flankUV(s, 1.02, 0);
  const x = (z) => W * (u - (s * z) / 3.6);
  const top = v * H;
  for (const [at, h, c] of [
    [26, 3, ivory],
    [32, 9, yellow],
    [44, 2, "#b73517"],
    [352, 3, "#807056"],
  ])
    rect(0, top + at, W, h, c);
  // Hand-painted transport roundel on the sliding door.
  ctx.save();
  ctx.translate(x(0.085), top + 167);
  for (const [radius, color] of [
    [70, yellow],
    [66, black],
    [61, yellow],
    [58, black],
  ]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * pi);
    ctx.fillStyle = color;
    ctx.fill();
  }
  for (const dir of sides) {
    for (let i = 0; i < 3; i++)
      rect(dir * 67, -10 + i * 9, dir * (49 - i * 10), 5, yellow);
  }
  text("MUMBAI", 0, -27, 16, ivory);
  text("TAXI", 0, 0, 36, yellow);
  text("CITY", 0, 30, 15, ivory);
  ctx.restore();
  rect(x(1.29) - 96, top + 89, 192, 49, yellow);
  rect(x(1.29) - 93, top + 92, 186, 43, black);
  rect(x(1.29) - 91, top + 94, 182, 39, yellow);
  text("MH 01 AZ 8793", x(1.29), top + 114, 23, black);
  text("CNG", x(-1.48), top + 149, 22, ivory);
  // Shallow stampings catch a highlight just above the sliding-door track.
  const recess = ctx.createLinearGradient(0, top + 184, 0, top + 207);
  recess.addColorStop(0, "#ffffff00");
  recess.addColorStop(0.43, "#ffffff28");
  recess.addColorStop(0.53, "#000000ad");
  recess.addColorStop(1, "#00000000");
  for (const [from, to] of [
    [-1.594, -0.39],
    [0.678, 1.622],
  ])
    rect(x(from), top + 184, x(to) - x(from), 23, recess);
  const dust = ctx.createLinearGradient(0, top + 246, 0, top + 410);
  dust.addColorStop(0, "#825e3800");
  dust.addColorStop(0.86, "#825e383a");
  dust.addColorStop(1, "#241e1e85");
  rect(0, top + 246, W, 164, dust);
  // Fine scuffs and grime concentrated at the sill.
  for (let i = 0; i < 13000; i++) {
    const depth = rand() ** 3;
    rect(
      rand() * W,
      top + 401 - depth * 300,
      0.6 + rand() * 3,
      0.5 + rand() * 1.4,
      "#b2977540",
    );
  }
}
// Solid paint chips and front/rear graphics on the unused bottom strip.
rect(1810, 885, 238, 139, yellow);
rect(4, 892, 546, 126, "#e89a0d");
rect(9, 897, 536, 116, "#19171b");
rect(12, 900, 530, 110, "#ffc21b");
text("MH 01 AZ 8793", 277, 956, 72, "#121315");
text("O M N I", 763, 950, 67, "#edece6");
text("KEEP DISTANCE", 1343, 949, 69, "#edbc59");
const map = new T.DataTexture(ctx.getImageData(0, 0, W, H).data, W, H);
map.magFilter = T.LinearFilter;
map.minFilter = T.LinearMipmapLinearFilter;
map.flipY = false;
map.colorSpace = T.SRGBColorSpace;

// Each batch becomes one draw per vehicle. As with the motorbike, the
// untextured hardware stores its metalness and roughness in TEXCOORD_0.
const scene = new T.Scene();
const paint = [],
  trim = [],
  glazing = [],
  lamps = [],
  rack = [],
  labels = [];
const rubber = [0x111316, 0.04, 0.71],
  vinyl = [0x282a2c, 0.09, 0.5];
const steel = [0x989da1, 0.76, 0.31],
  chrome = [0xdadddd, 0.86, 0.16];
const amber = [0xff7a0b, 0.14, 0.24],
  lens = [0xe7e5d1, 0.42, 0.14];
const goldUV = () => [0.94, 0.94],
  blackUV = () => [0.866, 0.94];
function add(batch, geo, finish) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const { position: p, uv } = g.attributes;
  if (batch === trim || batch === rack) {
    const [hex, metal, rough] = finish;
    const color = new T.Color(hex);
    const colors = new T.BufferAttribute(new Float32Array(3 * p.count), 3);
    for (let i = 0; i < p.count; i++) {
      colors.setXYZ(i, ...color);
      uv.setXY(i, metal, rough);
    }
    g.setAttribute("color", colors);
  } else if (finish) {
    for (let i = 0; i < p.count; i++)
      uv.setXY(i, ...finish(p.getX(i), p.getY(i), p.getZ(i)));
  }
  batch.push(g);
}
function box(mat, x, y, z, w, h, d, r = 0, batch = trim) {
  const g = r
    ? new RoundedBoxGeometry(w, h, d, 1, r)
    : new T.BoxGeometry(w, h, d);
  add(batch, g.translate(x, y, z), mat);
}
function rod(mat, a, b, r, batch = trim) {
  const dir = new V(...b).sub(new V(...a));
  const mid = new V(...a).addScaledVector(dir, 0.5);
  const g = new T.CylinderGeometry(r, r, dir.length(), 8, 1, true);
  g.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), dir.normalize()),
  );
  add(batch, g.translate(...mid), mat);
}
function path(mat, points, r, batch = trim) {
  for (let i = 1; i < points.length; i++)
    rod(mat, points[i - 1], points[i], r, batch);
}

// Sweep a continuous gasket around the aperture. Every corner shares a
// cross-section with its neighbours so no yellow paint peeks through.
function gasket(points) {
  const n = points.length;
  const normal = new T.Triangle(...points.slice(0, 3)).getNormal(new V());
  const across = points.map((p, i) => {
    const incoming = p
      .clone()
      .sub(points[(i + n - 1) % n])
      .normalize();
    const outgoing = points[(i + 1) % n].clone().sub(p).normalize();
    return incoming.add(outgoing).normalize().cross(normal);
  });
  const ring = (a) =>
    points.concat(points[0]).map((p, i) =>
      p
        .clone()
        .addScaledVector(across[i % n], 0.02 * Math.cos(a))
        .addScaledVector(normal, 0.013 * Math.sin(a))
        .toArray(),
    );
  for (let i = 0; i < 8; i++)
    strip(trim, ring((i * pi) / 4), ring(((i + 1) * pi) / 4), rubber);
}
function graphic(x, y, z, w, h, area, front = false) {
  const g = new T.PlaneGeometry(w, h)
    .rotateY(front ? pi : 0)
    .translate(x, y, z);
  const [left, top, width, height] = area;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (left + width * uv.getX(i)) / W,
      (top + height * (1 - uv.getY(i))) / H,
    );
  add(labels, g);
}

// A band of quads between matching outlines, e.g. a folded wheel arch.
function strip(batch, a, b, mat, reverse = false) {
  const points = [],
    indices = [];
  for (let i = 0; i < a.length; i++) {
    points.push(...a[i], ...b[i]);
    const k = i * 2;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2),
  );
  g.setIndex(reverse ? indices.reverse() : indices);
  g.computeVertexNormals();
  add(batch, g, mat);
}
function surface(batch, outline, holes, project, mat, reverse = false) {
  const points = (arr) => arr.map(([u, v]) => new T.Vector2(u, v));
  const shape = new T.Shape(points(outline));
  shape.holes = holes.map((h) => new T.Path(points(h)));
  const g = new T.ShapeGeometry(shape);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setXYZ(i, ...project(p.getX(i), p.getY(i)));
  if (reverse) g.index.array.reverse();
  g.computeVertexNormals();
  add(batch, g, mat);
}

const axles = [-1.045, 1.13],
  wheelY = 0.29;
const half = 0.77,
  end = 1.79,
  corner = 0.125,
  sill = 0.255,
  belt = 1.02;
const shoulder = half - corner,
  edge = end - corner;
const roofY = 1.735;
const span = (y) => half - 0.098 * (y - belt);
const front = (y) => -end + 0.66 * (y - belt);
const rear = (y) => end - 0.105 * (y - belt);
for (const s of sides) {
  // Side skin with open arches, rolled lips, liners and recessed inner walls.
  const profile = [[-edge, sill]];
  for (const z of axles) {
    const arch = (r) =>
      Array.from({ length: 21 }, (_, i) => [
        z - r * Math.cos((pi * i) / 20),
        wheelY + r * Math.sin((pi * i) / 20),
      ]);
    const arc = arch(0.368);
    profile.push([z - 0.368, sill], ...arc, [z + 0.368, sill]);
    const lip = arch(0.337);
    const edgeAt = (points, x) => points.map(([u, v]) => [s * x, v, u]);
    strip(paint, edgeAt(arc, half), edgeAt(lip, 0.786), blackUV, s < 0);
    strip(trim, edgeAt(lip, 0.786), edgeAt(lip, 0.47), rubber, s < 0);
    surface(trim, lip, [], (u, v) => [s * 0.47, v, u], rubber, s > 0);
    box(rubber, s * 0.676, 0.242, z + 0.339, 0.188, 0.24, 0.017);
  }
  profile.push([edge, sill], [edge, belt], [-edge, belt]);
  surface(
    paint,
    profile,
    [],
    (z, y) => [s * half, y, z],
    (_, y, z) => flankUV(s, y, z),
    s > 0,
  );
  box(rubber, s * 0.756, 0.262, 0.04, 0.04, 0.047, 1.405, 0.01);
  box(vinyl, s * 0.77, 0.379, 0.04, 0.023, 0.049, 1.365, 0.009);
  box(steel, s * 0.783, 0.392, 0.04, 0.005, 0.006, 1.35);
  box(rubber, s * 0.767, 1.013, 0, 0.026, 0.034, 3.34, 0.01);
  box(chrome, s * 0.781, 1.019, 0, 0.004, 0.008, 3.327);
}
box(rubber, 0, 0.342, 0, 1.305, 0.19, 3.46);
for (const s of sides)
  box(
    blackUV,
    0,
    0.6375,
    s * (end - 0.055),
    2 * shoulder,
    0.765,
    0.11,
    0,
    paint,
  );

// Continuous rounded corners from the valance to the tapered roof cap.
function cornerArc(s, f, y, x, z, r) {
  return Array.from({ length: 8 }, (_, i) => {
    const a = (pi * i) / 14;
    return [s * (x - r + r * Math.cos(a)), y, z + f * r * (Math.sin(a) - 1)];
  });
}
for (const s of sides)
  for (const f of sides) {
    const foot = cornerArc(s, f, sill, half, f * end, corner);
    const waist = cornerArc(s, f, belt, half, f * end, corner);
    const head = cornerArc(
      s,
      f,
      roofY,
      span(roofY),
      f < 0 ? front(roofY) : rear(roofY),
      corner,
    );
    strip(paint, foot, waist, blackUV, s === f);
    strip(paint, waist, head, goldUV, s === f);
    path(
      rubber,
      cornerArc(s, f, 1.012, half + 0.002, f * (end + 0.002), corner + 0.002),
      0.014,
    );
  }

// Quadratic corners on trapezoidal window apertures. The paint, gasket and
// tinted pane meet along the same contour, with no painted-in reflections.
function rounded(points, r) {
  return points.flatMap(([x, y], i) => {
    const p = new T.Vector2(x, y);
    const toward = (j) =>
      new T.Vector2(...points[(j + points.length) % points.length])
        .sub(p)
        .setLength(r)
        .add(p);
    return new T.QuadraticBezierCurve(toward(i - 1), p, toward(i + 1))
      .getPoints(5)
      .map((v) => v.toArray());
  });
}
function surround(outline, openings, project, flip) {
  const holes = openings.map((points) => rounded(points, 0.078));
  surface(paint, outline, holes, project, goldUV, flip);
  for (const hole of holes) {
    surface(glazing, hole, [], project, null, flip);
    gasket(hole.map(([u, v]) => new V(...project(u, v))));
  }
}
for (const s of sides) {
  const point = (z, y) => [s * span(y), y, z];
  const panel = (a, b) => [
    [a, 1.085],
    [b, 1.085],
    [b, 1.658],
    [a, 1.658],
  ];
  surround(
    [
      [-edge, belt],
      [edge, belt],
      [rear(roofY) - corner, roofY],
      [front(roofY) + corner, roofY],
    ],
    [
      [
        [-1.535, 1.085],
        [-0.418, 1.085],
        [-0.418, 1.658],
        [-1.155, 1.658],
      ],
      panel(-0.305, 0.578),
      panel(0.705, 1.51),
    ],
    point,
    s > 0,
  );
  for (const z of [-1.128, 0.164, 1.11]) {
    rod(rubber, point(z, 1.084), point(z, 1.66), 0.016);
    rod(steel, [s * 0.782, 1.094, z], [s * 0.727, 1.65, z], 0.004);
  }
  // Sliding door track, panel gaps, inset handles and key barrel.
  for (const z of [-0.362, 0.644]) {
    rod(rubber, [s * half, 0.294, z], [s * half, belt, z], 0.0065);
    rod(rubber, point(z, belt), point(z, roofY), 0.0065);
  }
  path(
    rubber,
    [point(-1.625, 1.02), point(-1.17, 1.713), point(0.645, 1.713)],
    0.006,
  );
  path(
    rubber,
    [[s * half, 0.269, -1.61], [s * half, 0.92, -1.61], point(-1.625, 1.02)],
    0.006,
  );
  box(rubber, s * 0.773, 0.701, 1.13, 0.024, 0.054, 0.934, 0.012);
  box(steel, s * 0.785, 0.718, 1.13, 0.013, 0.009, 0.924);
  for (const z of [-0.518, -0.212]) {
    box(rubber, s * 0.776, 0.857, z, 0.018, 0.067, 0.192, 0.008);
    box(steel, s * 0.795, 0.87, z, 0.029, 0.023, 0.163, 0.01);
    rod(chrome, [s * 0.777, 0.806, z], [s * 0.787, 0.806, z], 0.012);
  }
  box(amber, s * 0.78, 0.813, -1.497, 0.019, 0.035, 0.111, 0.007);
  // Fold-out mirrors.
  rod(rubber, point(-1.47, 1.04), [s * 0.92, 1.17, -1.45], 0.023);
  box(rubber, s * 0.932, 1.225, -1.458, 0.175, 0.159, 0.075, 0.035);
  box(steel, s * 0.932, 1.226, -1.418, 0.141, 0.13, 0.009, 0.004);
}
for (const f of sides) {
  const top = span(roofY) - corner;
  const project = (x, y) => [x, y, f < 0 ? front(y) : rear(y)];
  surround(
    [
      [-shoulder, belt],
      [shoulder, belt],
      [top, roofY],
      [-top, roofY],
    ],
    [
      [
        [-0.609, 1.078],
        [0.609, 1.078],
        [0.544, 1.657],
        [-0.544, 1.657],
      ],
    ],
    project,
    f < 0,
  );
}
for (const x of [-0.56, 0.01]) {
  const wiper = (a, y) => [x + a, y, front(y) - 0.031];
  rod(rubber, [x + 0.39, 1.043, front(1.043)], wiper(0.39, 1.043), 0.014);
  rod(rubber, wiper(0.39, 1.043), wiper(0.19, 1.133), 0.009);
  rod(rubber, wiper(0, 1.117), wiper(0.419, 1.153), 0.012);
}
for (let i = 0; i < 8; i++) {
  const y = 1.147 + i * 0.057;
  rod(
    [0x6c4934, 0.25, 0.54],
    [-0.548, y, rear(y)],
    [0.548, y, rear(y)],
    0.0018,
  );
}

// Rolled drip edge, pressed roof ribs and a tubular luggage carrier.
const roofZ = (front(roofY) + rear(roofY)) / 2;
const roofLength = rear(roofY) - front(roofY);
box(goldUV, 0, 1.756, roofZ, 1.422, 0.121, roofLength + 0.018, 0.059, paint);
box(goldUV, 0, 1.733, roofZ, 1.45, 0.025, roofLength + 0.037, 0.011, paint);
for (let i = -3; i <= 3; i++)
  box(
    goldUV,
    0.159 * i,
    1.817,
    roofZ,
    0.054,
    0.017,
    roofLength - 0.27,
    0.008,
    paint,
  );
for (const s of sides) {
  for (const z of [-0.85, 0.27, 1.395]) {
    box(rubber, s * 0.633, 1.831, z, 0.079, 0.049, 0.119, 0.014, rack);
    rod(steel, [s * 0.63, 1.831, z], [s * 0.674, 1.951, z], 0.014, rack);
  }
  for (const y of [1.86, 1.952])
    rod(steel, [s * 0.674, y, -0.919], [s * 0.674, y, 1.461], 0.013, rack);
}
for (let i = 0; i <= 10; i++) {
  const z = -0.919 + i * 0.238;
  rod(steel, [-0.684, 1.861, z], [0.684, 1.861, z], 0.012, rack);
  if (i === 0 || i === 10)
    rod(steel, [-0.684, 1.952, z], [0.684, 1.952, z], 0.014, rack);
}

// Fascia, headlight reflectors and turn indicators.
for (const f of sides) {
  box(vinyl, 0, 0.391, f * 1.8, 1.58, 0.189, 0.208, 0.055);
  box(rubber, 0, 0.392, f * 1.893, 1.492, 0.065, 0.041, 0.019);
  box(steel, 0, 0.469, f * 1.892, 1.41, 0.012, 0.012);
  const y = f < 0 ? 0.414 : 0.703,
    z = f < 0 ? -1.929 : 1.824;
  box(rubber, 0, y, z, 0.49, 0.136, 0.039, 0.011);
  graphic(0, y, z + 0.021 * f, 0.457, 0.105, [4, 892, 546, 126], f < 0);
}
box(rubber, 0, 0.746, -1.797, 1.378, 0.239, 0.049, 0.023);
box(rubber, 0, 1.012, -1.791, 1.296, 0.026, 0.019, 0.008);
box(rubber, 0, 1.012, 1.791, 1.296, 0.026, 0.019, 0.008);
// Cowl intake under the wipers.
box(rubber, 0, 0.947, -1.794, 0.746, 0.051, 0.01);
for (let i = -17; i <= 17; i++)
  box(vinyl, i * 0.021, 0.947, -1.801, 0.009, 0.045, 0.006);
for (let i = 0; i < 6; i++)
  box(vinyl, 0, 0.666 + 0.032 * i, -1.827, 0.706, 0.012, 0.021);
for (const y of [0.642, 0.855]) box(chrome, 0, y, -1.833, 0.735, 0.009, 0.014);
for (const s of sides) {
  const x = s * 0.504;
  box(steel, x, 0.749, -1.824, 0.271, 0.193, 0.054, 0.021);
  box(lens, x, 0.749, -1.853, 0.245, 0.163, 0.019, 0.009);
  // Convex fluted glass over a recessed reflector.
  const reflector = new T.PlaneGeometry(0.235, 0.15, 28, 8).rotateY(pi);
  const p = reflector.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 0.118,
      v = p.getY(i) / 0.075;
    p.setZ(i, -0.011 * (1 - u * u) * (1 - v * v) - 0.0012 * ((i % 29) % 2));
  }
  reflector.computeVertexNormals();
  add(trim, reflector.translate(x, 0.749, -1.864), [0xd3d7d5, 0.66, 0.21]);
  box(amber, s * 0.672, 0.748, -1.809, 0.076, 0.191, 0.083, 0.029);
  for (let i = -2; i <= 2; i++)
    box(lens, x, 0.749 + i * 0.032, -1.875, 0.23, 0.002, 0.003);
  box(amber, s * 0.643, 0.389, -1.916, 0.134, 0.046, 0.012, 0.006);
  // Rear hatch, stacked taillights and bumper end caps.
  rod(rubber, [s * 0.541, 0.525, 1.792], [s * 0.541, 1.005, 1.792], 0.006);
  box(rubber, s * 0.616, 0.727, 1.79, 0.146, 0.39, 0.063, 0.019);
  box(amber, s * 0.616, 0.859, 1.82, 0.118, 0.096, 0.034, 0.011);
  box(lens, s * 0.616, 0.602, 1.82, 0.117, 0.067, 0.031, 0.01);
  box(null, s * 0.616, 0.724, 1.82, 0.119, 0.158, 0.04, 0.014, lamps);
  for (let i = 0; i < 5; i++)
    box(
      [0x671117, 0.03, 0.23],
      s * 0.616,
      0.672 + 0.026 * i,
      1.84,
      0.11,
      0.004,
      0.004,
    );
  for (const f of sides)
    box(rubber, s * 0.741, 0.386, 1.72 * f, 0.106, 0.185, 0.235, 0.037);
}
box(vinyl, 0, 0.746, -1.846, 0.154, 0.124, 0.021, 0.01);
path(
  chrome,
  [
    [-0.055, 0.783, -1.865],
    [0, 0.803, -1.865],
    [0.056, 0.778, -1.865],
    [-0.056, 0.721, -1.865],
    [0, 0.695, -1.865],
    [0.055, 0.716, -1.865],
  ],
  0.009,
);
box(rubber, 0, 0.862, 1.813, 0.332, 0.067, 0.054, 0.017);
box(steel, 0, 0.877, 1.84, 0.32, 0.014, 0.012);
graphic(0.368, 0.873, 1.796, 0.213, 0.066, [565, 897, 402, 118]);
graphic(0, 0.548, 1.796, 0.483, 0.074, [978, 897, 730, 118]);

// Cabin and right-hand-drive controls visible through real window openings.
const seat = [0x4a2523, 0.04, 0.83],
  piping = [0xa3744c, 0.05, 0.82];
box(vinyl, 0, 0.651, 0, 1.49, 0.066, 3.33);
box(vinyl, 0, 0.997, -1.526, 1.421, 0.185, 0.347, 0.052);
box(rubber, 0.349, 1.104, -1.514, 0.369, 0.143, 0.192, 0.058);
const meterStart = trim.length;
box(rubber, -0.215, 1.122, -1.503, 0.202, 0.14, 0.153, 0.026);
box([0x733b25, 0.07, 0.48], -0.215, 1.126, -1.581, 0.153, 0.085, 0.011);
const meterEnd = trim.length;
rod(vinyl, [0.352, 0.928, -1.44], [0.352, 1.144, -1.192], 0.029);
add(
  trim,
  new T.TorusGeometry(0.162, 0.016, 7, 32)
    .rotateX(-0.63)
    .translate(0.352, 1.144, -1.192),
  rubber,
);
box(vinyl, 0.352, 1.144, -1.192, 0.311, 0.043, 0.039);
rod(vinyl, [0, 1.746, -1.173], [0, 1.532, -1.245], 0.009);
box(rubber, 0, 1.535, -1.244, 0.245, 0.069, 0.025, 0.012);
for (const z of [-0.572, 0.299, 1.241])
  for (const s of sides) {
    const x = s * 0.35;
    box(seat, x, 0.821, z - 0.172, 0.63, 0.137, 0.448, 0.055);
    box(seat, x, 1.043, z, 0.638, 0.506, 0.143, 0.066);
    box(seat, x, 1.387, z, 0.31, 0.172, 0.126, 0.052);
    for (const d of sides) {
      rod(steel, [x + d * 0.085, 1.233, z], [x + d * 0.085, 1.343, z], 0.01);
      rod(
        piping,
        [x + d * 0.231, 0.89, z - 0.071],
        [x + d * 0.231, 1.242, z - 0.071],
        0.006,
      );
    }
  }

function mesh(name, parts, options) {
  const geo = mergeVertices(mergeGeometries(parts), 0.00001);
  const mat = new T.MeshStandardMaterial(options);
  const obj = new T.Mesh(geo, mat);
  obj.name = name;
  scene.add(obj);
}
mesh("Omni", paint, {
  name: "OmniPaint",
  map,
  side: T.DoubleSide,
  roughness: 0.35,
});
mesh("Markings", labels, { name: "OmniLabels", map, roughness: 0.44 });
mesh("Windows", glazing, {
  name: "43545a",
  color: 0x465965,
  transparent: true,
  opacity: 0.47,
  roughness: 0.08,
  side: T.DoubleSide,
});
mesh("TailLamp", lamps, { name: "a71512", color: 0xc42219, roughness: 0.24 });
for (const [name, parts] of [
  ["Coachwork", trim],
  ["RoofRack", rack],
]) {
  mesh(name, parts, {
    name: "OmniHardware",
    vertexColors: true,
    metalness: 0.25,
    roughness: 0.44,
  });
}
// Axle pivots carry plain tyres for standalone viewers. fitCoachwork fits
// the fleet's shared machined wheels at these centres in both game builds.
const tyre = new T.CylinderGeometry(wheelY, wheelY, 0.17, 32).rotateZ(pi / 2);
const tyreMat = new T.MeshStandardMaterial({ color: 0x222222 });
for (const z of axles)
  for (const s of sides) {
    const wheel = new T.Mesh(tyre, tyreMat);
    wheel.name = "Wheel" + (z < 0 ? "F" : "R") + (s < 0 ? "L" : "R");
    wheel.position.set(s * 0.663, wheelY, z);
    scene.add(wheel);
  }

// The passenger variant shares the stampings, glazing, lights and cabin.
export function omniBody() {
  return {
    paint: scene.getObjectByName("Omni").geometry,
    glass: scene.getObjectByName("Windows").geometry,
    brake: scene.getObjectByName("TailLamp").geometry,
    trim: mergeGeometries([
      ...trim.slice(0, meterStart),
      ...trim.slice(meterEnd),
    ]),
    axles,
    wheelY,
    half,
  };
}
if (import.meta.main) {
  // GLTFExporter normally gets its PNG encoder and Blob reader from the browser.
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  globalThis.ImageData = ImageData;
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  const glb = await new GLTFExporter().parseAsync(scene, {
    binary: true,
    trs: true,
  });
  writeFileSync(
    new URL("../public/models/omni.glb", import.meta.url),
    new Uint8Array(glb),
  );
  console.log(
    "Omni",
    glb.byteLength,
    "bytes",
    scene.children.map((o) => [o.name, o.geometry.index.count / 3]),
  );
}
