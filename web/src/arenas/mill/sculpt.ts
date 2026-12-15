// Additional sculpted forms in the GLB's bind space (metres, Y up, +Z
// forward). Share the animated bones, even for the clasps and teeth, and
// batch by finish so the detail costs a handful of draws per pass.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** A bone added to the skeleton, and how it rests. */
interface Joint {
  bone: T.Bone;
  rest: T.Quaternion;
  index: number;
}

export type Sculptor = ReturnType<typeof sculptor>;
type Digit = ReturnType<typeof fingerRig>["digit"];

export const THIGH_SPLAY = 0.235;

const V = (p: number[]) => new T.Vector3(...p);
const up = V([0, 1, 0]);
const front = V([0, 0, 1]);
const gold = 0xe7c58c,
  antique = 0x86654c,
  hide = 0x645956,
  shadow = 0x20171b,
  ivory = 0xd7b892;

function sculptor(root: T.Object3D, mats: Record<string, T.Material>) {
  const base = root.getObjectByName("Skin")!.skeleton as T.Skeleton;
  const bones = base.bones.slice(),
    inverses = base.boneInverses.slice();
  const names = new Map(
    bones.map((bone, i): [string, number] => [bone.name, i]),
  );
  const batches: Map<string, T.BufferGeometry[]> = new Map();

  function joint(name: string, parent: string, origin: Vec3): Joint {
    const index = names.get(parent)!;
    const bone = new T.Bone();
    bone.name = name;
    // New joints have world-aligned axes in bind space. Factor out the
    // source bone's rotation so the secondary arms inherit the chest clips.
    const bind = new T.Matrix4().makeTranslation(new T.Vector3(...origin));
    bone.applyMatrix4(new T.Matrix4().multiplyMatrices(inverses[index], bind));
    bones[index].add(bone);
    names.set(name, bones.length);
    bones.push(bone);
    inverses.push(bind.invert());
    return { bone, rest: bone.quaternion.clone(), index: names.get(name)! };
  }

  function add(
    material: string,
    bone: string,
    g: T.BufferGeometry,
    color = 0xffffff,
  ) {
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
    if (material !== "Mane") g.deleteAttribute("uv");
    g.setAttribute("skinIndex", new T.BufferAttribute(joints, 4));
    g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    if (!batches.has(material)) batches.set(material, []);
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    batches.get(material)!.push(g);
  }

  function oval(
    mat: string,
    bone: string,
    p: Vec3,
    scale: Vec3,
    color?: number,
    roll = 0,
    tilt = 0,
  ) {
    const fine = Math.max(...scale) > 0.16;
    const g = new T.SphereGeometry(1, fine ? 16 : 9, fine ? 12 : 6)
      .scale(...scale)
      .rotateZ(roll)
      .rotateY(tilt)
      .translate(...p);
    add(mat, bone, g, color);
  }

  function sweep(
    mat: string,
    bone: string,
    path: number[][],
    radii: number[],
    color: number,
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

  // Continuous muscle profiles in bind space. Each row describes a centre,
  // two radii and progress along the joint chain (1.5 = halfway from the
  // second bone to the third). Keep both sides of each bend on one surface.
  function limb(
    side: number,
    chain: string[],
    axis: number[],
    rows: number[][],
  ) {
    const joints = chain.map((name) => names.get(name)!);
    const centres = new T.CatmullRomCurve3(
      rows.map(([x, y, z]) => V([x * side, y, z])),
    );
    const across = V(axis).cross(front).normalize();
    const out = across.clone().cross(V(axis)).normalize();
    const vertices = [],
      faces = [];
    const sides = 20,
      rings = 2 * (rows.length - 1) + 1;
    const p = new T.Vector3(),
      c = new T.Vector3();
    for (let i = 0; i < rings; i++) {
      centres.getPoint(i / (rings - 1), c);
      const a = rows[Math.floor(i / 2)],
        b = rows[Math.ceil(i / 2)];
      const width = (a[3] + b[3]) / 2,
        depth = (a[4] + b[4]) / 2;
      for (let j = 0; j < sides; j++) {
        const angle = (2 * Math.PI * j) / sides;
        const ridge =
          1 +
          0.037 * Math.cos(3 * angle + i * 0.094) +
          0.019 * Math.sin(5 * angle);
        p.copy(c)
          .addScaledVector(across, width * ridge * Math.cos(angle))
          .addScaledVector(out, depth * ridge * Math.sin(angle));
        vertices.push(p.x, p.y, p.z);
        if (i === 0) continue;
        const v = i * sides + j,
          w = i * sides + ((j + 1) % sides);
        faces.push(v - sides, v, w - sides, w - sides, v, w);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    add("Skin", chain[0], g);
    const { skinIndex, skinWeight } = g.attributes;
    for (let i = 0; i < rings; i++) {
      const u = (rows[Math.floor(i / 2)][5] + rows[Math.ceil(i / 2)][5]) / 2;
      const k = Math.min(Math.floor(u), chain.length - 2);
      for (let j = i * sides; j < (i + 1) * sides; j++) {
        skinIndex.setXY(j, joints[k], joints[k + 1]);
        skinWeight.setXY(j, 1 - (u - k), u - k);
      }
    }
  }

  function ring(
    bone: string,
    p: Vec3,
    axis: number[],
    radius: number,
    width: number,
    color: number,
  ) {
    const q = new T.Quaternion().setFromUnitVectors(front, V(axis).normalize());
    const g = new T.TorusGeometry(radius, width, 6, 24)
      .applyQuaternion(q)
      .translate(...p);
    add("Gilt", bone, g, color);
  }

  // Repoussé cuffs, each with a dark field, a rolled rim and relief studs.
  function cuff(
    bone: string,
    a: number[],
    b: number[],
    r1: number,
    r2: number,
  ) {
    const v = V(b).sub(V(a)),
      axis = v.clone().normalize();
    const q = new T.Quaternion().setFromUnitVectors(up, axis);
    const c = V(a).lerp(V(b), 0.5);
    const shell = new T.CylinderGeometry(r2, r1, v.length(), 24)
      .applyQuaternion(q)
      .translate(c.x, c.y, c.z);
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
      add(
        "Gilt",
        bone,
        new T.OctahedronGeometry(0.066).translate(p.x, p.y, p.z),
        gold,
      );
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
  return { joint, add, oval, sweep, ring, cuff, limb, finish };
}

// Contour rows pass from the nasal ridge out to the temple, tracing the
// change from broad brow to sunken socket and flared cheek. The first and
// last points tuck back into the skull, so grazing angles also hold up.
function facePlanes(
  add: (
    material: string,
    bone: string,
    g: T.BufferGeometry,
    color: number,
  ) => void,
) {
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

function visage({ add, oval, sweep, ring, joint }: Sculptor) {
  // The snout projects over an open, recessed jaw. The brows and eye
  // sockets are separate forms so the snarl still reads from the floor.
  const bone = "head";
  const jaw = joint("jaw", bone, [0, 5.817, 1.253]);
  facePlanes(add);
  oval("Hide", "jaw", [0, 5.493, 1.765], [0.389, 0.397, 0.258], 0x200e11);
  oval("Hide", "jaw", [0, 5.385, 1.963], [0.217, 0.084, 0.096], 0x8c3735);
  oval("Hide", "jaw", [0, 5.24, 1.75], [0.4, 0.15, 0.31], hide);
  oval("Hide", "jaw", [0, 5.32, 1.99], [0.27, 0.088, 0.081], 0x8b3530);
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
      "jaw",
      [
        [s * 0.255, 5.26, 1.987],
        [s * 0.332, 5.39, 2.047],
        [s * 0.37, 5.54, 2.04],
      ],
      [0.065, 0.044, 0.005],
      ivory,
    );
    for (let k = 0; k < 3; k++) {
      oval(
        "Hide",
        "jaw",
        [s * (0.046 + 0.081 * k), 5.327 + 0.008 * k, 2.049 - 0.008 * k],
        [0.035, 0.038 + 0.006 * k, 0.023],
        0xbaa180,
      );
      oval(
        "Hide",
        bone,
        [s * (0.042 + 0.081 * k), 5.716 - 0.014 * k, 2.027 - 0.01 * k],
        [0.041, 0.064 + 0.01 * k, 0.042],
        0xb99a77,
      );
    }
    // Bridge the cheek and moving lower lip, with the corners yielding
    // to the jaw while the top of the muzzle stays fixed.
    const corner = sweep(
      "Hide",
      bone,
      [
        [s * 0.341, 5.803, 1.874],
        [s * 0.413, 5.66, 1.891],
        [s * 0.43, 5.497, 1.897],
        [s * 0.356, 5.321, 1.971],
      ],
      [0.105, 0.079, 0.066, 0.059],
      0x5d3b36,
    );
    const { skinIndex, skinWeight } = corner.attributes;
    const { radialSegments, tubularSegments } = corner.parameters;
    for (let i = 0; i < skinIndex.count; i++) {
      const t = Math.floor(i / (radialSegments + 1)) / tubularSegments;
      const weight = T.MathUtils.smoothstep(t, 0, 1);
      skinIndex.setY(i, jaw.index);
      skinWeight.setXY(i, 1 - weight, weight);
    }
    // Lower lip, flared nostrils, masseter and ears.
    sweep(
      "Hide",
      "jaw",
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
    // A heavy folded brow and a crease at the lower lid frame each ember.
    sweep(
      "Hide",
      bone,
      [
        [s * 0.081, 6.518, 1.486],
        [s * 0.266, 6.556, 1.456],
        [s * 0.457, 6.671, 1.376],
        [s * 0.64, 6.711, 1.241],
      ],
      [0.021, 0.071, 0.086, 0.013],
      0x81756d,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.204, 6.423, 1.439],
        [s * 0.367, 6.363, 1.458],
        [s * 0.51, 6.43, 1.375],
        [s * 0.596, 6.517, 1.303],
      ],
      [0.019, 0.037, 0.042, 0.006],
      0x68554c,
    );
    sweep(
      "Hide",
      bone,
      [
        [s * 0.094, 6.403, 1.565],
        [s * 0.258, 6.286, 1.558],
        [s * 0.378, 6.145, 1.572],
        [s * 0.424, 5.948, 1.827],
      ],
      [0.013, 0.032, 0.048, 0.011],
      0x5a514c,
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
  // Drive the bite from one hinge so the gums, tusks and beard stay together.
  const turn = new T.Quaternion();
  const hinge = V([1, 0, 0]);
  let opening = 0;
  return (dt: number, t: number, state: string, impactIn: number | null) => {
    const roar = (state === "slam" || state === "stomp") && impactIn! > 0;
    const target = roar
      ? 0.218
      : state === "dead"
        ? 0.118
        : -0.048 + 0.031 * Math.sin(t * 3.68);
    opening = T.MathUtils.damp(opening, target, roar ? 7 : 4, dt);
    jaw.bone.quaternion
      .copy(jaw.rest)
      .multiply(turn.setFromAxisAngle(hinge, opening));
  };
}

// Group loose flyaways around a darker core. Root vertices follow the
// skull, while the tips trail the head through the attack and recovery.
function mane({ joint, sweep }: Sculptor) {
  const tips = joint("maneTips", "head", [0, 6.62, 0.75]);
  function lock(
    path: number[][],
    radius: number,
    seed: number,
    tint: number,
    parent = "head",
  ) {
    for (let strand = 0; strand < 4; strand++) {
      const core = strand === 0;
      const size = radius * (core ? 1 : 0.116 + 0.079 * strand);
      const phase = seed + strand * 2.094;
      const line = core
        ? path
        : path.map(([x, y, z], i) => {
            const t = i / (path.length - 1);
            const r = radius * (0.72 + (strand === 2 ? 1.82 : 0.65) * t);
            return [
              x + r * Math.sin(phase + 3.4 * t),
              y + r * Math.cos(phase + 4.6 * t),
              z + r * Math.cos(phase + 2.3 * t),
            ];
          });
      const sides = core ? 6 : 3,
        steps = core ? 15 : 11;
      const g = sweep(
        "Mane",
        parent,
        line,
        [0.79 * size, size, 0.83 * size, 0.57 * size, 0.251 * size, 0.002],
        tint,
        sides,
        steps,
      );
      const { color, skinIndex, skinWeight } = g.attributes;
      const shade = [0.96, 1.42, 2.93, 2.01][strand];
      for (let v = 0; v < color.count; v++) {
        const t = Math.floor(v / (sides + 1)) / steps;
        const weight = t * t * (core ? 0.78 : 1);
        skinIndex.setY(v, tips.index);
        skinWeight.setXY(v, 1 - weight, weight);
        const light = shade * (0.71 + 0.89 * t);
        color.setXYZ(
          v,
          color.getX(v) * light,
          color.getY(v) * light,
          color.getZ(v) * light,
        );
      }
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 30; i++) {
      const u = ((i % 10) + 0.36) / 10,
        layer = Math.floor(i / 10);
      const wave = 0.197 * Math.sin(i * 4.31 + s);
      const x = 0.82 * u,
        z = 1.381 - 0.361 * layer - 0.258 * u;
      const y = 8.109 - 0.534 * u + 0.248 * Math.cos(i * 7.83 + s);
      const flare = 1.94 * x + 0.136 * layer;
      const drift = 0.238 * (1 - u);
      lock(
        [
          [s * x * 0.66, 6.635, z],
          [s * (x * 0.839 + wave * 0.31), 7.098, z - 0.046],
          [s * (x * 1.11 + wave) + drift * 0.43, y - 0.538, z - 0.195],
          [
            s * (flare * 0.729 + 0.102 - wave * 0.42) + drift,
            y - 0.22,
            z - 0.398,
          ],
          [s * (flare + 0.18 - wave * 0.44) + drift, y - 0.179 * u, z - 0.627],
          [s * (flare + 0.201 + wave) + drift, y + 0.16 - 0.395 * u, z - 0.938],
        ],
        0.124 - 0.015 * layer,
        i,
        [0x79685a, 0x4c3d35, 0x937c68, 0x685343][i % 4],
      );
    }
    for (let i = 0; i < 24; i++) {
      const u = i / 24,
        wave = Math.sin(i * 5.175 + s);
      const start = 0.64 + 0.23 * u,
        x = 1.079 + 0.857 * u + 0.109 * wave;
      const z = 1.459 - 2.23 * u;
      const end = 4.425 + 1.207 * u + 0.32 * Math.sin(i * 2.33);
      lock(
        [
          [s * start, 6.609, z * 0.542 + 0.289],
          [s * (0.919 + 0.159 * u), 6.244, z],
          [s * (x * 0.874 + 0.142 * wave), 5.878, z + 0.066],
          [s * x, 5.573 + 0.123 * wave, z - 0.074],
          [s * (x - 0.069 + 0.106 * wave), end + 0.319, z - 0.242],
          [s * (x + 0.082 * wave), end, z - 0.392],
        ],
        0.163,
        i * 2.9,
        [0x473628, 0x655144, 0x382825][i % 3],
      );
    }
    for (let i = 0; i < 12; i++) {
      const x = 0.021 + 0.04 * i,
        wave = 0.071 * Math.cos(i * 1.577 + s);
      lock(
        [
          [s * x, 5.358, 1.858 - 0.247 * x],
          [s * (x + 0.073), 5.176, 1.914 - 0.256 * x],
          [s * (x + 0.025 + wave), 4.933 + 0.227 * x, 1.813],
          [s * (x + 0.078 + wave), 4.671 + 0.492 * x + wave, 1.665],
        ],
        0.078,
        i,
        i % 2 ? 0x493329 : 0x674e3f,
        "jaw",
      );
    }
  }
  const turn = new T.Quaternion(),
    angles = new T.Euler();
  let tilt = 0;
  return (dt: number, t: number, state: string, impactIn: number | null) => {
    const poised = state === "slam" && impactIn! > 0;
    tilt = T.MathUtils.damp(tilt, poised ? -0.21 : 0, 5, dt);
    tips.bone.quaternion
      .copy(tips.rest)
      .multiply(
        turn.setFromEuler(
          angles.set(
            tilt + 0.038 * Math.sin(t * 2.91),
            0,
            0.054 * Math.cos(t * 3.27),
          ),
        ),
      );
  };
}

// Give each finger a knuckle and a second hinge. The wrist still owns the
// palm, so the GLB can crossfade clips without displacing the grip.
function fingerRig({
  joint,
  sweep,
}: {
  joint: (name: string, parent: string, origin: Vec3) => Joint;
  sweep: (...path: any[]) => T.TubeGeometry;
}) {
  const fingers: {
    base: Joint;
    bend: Joint;
    axis: T.Vector3;
    index: number;
    free: boolean;
    curl: number;
  }[] = [];
  function digit(
    parent: string,
    index: number,
    path: Vec3[],
    radii: number[],
    axis: Vec3,
  ) {
    const base = joint(parent + "Knuckle" + index, parent, path[1]);
    const bend = joint(parent + "Bend" + index, base.bone.name, path[2]);
    const g = sweep("Skin", parent, path, radii, 0xffffff, 9, 16);
    const { skinIndex, skinWeight } = g.attributes;
    const palm = skinIndex.getX(0);
    // Tube rings use arc length. Locate the hinges in that same space
    // before blending across them, including on short curled thumbs.
    const { path: curve, radialSegments, tubularSegments } = g.parameters;
    const samples = 16;
    const lengths = curve.getLengths((path.length - 1) * samples);
    const first = lengths[samples] / lengths.at(-1)!,
      second = lengths[2 * samples] / lengths.at(-1)!;
    const width = Math.min(0.131, (second - first) * 0.45);
    for (let i = 0; i < skinIndex.count; i++) {
      const t = Math.floor(i / (radialSegments + 1)) / tubularSegments;
      const distal = t > (first + second) * 0.5;
      const center = distal ? second : first;
      const weight = T.MathUtils.smoothstep(t, center - width, center + width);
      skinIndex.setXY(
        i,
        distal ? base.index : palm,
        distal ? bend.index : base.index,
      );
      skinWeight.setXY(i, 1 - weight, weight);
    }
    fingers.push({
      base,
      bend,
      axis: V(axis).normalize(),
      index,
      free: parent === "handL",
      curl: 0,
    });
    return bend.bone.name;
  }
  const turn = new T.Quaternion();
  function animate(
    dt: number,
    t: number,
    state: string,
    impactIn: number | null,
  ) {
    const attack = state === "slam" || state === "stomp";
    // Close the free hand during the lift, then fan it out for balance.
    // Gripping fingers only tighten a few degrees around the handle.
    const load = attack ? T.MathUtils.smoothstep(impactIn ?? 0, 0.04, 0.42) : 0;
    const limp = state === "dead" || state === "stagger";
    for (const finger of fingers) {
      const { base, bend, axis, index, free } = finger;
      const rest = 0.052 * Math.sin(t * 2.3 + index * 0.76);
      let target = limp ? -0.08 : rest * 0.21 + 0.097 * load;
      if (free) {
        const flex = limp
          ? -0.11
          : attack
            ? -0.19 + load * 0.834
            : 0.182 + rest;
        target = flex * (index === 4 ? 0.63 : 0.861 + index * 0.067);
      }
      finger.curl = T.MathUtils.damp(
        finger.curl,
        target,
        13 - index * 0.72,
        dt,
      );
      base.bone.quaternion
        .copy(base.rest)
        .multiply(turn.setFromAxisAngle(axis, finger.curl * 0.67));
      bend.bone.quaternion
        .copy(bend.rest)
        .multiply(turn.setFromAxisAngle(axis, finger.curl));
    }
  }
  return { digit, animate };
}

function harness(
  { limb, oval, sweep, ring, cuff, add }: Sculptor,
  digit: Digit,
) {
  for (const s of [-1, 1]) {
    const side = s > 0 ? "L" : "R";
    const arm = "upperarm" + side;
    limb(
      s,
      ["clavicle" + side, arm, "forearm" + side, "hand" + side],
      [s * 0.31, -1, 0.06],
      [
        [0.933, 5.965, -0.073, 0.19, 0.19, 0],
        [1.119, 5.817, -0.05, 0.63, 0.62, 0.28],
        [1.316, 5.539, 0.024, 0.814, 0.81, 0.71],
        [1.396, 5.25, 0.066, 0.813, 0.789, 0.95],
        [1.484, 4.965, 0.112, 0.698, 0.663, 1],
        [1.547, 4.636, 0.132, 0.585, 0.59, 1],
        [1.615, 4.464, 0.076, 0.528, 0.525, 1.17],
        [1.65, 4.25, 0.032, 0.449, 0.463, 1.55],
        [1.689, 4.081, 0.068, 0.479, 0.466, 1.89],
        [1.779, 3.721, 0.206, 0.423, 0.4, 2],
        [1.862, 3.325, 0.335, 0.344, 0.32, 2.12],
        [1.91, 3.125, 0.44, 0.33, 0.298, 2.71],
        [1.948, 2.95, 0.532, 0.264, 0.204, 3],
      ],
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
    limb(
      s,
      ["hips", "thigh" + side, "shin" + side],
      [0.09 * s, -1, 0.03],
      [
        [0.548, 3.276, -0.015, 0.352, 0.39, 0],
        [0.65, 3.02, 0.059, 0.519, 0.583, 0.52],
        [0.718, 2.727, 0.124, 0.59, 0.62, 0.88],
        [0.784, 2.459, 0.185, 0.599, 0.602, 1],
        [0.81, 2.182, 0.223, 0.551, 0.558, 1],
        [0.827, 1.936, 0.262, 0.479, 0.492, 1.08],
        [0.811, 1.697, 0.308, 0.44, 0.439, 1.43],
        [0.796, 1.535, 0.226, 0.431, 0.427, 1.76],
        [0.8, 1.313, 0.11, 0.454, 0.448, 1.97],
        [0.815, 1.104, 0.075, 0.405, 0.406, 2],
        [0.83, 0.871, 0.02, 0.343, 0.321, 2],
      ],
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
    // Shaggy fetlocks fan over the front seam of the split hoof.
    for (let i = 0; i < 21; i++) {
      const a = (i - 10) * 0.164;
      const curl = 0.079 * Math.sin(i * 2.431 + s);
      const at = (r: number, y: number, offset: number): Vec3 => [
        s * (0.83 + Math.sin(a + offset) * r),
        y,
        0.01 + Math.cos(a + offset) * r,
      ];
      sweep(
        "Mane",
        "shin" + side,
        [
          at(0.347, 0.882, 0),
          at(0.413, 0.71, curl),
          at(0.476, 0.549, curl * 1.7),
          at(0.522, 0.347 + curl, curl),
        ],
        [0.057, 0.089, 0.071, 0.003],
        i % 3 ? 0x4b3c30 : 0x735f4c,
        5,
        8,
      );
    }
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
    const free = s > 0;
    for (let i = 0; i < 4; i++) {
      const x = s * (1.691 + 0.178 * i);
      const y = 2.763 + 0.042 * Math.abs(i - 1.28);
      const length = [0.486, 0.546, 0.502, 0.394][i];
      const end = free
        ? [x - 0.165 + 0.041 * i, y - length, 0.649 - 0.043 * i]
        : [x + 0.051, y - 0.178, 0.538];
      // The tendons converge toward the cuff, then rise over the knuckles.
      const relief = Math.abs(i - 1.5) * 0.035;
      sweep(
        "Skin",
        hand,
        [
          [1.91 * s + (x - 1.91 * s) * 0.52, 3.236, 0.617],
          [x, 3.045, 0.739 - relief],
          [x, 2.907, 0.778 - relief],
          [x, y, 0.79 - relief],
        ],
        [0.024, 0.046, 0.062, 0.084],
        0xffffff,
      );
      const nail = digit(
        hand,
        i,
        [
          [x, 3.122, 0.52],
          [x, y, 0.797 - 0.022 * Math.abs(i - 1)],
          [
            x + (i - 1.5) * 0.043,
            y - (free ? length * 0.534 : 0.137),
            0.843 - 0.024 * i,
          ],
          [
            x + (free ? -0.082 + 0.027 * i : 0.026),
            y - (free ? length * 0.85 : 0.189),
            0.728 - 0.037 * i,
          ],
          end as Vec3,
        ],
        [0.074, 0.082, 0.116, 0.104, 0.091, 0.102, 0.084, 0.077, 0.063],
        [0.826, 0, -0.511 * s],
      );
      sweep(
        "Hide",
        nail,
        [
          end as Vec3,
          [end[0] - 0.091 * s, end[1] - 0.059, end[2] - 0.063],
          [end[0] - 0.17 * s, end[1] - 0.043, end[2] - 0.147],
        ],
        [0.066, 0.049, 0.003],
        0x56483a,
      );
    }
    const thumbEnd = [s * (free ? 1.389 : 1.55), 2.638, 0.636];
    const thumb = digit(
      hand,
      4,
      [
        [s * 1.789, 3.106, 0.493],
        [s * 1.578, 2.977, 0.687],
        [s * (free ? 1.358 : 1.52), 2.805, 0.732],
        thumbEnd as Vec3,
      ],
      [0.144, 0.151, 0.123, 0.109, 0.07],
      [0.32, 0.14, 0.82 * s],
    );
    sweep(
      "Hide",
      thumb,
      [
        thumbEnd as Vec3,
        [thumbEnd[0] + 0.055 * s, 2.592, 0.568],
        [thumbEnd[0] + 0.093 * s, 2.572, 0.487],
      ],
      [0.071, 0.047, 0.003],
      0x584432,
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
    ring(
      "hips",
      p as Vec3,
      [Math.sin(a), 0, Math.cos(a)],
      0.109,
      0.025,
      antique,
    );
    oval("Gilt", "hips", p as Vec3, [0.077, 0.077, 0.077], gold);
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
function secondaryArms(
  { limb, joint, oval, sweep, cuff, add }: Sculptor,
  digit: Digit,
) {
  const pair: { s: number; shoulder: Joint; wrist: Joint }[] = [];
  for (const s of [-1, 1]) {
    const side = s > 0 ? "L" : "R",
      arm = "crestArm" + side,
      fore = "crestForearm" + side;
    const socket = [s * 1.06, 5.64, -0.43],
      elbow = [s * 2.59, 5.607, -0.41],
      hand = [s * 3.87, 5.231, 0.313];
    const shoulder = joint(arm, "chest", socket as Vec3),
      wrist = joint(fore, arm, elbow as Vec3);
    pair.push({ s, shoulder, wrist });
    limb(
      s,
      ["chest", arm, fore],
      [s, -0.103, 0.064],
      [
        [0.447, 5.679, -0.329, 0.267, 0.31, 0],
        [0.967, 5.86, -0.465, 0.58, 0.691, 0.21],
        [1.389, 5.88, -0.47, 0.695, 0.745, 0.72],
        [1.791, 5.78, -0.393, 0.61, 0.664, 1],
        [2.098, 5.725, -0.36, 0.524, 0.551, 1],
        [2.41, 5.624, -0.402, 0.425, 0.448, 1.16],
        [2.59, 5.607, -0.41, 0.367, 0.363, 1.5],
        [2.87, 5.5, -0.33, 0.425, 0.437, 1.91],
        [3.1, 5.45, -0.18, 0.426, 0.439, 2],
        [3.62, 5.29, 0.15, 0.288, 0.28, 2],
        [3.87, 5.231, 0.313, 0.17, 0.18, 2],
      ],
    );
    cuff(
      fore,
      [s * 3.117, 5.449, -0.18],
      [s * 3.618, 5.286, 0.15],
      0.443,
      0.32,
    );
    oval("Skin", fore, hand as Vec3, [0.31, 0.336, 0.265]);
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
      .translate(hand[0], hand[1], hand[2]);
    add("Steel", fore, geom);
    const at = (x: number, y: number, z = 0): Vec3 => [
      hand[0] + s * x,
      hand[1] + y,
      hand[2] + z,
    ];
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
      const y = 0.213 - 0.143 * k;
      const x = 0.29 * y;
      const reach = 0.244 - 0.02 * Math.abs(k - 1);
      digit(
        fore,
        k,
        [
          at(x + 0.052, y, -0.113),
          at(x + reach, y - 0.022, 0.037),
          at(x + reach * 0.833, y - 0.033, 0.218),
          at(x + 0.019, y + 0.013, 0.301),
          at(x - 0.119, y + 0.009, 0.204),
        ],
        [0.087, 0.093, 0.081, 0.096, 0.076, 0.057],
        [0, -s, 0],
      );
    }
    digit(
      fore,
      4,
      [
        at(-0.173, -0.111, 0.033),
        at(-0.226, 0.083, 0.19),
        at(-0.121, 0.195, 0.277),
        at(0.019, 0.127, 0.337),
      ],
      [0.143, 0.121, 0.094, 0.064],
      [-0.3, s, 0],
    );
  }
  const turn = new T.Quaternion(),
    angles = new T.Euler();
  let lift = 0,
    fall = 0;
  return (dt: number, t: number, state: string, impactIn: number | null) => {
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

export function sculptAsura(
  root: T.Group,
  mats: Record<
    | "Skin"
    | "Iron"
    | "Gilt"
    | "Hide"
    | "Mane"
    | "Hair"
    | "Cloth"
    | "Steel"
    | "Wood"
    | "Hoof",
    T.MeshStandardMaterial
  > & { Eyes: T.MeshBasicMaterial },
) {
  const model = sculptor(root, mats);
  const face = visage(model);
  const fingers = fingerRig(model);
  harness(model, fingers.digit);
  const arms = secondaryArms(model, fingers.digit);
  const hair = mane(model);
  model.finish();
  return (dt: number, t: number, state: string, impactIn: number | null) => {
    arms(dt, t, state, impactIn);
    fingers.animate(dt, t, state, impactIn);
    hair(dt, t, state, impactIn);
    face(dt, t, state, impactIn);
  };
}
