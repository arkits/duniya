import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createCanvas } from "@napi-rs/canvas";

// Metres in the original vehicle's frame, nose toward -Z. All of the fitted
// hardware shares one draw per vehicle, with finish encoded per vertex.
const chrome = [0xd6d4c9, 0.93, 0.125],
  steel = [0x85847c, 0.78, 0.32],
  tyre = [0x262324, 0.01, 0.82],
  gasket = [0x19191b, 0.03, 0.52],
  black = [0x24232a, 0.28, 0.22],
  yellow = [0xe9a820, 0.15, 0.28],
  red = [0x9e3224, 0.11, 0.29],
  brass = [0xe8b957, 0.66, 0.29],
  ruby = [0xb20c0c, 0.24, 0.105],
  amber = [0xff8315, 0.2, 0.13],
  crystal = [0xb6b7b2, 0.72, 0.105],
  vinyl = [0x5b3828, 0.03, 0.53];

function kit(scene) {
  const parts = [];
  function add(g, [hex, metal, rough]) {
    const c = new T.Color(hex),
      n = g.attributes.position.count;
    const tint = new T.BufferAttribute(new Float32Array(3 * n), 3);
    const finish = new T.BufferAttribute(new Float32Array(2 * n), 2);
    for (let i = 0; i < n; i++) {
      tint.setXYZ(i, c.r, c.g, c.b);
      finish.setXY(i, metal, rough);
    }
    g.setAttribute("color", tint);
    g.setAttribute("finish", finish);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  function box(x, y, z, w, h, d, mat, r = 0, angle = 0) {
    const g = r
      ? new RoundedBoxGeometry(w, h, d, 2, r)
      : new T.BoxGeometry(w, h, d);
    add(g.rotateX(angle).translate(x, y, z), mat);
  }
  function bar(a, b, r, mat) {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b),
      v = q.clone().sub(p);
    const g = new T.CylinderGeometry(r, r, v.length(), 10);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        v.normalize(),
      ),
    );
    add(g.translate(...p.lerp(q, 0.5)), mat);
  }
  function pipe(points, r, mat) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    add(new T.TubeGeometry(path, points.length * 4, r, 8), mat);
  }
  // Nested pressed bezel, convex reflector, concentric prisms and flutes.
  function lamp(x, y, z, r, side, mat) {
    for (const [size, wire, depth, coat] of [
      [1.13, 0.12, -0.09, gasket],
      [1, 0.105, 0.045, chrome],
      [0.87, 0.05, 0.075, steel],
      [0.61, 0.023, 0.22, mat],
      [0.32, 0.017, 0.26, crystal],
    ]) {
      add(
        new T.TorusGeometry(size * r, wire * r, 6, 28).translate(
          x,
          y,
          z + side * depth * r,
        ),
        coat,
      );
    }
    add(
      new T.SphereGeometry(1, 24, 12)
        .scale(0.91 * r, 0.91 * r, 0.27 * r)
        .translate(x, y, z),
      mat,
    );
    for (let i = -3; i <= 3; ++i) {
      const u = i * 0.2,
        h = Math.sqrt(0.76 - u * u);
      pipe(
        [-1, 0, 1].map((v) => [
          x + r * u,
          y + v * r * h,
          z + side * r * (v === 0 ? 0.27 * Math.sqrt(1 - u * u) : 0.08),
        ]),
        r * 0.014,
        mat === crystal ? steel : mat,
      );
    }
  }
  function sign(x, y, z, w, h, angle, background, ink, text) {
    const c = createCanvas(768, Math.round((768 * h) / w)),
      ctx = c.getContext("2d");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
    ctx.font = "bold " + Math.round(c.height * 0.68) + "px Nirmala UI, Arial";
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 384, c.height * 0.47, 718);
    const map = new T.CanvasTexture(c);
    const plane = new T.PlaneGeometry(w, h).rotateY(angle).translate(x, y, z);
    const label = new T.Mesh(
      plane,
      new T.MeshStandardMaterial({ map, roughness: 0.47 }),
    );
    scene.add(label);
  }
  function finish() {
    const mesh = new T.Mesh(
      mergeGeometries(parts),
      new T.MeshStandardMaterial({ vertexColors: true }),
    );
    mesh.name = "FittedHardware";
    scene.add(mesh);
  }
  return { box, bar, pipe, lamp, sign, finish, add };
}

