import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The local origin stays in the palm across both characters and camera modes.
// All details are part of the static outer silhouette.
const blue = 0,
  satin = 1,
  polymer = 2,
  walnut = 3;
const sides = [-1, 1];
const halfPi = Math.PI / 2;

function sculpt(atlas: T.Texture) {
  const batches = new Map();
  const finish = (metalness: number, roughness: number, bumpScale: number) =>
    new T.MeshStandardMaterial({
      map: atlas,
      bumpMap: atlas,
      bumpScale,
      metalness,
      roughness,
      vertexColors: true,
    });
  const dark = finish(0.59, 0.44, 0.00032);
  const bright = finish(0.68, 0.35, 0.00019);
  const matte = finish(0.04, 0.62, 0.00042);
  const surfaces = [dark, bright, matte, matte];

  function add(
    geometry: T.BufferGeometry,
    swatch: number,
    x: number,
    y: number,
    z: number,
    value = 1,
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    const { position: p, normal: n, uv } = g.attributes;
    const color = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    g.computeBoundingBox();
    const center = g.boundingBox!.getCenter(new T.Vector3());
    const size = g.boundingBox!.getSize(new T.Vector3());
    const scale =
      0.45 / Math.max(swatch === polymer ? 88 : 125, size.x, size.y, size.z);
    const offsetU = swatch % 2 ? 0.75 : 0.25;
    const offsetV = swatch < 2 ? 0.75 : 0.25;
    // Choose one projection per triangle. This keeps scratches continuous on
    // broad faces and prevents bevels from dragging the grain across a seam.
    for (let i = 0; i < p.count; i += 3) {
      const nx = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2));
      const ny = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2));
      const nz = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
      const cap = nz >= Math.max(nx, ny);
      for (let j = i; j < i + 3; j++) {
        const u = cap ? p.getX(j) - center.x : center.z - p.getZ(j);
        const v = !cap && ny > nx ? p.getX(j) - center.x : p.getY(j) - center.y;
        uv.setXY(j, offsetU + u * scale, offsetV + v * scale);
        // A little exposed metal on intermediate bevel normals, with the
        // underside darkened to suggest contact shadows between layers.
        const edge =
          1 -
          Math.max(
            Math.abs(n.getX(j)),
            Math.abs(n.getY(j)),
            Math.abs(n.getZ(j)),
          );
        const wear = swatch === blue ? 2.2 : 0.46;
        const tint =
          value *
          (swatch === polymer ? 0.53 : 1) *
          (1 + edge * wear + 0.21 * Math.min(n.getY(j), 0));
        color.setXYZ(j, tint, tint, tint);
      }
    }
    g.setAttribute("color", color);
    g.scale(0.001, 0.001, 0.001);
    const surface = surfaces[swatch];
    if (!batches.has(surface)) batches.set(surface, []);
    batches.get(surface).push(g);
  }
  function pad(
    f: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 1,
    angle = 0,
    value = 1,
  ) {
    add(
      new RoundedBoxGeometry(w, h, d, 1, r).rotateX(angle),
      f,
      x,
      y,
      z,
      value,
    );
  }
  function round(
    f: number,
    x: number,
    y: number,
    z: number,
    r: number,
    depth: number,
    side = false,
    value = 1,
  ) {
    const g = new T.CylinderGeometry(r, r, depth, r > 9 ? 36 : 20);
    if (side) g.rotateZ(halfPi);
    else g.rotateX(halfPi);
    add(g, f, x, y, z, value);
  }
  function ring(
    f: number,
    x: number,
    y: number,
    z: number,
    r: number,
    border: number,
    side = false,
    value = 1,
  ) {
    const g = new T.TorusGeometry(r, border, 8, 36);
    if (side) g.rotateY(halfPi);
    add(g, f, x, y, z, value);
  }
  // Draw a bevelled silhouette in either side or end view.
  function profile(
    f: number,
    points: number[][],
    depth: number,
    offset = 0,
    bevel = 1,
    side = true,
    value = 1,
  ) {
    const shape = new T.Shape(points.map(([u, v]) => new T.Vector2(u, v)));
    const g = new T.ExtrudeGeometry(shape, {
      depth,
      bevelSegments: 2,
      bevelThickness: bevel,
      bevelSize: bevel,
    });
    g.translate(0, 0, offset - depth / 2);
    if (side) g.rotateY(halfPi);
    add(g, f, 0, 0, 0, value);
  }
  function finishModel(root: T.Group) {
    for (const [material, parts] of batches) {
      const mesh = new T.Mesh(mergeGeometries(parts), material);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
  // Two small fictional maker's stamps. Use flat strokes in the existing
  // metal batch so these survive close-ups without another texture or draw.
  function stamp(name: string, x: number, y: number, z: number) {
    const glyphs: Record<string, number[][]> = {
      T: [
        [0, 6, 4, 6],
        [2, 6, 2, 0],
      ],
      A: [
        [0, 0, 2, 6, 4, 0],
        [1, 2, 3, 2],
      ],
      R: [
        [0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3],
        [2, 3, 4, 0],
      ],
      V: [[0, 6, 2, 0, 4, 6]],
      Y: [
        [0, 6, 2, 3, 4, 6],
        [2, 3, 2, 0],
      ],
      U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]],
    };
    const strokes = [];
    for (const [i, letter] of [...name].entries()) {
      for (const path of glyphs[letter]) {
        for (let j = 0; j < path.length - 2; j += 2) {
          const dx = path[j + 2] - path[j],
            dy = path[j + 3] - path[j + 1];
          strokes.push(
            new T.PlaneGeometry(Math.hypot(dx, dy) + 0.42, 0.8)
              .rotateZ(Math.atan2(dy, dx))
              .translate(i * 6.4 + path[j] + dx / 2, path[j + 1] + dy / 2, 0),
          );
        }
      }
    }
    add(mergeGeometries(strokes).rotateY(-halfPi), satin, x, y, z, 1.14);
  }
  return { pad, round, ring, profile, stamp, finishModel };
}

