import * as T from "three";
import { finished } from "../render/texture-budget.ts";
import { canvasMaterial, hangingCloth } from "./shop-fabric.ts";
import { patchShader } from "../render/patch-shader.ts";

// Bake the mouldings of a single bay, in local metres. Shared geometry keeps the
// whole arcade down to a few instanced draws, including the mirrored corner.
const V = T.Vector3,
  halfPi = Math.PI / 2;
function workshop() {
  const p: number[] = [],
    c: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    ids: number[] = [];
  const cube = new T.BoxGeometry();
  const matrix = new T.Matrix4(),
    co = new V(),
    no = new V(),
    rgb = new T.Color();
  const yAxis = new V(0, 1, 0),
    normal = new T.Matrix3();
  function add(
    geo: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    q = new T.Quaternion(),
  ) {
    const { position, normal: ns } = geo.attributes,
      start = p.length / 3;
    matrix.compose(co.set(x, y, z), q, new V(sx, sy, sz));
    normal.getNormalMatrix(matrix);
    rgb.set(color);
    for (let i = 0; i < position.count; i++) {
      co.fromBufferAttribute(position, i).applyMatrix4(matrix);
      no.fromBufferAttribute(ns, i).applyMatrix3(normal).normalize();
      p.push(co.x, co.y, co.z);
      n.push(no.x, no.y, no.z);
      const light =
        (no.y < -0.2 ? 0.65 : 1) *
        (0.79 + 0.21 * T.MathUtils.smoothstep(co.z, 0, 0.55));
      c.push(rgb.r * light, rgb.g * light, rgb.b * light);
      uv.push((co.x + co.z * 0.62) * 0.34, (co.y + co.z * 0.47) * 0.34);
    }
    if (geo.index) for (const i of geo.index.array) ids.push(start + i);
    else for (let i = 0; i < position.count; i++) ids.push(start + i);
  }
  type Rest<A> = A extends [any, ...infer R] ? R : never;
  const box = (...args: Rest<Parameters<typeof add>>) => add(cube, ...args);
  const lathe = (
    color: number,
    x: number,
    y: number,
    z: number,
    pts: number[][],
    sides = 9,
  ) =>
    add(
      new T.LatheGeometry(
        pts.map(([r, h]) => new T.Vector2(r, h)),
        sides,
      ),
      color,
      x,
      y,
      z,
    );
  function beam(
    color: number,
    a: T.Vector3,
    b: T.Vector3,
    width: number,
    depth = width,
  ) {
    const mid = a.clone().lerp(b, 0.5),
      delta = b.clone().sub(a),
      len = delta.length();
    box(
      color,
      ...mid.toArray(),
      width,
      len + 0.001,
      depth,
      new T.Quaternion().setFromUnitVectors(yAxis, delta.normalize()),
    );
  }
  function bake() {
    const g = new T.BufferGeometry();
    for (const [key, data, k] of [
      ["position", p, 3],
      ["normal", n, 3],
      ["color", c, 3],
      ["uv", uv, 2],
    ] as const)
      g.setAttribute(key, new T.Float32BufferAttribute(data, k));
    g.setIndex(ids);
    return g;
  }
  return { box, lathe, beam, add, bake };
}
const pale = 0xb9a583,
  buff = 0x9f8963,
  dark = 0x725335,
  stone = 0x877353;
