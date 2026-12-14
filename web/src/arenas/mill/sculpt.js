// Additional sculpted forms in the GLB's bind space (metres, Y up, +Z
// forward). Share the animated bones, even for the clasps and teeth, and
// batch by finish so the detail costs a handful of draws per pass.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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

function visage({ oval, sweep, ring }) {
  // The snout projects over an open, recessed jaw. The brows and eye
  // sockets are separate forms so the snarl still reads from the floor.
  const bone = "head";
  oval("Hide", bone, [0, 5.48, 1.81], [0.395, 0.36, 0.235], 0x200e11);
  oval("Hide", bone, [0, 5.24, 1.75], [0.4, 0.15, 0.31], hide);
  oval("Hide", bone, [0, 5.32, 1.99], [0.27, 0.088, 0.081], 0x8b3530);
  oval("Hide", bone, [0, 5.9, 1.94], [0.48, 0.22, 0.19], 0x44383a);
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
      [0.122, 0.059, 0.05],
      0xffffff,
      s * 0.42,
      s * 0.46,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.043, 6.47, 1.5],
        [s * 0.25, 6.6, 1.42],
        [s * 0.55, 6.78, 1.16],
        [s * 0.81, 6.8, 0.89],
      ],
      [0.06, 0.144, 0.152, 0.02],
      0x746969,
      10,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.13, 6.27, 1.64],
        [s * 0.42, 6.29, 1.38],
        [s * 0.65, 6.45, 1.15],
      ],
      [0.035, 0.096, 0.018],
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
      [0.074, 0.053, 0.004],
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
        [s * (0.046 + 0.081 * k), 5.32, 2.054],
        [0.04, 0.056, 0.023],
        ivory,
      );
    // Swept, ringed horn sheaths with a sharply recurved silhouette.
    const profile = [
      [0.45, 6.68, 0.75],
      [0.92, 6.86, 0.8],
      [1.48, 6.58, 0.74],
      [1.69, 6.62, 0.82],
      [1.64, 7.11, 0.94],
      [1.47, 7.57, 0.87],
      [1.53, 7.97, 0.79],
    ];
    const path = profile.map(([x, y, z]) => [s * x, y, z]);
    const radii = Array.from(
      { length: 49 },
      (_, i) => 0.373 * Math.pow(1 - i / 48, 0.81) * (i % 2 ? 0.86 : 1) + 0.004,
    );
    sweep("Hide", bone, path, radii, 0x776859, 14, 48);
    for (const d of [0, 0.095])
      ring(
        bone,
        [s * (0.76 + d), 6.84, 0.79],
        [s, 0, 0.04],
        0.347,
        0.031,
        gold,
      );
    // Jagged crown and jaw locks, arranged in layered fans.
    for (let i = 0; i < 12; i++) {
      const dx = i * 0.052,
        z = 1.04 - 0.38 * Math.sin(i * 3),
        top = 7.55 - 0.42 * dx + 0.22 * Math.sin(i * 11 + s * 0.8);
      sweep(
        "Hide",
        bone,
        [
          [s * dx, 6.78, z],
          [s * (dx + 0.05), 7.05, z - 0.14],
          [s * (dx - 0.025), top, z - 0.28],
          [s * (dx + 0.24), top + 0.17, z - 0.43],
        ],
        [0.1, 0.108, 0.057, 0.002],
        i % 2 ? 0x6e5746 : 0x432f25,
        6,
      );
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
      [0.012, 0.06, 0.012],
      0x766868,
    );
  }
}

function harness({ oval, sweep, ring, cuff }) {
  for (const s of [-1, 1]) {
    const side = s > 0 ? "L" : "R";
    const arm = "upperarm" + side;
    oval(
      "Skin",
      arm,
      [1.26 * s, 5.31, 0.02],
      [0.79, 0.69, 0.73],
      0xffffff,
      0.4 * s,
    );
    oval(
      "Skin",
      arm,
      [s * 1.56, 4.79, 0.26],
      [0.46, 0.67, 0.44],
      0xffffff,
      0.41 * s,
    );
    oval(
      "Skin",
      "chest",
      [s * 0.621, 5.04, 0.672],
      [0.67, 0.426, 0.487],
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
      [0.486, 0.736, 0.404],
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
    ring(
      arm,
      [s * 1.548, 4.63, 0.077],
      [s * 0.4, -1, 0.08],
      0.554,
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
