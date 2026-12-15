import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const gold = 0xffc24b,
  leather = 0x59201b,
  ink = 0x211622;
const liveries = [
  // Enamel, hair, raised strands, saddlecloth, jewel.
  [0xfff6dc, 0x382032, 0x713844, 0xd51b39, 0x16dad1],
  [0xc25b32, 0xffce79, 0xffebad, 0x08669b, 0xfa324b],
  [0xf2e5ca, 0x864024, 0xc26a39, 0x008379, 0xff3955],
];

function carveHorse([coat, hair, strand, cloth, jewel]: number[]) {
  const parts: T.BufferGeometry[] = [];
  function paint(g: T.BufferGeometry, color: number) {
    g.deleteAttribute("uv");
    const c = new T.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(g);
  }

  // Work in centimetres. Each section gives forward (+Z), height, half-width
  // and side-profile radius. Follow the spine unless a pitch is specified.
  function carve(color: number, x: number, sections: number[][], sides = 10) {
    const positions: number[] = [],
      indices = [];
    sections.forEach(([z, y, w, h, pitch], i) => {
      const a = sections[Math.max(0, i - 1)],
        b = sections[Math.min(sections.length - 1, i + 1)];
      const angle =
        pitch == null
          ? Math.atan2(b[1] - a[1], b[0] - a[0])
          : (pitch * Math.PI) / 180;
      for (let j = 0; j < sides; j++) {
        const t = (j * 2 * Math.PI) / sides,
          r = h * Math.sin(t);
        positions.push(
          x + w * Math.cos(t),
          y + r * Math.cos(angle),
          z - r * Math.sin(angle),
        );
        if (i) {
          const u = (i - 1) * sides + j,
            v = (i - 1) * sides + ((j + 1) % sides);
          indices.push(u, v, u + sides, v, v + sides, u + sides);
        }
      }
    });
    const end = (sections.length - 1) * sides;
    for (let j = 1; j < sides - 1; j++)
      indices.push(0, j + 1, j, end, end + j, end + j + 1);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    paint(g, color);
  }

  function oval(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    pitch = 0,
  ) {
    const small = w + h + d < 11;
    const g = new T.SphereGeometry(1, small ? 8 : 12, small ? 5 : 7);
    g.scale(w, h, d).rotateX(pitch).translate(x, y, z);
    paint(g, color);
  }
  function cord(color: number, radius: number, points: number[][]) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    paint(new T.TubeGeometry(curve, points.length * 2, radius, 5), color);
  }

  // Croup, barrel and chest, with a hollow behind the withers.
  carve(
    coat,
    0,
    [
      [-52, 3, 5, 6, 0],
      [-49, 3, 12, 14, 0],
      [-42, 3, 17, 19, 0],
      [-33, 3, 19, 21, 0],
      [-23, 2, 18, 20, 0],
      [-10, 0, 17, 19, 0],
      [5, 0, 19, 21, 0],
      [19, 1, 20, 23, 0],
      [30, 2, 19, 23, 0],
      [40, 3, 16, 20, 0],
      [47, 4, 11, 15, 0],
      [51, 5, 5, 8, 0],
    ],
    16,
  );
  carve(
    coat,
    0,
    [
      [26, 4, 17, 23, 90],
      [28, 14, 17.5, 22, 90],
      [31, 23, 15, 19, 90],
      [35, 33, 13, 15, 90],
      [39, 43, 11.5, 13, 90],
      [44, 52, 11, 13, 90],
      [49, 59, 10, 12, 90],
      [52, 64, 8, 9, 90],
      [54, 67, 5, 6, 90],
    ],
    14,
  );

  // Curved poll, cheek, tapered bridge and soft dark muzzle.
  carve(
    coat,
    0,
    [
      [49, 61, 7, 8, -42],
      [54, 56, 11, 14, -42],
      [59, 52, 11, 15, -42],
      [65, 48, 9.5, 12, -42],
      [70, 44, 8, 9, -42],
      [75, 39, 7.6, 8.2, -42],
      [79, 35, 7.6, 8, -42],
      [81, 33, 6, 6, -42],
    ],
    14,
  );
  oval(0x765452, 0, 34, 80, 8, 7.8, 7.5, 0.75);
  for (const side of [-1, 1]) {
    carve(
      coat,
      side * 6,
      [
        [51, 64, 3.6, 4.5],
        [50, 70, 3.7, 4],
        [50, 75, 2.4, 2.6],
        [52, 80, 0.4, 0.6],
      ],
      8,
    );
    oval(0xbb6c59, side * 6, 71.5, 52.8, 2.2, 4.5, 1.3, -0.26);
    oval(ink, side * 10, 55, 62, 1.8, 2.8, 2.5, 0.65);
    oval(0xfff9de, side * 11.6, 56, 62.6, 0.55, 0.78, 0.7);
    oval(ink, side * 6.7, 35, 83, 1.6, 1.45, 2.5, 0.9);
    cord(ink, 0.55, [
      [side * 6, 33, 75],
      [side * 6.7, 31, 78],
      [side * 5, 28.5, 82],
      [0, 28, 84],
    ]);
  }
  // Forelock and overlapping swept locks along the crest.
  carve(hair, 0, [
    [49, 64, 6, 4],
    [56, 68, 7, 3.7],
    [63, 65, 5, 3],
    [68, 60, 1, 1],
  ]);
  carve(hair, 0, [
    [51, 65, 6, 4],
    [42, 64, 9, 6],
    [34, 59, 10, 8],
    [26, 49, 10, 9],
    [21, 38, 10, 9],
    [15, 28, 10, 7],
    [7, 23, 4, 2],
  ]);
  for (let i = 0; i < 4; i++) {
    const z = 45 - i * 6,
      y = 65 - i * 9;
    for (const s of [-1, 1]) {
      carve(
        i % 2 ? hair : strand,
        s * 7,
        [
          [z + 3, y - 4, 2, 3],
          [z - 3, y, 4.5, 5],
          [z - 10, y - 1, 4.5, 5.5],
          [z - 16, y - 5, 4, 5],
          [z - 21, y - 7, 2.6, 3.2],
          [z - 26, y - 6 + i * 0.9, 0.4, 0.6],
        ],
        8,
      );
    }
  }
  carve(hair, 0, [
    [-44, 12, 6, 6],
    [-54, 15, 8, 8],
    [-63, 13, 10, 10],
    [-70, 5, 10, 11],
    [-74, -7, 9, 10],
    [-79, -15, 8, 9],
    [-86, -19, 7, 7],
    [-94, -19, 4, 4],
    [-101, -14, 0.5, 0.7],
  ]);
  for (const s of [-1, 1]) {
    carve(
      strand,
      s * 6,
      [
        [-50, 14, 2, 3],
        [-60, 16, 4, 5],
        [-68, 10, 5, 6],
        [-71, -2, 5, 6],
        [-72, -14, 4, 5],
        [-76, -23, 3, 4],
        [-85, -30, 0.5, 0.5],
      ],
      8,
    );
  }

  // Opposite legs lead. The front knee folds back, the rear hock points back.
  function leg(x: number, sections: number[][], pitch: number) {
    carve(coat, x, sections, 12);
    const [z, y] = sections.at(-1)!;
    function band(color: number, rings: number[][]) {
      carve(
        color,
        x,
        rings.map(([t, w, h]) => [
          z + t * Math.sin(pitch),
          y - t * Math.cos(pitch),
          w,
          h,
        ]),
        8,
      );
    }
    band(gold, [
      [-4, 4.6, 4.9],
      [-1, 4.5, 4.8],
    ]);
    band(ink, [
      [-1, 4.1, 4.6],
      [3, 4.8, 5.7],
      [6, 4.8, 6],
      [7, 4.2, 5.5],
    ]);
  }
  leg(
    10,
    [
      [27, 15, 5, 7],
      [28, 10, 9, 10],
      [29, 3, 10.5, 13],
      [30, -5, 10, 13],
      [34, -12, 8, 10],
      [39, -16, 6, 7],
      [47, -19, 5, 5.5],
      [55, -20, 5, 5.5],
      [59, -24, 4.4, 5],
      [58, -29, 3.8, 4],
      [52, -35, 3, 3.4],
      [45, -40, 3.4, 3.6],
      [42, -43, 3.8, 4, -90],
      [42, -48, 3.5, 4, -90],
    ],
    0,
  );
  leg(
    -10,
    [
      [27, 15, 5, 7],
      [28, 10, 9, 10],
      [29, 3, 10.5, 13],
      [30, -5, 10, 13],
      [32, -13, 8, 10],
      [37, -23, 6, 7],
      [43, -31, 4.8, 5.5],
      [46, -35, 4.5, 5],
      [53, -42, 3, 3.6],
      [60, -49, 3.2, 3.5],
      [63, -52, 4, 4.2],
      [67, -54, 3.6, 4],
    ],
    1,
  );
  leg(
    10,
    [
      [-34, 17, 4, 7],
      [-35, 12, 8.5, 12],
      [-36, 4, 10, 15],
      [-36, -9, 10, 14],
      [-38, -20, 7, 9],
      [-47, -27, 5, 6],
      [-56, -32, 4.5, 5],
      [-59, -36, 4, 4.5],
      [-65, -47, 3, 3.4],
      [-70, -54, 4, 4.2],
      [-70, -58, 3.4, 4],
    ],
    -0.25,
  );
  leg(
    -10,
    [
      [-34, 17, 4, 7],
      [-34, 12, 8.5, 12],
      [-34, 3, 10, 15],
      [-30, -10, 10, 13],
      [-26, -21, 7.5, 8.5],
      [-30, -29, 5.5, 6],
      [-39, -38, 4.3, 5],
      [-41, -42, 4, 4.4],
      [-38, -51, 3, 3.6],
      [-34, -60, 4, 4.2],
      [-31, -64, 3.5, 4],
    ],
    0.55,
  );

  // Padded seat, skirt and gold-edged saddlecloth.
  carve(
    cloth,
    0,
    [
      [-28, 10, 15, 9, 0],
      [-23, 9, 19, 13, 0],
      [-14, 7, 21, 15, 0],
      [-5, 6, 21.5, 16, 0],
      [6, 8, 21.5, 15, 0],
      [14, 11, 20, 13, 0],
      [17, 13, 17, 10, 0],
    ],
    16,
  );
  carve(
    leather,
    0,
    [
      [-23, 23, 10, 4, 0],
      [-20, 24, 15, 6, 0],
      [-15, 22, 16, 5, 0],
      [-5, 21, 16, 4, 0],
      [6, 22, 15, 4, 0],
      [12, 25, 14, 5, 0],
      [15, 26, 9, 4, 0],
    ],
    14,
  );
  for (const s of [-1, 1]) {
    const sideCord = (color: number, r: number, points: number[][]) =>
      cord(
        color,
        r,
        points.map(([x, y, z]) => [x * s, y, z]),
      );
    sideCord(gold, 1.35, [
      [11, 23, -21],
      [19, 10, -24],
      [20, 2, -18],
      [20, -5, -6],
      [20.5, 0, 6],
      [20, 8, 14],
      [14, 21, 15],
    ]);
    sideCord(gold, 1, [
      [9, 24, -21],
      [16, 22, -15],
      [16.4, 21, -4],
      [15.4, 22, 7],
      [12, 26, 13],
    ]);
    oval(gold, s * 21.4, 7, -6, 1.6, 6, 6);
    oval(jewel, s * 22.6, 7, -6, 1.5, 3.8, 3.8);
    // Bridle, cheekpiece and loose rein.
    sideCord(leather, 1.5, [
      [0, 65, 45],
      [9, 63, 50],
      [11.6, 55, 55],
      [11, 46, 62],
      [8.7, 36, 71],
    ]);
    sideCord(leather, 1, [
      [9, 36, 71],
      [14, 26, 54],
      [18, 22, 36],
      [16, 26, 13],
    ]);
    oval(gold, s * 9, 36, 71, 1.7, 3, 3);
    oval(gold, s * 11.3, 56, 55, 1.6, 2.8, 2.8);
    sideCord(cloth, 2.6, [
      [13, 21, 9],
      [18, 17, 23],
      [18, 14, 34],
      [13, 12, 44],
      [0, 11, 50],
    ]);
    for (const [x, y, z] of [
      [20, 17, 23],
      [20, 14, 34],
      [14, 12, 45],
    ])
      oval(gold, s * x, y, z, 2.4, 2.4, 2.4);
  }
  carve(
    leather,
    0,
    [
      [71, 43, 8.9, 10, -42],
      [74, 40.3, 8.8, 9.6, -42],
    ],
    14,
  );
  oval(gold, 0, 11, 51, 6, 6, 2.6);
  oval(jewel, 0, 11, 53, 3.7, 3.7, 2);
  return mergeGeometries(parts).scale(0.01, 0.01, 0.01);
}

