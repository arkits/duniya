// Police presence at Apollo Bunder: a white patrol SUV by the sea-wall
// barricades and constables posted around the plaza.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { finished } from "../render/texture-budget.ts";

// [x, z, yaw] in world metres. yaw 0 points the bonnet towards -z.
export const JEEP = [-92.4, -114.5, 0.06];
// Footprint for collisions, [x0, x1, z0, z1].
export const JEEP_RECT = [
  JEEP[0] - 1.0,
  JEEP[0] + 1.0,
  JEEP[1] - 2.2,
  JEEP[1] + 2.2,
];
// Constables: [x, z, facing x, facing z].
export const POSTS = [
  [-95.7, -119.6, -88, -119],
  [-95.5, -122.4, -88, -126],
  [-90.4, -117.6, -85, -122],
  [-89.9, -111.2, -84, -108],
  [-95.8, -131.5, -86, -131],
  [-66.6, -174.2, -70, -165],
  [-92.6, -174.3, -88, -165],
  [-62.2, -144.4, -55, -140],
];

// One canvas for all the painted lettering. Each row has a gutter so the
// mip levels don't pick up letters from the next sign.
let lettering: T.Texture | undefined;
function markings() {
  if (typeof document === "undefined") return null;
  lettering ??= paintMarkings();
  return new T.MeshStandardMaterial({
    map: lettering,
    alphaTest: 0.45,
    roughness: 0.48,
  });
}
function paintMarkings() {
  const sheet = document.createElement("canvas");
  sheet.width = 1024;
  sheet.height = 1024;
  const ctx = sheet.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const rows = [
    ["MUMBAI", "#183874"],
    ["POLICE", "#183874"],
    ["मुंबई पोलीस", "white", "#1351a5"],
    ["POLICE", "#c01720"],
    ["MH 01 DG 2746", "#111621", "white"],
    ["DIAL 112", "white"],
    ["मुंबई पोलीस", "#193d74"],
  ];
  for (const [i, [word, ink, bg]] of rows.entries()) {
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 145 * i, 1024, 140);
    }
    ctx.fillStyle = ink;
    ctx.font =
      i === 2 || i === 6
        ? 'bold 106px "Nirmala UI", sans-serif'
        : "900 130px Arial, sans-serif";
    ctx.fillText(word, 512, 145 * i + 76, 975);
  }
  const map = finished(new T.CanvasTexture(sheet));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/**
 * Bolero-style patrol SUV, origin at ground centre, bonnet towards -z.
 * wheels: build each wheel as its own group (WheelFL, WheelFR, WheelRL,
 * WheelRR) centred on its hub, so a driven copy can spin and steer them.
 * beacons: give the light bar its own red and blue materials, listed in
 * userData.beacons, so a driven copy can flash them.
 */