function rickshaw(k) {
  const { box, bar, pipe, lamp, add, sign } = k;
  // Rolled mudguard with a flattened crown over the steerable front tyre.
  const centre = 0.028,
    axle = -1.09,
    arc = (x, r, a) => [
      centre + x,
      0.272 + r * Math.cos(a),
      axle + r * Math.sin(a),
    ];
  const fender = new T.CylinderGeometry(
    0.337,
    0.337,
    0.295,
    32,
    1,
    true,
    -1.51,
    2.28,
  );
  fender
    .rotateZ(-Math.PI / 2)
    .rotateX(-Math.PI / 2)
    .translate(centre, 0.272, axle);
  add(fender, black);
  // The front wheel is visible from both sides, unlike a car's axle ends.
  const rim = new T.LatheGeometry(
    [
      [0, 0.125],
      [0.069, 0.116],
      [0.079, 0.089],
      [0.123, 0.087],
      [0.15, 0.105],
      [0.165, 0.093],
      [0.171, 0.068],
    ].map(([r, x]) => new T.Vector2(r, x)),
    32,
  );
  add(rim.rotateZ(Math.PI / 2).translate(centre, 0.272, axle), steel);
  add(
    new T.TorusGeometry(0.154, 0.008, 6, 36)
      .rotateY(Math.PI / 2)
      .translate(centre - 0.106, 0.272, axle),
    chrome,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      y = 0.272 + Math.cos(a) * 0.056,
      z = axle + Math.sin(a) * 0.056;
    bar([centre - 0.113, y, z], [centre - 0.126, y, z], 0.009, chrome);
  }
  for (const s of [-1, 1]) {
    pipe(
      Array.from({ length: 12 }, (_, i) =>
        arc(s * 0.148, 0.338, -1.51 + (i * 2.28) / 11),
      ),
      0.011,
      chrome,
    );
    bar(
      [centre + s * 0.138, 0.272, axle],
      [centre + s * 0.135, 0.581, -0.984],
      0.023,
      steel,
    );
    bar(
      [centre + s * 0.145, 0.283, axle],
      [centre + s * 0.146, 0.422, -1.386],
      0.009,
      chrome,
    );
    lamp(s * 0.44, 0.871, -1.324, 0.096, -1, crystal);
    box(s * 0.517, 0.671, -1.304, 0.136, 0.045, 0.023, amber, 0.011);
    box(s * 0.756, 0.384, 0.092, 0.122, 0.049, 1.22, steel, 0.018);
    for (let i = 0; i < 4; i++)
      box(s * (0.73 + i * 0.026), 0.413, 0.092, 0.013, 0.012, 1.2, tyre);
    box(s * 0.704, 0.224, 1.106, 0.235, 0.307, 0.021, tyre, 0.009, -0.12);
    box(s * 0.709, 0.16, 1.13, 0.213, 0.018, 0.009, yellow);
    pipe(
      [
        [s * 0.736, 0.588, -0.822],
        [s * 0.704, 1.12, -0.881],
        [s * 0.712, 1.57, -0.838],
        [s * 0.717, 1.724, -0.643],
      ],
      0.023,
      chrome,
    );
    bar([s * 0.718, 1.668, 0.74], [s * 0.718, 0.815, 0.655], 0.024, tyre);
    for (let i = 0; i < 5; i++)
      bar(
        [s * 0.65, 1.765, -0.85 + 0.48 * i],
        [s * 0.726, 1.706, -0.85 + 0.48 * i],
        0.012,
        steel,
      );
    box(s * 0.85, 1.341, -0.983, 0.118, 0.171, 0.015, chrome, 0.007);
    bar([s * 0.208, 1.052, -0.721], [s * 0.388, 1.083, -0.663], 0.024, tyre);
    bar([0, 1.044, -0.78], [s * 0.205, 1.052, -0.72], 0.017, chrome);
    for (let j = 0; j < 5; j++)
      box(s * 0.731, 0.479, 0.06 + j * 0.112, 0.012, 0.014, 0.074, gasket);
  }
  box(0, 0.938, -0.168, 0.56, 0.395, 0.119, vinyl, 0.052, -0.14);
  box(0, 0.79, -0.349, 0.56, 0.128, 0.427, vinyl, 0.05);
  for (let i = -4; i <= 4; i++)
    bar([i * 0.057, 0.83, -0.238], [i * 0.057, 1.086, -0.271], 0.004, tyre);
  bar([0, 0.58, -0.82], [0, 1.05, -0.773], 0.044, gasket);
  box(0.385, 1.18, -0.91, 0.236, 0.159, 0.146, black, 0.029);
  sign(0.385, 1.184, -0.831, 0.196, 0.077, 0, "#191814", "#f9cc67", "₹  २६.००");
  box(0, 1.769, -1.073, 0.36, 0.114, 0.073, black, 0.021);
  sign(0, 1.77, -1.112, 0.337, 0.09, Math.PI, "#282523", "#ffcf60", "मुंबई");
  pipe(
    [
      [-0.671, 1.746, -1.074],
      [0, 1.77, -1.094],
      [0.671, 1.746, -1.074],
    ],
    0.012,
    brass,
  );
}