export function createCarouselHorses(rot: T.Group, radius: number) {
  const enamel = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.08,
  });
  const count = 12;
  const mounts = liveries.map((colors) => {
    const mesh = new T.InstancedMesh(
      carveHorse(colors),
      enamel,
      count / liveries.length,
    );
    mesh.castShadow = true;
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1.15, 0), radius + 1);
    rot.add(mesh);
    return mesh;
  });
  const poles = new T.InstancedMesh(
    new T.CylinderGeometry(0.025, 0.025, 1, 12),
    new T.MeshStandardMaterial({
      color: gold,
      metalness: 0.55,
      roughness: 0.3,
    }),
    count,
  );
  rot.add(poles);
  const dummy = new T.Object3D();
  const horses = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const r = radius * (i % 2 ? 0.62 : 0.85);
    const x = Math.cos(angle) * r,
      z = Math.sin(angle) * r;
    // Fixed poles span the deck and the sloping underside of the canopy.
    const top = 5.4 - (2 * r) / (radius + 0.4) + 0.04;
    dummy.position.set(x, (top + 0.16) / 2, z);
    dummy.scale.set(1, top - 0.16, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    return {
      x,
      z,
      angle,
      mesh: mounts[i % mounts.length],
      index: Math.floor(i / mounts.length),
    };
  });
  dummy.scale.setScalar(1);
  return (time: number) => {
    horses.forEach(({ x, z, angle, mesh, index }, i) => {
      const phase = time * 2.2 + i * 0.9;
      dummy.position.set(x, 1.15 + 0.22 * Math.sin(phase), z);
      dummy.rotation.set(-0.08 * Math.cos(phase), -angle, 0, "YXZ");
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    for (const mesh of mounts) mesh.instanceMatrix.needsUpdate = true;
  };
}