// Cut a six-petal flower against a recessed, shaded field. The projecting
// rim, petal ridges and boss catch sunlight even at grazing angles.
function rosette(
  add: (
    geo: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    sx?: number,
    sy?: number,
    sz?: number,
    q?: T.Quaternion,
  ) => void,
  x: number,
  y: number,
  z: number,
  radius: number,
) {
  const bud = new T.SphereGeometry(1, 6, 4);
  add(new T.CircleGeometry(radius, 18), dark, x, y, z);
  add(new T.TorusGeometry(radius, 0.026, 5, 18), buff, x, y, z + 0.019);
  for (let i = 0; i < 6; i++) {
    const t = (i * Math.PI) / 3;
    add(
      bud,
      pale,
      x + radius * 0.53 * Math.sin(t),
      y + radius * 0.53 * Math.cos(t),
      z + 0.031,
      radius * 0.207,
      radius * 0.48,
      0.047,
      new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), -t),
    );
  }
  add(bud, buff, x, y, z + 0.072, 0.055, 0.055, 0.042);
}
function arcade() {
  const { box, lathe, beam, add, bake } = workshop();
  // The pointed arch follows two arcs through the springing points and crown.
  for (const s of [-1, 1]) {
    for (const [r, z, w, depth, tone] of [
      [1.665, 0.2, 0.31, 0.29, stone],
      [1.48, 0.29, 0.082, 0.192, buff],
      [1.57, 0.38, 0.05, 0.062, pale],
      [1.8, 0.36, 0.063, 0.09, pale],
      [1.88, 0.21, 0.043, 0.046, stone],
    ]) {
      const arc = (t: number) =>
        new V(
          s * ((r + 0.32) * Math.cos(t * Math.acos(0.32 / (r + 0.32))) - 0.32),
          2.0 + (r + 0.32) * Math.sin(t * Math.acos(0.32 / (r + 0.32))),
          z,
        );
      for (let i = 0; i < 16; i++)
        beam(tone, arc(i / 16), arc((i + 1) / 16), w, depth);
    }
    for (let i = 0; i < 13; i++) {
      const t = ((i + 0.5) * 1.41) / 13;
      box(
        i % 2 ? buff : pale,
        s * (1.99 * Math.cos(t) - 0.32),
        2 + 1.99 * Math.sin(t),
        0.365,
        0.092,
        0.083,
        0.055,
        new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), s * t),
      );
    }
    // Imbricated stone jambs, engaged shafts, and flared capitals.
    box(stone, s * 1.85, 1.03, 0.13, 0.3, 2.04, 0.24);
    for (const x of [1.69, 1.88])
      lathe(buff, s * x, 0, 0.3, [
        [0.145, 0.12],
        [0.145, 0.25],
        [0.12, 0.31],
        [0.095, 0.35],
        [0.095, 0.43],
        [0.11, 0.45],
        [0.1, 0.5],
        [0.088, 1.73],
        [0.108, 1.77],
        [0.09, 1.82],
        [0.149, 1.95],
        [0.15, 2.02],
      ]);
    for (const [y, h, w, z, tone] of [
      [0.1, 0.16, 0.53, 0.36, stone],
      [0.24, 0.1, 0.46, 0.39, pale],
      [1.8, 0.055, 0.39, 0.37, pale],
      [2.03, 0.125, 0.53, 0.43, buff],
      [2.12, 0.042, 0.58, 0.47, pale],
    ])
      box(tone, s * (2 - w * 0.5), y, z / 2, w, h, z);
    rosette(add, s * 1.61, 3.58, 0.131, 0.186);
  }
  // Limestone rail, turned balusters and bracketed ledge.
  for (const [y, h, d, tone] of [
    [0.08, 0.16, 0.63, stone],
    [0.18, 0.045, 0.69, pale],
    [0.841, 0.075, 0.55, buff],
    [0.9, 0.06, 0.63, pale],
    [4.09, 0.06, 0.42, dark],
    [4.17, 0.08, 0.53, buff],
    [4.387, 0.13, 0.66, buff],
    [4.47, 0.056, 0.75, pale],
  ])
    box(tone, 0, y, d / 2, 4, h, d);
  for (let i = -5; i <= 5; i++) {
    lathe(
      buff,
      i * 0.25,
      0.2,
      0.473,
      [
        [0.089, 0],
        [0.089, 0.056],
        [0.045, 0.09],
        [0.076, 0.19],
        [0.078, 0.25],
        [0.044, 0.37],
        [0.037, 0.5],
        [0.062, 0.53],
        [0.084, 0.56],
        [0.084, 0.625],
      ],
      6,
    );
  }
  for (let i = 0; i < 16; i++)
    box(pale, -1.875 + i * 0.25, 4.272, 0.367, 0.11, 0.145, 0.279);
  return bake();
}
function gallery(seed: number) {
  const { box, beam, add, bake } = workshop();
  const iron = 0x474340,
    wood = 0x655446;
  let state = seed;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 3; i++) {
    const y = i * 3;
    const wall = [0xd1c1a9, 0xc1aa9b, 0xdec9a7][seed % 3];
    const start = rand() < 0.5 ? -3 : 3;
    box(wall, start, y + 0.1, 0.38, 5.8, 0.148, 0.82);
    box(wood, start, y + 0.015, 0.73, 5.82, 0.04, 0.143);
    for (const h of [0.25, 0.86, 1])
      box(iron, start, y + h, 0.776, 5.8, 0.035, 0.034);
    for (let j = 0; j <= 36; j++)
      box(iron, start + (j - 18) * 0.16, y + 0.57, 0.778, 0.021, 0.876, 0.021);
    for (const s of [-1, 1]) {
      box(iron, start + s * 2.88, y + 0.58, 0.39, 0.034, 0.85, 0.034);
      box(iron, start + s * 2.88, y + 1, 0.4, 0.033, 0.041, 0.79);
      beam(
        iron,
        new V(start + s * 2.46, y - 0.46, 0.04),
        new V(start + s * 2.46, y, 0.72),
        0.066,
      );
    }
    // Side-mounted flower boxes with rolled rims and overlapping leaves.
    // Keep them in the gallery batch so distant balconies cost no extra draws.
    const pot = start + (i % 2 ? 1.78 : -1.78);
    const clay = [0x904c37, 0x734233, 0x9c6346][(seed + i) % 3];
    box(clay, pot, y + 0.93, 0.85, 0.76, 0.22, 0.26);
    box(0x472f20, pot, y + 1.046, 0.85, 0.74, 0.018, 0.246);
    for (const h of [0.86, 1.023])
      box(clay, pot, y + h, 0.852, 0.79, 0.047, 0.29);
    for (const side of [-1, 1])
      box(iron, pot + side * 0.29, y + 0.927, 0.995, 0.025, 0.246, 0.018);
    for (let j = 0; j < 20; j++) {
      const angle = j * 2.4 + seed;
      const q = new T.Quaternion().setFromEuler(
        new T.Euler(0.45 + 0.34 * Math.cos(j), angle, 0.73),
      );
      const leaf = new T.OctahedronGeometry(1);
      add(
        leaf,
        [0x486136, 0x53682d, 0x71843e, 0x385038][j % 4],
        pot + 0.33 * Math.sin(angle * 3),
        y + 1.125 + 0.063 * Math.cos(angle),
        0.86 + 0.102 * Math.cos(angle * 2),
        0.045,
        0.164,
        0.041,
        q,
      );
    }
    // Weathered corrugated sunshades and iron outriggers.
    const metal = [0xa39884, 0x82695d, 0x626969][Math.floor(rand() * 3)];
    const roll = new T.Quaternion().setFromAxisAngle(new V(1, 0, 0), 0.21);
    const x = rand() < 0.5 ? -start : start;
    box(metal, x, y + 2.52, 0.44, 5.92, 0.052, 1.05, roll);
    box(dark, x, y + 2.38, 0.94, 5.93, 0.067, 0.045);
    for (let j = -18; j <= 18; j++)
      box(metal, x + j * 0.16, y + 2.55, 0.44, 0.029, 0.023, 1.05, roll);
    for (const side of [-1, 1])
      beam(
        iron,
        new V(x + side * 2.72, y + 1.93, 0.04),
        new V(x + side * 2.72, y + 2.38, 0.87),
        0.036,
      );
    // Collect runoff under each shade in a horizontal gutter with offsets
    // that meet the downpipes on either side of the building.
    add(
      new T.CylinderGeometry(0.057, 0.057, 5.84, 10).rotateZ(halfPi),
      0x6e6250,
      x,
      y + 2.35,
      0.955,
    );
    beam(
      0x6e6250,
      new V(x + Math.sign(x) * 2.79, y + 2.35, 0.95),
      new V(x + Math.sign(x) * 2.79, y + 2.06, 0.15),
      0.086,
    );
    // Iron condenser cages, axial fan, grille, and cable to the sill.
    const u = -start + (rand() < 0.5 ? 1.19 : -1.29),
      v = y + 0.74;
    box(wall, u, v, 0.258, 0.836, 0.586, 0.43);
    const fan = new T.CylinderGeometry(0.218, 0.218, 0.032, 14).rotateX(halfPi);
    add(fan, iron, u - 0.08, v, 0.485);
    for (let k = -4; k <= 4; k++)
      box(wall, u - 0.08, v + k * 0.044, 0.507, 0.45, 0.014, 0.018);
    for (let k = -2; k <= 2; k++)
      box(0x8c8275, u + 0.27, v + k * 0.048, 0.487, 0.13, 0.023, 0.02);
    for (const s of [-1, 1])
      box(iron, u + s * 0.345, v - 0.305, 0.254, 0.03, 0.038, 0.56);
    box(0x605c51, u - 0.429, v + 0.45, 0.139, 0.023, 1.06, 0.028);
  }
  for (const u of [-5.79, 5.84]) {
    box(0x685749, u, 4.5, 0.144, 0.091, 9, 0.091);
    for (let j = 0; j < 5; j++)
      box(0xa89d8c, u, 0.37 + 2 * j, 0.143, 0.138, 0.047, 0.158);
  }
  return bake();
}
// Set narrow lights back behind the parapet. The glass sits just in front of
// the dark wall inside each opening. Only a few bays have closed shutters.
function windows(shutter: boolean) {
  const { box, bake, beam } = workshop();
  const teak = 0x553e2d;
  for (let k = -3; k < 4; k++) {
    const x = 0.257 * k;
    box(k % 2 ? 0x525554 : 0x474949, x, 1.52, 0.047, 0.254, 1.877, 0.042);
    box(teak, x - 0.126, 1.52, 0.083, 0.034, 1.952, 0.026);
  }
  for (let i = 0; i <= 4; i++)
    box(teak, 0, 0.6 + i * 0.462, 0.098, 1.86, 0.038, 0.045);
  for (const side of [-1, 1]) {
    box(teak, side * 0.909, 1.53, 0.091, 0.089, 1.964, 0.067);
    for (let i = 0; i < 10; i++) {
      const t = (i * Math.PI) / 20;
      const pt = (a: number) =>
        new V(0.9 * Math.sin(a) * side, 2.45 + 0.692 * Math.cos(a), 0.067);
      beam(teak, pt(t), pt(t + Math.PI / 20), 0.075, 0.056);
      if (i % 3 === 0) beam(teak, new V(0, 2.45, 0.067), pt(t), 0.027);
    }
    if (!shutter) continue;
    const wood = 0x5a6251;
    const x = side * 0.641;
    box(wood, x, 1.53, 0.14, 0.51, 1.924, 0.065);
    for (let i = 0; i < 15; i++)
      box(wood, x, 1.024 + 0.093 * i, 0.187, 0.43, 0.052, 0.063);
    for (const s of [-1, 1])
      box(wood, x + s * 0.23, 1.55, 0.206, 0.041, 1.859, 0.036);
  }
  return bake();
}
const wash = [
  [-0.97, 0.94, 1.42, 0xb95642],
  [-0.09, 0.65, 0.88, 0xe1cba5],
  [0.92, 0.91, 1.22, 0x467273],
];
function clothesline() {
  const { box, beam, bake } = workshop();
  // A triangular clothesline bracket, hung outside the balcony rail.
  for (const side of [-1, 1])
    beam(
      0x49332c,
      new V(1.52 * side, 1.62, 0.057),
      new V(1.57 * side, 1.88, 1.03),
      0.022,
    );
  beam(0x392920, new V(-1.59, 1.88, 1.03), new V(1.59, 1.88, 1.03), 0.012);
  for (const [x, w] of wash)
    for (const side of [-1, 1])
      box(
        0xcdad7b,
        x + side * (w * 0.5 - 0.016),
        1.88,
        1.048,
        0.024,
        0.09,
        0.035,
      );
  return bake();
}