function bus({ box, bar, pipe, lamp, sign }) {
  // A separate engine hatch, stamped vents and safety stripes on the rear.
  box(0, 1.154, 5.045, 1.367, 0.567, 0.05, gasket, 0.024);
  box(0, 1.154, 5.066, 1.327, 0.533, 0.039, red, 0.018);
  for (let i = 0; i < 7; i++) {
    const y = 1.01 + i * 0.052;
    box(0, y, 5.09, 1.191, 0.03, 0.011, gasket);
    box(0, y + 0.018, 5.102, 1.207, 0.012, 0.039, red, 0, 0.23);
  }
  for (const s of [-1, 1]) {
    box(s * 0.718, 1.181, 5.055, 0.041, 0.47, 0.049, steel, 0.014);
    box(s * 0.539, 0.934, 5.104, 0.128, 0.034, 0.03, steel, 0.009);
    box(s * 0.931, 1.161, 5.087, 0.382, 0.099, 0.026, amber, 0.012);
    box(s * 1.111, 0.314, 3.808, 0.369, 0.407, 0.039, tyre, 0.018, -0.14);
    for (const end of [-1, 1]) {
      pipe(
        [
          [s * 1.18, 0.509, 5.14 * end],
          [s * 1.25, 0.509, 5.067 * end],
          [s * 1.256, 0.509, 4.754 * end],
        ],
        0.031,
        steel,
      );
      box(s * 1.097, 1.422, 5.049 * end, 0.201, 0.08, 0.051, amber, 0.02);
      box(s * 1.127, 2.899, 5.034 * end, 0.096, 0.159, 0.055, gasket, 0.024);
      lamp(s * 1.126, 2.899, 5.063 * end, 0.04, end, end === 1 ? ruby : amber);
      for (const dx of [-1, 1])
        lamp(
          s * (0.938 + dx * 0.084),
          0.94,
          5.092 * end,
          0.066,
          end,
          end === 1 ? ruby : crystal,
        );
      box(s * 0.906, 0.566, 5.134 * end, 0.129, 0.231, 0.101, gasket, 0.038);
      for (let i = 0; i < 6; i++)
        box(
          s * 1.179,
          0.787 + i * 0.127,
          5.03 * end,
          0.017,
          0.017,
          0.019,
          steel,
        );
    }
    const pivot = s * 0.542;
    bar([pivot - 0.32, 1.605, -5.08], [pivot, 1.87, -5.095], 0.016, gasket);
    bar(
      [pivot - 0.343, 1.722, -5.1],
      [pivot + 0.361, 2.017, -5.1],
      0.019,
      gasket,
    );
    bar(
      [pivot - 0.297, 1.738, -5.12],
      [pivot + 0.27, 1.978, -5.12],
      0.007,
      steel,
    );
    // Catch light on the rain gutter and the seams between skirt panels.
    bar([s * 1.248, 2.785, -4.947], [s * 1.248, 2.785, 4.947], 0.022, steel);
    for (const z of [-4.47, -3.91, -2.21, -1.11, 0, 1.11, 2.21, 4.011, 4.79]) {
      box(s * 1.231, 1.027, z, 0.02, 0.505, 0.017, gasket);
      for (const y of [0.83, 1.18])
        box(s * 1.25, y, z, 0.019, 0.025, 0.025, steel);
    }
    for (let i = 0; i < 11; i++)
      box(
        s * 1.249,
        0.685,
        -4.47 + i * 0.89,
        0.032,
        0.041,
        0.218,
        i % 2 ? amber : crystal,
      );
    for (const z of [-2.98, 3.15]) {
      pipe(
        Array.from({ length: 15 }, (_, i) => [
          s * 1.314,
          0.493 + 0.569 * Math.sin((i * Math.PI) / 14),
          z + 0.57 * Math.cos((i * Math.PI) / 14),
        ]),
        0.034,
        gasket,
      );
    }
    sign(
      s * 1.261,
      1.474,
      2.477,
      1.241,
      0.137,
      (s * Math.PI) / 2,
      "#e4cb81",
      "#312823",
      "बृहन्मुंबई  •  बेस्ट",
    );
    // Hand straps suspended in the aisle.
    for (let i = 0; i < 9; i++) {
      const x = s * 0.436,
        z = -3.36 + i * 0.826;
      bar([x, 2.475, z], [x, 2.308, z], 0.016, tyre);
      pipe(
        [
          [x, 2.307, z],
          [x, 2.171, z - 0.085],
          [x, 2.171, z + 0.085],
          [x, 2.307, z],
        ],
        0.014,
        [0xe2d9ad, 0.01, 0.46],
      );
    }
  }
  box(0, 1.493, 5.067, 1.66, 0.143, 0.032, red, 0.014);
  sign(
    0,
    1.493,
    5.086,
    1.623,
    0.126,
    0,
    "#942d22",
    "#f8de9d",
    "सुरक्षित अंतर ठेवा",
  );
  sign(
    0,
    2.887,
    -5.061,
    1.923,
    0.284,
    Math.PI,
    "#171a16",
    "#ffda84",
    "१२४    कुलाबा आगार",
  );
  for (let i = -3; i <= 3; i++)
    box(i * 0.143, 1.19, -5.06, 0.022, 0.343, 0.04, chrome);
  for (let i = 0; i < 6; i++)
    box(0, 1.046 + i * 0.057, -5.051, 1.243, 0.016, 0.021, steel);
}

