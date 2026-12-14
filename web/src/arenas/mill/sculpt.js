// Additional sculpted forms in the GLB's bind space (metres, Y up, +Z
// forward). Share the animated bones, even for the clasps and teeth, and
// batch by finish so the detail costs a handful of draws per pass.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const THIGH_SPLAY = 0.235;

const V = (p) => new T.Vector3(...p);
const up = V([0, 1, 0]);
const front = V([0, 0, 1]);
const gold = 0xe7c58c,
  antique = 0x86654c,
  hide = 0x645956,
  shadow = 0x20171b,
  ivory = 0xd7b892;

function sculptor(root, mats) {
  const base = root.getObjectByName("Skin").skeleton;
  const bones = base.bones.slice(),
    inverses = base.boneInverses.slice();
  const names = new Map(bones.map((bone, i) => [bone.name, i]));
  const batches = new Map();

  function joint(name, parent, origin) {
    const index = names.get(parent);
    const bone = new T.Bone();
    bone.name = name;
    // New joints have world-aligned axes in bind space. Factor out the
    // source bone's rotation so the secondary arms inherit the chest clips.
    const bind = new T.Matrix4().makeTranslation(...origin);
    bone.applyMatrix4(new T.Matrix4().multiplyMatrices(inverses[index], bind));
    bones[index].add(bone);
    names.set(name, bones.length);
    bones.push(bone);
    inverses.push(bind.invert());
    return { bone, rest: bone.quaternion.clone() };
  }

  function add(material, bone, g, color = 0xffffff) {
    const count = g.attributes.position.count;
    const joints = new Uint16Array(count * 4),
      weights = new Float32Array(count * 4);
    const tint = new T.Color(color),
      colors = new Float32Array(count * 3);
    const index = names.get(bone);
    if (index === undefined)
      throw new Error("Missing Mahishasura bone " + bone);
    for (let i = 0; i < count; i++) {
      joints[i * 4] = index;
      weights[i * 4] = 1;
      tint.toArray(colors, i * 3);
    }
    g.deleteAttribute("uv");
    g.setAttribute("skinIndex", new T.BufferAttribute(joints, 4));
    g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    if (!batches.has(material)) batches.set(material, []);
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    batches.get(material).push(g);
  }

  function oval(mat, bone, p, scale, color, roll = 0, tilt = 0) {
    const fine = Math.max(...scale) > 0.16;
    const g = new T.SphereGeometry(1, fine ? 16 : 9, fine ? 12 : 6)
      .scale(...scale)
      .rotateZ(roll)
      .rotateY(tilt)
      .translate(...p);
    add(mat, bone, g, color);
  }

  function sweep(
    mat,
    bone,
    path,
    radii,
    color,
    sides = 8,
    steps = path.length * 2,
  ) {
    const curve = new T.CatmullRomCurve3(path.map(V));
    const g = new T.TubeGeometry(curve, steps, 1, sides);
    const { position, normal } = g.attributes;
    const p = new T.Vector3(),
      v = new T.Vector3();
    for (let i = 0; i <= steps; i++) {
      curve.getPointAt(i / steps, p);
      const t = (i / steps) * (radii.length - 1),
        j = Math.min(Math.floor(t), radii.length - 2);
      const radius = T.MathUtils.lerp(radii[j], radii[j + 1], t - j);
      for (let k = 0; k <= sides; k++) {
        const n = i * (sides + 1) + k;
        v.fromBufferAttribute(normal, n).multiplyScalar(radius).add(p);
        position.setXYZ(n, v.x, v.y, v.z);
      }
    }
    g.computeVertexNormals();
    add(mat, bone, g, color);
    return g;
  }

  function ring(bone, p, axis, radius, width, color) {
    const q = new T.Quaternion().setFromUnitVectors(front, V(axis).normalize());
    const g = new T.TorusGeometry(radius, width, 6, 24)
      .applyQuaternion(q)
      .translate(...p);
    add("Gilt", bone, g, color);
  }

  // Repoussé cuffs, each with a dark field, a rolled rim and relief studs.
  function cuff(bone, a, b, r1, r2) {
    const v = V(b).sub(V(a)),
      axis = v.clone().normalize();
    const q = new T.Quaternion().setFromUnitVectors(up, axis);
    const c = V(a).lerp(V(b), 0.5);
    const shell = new T.CylinderGeometry(r2, r1, v.length(), 24)
      .applyQuaternion(q)
      .translate(...c);
    add("Gilt", bone, shell, antique);
    for (const t of [0, 0.14, 0.86, 1]) {
      ring(
        bone,
        V(a).lerp(V(b), t).toArray(),
        axis.toArray(),
        T.MathUtils.lerp(r1, r2, t),
        t === 0 || t === 1 ? 0.036 : 0.018,
        gold,
      );
    }
    const r = (r1 + r2) / 2;
    // A continuous chased zigzag wraps around the tapered form. Keep
    // each crest between the raised cuffs so the filigree catches light.
    const band = [];
    for (let i = 0; i <= 48; i++) {
      const theta = (i * Math.PI) / 24;
      const u = 0.5 + 0.292 * Math.cos(theta * 12);
      const radius = T.MathUtils.lerp(r1, r2, u);
      const p = V([
        Math.cos(theta) * radius,
        (u - 0.5) * v.length(),
        Math.sin(theta) * radius,
      ]);
      band.push(p.applyQuaternion(q).add(c).toArray());
    }
    sweep("Gilt", bone, band, [0.017, 0.017], 0xd5b386, 5, 96);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const p = V([Math.cos(a) * r, 0, Math.sin(a) * r])
        .applyQuaternion(q)
        .add(c);
      add("Gilt", bone, new T.OctahedronGeometry(0.066).translate(...p), gold);
    }
  }

  function finish() {
    const skel = new T.Skeleton(bones, inverses);
    for (const [mat, parts] of batches) {
      const mesh = new T.SkinnedMesh(mergeGeometries(parts), mats[mat]);
      mesh.name = "Asura_" + mat;
      mesh.bind(skel, new T.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
  return { joint, add, oval, sweep, ring, cuff, finish };
}

// Contour rows pass from the nasal ridge out to the temple, tracing the
// change from broad brow to sunken socket and flared cheek. The first and
// last points tuck back into the skull, so grazing angles also hold up.
function facePlanes(add) {
  const rows = [
    [
      [0, 7.14, 0.82],
      [0.18, 7.12, 0.88],
      [0.34, 7.08, 0.84],
      [0.56, 6.91, 0.69],
      [0.72, 6.75, 0.61],
    ],
    [
      [0, 6.86, 1.22],
      [0.17, 6.91, 1.29],
      [0.32, 6.94, 1.24],
      [0.53, 6.85, 1.16],
      [0.79, 6.69, 0.69],
    ],
    [
      [0, 6.69, 1.39],
      [0.162, 6.75, 1.403],
      [0.346, 6.814, 1.38],
      [0.632, 6.849, 1.219],
      [0.754, 6.769, 0.864],
    ],
    [
      [0, 6.56, 1.506],
      [0.18, 6.587, 1.501],
      [0.408, 6.737, 1.439],
      [0.61, 6.775, 1.289],
      [0.75, 6.652, 0.962],
    ],
    [
      [0, 6.447, 1.55],
      [0.18, 6.511, 1.474],
      [0.391, 6.541, 1.393],
      [0.533, 6.603, 1.311],
      [0.76, 6.514, 0.915],
    ],
    [
      [0, 6.34, 1.635],
      [0.17, 6.4, 1.474],
      [0.37, 6.44, 1.259],
      [0.51, 6.536, 1.208],
      [0.76, 6.46, 0.925],
    ],
    [
      [0, 6.237, 1.79],
      [0.183, 6.323, 1.545],
      [0.321, 6.33, 1.424],
      [0.539, 6.427, 1.34],
      [0.714, 6.37, 1.021],
    ],
    [
      [0, 6.112, 1.904],
      [0.195, 6.22, 1.762],
      [0.365, 6.236, 1.517],
      [0.56, 6.353, 1.362],
      [0.699, 6.32, 1.006],
    ],
    [
      [0, 5.993, 1.977],
      [0.226, 6.043, 1.902],
      [0.386, 6.108, 1.606],
      [0.58, 6.21, 1.327],
      [0.625, 6.239, 0.982],
    ],
    [
      [0, 5.812, 1.947],
      [0.24, 5.941, 1.885],
      [0.454, 5.955, 1.701],
      [0.503, 6.022, 1.371],
      [0.606, 6.042, 0.814],
    ],
    [
      [0, 5.747, 1.79],
      [0.246, 5.689, 1.791],
      [0.395, 5.646, 1.684],
      [0.375, 5.713, 1.41],
      [0.554, 5.817, 0.823],
    ],
  ];
  const columns = 24;
  const g = new T.PlaneGeometry(1, 1, columns, rows.length - 1);
  rows.forEach((row, j) => {
    const curve = new T.CatmullRomCurve3(row.map(V));
    for (let i = 0; i <= columns; i++) {
      const u = (i * 2) / columns - 1,
        p = curve.getPoint(Math.abs(u));
      g.attributes.position.setXYZ(
        j * (columns + 1) + i,
        Math.sign(u) * p.x,
        p.y,
        p.z,
      );
    }
  });
  g.computeVertexNormals();
  add("Hide", "head", g, 0x736d6a);
}

function visage({ add, oval, sweep, ring }) {
  // The snout projects over an open, recessed jaw. The brows and eye
  // sockets are separate forms so the snarl still reads from the floor.
  const bone = "head";
  facePlanes(add);
  oval("Hide", bone, [0, 5.48, 1.81], [0.395, 0.36, 0.235], 0x200e11);
  oval("Hide", bone, [0, 5.24, 1.75], [0.4, 0.15, 0.31], hide);
  oval("Hide", bone, [0, 5.32, 1.99], [0.27, 0.088, 0.081], 0x8b3530);
  oval("Hide", bone, [0, 5.9, 1.94], [0.438, 0.195, 0.19], 0x443d3b);
  ring(bone, [0, 5.72, 2.14], [0, 0, 1], 0.144, 0.031, gold);
  for (const s of [-1, 1]) {
    oval(
      "Hide",
      bone,
      [s * 0.25, 5.92, 2.09],
      [0.117, 0.071, 0.045],
      0x140f12,
      s * 0.53,
      s * 0.25,
    );
    oval(
      "Hide",
      bone,
      [s * 0.38, 6.46, 1.31],
      [0.252, 0.172, 0.11],
      shadow,
      s * 0.38,
      s * 0.47,
    );
    oval(
      "Eyes",
      bone,
      [s * 0.367, 6.452, 1.418],
      [0.109, 0.049, 0.05],
      0xffffff,
      s * 0.42,
      s * 0.46,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.018, 6.61, 1.47],
        [s * 0.13, 6.742, 1.431],
        [s * 0.289, 6.872, 1.331],
        [s * 0.49, 6.98, 1.14],
      ],
      [0.014, 0.047, 0.064, 0.012],
      0x594d44,
      10,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.26, 6.245, 1.559],
        [s * 0.446, 6.233, 1.436],
        [s * 0.645, 6.39, 1.197],
      ],
      [0.017, 0.048, 0.008],
      hide,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.29, 5.72, 2.015],
        [s * 0.31, 5.57, 2.06],
        [s * 0.26, 5.43, 2.09],
      ],
      [0.062, 0.042, 0.004],
      ivory,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.255, 5.26, 1.987],
        [s * 0.332, 5.39, 2.047],
        [s * 0.37, 5.54, 2.04],
      ],
      [0.065, 0.044, 0.005],
      ivory,
    );
    for (let k = 0; k < 3; k++)
      oval(
        "Hide",
        bone,
        [s * (0.046 + 0.081 * k), 5.327 + 0.008 * k, 2.049 - 0.008 * k],
        [0.035, 0.038 + 0.006 * k, 0.023],
        0xbaa180,
      );
    // Lower lip, flared nostrils, masseter and ears.
    sweep(
      "Hide",
      bone,
      [
        [0, 5.267, 2.065],
        [s * 0.297, 5.268, 2.047],
        [s * 0.398, 5.445, 1.977],
        [s * 0.423, 5.657, 1.778],
      ],
      [0.039, 0.06, 0.047, 0.012],
      0x4f3634,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.078, 5.911, 2.127],
        [s * 0.202, 6.018, 2.113],
        [s * 0.36, 5.999, 2.06],
        [s * 0.338, 5.879, 2.078],
      ],
      [0.017, 0.046, 0.045, 0.008],
      0x62514e,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.464, 5.59, 1.654],
        [s * 0.523, 5.968, 1.59],
        [s * 0.639, 6.217, 1.188],
      ],
      [0.037, 0.125, 0.061],
      hide,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.51, 6.239, 0.71],
        [s * 0.924, 6.297, 0.73],
        [s * 1.377, 6.308, 0.491],
      ],
      [0.132, 0.175, 0.009],
      0x443231,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.632, 6.257, 0.829],
        [s * 0.906, 6.267, 0.874],
        [s * 1.231, 6.301, 0.591],
      ],
      [0.02, 0.094, 0.004],
      0x7a413b,
    );
    // Swept, ringed horn sheaths with a sharply recurved silhouette.
    const profile = [
      [0.45, 6.68, 0.75],
      [1.019, 7.06, 0.893],
      [1.62, 6.811, 0.747],
      [2.066, 6.594, 0.825],
      [2.136, 6.917, 1.138],
      [1.919, 7.514, 1.416],
      [1.739, 8.041, 1.366],
      [1.826, 8.513, 1.299],
    ];
    const path = profile.map(([x, y, z]) => [s * x, y, z]);
    const radii = Array.from(
      { length: 49 },
      (_, i) => 0.393 * Math.pow(1 - i / 48, 0.74) * (i % 2 ? 0.87 : 1) + 0.004,
    );
    const horn = sweep("Hide", bone, path, radii, 0x957c67, 14, 48);
    const { color } = horn.attributes;
    for (let i = 0; i < color.count; i++) {
      const j = Math.floor(i / 15);
      const brightness =
        (j % 2 ? 0.55 : 1.13) * (1 - 0.855 * T.MathUtils.smoothstep(j, 8, 36));
      color.setXYZ(
        i,
        color.getX(i) * brightness,
        color.getY(i) * brightness,
        color.getZ(i) * brightness,
      );
    }
    // Jagged crown and jaw locks, arranged in layered fans.
    for (let i = 0; i < 49; i++) {
      const dx = (i % 17) * 0.049,
        z = 1.11 - (0.89 * i) / 49 + 0.172 * Math.sin(i * 5),
        top = 7.941 - 0.94 * dx + 0.318 * Math.sin(i * 7.145 + s * 0.8);
      sweep(
        "Hide",
        bone,
        [
          [s * dx * 0.67, 6.83, z],
          [s * (dx + 0.064 * Math.sin(i)), 7.18, z - 0.14],
          [s * (dx * 1.65 + 0.114 * Math.sin(i)), top - 0.16, z - 0.46],
          [s * (dx * 1.91 + 0.225), top, z - 0.71],
          [s * (dx * 2.32 + 0.109), top + 0.21 - 0.409 * dx, z - 1.02],
        ],
        [0.082, 0.068, 0.048, 0.022, 0.002],
        [0x635348, 0x392b23, 0x55443a, 0x826c57][i % 4],
        5,
      );
      if (i >= 17) continue;
      const x = 0.05 + dx * 0.54;
      sweep(
        "Hide",
        bone,
        [
          [s * x, 5.28, 1.89],
          [s * (x + 0.04), 5.07, 1.83],
          [s * (x - 0.02), 4.76 + x + 0.06 * Math.sin(i * 3), 1.67],
        ],
        [0.08, 0.068, 0.003],
        i % 2 ? 0x302324 : 0x49332c,
        6,
      );
    }
    // Fine, windswept perimeter hairs break the broad silhouette without
    // alpha sorting or a separate hair pass.
    for (let i = 0; i < 55; i++) {
      const u = (i + 0.5) / 55;
      const dx = 0.83 * u,
        curl = 0.164 * Math.sin(i * 3.213 + s),
        height = 8.18 - u * 0.732 + 0.19 * Math.sin(i * 31.56);
      const z = 1.01 - 0.324 * Math.cos(i * 5.3);
      sweep(
        "Hide",
        bone,
        [
          [s * dx, 6.768, z],
          [s * (dx + 0.06), 7.265, z - 0.184],
          [s * (1.325 * dx + curl), height - 0.23, z - 0.393],
          [s * (2.02 * dx + curl + 0.057), height - 0.195 * u, z - 0.574],
          [
            s * (2.194 * dx + curl + 0.144),
            height + 0.197 - 0.516 * u,
            z - 0.652,
          ],
        ],
        [0.041, 0.035, 0.018, 0.012, 0.001],
        i % 3 ? 0x534137 : 0x897159,
        3,
        9,
      );
    }
  }
  for (let i = 0; i < 3; i++) {
    const y = 6.28 - i * 0.086,
      z = 1.66 + i * 0.1;
    sweep(
      "Hide",
      bone,
      [
        [-0.25, y - 0.04, z - 0.14],
        [0, y, z],
        [0.25, y - 0.04, z - 0.14],
      ],
      [0.009, 0.043, 0.009],
      0x776d68,
    );
  }
}