export function policeJeep(
  tx: Partial<Record<string, T.Texture<HTMLImageElement>>> = {},
  { wheels = false, beacons = false } = {},
) {
  const g = new T.Group();
  g.name = "Police SUV";
  const surface = (roughness: number, metalness = 0) =>
    new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const enamel = surface(0.32, 0.18),
    rubber = surface(0.78),
    steel = surface(0.34, 0.6),
    glass = surface(0.13, 0.32);
  const signs = markings();
  const white = 0xe3e1d9,
    black = 0x191e24,
    tyre = 0x332f2b,
    silver = 0xb5bbc1,
    red = 0xce1825,
    blue = 0x1353ad;
  const parts = new Map();
  let bucket = parts;
  function add(
    geo: T.BufferGeometry,
    mat: T.MeshStandardMaterial,
    hex?: number,
  ) {
    if (!bucket.has(mat)) bucket.set(mat, []);
    if (geo.index) geo = geo.toNonIndexed();
    if (hex !== undefined) {
      const colors = new T.BufferAttribute(
        new Float32Array(geo.attributes.position.count * 3),
        3,
      );
      const c = new T.Color(hex);
      for (let i = 0; i < colors.count; i++) {
        const y = geo.attributes.position.getY(i);
        // Cooler sky reflection at the upper edge of the tinted windows.
        const pane = mat === glass && y > 1.24 && y < 1.9;
        const shade = pane ? 0.42 + (1.35 * (y - 1.24)) / 0.66 : 1;
        colors.setXYZ(i, c.r * shade, c.g * shade, c.b * shade);
      }
      geo.setAttribute("color", colors);
    }
    bucket.get(mat).push(geo);
  }
  function block(
    mat: T.MeshStandardMaterial,
    color: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    r = 0,
    tilt = 0,
  ) {
    const geo = r
      ? new RoundedBoxGeometry(w, h, d, 1, r)
      : new T.BoxGeometry(w, h, d);
    add(geo.rotateX(tilt).translate(x, y, z), mat, color);
  }
  function label(
    row: number,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    tilt = 0,
  ) {
    if (!signs) return;
    const geo = new T.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setY(i, 1 - (row * 145 + 140 * (1 - uv.getY(i))) / 1024);
    add(geo.rotateY(yaw).rotateX(tilt).translate(x, y, z), signs);
  }
  // Profile coordinates are measured on the 1000 x 384 side elevation.
  // Convert to metres here so the pressed panels, seals and cut-outs
  // stay registered to the paint as the body narrows towards the roof.
  const Z = (u: number) => (u - 502) * 0.00418;
  const Y = (v: number) => (390 - v) * 0.00472;
  const half = (v: number) => 0.847 - Math.max(144 - v, 0) * 0.00069;
  const bodyPaint = (map?: T.Texture<HTMLImageElement>, roughness = 0.49) =>
    new T.MeshStandardMaterial({
      map: map ?? null,
      color: map ? 0xffffff : white,
      roughness,
      metalness: 0.1,
      side: T.DoubleSide,
      shadowSide: T.BackSide,
    });
  const flank = bodyPaint(tx.boleroSide),
    nose = bodyPaint(tx.boleroNose, 0.36);
  const tail = bodyPaint(tx.boleroRear),
    wheelFace = bodyPaint(tx.boleroRim, 0.76);
  const windows = new T.MeshStandardMaterial({
    color: 0x496071,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    metalness: 0.26,
    roughness: 0.12,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  // Sample a curved panel, with the origin at the top left of the map.
  function panel(
    cols: number,
    rows: number,
    sample: (u: number, v: number) => number[],
    material: T.MeshStandardMaterial,
    color?: number,
  ) {
    const geo = new T.PlaneGeometry(1, 1, cols, rows);
    const { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i);
      const [x, y, z, s = u, t = v] = sample(u, v);
      position.setXYZ(i, x, y, z);
      uv.setXY(i, s, 1 - t);
    }
    geo.computeVertexNormals();
    add(geo, material, color);
  }
  function bar(
    a: number[],
    b: number[],
    r: number,
    mat = rubber,
    color = black,
  ) {
    const start = new T.Vector3(...a),
      finish = new T.Vector3(...b);
    const d = finish.clone().sub(start),
      mid = start.lerp(finish, 0.5);
    const geo = new T.CylinderGeometry(r, r, d.length(), 8).applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        d.normalize(),
      ),
    );
    add(geo.translate(mid.x, mid.y, mid.z), mat, color);
  }

  // The Bolero has squared wheel openings, with a separate moulded lip.
  const arches = [
    [
      [50, 308],
      [68, 240],
      [82, 226],
      [99, 222],
      [182, 222],
      [200, 227],
      [214, 242],
      [237, 308],
    ],
    [
      [699, 307],
      [716, 251],
      [732, 230],
      [752, 222],
      [847, 222],
      [869, 228],
      [882, 248],
      [894, 306],
    ],
  ];
  const panes = [
    [
      [330, 134],
      [330, 127],
      [365, 46],
      [493, 46],
      [493, 134],
    ],
    [
      [548, 134],
      [548, 46],
      [690, 46],
      [692, 134],
    ],
    [
      [741, 132],
      [736, 125],
      [736, 49],
      [742, 43],
      [895, 43],
      [903, 51],
      [914, 125],
      [910, 132],
    ],
  ];
  const rearZ = (v: number) =>
    Z(965 + Math.min(1, v / 0.46) * 22) +
    0.046 * T.MathUtils.smoothstep(v, 0.828, 0.882);
  const rearY = (v: number) => 1.817 - 1.477 * v;
  // Roll the last tenth of each elevation onto the flank. Offset along
  // the surface normal to seat lenses and bumper trim on the same arc.
  function corner(
    x: number,
    y: number,
    width: number,
    z: number,
    end: number,
    offset: number,
  ) {
    const arc = Math.max(0, Math.abs(x) - 0.9) * 5 * Math.PI;
    const r = width * 0.1;
    return [
      Math.sign(x) *
        (width * Math.min(0.9, Math.abs(x)) + (r + offset) * Math.sin(arc)),
      y,
      z + end * ((r + offset) * Math.cos(arc) - r),
    ];
  }
  function rearPoint(x: number, v: number, offset = 0) {
    return corner(x, rearY(v), half(6 + 313 * v), rearZ(v), 1, offset);
  }
  function frontPoint(x: number, v: number, offset = 0) {
    const side = Math.abs(x);
    const bumper = T.MathUtils.smoothstep(v, 0.477, 0.576);
    const slot = Math.abs(Math.sin((x * Math.PI) / 0.202));
    const grille =
      (1 - T.MathUtils.smoothstep(slot, 0.73, 0.98)) *
      T.MathUtils.smoothstep(v, 0.107, 0.17) *
      (1 - T.MathUtils.smoothstep(v, 0.45, 0.493)) *
      (1 - T.MathUtils.smoothstep(side, 0.465, 0.495));
    const inset = 0.024 * grille + 0.028 * T.MathUtils.smoothstep(v, 0.905, 1);
    return corner(
      x,
      1.11 - 0.793 * v,
      0.847 + 0.022 * bumper,
      -2.024 - 0.082 * bumper + 0.022 * Math.min(side, 0.9) ** 6 + inset,
      -1,
      offset,
    );
  }
  // A moulded rubbing strip runs from the bumper around to the wheel
  // opening. Continue along the tangent once the corner turns through 90°.
  function bumperTrim(s: number, end: number) {
    const front = end < 0;
    const point = front ? frontPoint : rearPoint;
    const centre = front ? 0.383 : 0.39;
    const length = front ? 0.139 : 0.265;
    function strip(
      height: number,
      lift: number,
      mat: T.MeshStandardMaterial,
      color: number,
    ) {
      panel(
        24,
        4,
        (u, v) => {
          const t = s === end ? u : 1 - u;
          const y = centre + (0.5 - v) * height;
          const h = front ? (1.11 - y) / 0.793 : (1.817 - y) / 1.477;
          const lip = Math.min(1, t * 24, (1 - t) * 24, v * 4, (1 - v) * 4);
          const x = Math.min(1, 0.8 + t * 0.3);
          const p = point(s * x, h, lift - 0.009 * (1 - lip));
          p[2] -= end * length * Math.max(0, 3 * t - 2);
          return p;
        },
        mat,
        color,
      );
    }
    strip(0.079, 0.018, rubber, 0x353639);
    strip(0.012, 0.021, steel, 0x92928c);
  }

  // Raise the lens glass from its gasket while retaining the reflectors
  // and fluting from the end view. Both lamp stacks follow the body roll.
  function lamps(s: number) {
    panel(
      24,
      12,
      (u, v) => {
        const x = 0.5 - v * 0.065 + u * (0.496 + v * 0.065);
        const h = 0.122 - u * 0.036 + v * (0.323 + u * 0.037);
        const depth =
          0.022 * Math.min(1, 16 * u, 16 * (1 - u), 10 * v, 10 * (1 - v));
        return [...frontPoint(s * x, h, depth), (1 - s * x) * 0.5, h];
      },
      nose,
    );
    panel(
      16,
      20,
      (u, v) => {
        const x = 0.825 + 0.17 * u;
        const h = 0.543 + 0.256 * v;
        const depth =
          0.027 * Math.min(1, 9 * u, 9 * (1 - u), 18 * v, 18 * (1 - v));
        return [
          ...rearPoint(s * x, h, depth),
          (1 + s * x) * 0.5,
          0.006 + 0.981 * h,
        ];
      },
      tail,
    );
    // Recessed round fog lights, with a black seal and bright inner rim.
    const [cx, cy, cz] = frontPoint(0.749 * s, 0.748);
    for (const [r, section, mat, color] of [
      [0.074, 0.009, rubber, black],
      [0.064, 0.003, steel, silver],
    ] as const) {
      add(
        new T.TorusGeometry(r, section, 8, 32).translate(cx, cy, cz - 0.008),
        mat,
        color,
      );
    }
    for (const y of [0.696, 1.001]) {
      block(steel, 0x958f82, 0.074, 0.074, 0.019, s * 0.73, y, 2.035, 0.008);
      bar(
        [s * 0.694, y - 0.046, 2.045],
        [s * 0.694, y + 0.046, 2.045],
        0.012,
        steel,
        silver,
      );
    }
  }
  function sideSheet(
    points: number[][],
    s: number,
    mat: T.MeshStandardMaterial,
    holes: number[][][] = [],
  ) {
    const outline = (path: number[][]) =>
      path.map(([u, v]) => new T.Vector2(u, v));
    const shape = new T.Shape(outline(points));
    for (const hole of holes) shape.holes.push(new T.Path(outline(hole)));
    const geo = new T.ShapeGeometry(shape);
    const { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i),
        v = position.getY(i);
      const end = u < 48 && v > 154;
      const width = end ? frontPoint(1, (1.11 - Y(v)) / 0.793)[0] : half(v);
      position.setXYZ(i, s * width, Y(v), Z(u));
      // Keep the corner radii inside the paint, clear of the grey
      // background outside the source profile.
      const px = end
        ? Math.max(u, 70 - Math.max(0, v - 210) * 0.36)
        : Math.min(u, 972);
      uv.setXY(i, px / 1000, 1 - Math.min(v, 301) / 384);
    }
    if (s < 0) {
      const idx = geo.index!.array;
      for (let i = 0; i < idx.length; i += 3)
        [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    }
    geo.computeVertexNormals();
    add(geo, mat);
  }

  // Recessed stamped rims and rounded tyre shoulders. The radial profile
  // carries the wheel texture continuously over the dish and centre hub.
  function wheel(s: number, u: number) {
    const centre = Z(u);
    const rings = [
      [0, 0.146],
      [0.07, 0.146],
      [0.085, 0.122],
      [0.15, 0.101],
      [0.19, 0.095],
      [0.209, 0.12],
      [0.222, 0.116],
      [0.235, 0.104],
      [0.278, 0.124],
      [0.322, 0.113],
      [0.344, 0.092],
      [0.354, 0.068],
    ];
    panel(
      48,
      rings.length - 1,
      (a, v) => {
        const [r, offset] = rings[Math.round(v * (rings.length - 1))];
        const x = r * Math.cos(a * Math.PI * 2),
          y = r * Math.sin(a * Math.PI * 2);
        return [
          s * (0.733 + offset),
          0.356 + y,
          centre - s * x,
          0.5 + x / 0.727,
          0.5 - y / 0.727,
        ];
      },
      wheelFace,
    );
    add(
      new T.CylinderGeometry(0.353, 0.353, 0.176, 48)
        .rotateZ(Math.PI / 2)
        .translate(0.725 * s, 0.356, centre),
      rubber,
      tyre,
    );
    for (let i = 0; i < 42; i++) {
      const a = (i * Math.PI) / 21;
      add(
        new T.BoxGeometry(0.173, 0.01, 0.044)
          .rotateY((i % 2 ? 1 : -1) * 0.11)
          .translate(0, 0.351, 0)
          .rotateX(a)
          .translate(0.724 * s, 0.356, centre),
        rubber,
        0x312f2c,
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5;
      add(
        new T.CylinderGeometry(0.014, 0.014, 0.026, 6)
          .rotateZ(Math.PI / 2)
          .translate(
            0.86 * s,
            0.356 + 0.088 * Math.cos(a),
            centre + 0.088 * Math.sin(a),
          ),
        steel,
        0xaa9882,
      );
    }
  }
  block(rubber, 0x151618, 1.26, 0.45, 3.85, 0, 0.502, -0.01, 0.04);
  block(rubber, 0x242325, 1.59, 0.43, 2.74, 0, 0.932, 0.617);
  block(rubber, black, 1.58, 0.354, 1.205, 0, 0.916, -1.374, 0.034);
  block(rubber, black, 1.651, 0.105, 0.248, 0, 0.378, -1.913, 0.028);
  block(rubber, black, 1.641, 0.1, 0.26, 0, 0.389, 1.913, 0.026);
  // Sample the ends of both mouldings at the same stations as the sides.
  const noseEdge = Array.from({ length: 53 }, (_, i) => {
    const [, y, z] = frontPoint(1, 1 - i / 52);
    return [502 + z / 0.00418, 390 - y / 0.00472];
  });
  const tailEdge = Array.from({ length: 41 }, (_, i) => {
    const v = i / 40;
    return [502 + rearPoint(1, v)[2] / 0.00418, 390 - rearY(v) / 0.00472];
  }).filter(([, v]) => v >= 27);
  for (const s of [-1, 1]) {
    lamps(s);
    bumperTrim(s, -1);
    bumperTrim(s, 1);
    sideSheet(
      [
        ...noseEdge,
        [76, 155],
        [103, 150],
        [245, 142],
        [276, 141],
        [349, 27],
        [949, 27],
        ...tailEdge,
        ...arches[1].slice().reverse(),
        ...arches[0].slice().reverse(),
      ],
      s,
      flank,
      panes,
    );
    for (const pane of panes) {
      sideSheet(pane, s, windows);
      for (const [i, [u, v]] of pane.entries()) {
        const [a, b] = pane[(i + 1) % pane.length];
        bar([s * half(v), Y(v), Z(u)], [s * half(b), Y(b), Z(a)], 0.011);
      }
    }
    for (const arch of arches) {
      const mid = (arch[0][0] + arch.at(-1)![0]) * 0.5;
      // A return into the well hides the cut edge from low camera angles.
      panel(
        arch.length - 1,
        1,
        (a, t) => {
          const [u, v] =
            arch[Math.round((s > 0 ? a : 1 - a) * (arch.length - 1))];
          return [s * (0.61 + 0.279 * t), Y(v), Z(u)];
        },
        rubber,
        0x272526,
      );
      panel(
        arch.length - 1,
        2,
        (a, t) => {
          const [u, v] = arch[Math.round(a * (arch.length - 1))];
          const dr = [0, 4, 15][Math.round(2 * t)];
          const x = u + (u - mid) * dr * 0.01,
            y = v - (308 - v) * dr * 0.012;
          return [
            s * [0.889, 0.904, 0.846][Math.round(2 * t)],
            Y(y),
            Z(x),
            x / 1000,
            y / 384,
          ];
        },
        flank,
      );
      block(
        rubber,
        black,
        0.207,
        0.218,
        0.02,
        0.732 * s,
        0.274,
        Z(arch.at(-1)![0]),
      );
    }
    for (const u of [146, 799]) {
      if (!wheels) {
        wheel(s, u);
        continue;
      }
      // Build the wheel in its own bucket, then recentre it on the hub.
      bucket = new Map();
      wheel(s, u);
      const hub = new T.Group();
      hub.name = "Wheel" + (u < 502 ? "F" : "R") + (s < 0 ? "L" : "R");
      hub.position.set(0.725 * s, 0.356, Z(u));
      for (const [mat, list] of bucket) {
        const mesh = new T.Mesh(
          mergeGeometries(list).translate(-0.725 * s, -0.356, -Z(u)),
          mat,
        );
        mesh.castShadow = mesh.receiveShadow = true;
        hub.add(mesh);
      }
      g.add(hub);
      bucket = parts;
    }
    for (const u of [295, 489, 657])
      block(steel, 0x4e5051, 0.211, 0.085, 0.07, 0.746 * s, 0.314, Z(u));
    block(
      steel,
      0x969896,
      0.217,
      0.066,
      1.782,
      0.858 * s,
      0.313,
      -0.104,
      0.022,
    );
    for (let i = 0; i < 4; i++)
      block(
        rubber,
        0x505257,
        0.013,
        0.008,
        1.64,
        (0.875 + 0.022 * i) * s,
        0.349,
        -0.104,
      );

    // Exterior hinges, handles, window channels, mirror stalk and housing.
    for (const u of [311, 535])
      for (const v of [170, 245]) {
        block(
          enamel,
          0xd7d2c5,
          0.015,
          0.054,
          0.082,
          0.854 * s,
          Y(v),
          Z(u),
          0.007,
        );
        bar(
          [s * 0.87, Y(v) - 0.04, Z(u) - 0.023],
          [s * 0.87, Y(v) + 0.04, Z(u) - 0.023],
          0.012,
          steel,
          silver,
        );
      }
    for (const u of [478, 675]) {
      block(
        rubber,
        0x28272a,
        0.037,
        0.054,
        0.161,
        s * 0.862,
        Y(162),
        Z(u),
        0.016,
      );
      block(steel, 0x777676, 0.018, 0.009, 0.139, s * 0.883, Y(159), Z(u));
    }
    bar([0.836 * s, 1.167, Z(329)], [0.946 * s, 1.24, Z(316)], 0.023);
    block(
      rubber,
      0x292b2e,
      0.177,
      0.225,
      0.093,
      0.979 * s,
      1.323,
      Z(316),
      0.044,
      -0.09,
    );
    block(
      glass,
      0x8497a0,
      0.144,
      0.189,
      0.012,
      0.979 * s,
      1.327,
      Z(316) + 0.048,
      0.006,
      -0.09,
    );

    // Reflective Mumbai patrol bands, split at the two door shut lines.
    const yaw = (s * Math.PI) / 2;
    for (const [u, v] of [
      [69, 303],
      [307, 517],
      [521, 714],
      [718, 963],
    ]) {
      for (const [row, h, c] of [
        [182, 0.044, 0xe99925],
        [194, 0.062, 0x183978],
        [208, 0.061, 0xc5262c],
      ]) {
        block(
          enamel,
          c,
          0.005,
          h,
          Z(v) - Z(u),
          s * 0.851,
          Y(row),
          Z((u + v) / 2),
        );
      }
    }
    label(s > 0 ? 1 : 0, 0.645, 0.102, s * 0.856, 1.067, Z(399), yaw);
    label(s > 0 ? 0 : 1, 0.61, 0.102, s * 0.856, 1.067, Z(598), yaw);
    label(5, 0.612, 0.07, s * 0.856, Y(194), Z(842), yaw);
    label(6, 0.705, 0.118, s * 0.855, 0.714, Z(411), yaw);
  }
  panel(120, 52, (u, v) => frontPoint(1 - 2 * u, v), nose);
  block(rubber, black, 0.573, 0.135, 0.02, 0, 0.558, -2.114, 0.01);
  label(4, 0.546, 0.116, 0, 0.558, -2.126, Math.PI);

  // Sloped bonnet, scuttle, roof drip rails and glazing.
  const slope = -Math.atan2(0.065, 1.072);
  add(
    new RoundedBoxGeometry(1.697, 0.092, 1.101, 4, 0.044)
      .rotateX(slope)
      .translate(0, 1.12, -1.478),
    enamel,
    white,
  );
  for (const s of [-1, 1]) {
    block(
      enamel,
      white,
      0.055,
      0.016,
      1.02,
      s * 0.585,
      1.166,
      -1.462,
      0.008,
      slope,
    );
    bar(
      [s * 0.819, 1.165, Z(278)],
      [s * 0.75, 1.738, Z(349)],
      0.038,
      enamel,
      white,
    );
  }
  label(3, 1.126, 0.24, 0, 1.165, -1.571, Math.PI, Math.PI / 2 + slope);
  const rake = Math.atan2(Z(349) - Z(278), Y(27) - Y(141));
  const screen = (u: number, v: number) => [
    (0.764 + 0.062 * v) * (1 - 2 * u),
    Y(27 + 114 * v),
    Z(349 - 71 * v) - 0.012,
  ];
  panel(2, 1, screen, windows);
  for (const v of [0, 1]) bar(screen(0, v), screen(1, v), 0.017);
  for (const u of [0, 1]) bar(screen(u, 0), screen(u, 1), 0.013);
  label(2, 0.974, 0.096, 0, Y(43), Z(339) - 0.024, Math.PI, rake);
  for (const s of [-1, 1]) {
    const x = s * 0.38;
    bar([x - 0.189, 1.188, -0.968], [x + 0.046, 1.252, -0.937], 0.009);
    bar([x - 0.291, 1.24, -0.942], [x + 0.284, 1.268, -0.931], 0.01);
  }
  block(enamel, white, 1.618, 0.141, 2.644, 0, 1.758, 0.647, 0.053);
  block(steel, 0x948e85, 1.607, 0.021, 2.629, 0, 1.709, 0.647, 0.01);
  for (let i = -3; i <= 3; i++)
    block(enamel, 0xe9e7de, 0.052, 0.016, 2.266, i * 0.19, 1.83, 0.702, 0.008);

  // Dark cabin with the wheel on the right, two high-backed front seats,
  // rear bench, rear-view mirror and dashboard visible through the glass.
  block(rubber, 0x25272a, 1.632, 0.174, 0.332, 0, 1.18, -0.764, 0.043);
  block(rubber, black, 0.479, 0.088, 0.224, 0.414, 1.292, -0.702, 0.041);
  add(
    new T.TorusGeometry(0.166, 0.019, 7, 28)
      .rotateX(-0.43)
      .translate(0.41, 1.316, -0.533),
    rubber,
    black,
  );
  block(rubber, black, 0.32, 0.035, 0.035, 0.41, 1.316, -0.533);
  block(rubber, black, 0.21, 0.074, 0.048, 0, 1.594, -0.562, 0.022);
  bar([0, 1.63, -0.56], [0, 1.715, -0.516], 0.009);
  for (const z of [0.175, 0.777])
    for (const s of [-1, 1]) {
      const x = s * 0.414;
      block(rubber, 0x403c37, 0.548, 0.547, 0.17, x, 1.158, z, 0.071, 0.121);
      for (const dx of [-0.084, 0.084])
        bar(
          [x + dx, 1.417, z + 0.036],
          [x + dx, 1.497, z + 0.036],
          0.01,
          steel,
          silver,
        );
      block(rubber, 0x3b3935, 0.337, 0.188, 0.15, x, 1.546, z + 0.05, 0.059);
    }
  // Tapered tailgate and stepped rear bumper. The rear cover has a
  // separate radial surface matching the relief on the tailgate map.
  panel(
    100,
    40,
    (u, v) => {
      const x = 2 * u - 1;
      // The reference has a dark background beyond its vertical pillars.
      // Pull the outermost UVs back onto the paint as the roof narrows.
      const inset = 0.007 + 0.043 * (1 - T.MathUtils.smoothstep(v, 0.04, 0.45));
      return [
        ...rearPoint(x, v),
        u - Math.sign(x) * inset * Math.abs(x) ** 10,
        0.006 + 0.981 * v,
      ];
    },
    tail,
  );
  const coverX = 0.231,
    coverY = 0.998;
  const profile = [
    [0, 0.195],
    [0.276, 0.195],
    [0.346, 0.185],
    [0.365, 0.153],
  ];
  panel(
    48,
    profile.length - 1,
    (a, v) => {
      const [r, d] = profile[Math.round(v * (profile.length - 1))];
      const x = r * Math.cos(a * Math.PI * 2),
        y = r * Math.sin(a * Math.PI * 2);
      return [
        coverX + x,
        coverY + y,
        rearZ(0.55) + d,
        0.638 + x / 1.6,
        0.565 - y / 1.55,
      ];
    },
    tail,
  );
  // The photograph only covers the front of the spare. Give its side
  // wall a rolled edge and a rubber bead at the join with the lid.
  const spareZ = rearZ(0.55);
  add(
    new T.CylinderGeometry(0.365, 0.359, 0.157, 64, 1, true)
      .rotateX(Math.PI / 2)
      .translate(coverX, coverY, spareZ + 0.076),
    enamel,
    0xcac6bc,
  );
  for (const depth of [0.018, 0.148])
    add(
      new T.TorusGeometry(0.362, 0.006, 6, 64).translate(
        coverX,
        coverY,
        spareZ + depth,
      ),
      rubber,
      0x514e48,
    );
  block(rubber, black, 0.18, 0.045, 0.044, -0.491, 0.982, 2.043, 0.016);
  for (const s of [-1, 1]) {
    for (const [row, height, col] of [
      [1.146, 0.038, 0xe99925],
      [1.101, 0.05, 0x183978],
      [1.05, 0.049, red],
    ]) {
      const w = s < 0 ? 0.63 : 0.137;
      block(enamel, col, w, height, 0.008, s * (0.76 - w / 2), row, 2.034);
    }
  }
  label(2, 0.851, 0.102, 0, 1.597, 1.993, 0);
  label(3, 0.495, 0.112, -0.523, 0.476, 2.083, 0);
  block(rubber, black, 0.557, 0.131, 0.023, 0.359, 0.438, 2.087, 0.01);
  label(4, 0.532, 0.111, 0.359, 0.438, 2.102, 0);
  block(steel, 0x838684, 0.728, 0.049, 0.196, 0, 0.333, 2.104, 0.018);
  for (let i = 0; i < 4; i++)
    block(rubber, black, 0.704, 0.008, 0.015, 0, 0.36, 2.12 + i * 0.02);

  // Roof PA horn, its bracket and the flexible aerial behind the bar.
  block(rubber, black, 0.203, 0.063, 0.268, 0.41, 1.855, 0.32, 0.014);
  bar([0.41, 1.853, 0.32], [0.41, 1.998, 0.32], 0.022, steel, silver);
  const horn = new T.LatheGeometry(
    [
      [0.001, -0.143],
      [0.063, -0.143],
      [0.067, -0.04],
      [0.119, 0.117],
      [0.122, 0.128],
      [0.109, 0.128],
      [0.055, -0.022],
      [0.001, -0.022],
    ].map(([r, y]) => new T.Vector2(r, y)),
    24,
  );
  add(
    horn
      .rotateX(-Math.PI / 2)
      .rotateY(-0.54)
      .translate(0.41, 1.992, 0.27),
    enamel,
    0xb6b8ae,
  );
  bar([0.405, 1.992, 0.287], [0.449, 1.992, 0.205], 0.042, rubber, 0x393e40);
  bar([-0.59, 1.818, 1.45], [-0.59, 1.907, 1.46], 0.019);
  bar([-0.59, 1.907, 1.46], [-0.59, 2.374, 1.548], 0.004);

  // Low-profile segmented light bar with a central grille.
  const lamp = (color: number, emissive: number) =>
    new T.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: 0.08,
      roughness: 0.28,
    });
  const flash = beacons
    ? [lamp(0x5c0b0b, 0xff2414), lamp(0x0b1a5c, 0x2456ff)]
    : null;
  if (flash) g.userData.beacons = flash;
  for (const s of [-1, 1]) {
    block(rubber, black, 0.12, 0.078, 0.217, s * 0.48, 1.858, -0.207);
    block(
      flash ? flash[s < 0 ? 0 : 1] : enamel,
      s < 0 ? red : blue,
      0.473,
      0.099,
      0.231,
      s * 0.36,
      1.964,
      -0.207,
      0.033,
    );
    for (let i = 0; i < 5; i++) {
      for (const z of [-0.323, -0.091])
        block(
          flash ? flash[s < 0 ? 0 : 1] : glass,
          s < 0 ? 0xff7670 : 0x559bff,
          0.065,
          0.043,
          0.008,
          s * (0.17 + 0.09 * i),
          1.967,
          z,
        );
    }
  }
  block(rubber, black, 1.229, 0.042, 0.259, 0, 1.902, -0.207, 0.017);
  block(rubber, black, 0.24, 0.093, 0.208, 0, 1.962, -0.207);
  for (const z of [-0.313, -0.101])
    for (let i = -1; i <= 1; i++)
      block(steel, silver, 0.204, 0.008, 0.009, 0, 1.964 + 0.022 * i, z);
  for (const [mat, list] of parts) {
    const mesh = new T.Mesh(mergeGeometries(list), mat);
    mesh.castShadow = mat !== signs && mat !== windows;
    if (flash?.includes(mat))
      mesh.name = mat === flash[0] ? "BeaconRed" : "BeaconBlue";
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