function premier({ box, bar, pipe, sign, lamp, add }) {
  // The source taxi is a closed shell. Fit a separate curved, smoked
  // windshield to it so reflections follow the glass instead of the scan.
  function screen(u, v, offset = 0) {
    const x = (0.5 - u) * (1.276 - 0.148 * v),
      y = 1.086 + 0.337 * v;
    return [
      x,
      y,
      -1.064 + 0.384 * v + 0.225 * x * x - 0.074 * v * (1 - v) - offset,
    ];
  }
  const pane = new T.PlaneGeometry(1, 1, 32, 14);
  const { position, uv } = pane.attributes;
  for (let i = 0; i < position.count; i++)
    position.setXYZ(i, ...screen(uv.getX(i), uv.getY(i)));
  pane.computeVertexNormals();
  add(pane, [0x293638, 0.42, 0.082]);
  for (const edge of [0, 1]) {
    for (const [r, d, mat] of [
      [0.023, 0, gasket],
      [0.006, 0.023, chrome],
    ]) {
      pipe(
        Array.from({ length: 10 }, (_, i) => screen(i / 9, edge, d)),
        r,
        mat,
      );
      pipe(
        Array.from({ length: 7 }, (_, i) => screen(edge, i / 6, d)),
        r,
        mat,
      );
    }
  }
  for (const u of [0.045, 0.521]) {
    bar(
      screen(u + 0.36, -0.025, 0.028),
      screen(u + 0.205, 0.154, 0.059),
      0.009,
      steel,
    );
    pipe(
      Array.from({ length: 8 }, (_, i) =>
        screen(u + 0.057 * i, 0.193 - 0.012 * i, 0.048),
      ),
      0.012,
      gasket,
    );
    pipe(
      Array.from({ length: 8 }, (_, i) =>
        screen(u + 0.057 * i, 0.193 - 0.012 * i, 0.061),
      ),
      0.004,
      steel,
    );
  }
  // Replace the flat, photographed grille with a recessed slatted insert.
  box(0, 0.706, -2.113, 0.914, 0.285, 0.064, chrome, 0.032);
  box(0, 0.706, -2.142, 0.872, 0.247, 0.052, gasket, 0.026);
  for (let i = -8; i <= 8; i++)
    box(i * 0.048, 0.706, -2.17, 0.008, 0.224, 0.012, steel);
  for (let i = -3; i <= 3; i++)
    box(0, 0.706 + i * 0.03, -2.178, 0.84, 0.009, 0.017, chrome);
  box(0, 0.717, -2.19, 0.112, 0.078, 0.024, chrome, 0.011);
  sign(0, 0.717, -2.203, 0.09, 0.056, Math.PI, "#25272a", "#eeddb7", "P");
  box(0, 0.274, -2.154, 0.817, 0.173, 0.047, black, 0.021);
  for (let i = -2; i <= 2; i++)
    box(0, 0.27 + i * 0.022, -2.182, 0.614, 0.012, 0.015, gasket);
  box(0, 0.412, -2.162, 1.468, 0.093, 0.08, chrome, 0.039);
  for (const s of [-1, 1]) {
    lamp(s * 0.617, 0.788, -2.12, 0.119, -1, crystal);
    box(s * 0.609, 0.579, -2.073, 0.195, 0.087, 0.059, chrome, 0.029);
    box(s * 0.609, 0.579, -2.105, 0.174, 0.068, 0.032, amber, 0.016);
    box(s * 0.354, 0.422, -2.203, 0.063, 0.178, 0.073, steel, 0.029);
    box(s * 0.354, 0.422, -2.237, 0.046, 0.155, 0.028, gasket, 0.013);
    // Upper rail and tie-downs sit above the existing roof rack.
    pipe(
      [
        [s * 0.53, 1.647, -0.525],
        [s * 0.53, 1.756, -0.468],
        [s * 0.53, 1.76, 0.473],
        [s * 0.53, 1.65, 0.582],
      ],
      0.014,
      chrome,
    );
    for (const z of [-0.29, 0.011, 0.324])
      bar([s * 0.53, 1.652, z], [s * 0.53, 1.772, z], 0.011, chrome);
    box(s * 0.687, 0.209, 1.536, 0.197, 0.259, 0.023, tyre, 0.011, -0.15);
    box(s * 0.686, 0.135, 1.563, 0.166, 0.014, 0.009, steel);
    box(s * 0.609, 0.623, 2.137, 0.201, 0.079, 0.027, ruby, 0.013);
    box(s * 0.643, 0.719, 2.136, 0.129, 0.07, 0.024, amber, 0.012);
    for (let i = -5; i <= 5; i++)
      box(
        s * 0.61 + i * 0.016,
        0.623,
        2.151,
        0.005,
        0.063,
        0.006,
        [0xeb3521, 0.27, 0.151],
      );
    for (const y of [0.601, 0.643, 0.702, 0.738])
      box(s * 0.611, y, 2.151, 0.181, 0.003, 0.005, y > 0.69 ? crystal : ruby);
    for (const x of [0.523, 0.695])
      bar([s * x, 0.673, 2.112], [s * x, 0.673, 2.149], 0.006, chrome);
    box(s * 0.183, 0.61, 2.158, 0.06, 0.015, 0.038, chrome, 0.006);
    bar([s * 0.519, 0.39, 2.169], [s * 0.513, 0.484, 2.184], 0.012, steel);
  }
  for (const z of [-0.45, 0.457])
    bar([-0.529, 1.762, z], [0.529, 1.762, z], 0.013, chrome);
  box(0, 1.625, -0.662, 0.427, 0.136, 0.137, yellow, 0.033);
  sign(0, 1.626, -0.734, 0.371, 0.11, Math.PI, "#ffc348", "#171b18", "T A X I");
  bar([-0.497, 0.289, 1.746], [-0.497, 0.269, 2.075], 0.029, steel);
  bar([-0.497, 0.269, 2.074], [-0.497, 0.269, 2.082], 0.023, gasket);
}

export function detailVehicles(models) {
  for (const [name, fit] of [
    ["best", bus],
    ["models/premier", premier],
    ["auto", rickshaw],
  ]) {
    const scene = models.get(name),
      k = kit(scene);
    fit(k);
    k.finish();
  }
}