/** Draws the parts of a gun; `f` picks the finish, `value` shades it. */
interface Gunsmith {
  pad(
    f: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    angle?: number,
    value?: number,
  ): void;
  round(
    f: number,
    x: number,
    y: number,
    z: number,
    r: number,
    depth: number,
    side?: boolean,
    value?: number,
  ): void;
  ring(
    f: number,
    x: number,
    y: number,
    z: number,
    r: number,
    border: number,
    side?: boolean,
    value?: number,
  ): void;
  profile(
    f: number,
    points: number[][],
    depth: number,
    offset: number,
    bevel: number,
    side?: boolean,
    value?: number,
  ): void;
  stamp(name: string, x: number, y: number, z: number): void;
}

function lowerBody({ pad, round, profile }: Gunsmith, compact: boolean) {
  // Rounded back and flared heel with a separate flush inlay on either face.
  profile(
    compact ? blue : polymer,
    [
      [-25, 43],
      [34, 52],
      [32, 22],
      [22, 10],
      [4, -55],
      [6, -65],
      [-43, -66],
      [-45, -59],
      [-27, 4],
      [-26, 13],
      [-28, 19],
      [-32, 23],
      [-40, 28],
      [-46, 33],
      [-45, 36],
      [-34, 34],
    ],
    30,
    0,
    3,
  );
  pad(blue, 0, -68, 19, 40, 8, 57, 2, -0.05);
  pad(polymer, 0, -72, 19, 39, 3, 56, 1, -0.05, 0.58);
  for (const s of sides) {
    profile(
      compact ? walnut : polymer,
      [
        [-24, 28],
        [21, 28],
        [18, 11],
        [0, -57],
        [-38, -57],
        [-22, 8],
      ],
      4,
      18 * s,
      2,
      true,
      compact ? 0.82 : 0.76,
    );
    for (const [y, z] of [
      [17, 1],
      [-46, 19],
    ]) {
      round(blue, 22 * s, y, z, 4, 1.6, true, 0.46);
      round(satin, 22.7 * s, y, z, 3, 1, true, 0.58);
      pad(blue, 23.3 * s, y, z, 0.6, 1, 5, 0.2, 0.48, 0.14);
    }
    if (!compact) pad(walnut, s * 21.4, 14, 2, 2, 9, 22, 1, -0.2, 0.34);
  }
  profile(
    blue,
    [
      [19, 8],
      [57, 8],
      [65, 10],
      [70, 15],
      [72, 20],
      [74, 39],
      [80, 39],
      [77, 17],
      [74, 11],
      [70, 7],
      [61, 3],
      [21, 3],
    ],
    12,
    0,
    1.4,
  );
  profile(
    blue,
    [
      [37, 38],
      [45, 38],
      [42, 26],
      [44, 19],
      [50, 15],
      [46, 14],
      [39, 18],
      [36, 26],
    ],
    7,
    0,
    0.7,
  );
}