function harness({ oval, sweep, ring, cuff, add }) {
  for (const s of [-1, 1]) {
    const side = s > 0 ? "L" : "R";
    const arm = "upperarm" + side;
    oval(
      "Skin",
      arm,
      [1.26 * s, 5.31, 0.02],
      [0.862, 0.791, 0.806],
      0xffffff,
      0.4 * s,
    );
    oval(
      "Skin",
      arm,
      [s * 1.56, 4.79, 0.26],
      [0.504, 0.674, 0.476],
      0xffffff,
      0.41 * s,
    );
    oval(
      "Skin",
      "chest",
      [s * 0.621, 5.04, 0.672],
      [0.718, 0.485, 0.509],
      0xffffff,
      0.24 * s,
    );
    for (let i = 0; i < 3; i++)
      oval(
        "Skin",
        "spine",
        [s * 0.305, 4.49 - i * 0.316, 0.61],
        [0.34, 0.251, 0.255],
        0xffffff,
        0.16 * s,
      );
    oval(
      "Skin",
      "thigh" + side,
      [s * 0.856, 2.31, 0.287],
      [0.488, 0.748, 0.445],
      0xffffff,
      0.25 * s,
    );
    oval(
      "Skin",
      "thigh" + side,
      [s * 0.818, 1.69, 0.424],
      [0.362, 0.396, 0.312],
      0xffffff,
    );
    // Vastus medialis and the long outer head frame a recessed patella.
    sweep(
      "Skin",
      "thigh" + side,
      [
        [s * 0.598, 2.981, 0.25],
        [s * 0.541, 2.309, 0.463],
        [s * 0.567, 1.941, 0.534],
        [s * 0.679, 1.694, 0.458],
      ],
      [0.184, 0.294, 0.225, 0.089],
      0xffffff,
      12,
    );
    sweep(
      "Skin",
      "thigh" + side,
      [
        [s * 0.835, 2.89, 0.291],
        [s * 1.105, 2.47, 0.348],
        [s * 1.072, 2.071, 0.427],
        [s * 0.92, 1.742, 0.495],
      ],
      [0.176, 0.243, 0.195, 0.109],
      0xffffff,
      12,
    );
    oval(
      "Skin",
      "thigh" + side,
      [s * 0.811, 1.659, 0.629],
      [0.234, 0.281, 0.16],
      0xffffff,
    );
    // Two weight-bearing toes flare onto the floor under the fetlock.
    for (const toe of [-1, 1]) {
      const hoof = new T.CylinderGeometry(0.162, 0.236, 0.53, 9)
        .scale(1, 1, 1.82)
        .rotateY(toe * 0.136)
        .translate(toe * 0.191, 0, 0)
        .rotateZ(-s * THIGH_SPLAY)
        .translate(s * 0.84, 0.144, 0.303);
      add("Hide", "foot" + side, hoof, 0x56453a);
    }
    ring(
      arm,
      [s * 1.548, 4.63, 0.077],
      [s * 0.4, -1, 0.08],
      0.619,
      0.054,
      gold,
    );
    cuff(
      "forearm" + side,
      [s * 1.68, 4.116, 0.05],
      [s * 1.866, 3.28, 0.353],
      0.56,
      0.39,
    );
    cuff(
      "shin" + side,
      [s * 0.805, 1.23, 0.124],
      [s * 0.83, 0.85, 0.01],
      0.48,
      0.43,
    );
    const hand = "hand" + side;
    // The lower left palm hangs open, the right fingers curl around the grip.
    for (let i = 0; i < 4; i++) {
      const x = s * (1.749 + 0.148 * i);
      const y = 2.75 + 0.038 * Math.abs(i - 1.5);
      const end =
        s > 0 ? [x - 0.17, y - 0.52, 0.756] : [x + 0.051, y - 0.14, 0.543];
      sweep(
        "Skin",
        hand,
        [
          [x, 3.014, 0.64],
          [x, y, 0.83],
          [x, y - (s > 0 ? 0.303 : 0.101), 0.775],
          end,
        ],
        [0.101, 0.123, 0.096, 0.049],
        0xffffff,
      );
      sweep(
        "Hide",
        hand,
        [
          end,
          [end[0] - 0.045 * s, end[1] - 0.078, end[2] - 0.046],
          [end[0] - 0.081 * s, end[1] - 0.084, end[2] - 0.12],
        ],
        [0.061, 0.045, 0.002],
        0x3f3028,
      );
    }
    sweep(
      "Skin",
      hand,
      [
        [s * 1.803, 3.115, 0.53],
        [s * 1.589, 2.971, 0.705],
        [s * 1.52, 2.72, 0.747],
      ],
      [0.171, 0.135, 0.046],
      0xffffff,
    );
    const collar = [
      [1.12, 5.83, 0.19],
      [1.173, 5.5, 0.851],
      [0.93, 4.94, 1.14],
      [0.56, 4.66, 1.054],
      [0, 4.427, 0.991],
    ];
    const path = collar.map(([x, y, z]) => [s * x, y, z]);
    sweep("Gilt", "chest", path, [0.078, 0.091, 0.066], antique);
    const chain = new T.CatmullRomCurve3(path.map(V));
    for (let i = 0; i < 10; i++) {
      const p = chain.getPointAt(i / 10);
      oval("Gilt", "chest", p.toArray(), [0.082, 0.082, 0.082], gold);
    }
  }
  // A raised belt, articulated bosses and frayed leather strips fill the
  // gap between the belt medallion and the underlying animated loincloth.
  const belt = new T.CylinderGeometry(1, 1.12, 0.344, 32)
    .scale(1, 1, 0.878)
    .translate(0, 3.42, -0.026);
  add("Hide", "hips", belt, 0x4e3526);
  for (const y of [3.26, 3.573]) {
    const edge = new T.TorusGeometry(y > 3.5 ? 1.018 : 1.112, 0.038, 5, 32)
      .rotateX(Math.PI * 0.5)
      .scale(1, 1, 0.878)
      .translate(0, y, -0.026);
    add("Gilt", "hips", edge, gold);
  }
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10;
    const p = [1.055 * Math.sin(a), 3.421, 0.933 * Math.cos(a) - 0.026];
    ring("hips", p, [Math.sin(a), 0, Math.cos(a)], 0.109, 0.025, antique);
    oval("Gilt", "hips", p, [0.077, 0.077, 0.077], gold);
  }
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.069;
    const len = 1.508 - 0.85 * Math.abs(x) + 0.294 * Math.cos(i * 5.1);
    const rag = new T.PlaneGeometry(0.083, len, 2, 6);
    const p = rag.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const u = (k % 3) - 1,
        t = Math.floor(k / 3) / 6;
      p.setXYZ(
        k,
        x * (1 - 0.263 * t) + u * 0.043 + 0.062 * t * Math.sin(i * 3.5 + t * 6),
        3.2 - len * t - 0.046 * u,
        1.02 + 0.14 * t + 0.041 * Math.sin(i * 3.2 + t * 8) + 0.025 * u * u,
      );
    }
    rag.computeVertexNormals();
    add("Hide", "hips", rag, i % 2 ? 0x453328 : 0x534238);
  }
  for (const [y, z, r] of [
    [4.44, 1.005, 0.22],
    [3.38, 1, 0.33],
  ]) {
    const bone = y > 4 ? "chest" : "hips";
    oval("Gilt", bone, [0, y, z], [r, r, 0.114], antique);
    ring(bone, [0, y, z + 0.045], [0, 0, 1], r * 0.887, 0.04, gold);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      oval(
        "Gilt",
        bone,
        [Math.cos(a) * r * 0.525, y + Math.sin(a) * r * 0.525, z + 0.114],
        [r * 0.302, r * 0.131, 0.033],
        gold,
        a,
      );
    }
    oval("Eyes", bone, [0, y, z + 0.135], [0.047, 0.054, 0.034]);
  }
  for (let i = 0; i < 4; i++) {
    const w = 0.525 - i * 0.064,
      y = 3.265 - i * 0.2,
      z = 1.1 - i * 0.01;
    sweep(
      "Gilt",
      "hips",
      [
        [-w, y, z - 0.075],
        [0, y - 0.33, z],
        [w, y, z - 0.075],
      ],
      [0.045, 0.07, 0.045],
      i % 2 ? antique : gold,
    );
  }
}
// The second pair opens high behind the original arms. Motion is layered
// on the chest so recoil, slumps and the death clip carry all four arms.
function secondaryArms({ joint, oval, sweep, cuff, add }) {
  const pair = [];
  for (const s of [-1, 1]) {
    const side = s > 0 ? "L" : "R",
      arm = "crestArm" + side,
      fore = "crestForearm" + side;
    const socket = [s * 1.06, 5.64, -0.43],
      elbow = [s * 2.59, 5.607, -0.41],
      hand = [s * 3.87, 5.231, 0.313];
    const shoulder = joint(arm, "chest", socket),
      wrist = joint(fore, arm, elbow);
    pair.push({ s, shoulder, wrist });
    oval(
      "Skin",
      arm,
      [s * 1.375, 5.785, -0.526],
      [0.815, 0.626, 0.676],
      0xffffff,
      -s * 0.13,
    );
    sweep(
      "Skin",
      arm,
      [socket, [s * 1.9, 5.735, -0.639], elbow],
      [0.497, 0.527, 0.444, 0.33],
      0xffffff,
      14,
      14,
    );
    oval(
      "Skin",
      arm,
      [s * 2.083, 5.72, -0.291],
      [0.674, 0.401, 0.379],
      0xffffff,
      -s * 0.09,
    );
    oval("Skin", fore, elbow, [0.409, 0.39, 0.401]);
    sweep(
      "Skin",
      fore,
      [elbow, [s * 3.063, 5.45, -0.226], hand],
      [0.357, 0.439, 0.343, 0.214],
      0xffffff,
      14,
      12,
    );
    cuff(
      fore,
      [s * 3.117, 5.449, -0.18],
      [s * 3.618, 5.286, 0.15],
      0.443,
      0.32,
    );
    oval("Skin", fore, hand, [0.31, 0.336, 0.265]);
    // A matched pair of curved ceremonial blades with a gilt spine.
    const blade = new T.Shape();
    blade.moveTo(-0.12, 0.31);
    blade.quadraticCurveTo(0.42, 1.02, 0.438, 1.573);
    blade.lineTo(0.56, 1.478);
    blade.quadraticCurveTo(0.83, 1.88, 0.575, 2.362);
    blade.bezierCurveTo(0.59, 1.744, 0.31, 1.557, 0.165, 1.56);
    blade.quadraticCurveTo(0.304, 1.304, 0.047, 1.242);
    blade.quadraticCurveTo(0.13, 1.006, -0.087, 0.932);
    blade.lineTo(-0.196, 0.353);
    blade.closePath();
    const geom = new T.ExtrudeGeometry(blade, {
      depth: 0.061,
      bevelSize: 0.022,
      bevelThickness: 0.025,
      bevelSegments: 1,
      curveSegments: 6,
    });
    geom
      .translate(0, 0, -0.03)
      .rotateZ(-0.234)
      .rotateY(s < 0 ? Math.PI : 0)
      .translate(...hand);
    add("Steel", fore, geom);
    const at = (x, y, z = 0) => [hand[0] + s * x, hand[1] + y, hand[2] + z];
    sweep(
      "Gilt",
      fore,
      [at(-0.147, -0.53), hand, at(0.105, 0.39)],
      [0.092, 0.078, 0.106],
      antique,
    );
    sweep(
      "Gilt",
      fore,
      [at(-0.299, 0.454), at(0.069, 0.337), at(0.44, 0.254), at(0.551, 0.294)],
      [0.014, 0.113, 0.081, 0.004],
      gold,
    );
    sweep(
      "Gilt",
      fore,
      [at(0.108, 0.345, 0.066), at(0.39, 0.972, 0.066), at(0.594, 1.42, 0.066)],
      [0.052, 0.028, 0.002],
      gold,
    );
    for (let k = 0; k < 4; k++) {
      const y = 0.201 - 0.127 * k;
      oval(
        "Skin",
        fore,
        at(y * 0.32, y, 0.197),
        [0.199, 0.082, 0.131],
        0xffffff,
        -s * 0.209,
      );
    }
    oval(
      "Skin",
      fore,
      at(-0.17, 0.068, 0.217),
      [0.112, 0.221, 0.112],
      0xffffff,
      s * 0.565,
    );
  }
  const turn = new T.Quaternion(),
    angles = new T.Euler();
  let lift = 0,
    fall = 0;
  return (dt, t, state, impactIn) => {
    const target =
      state === "slam" || state === "stomp"
        ? Math.min(1, (impactIn ?? 0) * 3)
        : 0;
    lift = T.MathUtils.damp(lift, target, 7, dt);
    fall = T.MathUtils.damp(fall, state === "dead" ? 1 : 0, 3, dt);
    for (const { s, shoulder, wrist } of pair) {
      const phase = t * (state === "walk" ? 5.24 : 2.64) + s * 0.9;
      const sway = Math.sin(phase) * (1 - fall);
      const spread = 0.079 * s + 0.047 * sway + 0.29 * lift - 0.975 * fall;
      shoulder.bone.quaternion
        .copy(shoulder.rest)
        .multiply(
          turn.setFromEuler(
            angles.set(0, -s * (0.041 + 0.08 * sway), s * spread),
          ),
        );
      wrist.bone.quaternion
        .copy(wrist.rest)
        .multiply(
          turn.setFromEuler(
            angles.set(
              0.077 * sway,
              -s * (0.159 + 0.115 * sway),
              s * (0.14 * lift - 0.067 * sway - 0.356 * fall),
            ),
          ),
        );
    }
  };
}

export function sculptAsura(root, mats) {
  const model = sculptor(root, mats);
  visage(model);
  harness(model);
  const animate = secondaryArms(model);
  model.finish();
  return animate;
}
