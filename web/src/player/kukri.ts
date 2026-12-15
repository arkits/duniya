import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Batch = T.BufferGeometry[];
/** [height, back, belly, half thickness] in millimetres. */
type Row = number[];

// Local +Y runs out of the fist, -Z is the inside of the curve. The sculpt
// uses the satin and walnut tiles of the same atlas as the other held props.
export function kukriModel(atlas: T.Texture) {
  const root = new T.Group();
  root.name = "Kukri";
  const steel: Batch = [],
    brass: Batch = [],
    wood: Batch = [];
  function add(
    batch: Batch,
    geometry: T.BufferGeometry,
    tint: number,
    brightness = 1,
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position;
    const color = new T.Color(tint).multiplyScalar(brightness);
    const rgb = new T.Float32BufferAttribute(new Float32Array(3 * p.count), 3);
    const uv = new T.Float32BufferAttribute(new Float32Array(2 * p.count), 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (batch === wood) uv.setXY(i, 0.75 + (x + z) * 0.006, 0.25 + y * 0.003);
      else uv.setXY(i, 0.6 + y * 0.001, 0.84 + (z + x) * 0.002);
      rgb.setXYZ(i, color.r, color.g, color.b);
    }
    g.setAttribute("color", rgb);
    g.setAttribute("uv", uv);
    batch.push(g.scale(0.001, 0.001, 0.001));
  }

  // Sweep continuous ribbons along the silhouette. Separate ribbons keep
  // the bevels crisp while the normals follow the long curve smoothly.
  // [height, back, belly, half thickness]. The little double scallop near
  // the heel is cut into the outline, visible from either face.
  const profile: Row[] = [
    [58, 15, -16, 4],
    [72, 16, -17, 4],
    [74, 16, -17, 4],
    [75, 16, -13, 4],
    [77, 16, -12, 4],
    [79, 16, -15, 4],
    [81, 16, -12, 4],
    [83, 16, -13, 4],
    [84, 16, -17, 4],
    [90, 16, -17, 4],
    [113, 17, -16, 3.9],
    [142, 18, -17, 3.8],
    [164, 19, -20, 3.7],
    [179, 18, -24, 3.6],
    [193, 14, -31, 3.5],
    [212, 6, -42, 3.3],
    [234, -4, -54, 3],
    [250, -12, -61, 2.7],
    [267, -21, -66, 2.4],
    [282, -30, -69, 2],
    [296, -40, -70, 1.6],
    [309, -51, -70, 1.1],
    [320, -62, -69, 0.55],
    [325, -68, -68, 0],
  ];
  function strip(
    a: (row: Row) => number[],
    b: (row: Row) => number[],
    tint: number,
    light: number,
  ) {
    const points = [],
      indices = [];
    for (const [i, row] of profile.entries()) {
      points.push(...a(row), ...b(row));
      const j = 2 * i;
      if (i) indices.push(j - 2, j, j - 1, j - 1, j, j + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    add(steel, g, tint, light);
  }
  const gold = 0xffc064;
  for (const side of [1, -1]) {
    const rail =
      (fraction: number, depth: number) =>
      ([y, back, edge, width]: Row) => [
        side * depth * width,
        y,
        T.MathUtils.lerp(
          back,
          y >= 74 && y <= 84 && fraction < 0.9 ? -17 : edge,
          fraction,
        ),
      ];
    // The recessed band under the spine catches a thin gold pinstripe.
    const bands = [
      [0, 0.76, 0xd2e0eb, 5],
      [0.035, 1, 0x99a9b5, 3.4],
      [0.105, 1, 0x637688, 3.2],
      [0.14, 0.89, 0x394958, 2.2],
      [0.166, 0.89, gold, 4.8],
      [0.19, 0.89, 0xc3d4de, 4.4],
      [0.225, 1, 0xc4d1db, 3.6],
      [0.58, 0.94, 0x98acbe, 3.7],
      [0.93, 0.22, 0xf3fbff, 5.2],
      [1, 0.025],
    ];
    for (let i = 0; i < bands.length - 1; i++) {
      const [f, d, tint, light] = bands[i];
      const a = rail(f, d),
        b = rail(...(bands[i + 1] as [number, number]));
      strip(side === 1 ? b : a, side === 1 ? a : b, tint, light);
    }
    // A small stepped sunburst inlaid on each cheek.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      add(
        brass,
        new T.OctahedronGeometry(1)
          .scale(0.3, 2.3, 0.83)
          .translate(0, 3.5, 0)
          .rotateX(a)
          .translate(side * 3.85, 101, 2),
        gold,
        5,
      );
    }
    add(
      brass,
      new T.SphereGeometry(1.25, 12, 8)
        .scale(0.32, 1, 1)
        .translate(side * 3.92, 101, 2),
      gold,
      5,
    );
  }
  for (const edge of [false, true]) {
    const rim =
      (s: number) =>
      ([y, back, belly, w]: Row) => [
        s * w * (edge ? 0.025 : 0.76),
        y,
        edge ? belly : back,
      ];
    const sign = edge ? -1 : 1;
    strip(rim(sign), rim(-sign), 0xe0ebf2, 4);
  }

  // Turned oval grip, with a flared butt and alternating polished and
  // oxidised bands. Profiles run from the bottom of each piece to the top.
  function turn(batch: Batch, section: number[][], tint: number, gain: number) {
    const g = new T.LatheGeometry(
      section.map(([y, r]) => new T.Vector2(r, y)),
      36,
    );
    add(batch, g.scale(0.82, 1, 1.12), tint, gain);
  }
  turn(
    wood,
    [
      [-61, 19],
      [-56, 19],
      [-52, 17],
      [-45, 14],
      [-37, 13],
      [-17, 14.3],
      [0, 14.8],
      [22, 13.6],
      [37, 13],
      [48, 15],
    ],
    0xffd2ae,
    2.3,
  );
  turn(
    brass,
    [
      [-65, 0],
      [-65, 16],
      [-64, 19],
      [-62, 20],
      [-58, 20],
      [-57, 19],
    ],
    gold,
    4.6,
  );
  turn(
    brass,
    [
      [43, 14],
      [44, 15],
      [49, 15.5],
      [56, 18],
      [60, 18.5],
      [62, 17.5],
      [62, 0],
    ],
    gold,
    4.8,
  );
  for (const [y, r] of [
    [-55, 18.8],
    [-6, 15],
    [4, 15],
    [42, 14.7],
    [51, 16.7],
    [56, 18.4],
  ]) {
    turn(
      brass,
      [
        [y - 1.4, r - 0.8],
        [y - 0.8, r],
        [y + 0.8, r],
        [y + 1.4, r - 0.8],
      ],
      0x5c4031,
      2.6,
    );
  }
  turn(
    brass,
    [
      [-5, 14.7],
      [-3, 15.2],
      [-1, 17],
      [1, 15.2],
      [3, 14.7],
    ],
    gold,
    4.6,
  );
  for (const [parts, name, metalness, roughness] of [
    [steel, "Satin steel", 0.68, 0.29],
    [brass, "Antique brass", 0.63, 0.36],
    [wood, "Rosewood", 0.02, 0.5],
  ] as const) {
    const mesh = new T.Mesh(
      mergeGeometries(parts),
      new T.MeshStandardMaterial({
        map: atlas,
        bumpMap: atlas,
        bumpScale: parts === wood ? 0.0004 : 0.00013,
        vertexColors: true,
        metalness,
        roughness,
      }),
    );
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}