function tara({ pad, round, ring, profile, stamp }: Gunsmith) {
  // Sculpted lower outline and a continuous satin crown with narrow flats.
  profile(
    blue,
    [
      [-38, 51],
      [-40, 58],
      [130, 58],
      [128, 48],
      [120, 46],
      [87, 46],
      [75, 39],
      [70, 36],
      [21, 35],
      [-28, 33],
      [-33, 37],
      [-36, 45],
    ],
    26,
    0,
    4,
  );
  profile(
    blue,
    [
      [-18, 57],
      [18, 57],
      [18, 81],
      [15, 89],
      [10, 94],
      [-10, 94],
      [-15, 89],
      [-18, 81],
    ],
    192,
    -58,
    1.3,
    false,
    1.22,
  );
  pad(blue, 0, 56, -58, 37, 2, 195, 0.6, 0, 0.32);
  pad(satin, 0, 95, -61, 15, 1.2, 174, 0.55, 0, 0.36);
  for (const s of sides) {
    for (let i = 0; i < 9; i++) {
      const z = 32 - i * 3.65;
      pad(blue, s * 19.35, 71, z, 1.35, 23, 1.7, 0.42, -0.29, 0.24);
      pad(satin, s * 19.45, 71, z - 0.91, 0.86, 22, 0.58, 0.21, -0.29, 0.53);
    }
    pad(blue, s * 18.3, 52, -16, 4, 6, 40, 1.6, 0.05);
    round(blue, 20 * s, 51, -33, 5, 4, true);
    round(satin, 22 * s, 51, -33, 3.6, 0.8, true, 0.39);
    round(blue, 19 * s, 39, -16, 4.3, 4, true, 0.6);
    pad(blue, 19 * s, 61, 26, 5, 7, 25, 2, 0.2);
    for (let i = 0; i < 4; i++)
      pad(satin, s * 21.6, 62, 32 - i * 3, 1, 5, 0.9, 0.35, 0.2, 0.57);
    pad(satin, s * 19.35, 67, -76, 0.6, 0.72, 55, 0.25, 0, 0.47);
    pad(blue, s * 19.35, 66, -76, 0.6, 0.85, 55, 0.25, 0, 0.23);
    ring(blue, s * 19.4, 74, -113, 6, 0.6, true, 0.32);
    ring(satin, s * 19.4, 74, -113, 4.7, 0.48, true, 0.81);
    for (const a of [-0.72, 0.72])
      pad(satin, s * 19.4, 74, -113, 0.5, 7, 0.85, 0.16, a, 0.81);
  }
  stamp("TARA", -19.5, 71, -89);
  // Dark inset around the brushed steel patch catches the light during motion.
  pad(blue, 4, 94, -55, 19, 4, 44, 1.9, 0, 0.22);
  pad(satin, 4, 95, -55, 17, 3, 40, 1.4, 0, 0.78);
  pad(blue, 0, 96, 22, 32, 5, 15, 1.3);
  profile(
    blue,
    [
      [-16, 97],
      [16, 97],
      [14, 109],
      [5, 109],
      [5, 102],
      [-5, 102],
      [-5, 109],
      [-14, 109],
    ],
    9,
    26,
    0.65,
    false,
  );
  for (const s of sides)
    round(satin, s * 9.3, 105.3, 31.3, 1.6, 0.7, false, 3.4);
  pad(blue, 0, 103, -140, 4.5, 15, 12, 0.68);
  pad(satin, 0, 108, -133.9, 2.2, 3, 0.7, 0.25, 0, 3.7);
  pad(blue, 0, 76, 39, 26, 31, 4, 2, 0, 0.4);
  profile(
    satin,
    [
      [-39, 64],
      [-35, 68],
      [-36, 82],
      [-45, 91],
      [-51, 89],
      [-51, 85],
      [-44, 81],
      [-45, 71],
    ],
    9,
    0,
    1.2,
    true,
    0.47,
  );
  for (let i = 0; i < 4; i++)
    pad(blue, 0, 85 + i * 1.3, 52, 10, 0.7, 1.2, 0.28, 0, 0.54);
  ring(satin, 0, 78, -156, 11, 1.5, false, 0.64);
  round(blue, 0, 78, -156, 10, 2, false, 0.09);
  round(blue, 0, 61, -156, 5, 3, false, 0.55);
}