function entrance() {
  const { box, beam, lathe, add, bake } = workshop();
  const iron = 0x292927;
  for (const side of [-1, 1]) {
    // Spring from clustered columns below the first floor.
    for (const [r, z, w, tone] of [
      [1.68, 0.1, 0.39, stone],
      [1.48, 0.15, 0.078, buff],
      [1.6, 0.177, 0.052, pale],
      [1.83, 0.16, 0.075, pale],
    ]) {
      const arc = (t: number) =>
        new V(
          side *
            ((r + 0.32) * Math.cos(t * Math.acos(0.32 / (r + 0.32))) - 0.32),
          1.72 + 0.85 * (r + 0.32) * Math.sin(t * Math.acos(0.32 / (r + 0.32))),
          z,
        );
      for (let i = 0; i < 17; i++)
        beam(tone, arc(i / 17), arc((i + 1) / 17), w, 0.141);
    }
    for (const x of [1.67, 1.86]) {
      lathe(buff, side * x, 0, 0.142, [
        [0.134, 0.1],
        [0.134, 0.28],
        [0.109, 0.33],
        [0.12, 0.38],
        [0.092, 0.41],
        [0.084, 1.46],
        [0.103, 1.49],
        [0.095, 1.51],
        [0.145, 1.687],
        [0.155, 1.731],
      ]);
    }
    box(pale, side * 1.72, 1.745, 0.144, 0.546, 0.097, 0.227);
    box(stone, side * 1.954, 1.742, 0.126, 0.118, 3.379, 0.202);
    rosette(add, side * 1.55, 3.066, 0.079, 0.168);
    // Faceted stones between the two raised archivolts.
    for (let i = 0; i < 12; i++) {
      const t = ((i + 0.5) * 1.415) / 12;
      const u = Math.cos(t),
        v = Math.sin(t);
      box(
        i % 3 === 1 ? buff : 0xc9aa7e,
        side * (2.032 * u - 0.32),
        1.72 + 1.727 * v,
        0.181,
        0.155,
        0.179 + 0.032 * v,
        0.049,
        new T.Quaternion().setFromAxisAngle(
          new V(0, 0, 1),
          side * Math.atan2(v, 0.85 * u),
        ),
      );
    }
    for (const x of [1.67, 1.86]) {
      for (const dx of [-0.065, 0, 0.065]) {
        beam(
          pale,
          new V(side * x + dx * 0.6, 1.515, 0.222),
          new V(side * x + dx, 1.68, 0.282),
          0.029,
          0.039,
        );
      }
    }
    box(buff, side * 1.72, 1.81, 0.151, 0.572, 0.04, 0.284);
  }
  for (let k = -8; k <= 8; k++) {
    const x = 0.167 * k,
      tip = 1.47 + 0.25 * Math.cos(x * 2.3);
    box(iron, x, tip * 0.5, 0.084, 0.028, tip, 0.028);
    lathe(
      0x806b4e,
      x,
      tip,
      0.084,
      [
        [0.018, 0],
        [0.036, 0.05],
        [0.008, 0.131],
      ],
      6,
    );
  }
  for (const h of [0.253, 1.17, 1.312])
    box(iron, 0, h, 0.08, 2.966, 0.049, 0.044);
  return bake();
}
function cinema(cover: HTMLImageElement) {
  const banner = document.createElement("canvas");
  banner.width = 1536;
  banner.height = 540;
  const ctx = banner.getContext("2d")!,
    w = cover.width / 2;
  ctx.fillStyle = "#dfc397";
  ctx.fillRect(0, 0, 1536, 540);
  ctx.drawImage(cover, 0, 0, w, w, 4, 4, 530, 530);
  ctx.drawImage(cover, w, 0, w, w, 1002, 4, 530, 530);
  const grad = ctx.createLinearGradient(0, 0, 1536, 0);
  for (const [pos, c] of [
    [0, "#41171600"],
    [0.26, "#41171600"],
    [0.36, "#411716"],
    [0.64, "#411716"],
    [0.74, "#41171600"],
    [1, "#41171600"],
  ] as const)
    grad.addColorStop(pos, c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1536, 540);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ecd9ad";
  ctx.font = "bold 69px Georgia";
  ctx.fillText("REGAL", 768, 110);
  ctx.font = "bold 43px Arial";
  ctx.fillText("C I N E M A", 768, 173);
  ctx.font = 'bold 104px "Kohinoor Devanagari",sans-serif';
  ctx.fillText("रंगमहल", 768, 315, 447);
  ctx.font = "bold 40px Arial";
  ctx.fillText("NOW SHOWING", 768, 414);
  ctx.font = "bold 32px Georgia";
  ctx.fillText("12.30    3.30    6.30    9.30", 768, 476);
  ctx.strokeStyle = "#ffdfaa";
  ctx.lineWidth = 7;
  ctx.strokeRect(11, 11, 1514, 518);
  const map = finished(new T.CanvasTexture(banner));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({ map, roughness: 0.72 });
}
function scaffold() {
  const { box, beam, bake } = workshop();
  const steel = 0x4a4742;
  box(steel, 0, 0, 0, 6.82, 2.42, 0.124);
  for (const side of [-1, 1]) {
    box(0xa77b52, 0, side * 1.181, 0.081, 6.85, 0.047, 0.108);
    box(0xa77b52, side * 3.357, 0, 0.081, 0.057, 2.42, 0.108);
    for (const x of [1.84, 2.98]) {
      box(steel, side * x, 0, -0.5, 0.084, 2.291, 0.08);
      beam(
        steel,
        new V(side * x, -0.99, -0.034),
        new V(side * x, -1.63, -1.167),
        0.081,
      );
      box(steel, side * x, 0.989, -0.568, 0.065, 0.068, 1.239);
    }
  }
  for (const x of [-2.37, 0, 2.37]) {
    beam(steel, new V(x, 1.19, 0.016), new V(x, 1.32, 0.635), 0.032);
    box(0x33312e, x, 1.25, 0.64, 0.472, 0.11, 0.29);
    box(0xf6ddad, x, 1.19, 0.62, 0.368, 0.018, 0.226);
  }
  return bake();
}
export async function createFortDetails() {
  const loader = new T.TextureLoader();
  const [cover, tex] = await Promise.all(
    ["/poster.jpg", "/concrete.jpg"].map((url) => loader.loadAsync(url)),
  );
  const ad = cinema(cover.image);
  const sign = new T.PlaneGeometry(),
    bracket = scaffold(),
    gate = entrance();

  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  const mat = new T.MeshStandardMaterial({
    map: tex,
    bumpMap: tex,
    bumpScale: 0.011,
    roughness: 0.85,
    vertexColors: true,
  });
  mat.onBeforeCompile = (s) => {
    // Offset the stone texture by bay, keeping the bump and colour aligned.
    s.vertexShader = patchShader(s.vertexShader, [
      "#include <uv_vertex>",
      `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vMapUv+=instanceMatrix[3].xz*.317+instanceMatrix[3].yy*.163;
        vBumpMapUv=vMapUv;
      #endif`,
    ]);
    s.fragmentShader = patchShader(s.fragmentShader, [
      "#include <map_fragment>",
      `
 vec3 mottling=texture2D(map,vMapUv).rgb;
 diffuseColor.rgb*=clamp(.39+1.51*mottling,.20,1.15);`,
    ]);
  };
  const timber = [windows(false), windows(true)],
    line = clothesline(),
    laundry = hangingCloth(),
    fabric = canvasMaterial();
  const bay = arcade(),
    galleries = [5, 7, 12].map(gallery);
  return (
    put: (
      geo: T.BufferGeometry,
      mat: T.Material,
      color: number | T.Color,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      yaw: number,
    ) => void,
  ) => {
    for (let i = 0; i < 6; i++)
      put(gate, mat, 0xffffff, 60, 0.124, 14 + i * 4, 1, 1, 1, halfPi);
    for (const [x, y, z, r] of [
      [61.284, 5.05, 22.29, halfPi],
      [61.294, 8.44, -18.47, halfPi],
      [82.62, 5.06, 17.16, -halfPi],
    ]) {
      put(bracket, mat, 0xffffff, x, y, z, 1, 1, 1, r);
      put(sign, ad, 0xffffff, x + Math.sin(r) * 0.074, y, z, 6.7, 2.327, 1, r);
    }
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 4; j++) {
        put(
          bay,
          mat,
          [0xffffff, 0xeee4d0, 0xf7f1e8][(i * 7 + j) % 3],
          60,
          3.65 + j * 4.5,
          14 + i * 4,
          1,
          1,
          1,
          halfPi,
        );
        put(
          timber[(i + 3 * j) % 4 === 2 ? 1 : 0],
          mat,
          0xffffff,
          60,
          3.65 + j * 4.5,
          14 + i * 4,
          1,
          1,
          1,
          halfPi,
        );
      }
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 4; j++)
        put(
          bay,
          mat,
          0xf2e7cc,
          50 + i * 4,
          3.65 + j * 4.5,
          12,
          1,
          1,
          1,
          Math.PI,
        );
    for (const [x, y, z, r, tint] of [
      [60, 6.74, -14.9, halfPi, 0xffffff],
      [60, 12.75, -21.13, halfPi, 0xe8c191],
      [60, 15.74, -14.93, halfPi, 0xfbe9cd],
      [84, 9.79, -15.03, -halfPi, 0xffffc2],
      [84, 3.78, 39.12, -halfPi, 0xe1e2ce],
      [60, 6.78, -38.91, halfPi, 0xffffff],
      [60, 15.78, -56.87, halfPi, 0xeeeec8],
    ]) {
      put(line, mat, 0xffffff, x, y, z, 1, 1, 1, r);
      for (const [u, w, h, dye] of wash)
        put(
          laundry,
          fabric,
          new T.Color(dye).multiply(new T.Color(tint)),
          x + Math.sin(r) * 1.03,
          y + 1.88,
          z - Math.sin(r) * u,
          w,
          h,
          1,
          r,
        );
    }
    // Market façades continuing across the junction from the arcade.
    for (const [x, z, yaw, levels] of [
      [60, -18, halfPi, 3],
      [60, -42, halfPi, 1],
      [60, -54, halfPi, 3],
      [84, 42, -halfPi, 2],
      [84, -18, -halfPi, 2],
      [84, -42, -halfPi, 3],
      [54, -12, 0, 3],
      [42, -12, 0, 2],
      [30, -12, 0, 1],
      [90, -12, 0, 2],
    ]) {
      for (let i = 0; i < levels; i++)
        put(
          galleries[(Math.abs(z + x) / 6 + i) % 3],
          mat,
          0xffffff,
          x,
          3.68 + i * 9,
          z,
          1,
          1,
          1,
          yaw,
        );
    }
  };
}