function vaayu({ pad, round, ring, profile, stamp }: Gunsmith) {
  // A rounded stamped shell, vertical seams and a ribbed tapered forebody.
  profile(
    blue,
    [
      [-24, 38],
      [24, 38],
      [24, 82],
      [21, 92],
      [16, 99],
      [9, 103],
      [-9, 103],
      [-16, 99],
      [-21, 92],
      [-24, 82],
    ],
    238,
    -55,
    2,
    false,
    1.15,
  );
  profile(
    polymer,
    [
      [-53, 57],
      [150, 57],
      [149, 16],
      [130, 9],
      [87, 12],
      [77, 34],
      [23, 32],
      [-36, 32],
      [-53, 42],
    ],
    42,
    0,
    2,
  );
  pad(blue, 0, 64, -55, 55, 7, 234, 2);
  stamp("VAAYU", -29.2, 46, -37);
  for (const s of sides) {
    pad(blue, s * 25.7, 78, -51, 3, 11, 202, 1.4, 0, 0.4);
    pad(satin, s * 26.7, 81, -51, 2, 2, 197, 0.8, 0, 0.4);
    pad(blue, s * 26, 49, -28, 6, 11, 164, 2.2);
    for (const z of [40, -63, -139]) {
      round(blue, s * 28, 51, z, 6, 4, true, 0.35);
      round(satin, s * 30, 51, z, 4.5, 1.4, true, 0.51);
    }
    pad(polymer, s * 17, 98, -60, 5, 4, 134, 1.5, 0, 0.68);
  }
  round(blue, 0, 83, -215, 18, 138);
  profile(
    polymer,
    [
      [154, 40],
      [157, 75],
      [239, 84],
      [262, 81],
      [264, 54],
      [257, 43],
      [226, 38],
      [167, 30],
    ],
    49,
    0,
    4,
  );
  for (let i = 0; i < 11; i++) {
    const u = 164 + i * 8;
    pad(polymer, 0, 57 + (u - 164) * 0.09, -u, 61, 53, 4, 2, -0.15, 0.94);
  }
  // The long, slightly bowed silhouette breaks up the straight upper half.
  profile(
    blue,
    [
      [91, 22],
      [139, 22],
      [143, -25],
      [154, -74],
      [175, -119],
      [133, -139],
      [111, -89],
      [99, -44],
    ],
    30,
    0,
    2,
  );
  for (const s of sides) {
    for (let i = 0; i < 2; i++) {
      const u = 102 + 18 * i;
      profile(
        blue,
        [
          [u, 4],
          [u + 5, 4],
          [u + 13, -49],
          [u + 24, -84],
          [u + 40, -118],
          [u + 35, -120],
          [u + 17, -83],
          [u + 8, -49],
        ],
        2,
        s * 17,
        0.8,
        true,
        0.58,
      );
    }
  }
  pad(blue, 0, -130, -154, 36, 9, 52, 2, 0.43);
  round(blue, 0, 83, -288, 13, 43);
  round(blue, 0, 83, -296, 16, 8, false, 0.68);
  ring(satin, 0, 83, -310, 10.5, 1.3, false, 0.53);
  round(blue, 0, 83, -310, 9, 2, false, 0.08);
  // Curved end cap, recessed circular stamping and folded side strap.
  pad(polymer, 0, 69, 64, 59, 80, 23, 10);
  pad(blue, 0, 69, 55, 58, 80, 4, 1.8, 0, 0.5);
  pad(blue, 0, 70, 75, 48, 63, 6, 3, 0, 0.72);
  round(blue, 0, 78, 78, 16, 3, false, 0.44);
  ring(satin, 0, 78, 80, 13, 1.1, false, 0.45);
  round(blue, 0, 78, 80, 10, 2);
  round(satin, 0, 78, 81, 4, 1, false, 0.5);
  for (let i = 0; i < 5; i++) pad(polymer, 0, 47 + i * 3, 78, 31, 1.6, 2, 0.7);
  for (const s of sides) {
    round(blue, 29 * s, 70, 52, 12, 6, true);
    round(satin, 32 * s, 70, 52, 7, 2, true, 0.45);
    round(blue, 33 * s, 70, 52, 4, 2, true, 0.5);
  }
  pad(blue, 32, 67, -23, 7, 11, 154, 3);
  pad(polymer, 32, 63, -101, 11, 48, 17, 5, -0.18);
  // Rounded silhouette through the close camera, with brushed rims.
  pad(blue, 0, 105, 18, 39, 8, 45, 3);
  round(blue, 0, 112, 21, 10, 31, true, 0.88);
  for (const s of sides) {
    round(satin, 16 * s, 112, 21, 7, 2, true, 0.44);
    profile(
      blue,
      [
        [-37, 109],
        [-34, 126],
        [-29, 134],
        [-16, 134],
        [-9, 129],
        [-4, 109],
      ],
      3,
      16 * s,
      1.3,
    );
    round(satin, s * 19, 120, 21, 5, 1.5, true, 0.49);
    round(blue, s * 20, 120, 21, 3, 0.8, true, 0.32);
  }
  pad(blue, 0, 122, 24, 14, 17, 8, 1);
  ring(blue, 0, 140, 24, 13.1, 3.4);
  ring(satin, 0, 140, 27, 13, 0.65, false, 0.51);
  ring(blue, 0, 140, 27, 10.4, 1.1, false, 0.52);
  profile(
    blue,
    [
      [242, 87],
      [269, 87],
      [264, 114],
      [260, 122],
      [249, 122],
      [245, 114],
    ],
    16,
    0,
    2,
  );
  ring(blue, 0, 140, -254, 19.5, 2.8);
  pad(blue, 0, 130, -254, 4.5, 20, 7, 0.8);
  round(satin, 0, 139, -250, 1, 0.65, false, 2.3);
}

export function sidearmModel(kind: string, atlas: T.Texture) {
  const compact = kind === "pistol";
  const root = new T.Group();
  root.name = compact ? "Tara" : "Vaayu";
  const art = sculpt(atlas);
  lowerBody(art, compact);
  if (compact) tara(art);
  else vaayu(art);
  art.finishModel(root);
  const tip = new T.Object3D();
  tip.name = "Emitter";
  tip.position.set(0, compact ? 0.078 : 0.083, compact ? -0.159 : -0.313);
  root.add(tip);
  return { root, tip };
}
