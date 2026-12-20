// Animals around the district pins: zebu cattle and egrets at the Aarey
// dairy, bonnet macaques on its crash barrier, and street dogs in town. Every
// body is one smooth loft per limb. Heads and tails move in the vertex shader
// on the shared wind clock, so a herd is one draw and no work per frame.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { windTime } from "../../render/breeze.ts";
import { patchShader } from "../../render/patch-shader.ts";
import { approaches } from "./approaches.ts";
import { districts } from "./district-layout.ts";
import { sampleOf, withSamples } from "./samples.ts";
import { TILE } from "./geo.ts";
import { pier } from "./pier-layout.ts";
import { groundAt } from "./tile.ts";
import type { Tile } from "../../types/open-world.ts";

export type Species =
  | "cow"
  | "grazing"
  | "resting"
  | "monkey"
  | "dog"
  | "asleep"
  | "egret";
type Animal = {
  kind: Species;
  site: string;
  u: number;
  v: number;
  yaw: number;
  size: number;
  coat: number;
  lift?: number;
};

const white = 0xe9e2d4,
  tan = 0xb98558,
  brown = 0x7a4a2c,
  grey = 0xa9a39a;
/** Yaw is in the site's frame, with the animal facing local +X at zero. */
export const animals: Animal[] = [
  ...(
    [
      ["grazing", 13.1, -11.4, 0.7, 1, white],
      ["cow", 14.7, -15.4, 2.5, 1.04, tan],
      ["grazing", 19.3, 13.2, -2.3, 0.97, brown],
      ["resting", 15.1, 12.4, 2.9, 0.98, white],
      ["cow", 12.2, 16.1, -2.7, 0.64, tan], // a calf
      ["resting", -12.9, -22, 0.6, 1, grey],
      ["egret", 15.9, -9.6, 2.1, 1, 0xffffff],
      ["egret", 16.4, -13.5, 0.4, 0.93, 0xffffff],
      ["egret", 17.7, 11.6, 1.2, 1.05, 0xffffff],
      ["egret", 13.4, 10.7, 4.2, 0.97, 0xffffff],
    ] as [Species, number, number, number, number, number][]
  ).map(([kind, u, v, yaw, size, coat]) => ({
    kind,
    site: "aarey",
    u,
    v,
    yaw,
    size,
    coat,
  })),
  ...[
    [-2.2, 35.5, 0.29],
    [-3.16, 36.25, -0.64],
    [2.21, 29, 3.47],
    [3.15, 19, 2.49],
  ].map(([u, v, yaw], i) => ({
    kind: "monkey" as const,
    site: "kanheri",
    u,
    v,
    yaw,
    size: i === 1 ? 0.77 : 1.1,
    coat: i % 2 ? 0x88765f : 0x9b8467,
  })),
  // The rail slopes with the road: 0.95 m at the pin, 25 mm more per metre.
  ...[
    [-10.2, 4.2, 0.2],
    [-10.2, 3.4, -0.3],
    [-10.2, -5.6, 0.5],
    [10.2, -13.4, 2.9],
    [10.2, -14.3, 3.5],
  ].map(([u, v, yaw], i) => ({
    kind: "monkey" as const,
    site: "aarey",
    u,
    v,
    yaw,
    size: i % 3 === 1 ? 0.8 : 1.04,
    coat: i % 2 ? 0x9b8467 : 0x88765f,
    lift: 0.945,
  })),
  {
    kind: "dog",
    site: "borivali",
    u: -30.4,
    v: 22.1,
    yaw: 1.1,
    size: 1,
    coat: 0xc28d58,
  },
  {
    kind: "asleep",
    site: "borivali",
    u: -17.62,
    v: 28.18,
    yaw: 2.2,
    size: 1,
    coat: 0xd9c6a4,
  },
  {
    kind: "asleep",
    site: "malabar",
    u: 10.4,
    v: 17.2,
    yaw: 0.4,
    size: 0.96,
    coat: 0x8b6a48,
  },
  {
    kind: "dog",
    site: "powai",
    u: -9.5,
    v: -2.4,
    yaw: 2.8,
    size: 0.95,
    coat: 0xb98a5c,
  },
];

type Vec = [x: number, y: number, z: number];
type Ring = [x: number, y: number, z: number, width: number, height: number];

// A solid pigment or a shade of the animal's own coat. Keep eyes, horns,
// pale markings etc. independent of the instance colour.
type Pigment = number | [rgb: number, tint: number];
type Paint = Pigment | ((t: number, side: number, top: number) => Pigment);
const fur: Pigment = [0xffffff, 1];

/** One animal under construction. Part 1 turns with the head, 2 is the tail. */
function body() {
  const parts: T.BufferGeometry[] = [];
  function add(
    g: T.BufferGeometry,
    pigment: Pigment | ((vertex: number) => Pigment),
    part: number,
  ) {
    const n = g.attributes.position.count,
      rgb = new Float32Array(n * 3),
      uv = new Float32Array(n * 2),
      tone = new T.Color();
    for (let i = 0; i < n; i++) {
      const paint = typeof pigment === "function" ? pigment(i) : pigment;
      const [colour, tint] = typeof paint === "number" ? [paint, 0] : paint;
      tone.setHex(colour).toArray(rgb, i * 3);
      uv[i * 2] = part;
      uv[i * 2 + 1] = tint;
    }
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    g.setAttribute("uv", new T.BufferAttribute(uv, 2));
    parts.push(g);
  }
  /** Follow a curved spine, or keep vertical sections for a back and belly
   * that change height independently. "level" keeps a curled body upright. */
  function loft(
    rings: Ring[],
    paint: Paint,
    part = 0,
    sides = 12,
    frame: "follow" | "vertical" | "level" = "follow",
  ) {
    const spine = new T.CatmullRomCurve3(
      rings.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    const girth = new T.CatmullRomCurve3(
      // Uniform spacing: consecutive rings often have identical radii.
      rings.map(([, , , w, h]) => new T.Vector3(w, h, 0)),
      false,
      "catmullrom",
    );
    const steps = (rings.length - 1) * 3;
    const position: number[] = [],
      index: number[] = [];
    const across = new T.Vector3(0, 0, 1),
      up = new T.Vector3(),
      tangent = new T.Vector3(),
      p = new T.Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      spine.getPoint(t, p);
      const { x: w, y: h } = girth.getPoint(t);
      if (frame === "vertical") tangent.set(1, 0, 0);
      else spine.getTangent(t, tangent);
      // Carry the last section's axes along the limb to avoid sudden twists.
      if (frame === "level") across.crossVectors(tangent, up.set(0, 1, 0));
      else if (i === 0 && Math.abs(tangent.z) > 0.9) across.set(1, 0, 0);
      up.crossVectors(across, tangent).normalize();
      across.crossVectors(tangent, up).normalize();
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        position.push(
          p.x + across.x * Math.cos(a) * w + up.x * Math.sin(a) * h,
          p.y + across.y * Math.cos(a) * w + up.y * Math.sin(a) * h,
          p.z + across.z * Math.cos(a) * w + up.z * Math.sin(a) * h,
        );
        if (i === steps) continue;
        const a0 = i * sides + k,
          a1 = i * sides + ((k + 1) % sides);
        index.push(a0, a0 + sides, a1, a1, a0 + sides, a1 + sides);
      }
    }
    for (const ring of [0, steps]) {
      const centre = position.length / 3;
      const [x, y, z] = rings[ring ? rings.length - 1 : 0];
      position.push(x, y, z);
      for (let k = 0; k < sides; k++) {
        const a = ring * sides + k,
          b = ring * sides + ((k + 1) % sides);
        index.push(...(ring ? [centre, b, a] : [centre, a, b]));
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const caps = (steps + 1) * sides;
    add(
      g,
      (i) => {
        if (typeof paint !== "function") return paint;
        if (i >= caps) return paint(i - caps, 0, 0);
        const angle = ((i % sides) * Math.PI * 2) / sides;
        return paint(
          Math.floor(i / sides) / steps,
          Math.cos(angle),
          Math.sin(angle),
        );
      },
      part,
    );
    return g;
  }
  function ball(
    [x, y, z]: Vec,
    [a, b, c]: Vec,
    colour: Pigment,
    part = 0,
    tilt = 0,
    roll = 0,
  ) {
    const g = new T.SphereGeometry(1, 10, 7)
      .scale(a, b, c)
      .rotateZ(tilt)
      .rotateX(roll)
      .translate(x, y, z);
    add(g, colour, part);
  }
  return { loft, ball, geometry: () => mergeGeometries(parts) };
}

const hoof = 0x413734,
  eye = 0x201713;

// Zebu. The shoulder hump rises out of the topline. The lower contour
// stays broad through the rib cage and tucks up in front of the hind legs.
function cattle(pose: "standing" | "grazing" | "resting") {
  const { loft, ball, geometry } = body();
  const lying = pose === "resting",
    down = pose === "grazing",
    drop = lying ? -0.59 : 0;
  const rings = (list: Ring[]) =>
    list.map(([x, y, z, w, h]): Ring => [x, y + drop, z, w, h]);
  const shade: Pigment = [0xc6b8ad, 1],
    cream: Pigment = [0xfff2dd, 0.48];
  const torso = loft(
    rings([
      [-0.96, 1.12, 0, 0.06, 0.09],
      [-0.91, 1.09, 0, 0.2, 0.215],
      [-0.78, 1.055, 0, 0.295, 0.315],
      [-0.61, 1.055, 0, 0.305, 0.345],
      [-0.43, 1.035, 0, 0.3, 0.325],
      [-0.21, 0.985, 0, lying ? 0.4 : 0.36, 0.355],
      [0.08, 0.965, 0, lying ? 0.425 : 0.375, 0.378],
      [0.3, 1, 0, lying ? 0.37 : 0.33, 0.37],
      [0.48, 1.045, 0, 0.31, 0.4],
      [0.59, 1.04, 0, 0.29, 0.4],
      [0.73, 1.015, 0, 0.23, 0.33],
      [0.83, 1.02, 0, 0.14, 0.215],
      [0.9, 1.055, 0, 0.058, 0.1],
    ]),
    (t, _side, top) => {
      const mantle =
        T.MathUtils.smoothstep(t, 0.43, 0.72) *
        T.MathUtils.smoothstep(top, -0.34, 0.72);
      const light = 255 - Math.round(42 * mantle);
      return [
        (light << 16) | ((light - 4) << 8) | (light - 9),
        1 - 0.5 * T.MathUtils.smoothstep(-top, 0.55, 0.96),
      ];
    },
    0,
    24,
    "vertical",
  );
  // Lift just the dorsal ridge so the hump blends into the shoulders.
  const skin = torso.attributes.position;
  for (let i = 0; i < skin.count; i++) {
    const x = (skin.getX(i) - 0.535) / 0.196,
      z = skin.getZ(i) / 0.153;
    const lift =
      0.147 *
      Math.exp(-x * x - z * z) *
      T.MathUtils.smoothstep(skin.getY(i) - drop, 1.12, 1.36);
    skin.setY(i, skin.getY(i) + lift);
  }
  torso.computeVertexNormals();
  const neck: Ring[] = down
    ? [
        [0.54, 1.11, 0, 0.226, 0.284],
        [0.78, 1.014, 0, 0.22, 0.285],
        [1, 0.84, 0, 0.178, 0.24],
        [1.15, 0.625, 0, 0.133, 0.175],
        [1.206, 0.47, 0, 0.095, 0.117],
      ]
    : [
        [0.55, 1.05, 0, 0.237, 0.305],
        [0.745, 1.102, 0, 0.228, 0.29],
        [0.914, 1.18, 0, 0.18, 0.243],
        [1.073, 1.303, 0, 0.144, 0.19],
        [1.165, 1.4, 0, 0.117, 0.13],
      ];
  loft(
    rings(neck),
    (_t, _side, top) => (top < -0.6 ? cream : [0xe0d1c2, 1]),
    1,
    16,
  );
  // The loose fold of skin under the throat moves with the neck.
  loft(
    rings(
      down
        ? [
            [0.58, 0.798, 0, 0.104, 0.118],
            [0.79, 0.76, 0, 0.077, 0.174],
            [0.929, 0.695, 0, 0.05, 0.145],
            [1.11, 0.51, 0, 0.035, 0.072],
          ]
        : [
            [0.55, 0.803, 0, 0.115, 0.13],
            [0.73, 0.869, 0, 0.079, 0.228],
            [0.855, 0.919, 0, 0.051, 0.23],
            [0.97, 1.035, 0, 0.045, 0.19],
            [1.129, 1.203, 0, 0.061, 0.139],
            [1.195, 1.275, 0, 0.055, 0.073],
          ],
    ),
    (_t, _side, top) => (top < -0.55 ? cream : shade),
    1,
    12,
    "vertical",
  );

  // Build the skull, ears and horns in a common frame for all three poses.
  const tilt = down ? -1.31 : -0.79,
    [hx, hy] = down ? [1.19, 0.52] : [1.125, 1.462];
  const at = (along: number, over: number, z = 0): Vec => [
    hx + along * Math.cos(tilt) - over * Math.sin(tilt),
    hy + drop + along * Math.sin(tilt) + over * Math.cos(tilt),
    z,
  ];
  loft(
    [
      [...at(-0.064, 0), 0.061, 0.073],
      [...at(0.005, 0.004), 0.133, 0.134],
      [...at(0.104, 0.002), 0.16, 0.153],
      [...at(0.17, -0.006), 0.152, 0.15],
      [...at(0.243, -0.016), 0.124, 0.121],
      [...at(0.343, -0.012), 0.095, 0.093],
      [...at(0.409, -0.013), 0.099, 0.083],
      [...at(0.45, -0.015), 0.081, 0.062],
    ],
    (t, side, top) => {
      if (t > 0.77 || top < -0.65) return cream;
      if (top > 0.7 && Math.abs(side) < 0.33 && t > 0.13)
        return [0xfff8e8, 0.38];
      if (t > 0.26 && t < 0.59 && Math.abs(side) > 0.7) return shade;
      return fur;
    },
    1,
    20,
  );
  // Chin, lip and broad nasal pad.
  ball(at(0.396, -0.068), [0.083, 0.05, 0.085], cream, 1, tilt);
  ball(at(0.421, -0.05), [0.071, 0.016, 0.099], 0x493332, 1, tilt + 0.09);
  ball(at(0.453, 0.006), [0.068, 0.063, 0.103], 0x4a3936, 1, tilt);
  for (const s of [-1, 1]) {
    ball(
      at(0.491, 0.033, s * 0.061),
      [0.023, 0.012, 0.02],
      0x180f10,
      1,
      tilt - 0.47,
    );
    ball(
      at(0.166, 0.053, s * 0.133),
      [0.049, 0.034, 0.023],
      [0x927a6c, 0.9],
      1,
      tilt,
    );
    ball(
      at(0.165, 0.057, s * 0.149),
      [0.033, 0.021, 0.015],
      eye,
      1,
      tilt + 0.36,
    );
    ball(at(0.16, 0.067, s * 0.164), [0.005, 0.005, 0.004], 0xfff5dc, 1);
    ball(
      at(0.137, 0.082, s * 0.12),
      [0.062, 0.028, 0.024],
      [0xe6d8c9, 1],
      1,
      tilt + 0.29,
    );
    // Cupped pendant ears, with a warm inner surface facing forwards.
    loft(
      [
        [...at(0.065, -0.036, s * 0.103), 0.028, 0.036],
        [...at(0.071, -0.055, s * 0.184), 0.034, 0.063],
        [...at(0.11, -0.094, s * 0.274), 0.034, 0.076],
        [...at(0.168, -0.136, s * 0.344), 0.022, 0.049],
        [...at(0.219, -0.154, s * 0.367), 0.005, 0.009],
      ],
      (t, side) =>
        side * s < -0.45 && t > 0.19 && t < 0.9 ? [0xb57b6a, 0.4] : fur,
      1,
      12,
      "level",
    );
    loft(
      [
        [...at(0.018, 0.069, s * 0.087), 0.057, 0.059],
        [...at(-0.019, 0.116, s * 0.134), 0.043, 0.048],
        [...at(-0.072, 0.165, s * 0.199), 0.031, 0.036],
        [...at(-0.161, 0.205, s * 0.229), 0.023, 0.024],
        [...at(-0.243, 0.238, s * 0.201), 0.013, 0.014],
        [...at(-0.292, 0.268, s * 0.166), 0.002, 0.002],
      ],
      (t) =>
        t < 0.15
          ? 0x766254
          : t < 0.33
            ? 0xaa9376
            : t < 0.5
              ? 0x92806c
              : t < 0.65
                ? 0x69594c
                : 0x302825,
      1,
      10,
    );
  }
  for (const s of [-1, 1]) {
    if (lying) {
      // Knees out, cannons folded back and hooves tucked under the brisket.
      loft(
        [
          [0.487, 0.557, s * 0.165, 0.1, 0.128],
          [0.47, 0.359, s * 0.232, 0.118, 0.136],
          [0.539, 0.199, s * 0.276, 0.097, 0.108],
          [0.74, 0.123, s * 0.284, 0.071, 0.074],
          [0.835, 0.095, s * 0.27, 0.069, 0.074],
          [0.869, 0.076, s * 0.255, 0.044, 0.043],
        ],
        fur,
      );
      loft(
        [
          [0.838, 0.078, s * 0.26, 0.057, 0.059],
          [0.735, 0.062, s * 0.24, 0.055, 0.055],
          [0.504, 0.057, s * 0.205, 0.046, 0.048],
          [0.404, 0.056, s * 0.196, 0.052, 0.048],
        ],
        shade,
      );
      ball([0.365, 0.054, s * 0.19], [0.086, 0.047, 0.059], hoof);
      loft(
        [
          [-0.757, 0.574, s * 0.155, 0.089, 0.119],
          [-0.692, 0.386, s * 0.207, 0.153, 0.21],
          [-0.552, 0.233, s * 0.282, 0.155, 0.188],
          [-0.349, 0.143, s * 0.338, 0.104, 0.122],
          [-0.245, 0.11, s * 0.365, 0.062, 0.076],
        ],
        fur,
      );
      loft(
        [
          [-0.289, 0.109, s * 0.352, 0.073, 0.083],
          [-0.419, 0.094, s * 0.384, 0.067, 0.073],
          [-0.625, 0.067, s * 0.357, 0.054, 0.053],
          [-0.767, 0.066, s * 0.289, 0.051, 0.052],
        ],
        shade,
      );
      continue;
    }
    for (const hind of [false, true]) {
      const x = hind ? -0.694 - s * 0.055 : 0.548 + s * (down ? 0.098 : 0.05),
        z = s * 0.175;
      const leg: Ring[] = hind
        ? [
            [-0.68, 1.23, s * 0.105, 0.076, 0.094],
            [-0.692, 1.04, s * 0.157, 0.151, 0.212],
            [-0.647, 0.807, s * 0.179, 0.14, 0.183],
            [-0.607, 0.689, z, 0.102, 0.123],
            [x - 0.016, 0.5, z, 0.072, 0.085],
            [x - 0.066, 0.435, z, 0.055, 0.065],
          ]
        : [
            [0.536, 1.24, s * 0.107, 0.078, 0.102],
            [0.546, 1.024, s * 0.16, 0.145, 0.152],
            [0.492, 0.758, s * 0.187, 0.12, 0.119],
            [0.513, 0.666, z, 0.095, 0.095],
            [(x + 0.518) / 2, 0.502, z, 0.061, 0.067],
            [x - 0.012, 0.421, z, 0.057, 0.062],
          ];
      loft(
        [
          ...leg,
          [x - (hind ? 0.054 : 0.009), 0.331, z, 0.044, 0.049],
          [x - 0.031, 0.198, z, 0.038, 0.042],
          [x - 0.035, 0.143, z, 0.052, 0.056],
          [x, 0.073, z, 0.05, 0.052],
        ],
        (t) => (t > 0.93 ? [0xe6d7c4, 0.69] : t > 0.62 ? cream : [0xf3ebe1, 1]),
      );
      // Two weight-bearing toes with a level sole.
      for (const toe of [-1, 1])
        loft(
          [
            [x, 0.092, z + toe * 0.022, 0.024, 0.045],
            [x + 0.013, 0.064, z + toe * 0.028, 0.03, 0.064],
            [x + 0.027, 0.015, z + toe * 0.033, 0.031, 0.078],
            [x + 0.027, 0.002, z + toe * 0.033, 0.031, 0.078],
          ],
          (t) => (t < 0.28 ? 0x756251 : hoof),
          0,
          8,
        );
    }
  }
  const tail: Ring[] = lying
    ? [
        [-0.903, 0.688, 0, 0.037, 0.036],
        [-0.986, 0.472, 0.038, 0.023, 0.022],
        [-0.99, 0.198, 0.15, 0.019, 0.018],
        [-0.88, 0.06, 0.31, 0.017, 0.016],
        [-0.775, 0.044, 0.368, 0.032, 0.033],
        [-0.579, 0.034, 0.42, 0.008, 0.01],
      ]
    : [
        [-0.87, 1.298, 0, 0.046, 0.043],
        [-0.982, 1.124, 0, 0.029, 0.027],
        [-1.015, 0.785, 0.027, 0.018, 0.017],
        [-1.012, 0.568, 0.045, 0.016, 0.016],
        [-1.023, 0.444, 0.067, 0.038, 0.042],
        [-1.047, 0.247, 0.059, 0.009, 0.01],
      ];
  loft(tail, (t) => (t > 0.61 ? hoof : fur), 2, 9);
  return { geometry: geometry(), pivot: [0.67, 1.08 + drop] };
}

// Sitting on its haunches, hands on its knees, with the tail hanging behind.
function macaque() {
  const { loft, ball, geometry } = body();
  const skin = 0xd69b81;
  loft(
    [
      [-0.06, 0.02, 0, 0.1, 0.09],
      [-0.07, 0.12, 0, 0.125, 0.12],
      [-0.03, 0.25, 0, 0.1, 0.1],
      [0.01, 0.35, 0, 0.088, 0.075],
      [0.03, 0.41, 0, 0.05, 0.05],
    ],
    (_t, _side, top) => (top < -0.5 ? [0xefe3cd, 0.44] : fur),
  );
  for (const s of [-1, 1]) {
    loft(
      [
        [-0.03, 0.07, s * 0.09, 0.052, 0.062],
        [0.12, 0.17, s * 0.125, 0.04, 0.042],
        [0.1, 0.05, s * 0.11, 0.026, 0.026],
        [0.13, 0.01, s * 0.11, 0.024, 0.016],
        [0.19, 0.008, s * 0.115, 0.02, 0.012],
      ],
      fur,
      0,
      8,
    );
    loft(
      [
        [0.01, 0.369, s * 0.048, 0.02, 0.02],
        [0.01, 0.332, s * 0.083, 0.036, 0.036],
        [0.045, 0.24, s * 0.13, 0.027, 0.027],
        [0.12, 0.185, s * 0.125, 0.019, 0.019],
      ],
      fur,
      0,
      8,
    );
    ball([0.145, 0.185, s * 0.12], [0.03, 0.016, 0.021], skin);
    ball([0.02, 0.495, s * 0.083], [0.018, 0.025, 0.014], skin, 1);
    ball([0.032, 0.494, s * 0.089], [0.012, 0.017, 0.009], 0x844e42, 1);
    ball([0.101, 0.506, s * 0.025], [0.019, 0.016, 0.02], 0x985848, 1);
    ball([0.116, 0.505, s * 0.025], [0.008, 0.009, 0.01], eye, 1);
    ball([0.123, 0.509, s * 0.026], [0.002, 0.002, 0.002], 0xffeed5, 1);
    ball(
      [0.104, 0.521, s * 0.024],
      [0.013, 0.009, 0.028],
      0xe1b099,
      1,
      0,
      -s * 0.06,
    );
    ball([0.139, 0.475, s * 0.007], [0.004, 0.003, 0.004], 0x542c29, 1);
    // Fingers curl over each knee.
    for (const finger of [-1, 0, 1])
      ball(
        [0.167, 0.174, s * 0.12 + finger * 0.011],
        [0.009, 0.014, 0.006],
        skin,
        0,
        0.4,
      );
  }
  ball([0.03, 0.49, 0], [0.078, 0.082, 0.077], fur, 1);
  ball([0.078, 0.485, 0], [0.04, 0.056, 0.05], skin, 1);
  ball([0.11, 0.465, 0], [0.034, 0.029, 0.031], skin, 1);
  ball([0.14, 0.454, 0], [0.003, 0.002, 0.018], 0x693531, 1);
  loft(
    [
      [-0.054, 0.534, 0, 0.014, 0.009],
      [-0.012, 0.551, 0, 0.065, 0.034],
      [0.052, 0.553, 0, 0.066, 0.029],
      [0.096, 0.536, 0, 0.036, 0.007],
    ],
    [0xc9b69c, 1],
    1,
    12,
    "vertical",
  );
  loft(
    [
      [-0.13, 0.07, 0, 0.021, 0.021],
      [-0.2, -0.05, 0.01, 0.019, 0.019],
      [-0.17, -0.28, 0.03, 0.016, 0.016],
      [-0.21, -0.47, 0.02, 0.011, 0.011],
    ],
    fur,
    2,
    7,
  );
  return { geometry: geometry(), pivot: [0.02, 0.4] };
}

// The lean, prick-eared dog of every Indian street.
function pariah(asleep: boolean) {
  const { loft, ball, geometry } = body();
  const bib: Pigment = [0xffefd3, 0.16],
    sable: Pigment = [0xc5ac94, 0.97];
  const part = asleep ? 0 : 1;
  const head = (x: number, y: number, z = 0): Vec =>
    asleep ? [x - 0.535, y - 0.607, z - 0.176] : [x, y, z];
  loft(
    [
      [...head(0.327, 0.689), 0.03, 0.042],
      [...head(0.371, 0.703), 0.065, 0.072],
      [...head(0.428, 0.7), 0.073, 0.077],
      [...head(0.47, 0.688), 0.062, 0.06],
      [...head(0.503, 0.674), 0.045, 0.04],
      [...head(0.568, 0.666), 0.034, 0.031],
      [...head(0.59, 0.671), 0.026, 0.024],
    ],
    (t, side, top) =>
      t > 0.69
        ? 0x594034
        : top < -0.61 || (top > 0.72 && Math.abs(side) < 0.2)
          ? bib
          : fur,
    part,
    16,
    "vertical",
  );
  ball(head(0.536, 0.642), [0.049, 0.013, 0.03], 0x322421, part, -0.05);
  ball(head(0.593, 0.678), [0.019, 0.016, 0.026], eye, part, 0.12);
  for (const s of [-1, 1]) {
    loft(
      [
        [...head(0.383, 0.739, s * 0.041), 0.041, 0.025],
        [...head(0.374, 0.777, s * 0.058), 0.035, 0.019],
        [...head(0.358, 0.814, s * 0.067), 0.022, 0.012],
        [...head(0.342, 0.851, s * 0.073), 0.003, 0.003],
      ],
      (t, _side, top) =>
        t > 0.78 ? sable : top < -0.67 && t > 0.13 ? [0xa56854, 0.38] : fur,
      part,
      12,
    );
    ball(
      head(0.465, 0.715, s * 0.052),
      [0.019, asleep ? 0.003 : 0.013, 0.009],
      eye,
      part,
      0.38,
    );
    if (!asleep)
      ball(head(0.475, 0.72, s * 0.059), [0.003, 0.003, 0.003], 0xfff6de, part);
    ball(head(0.451, 0.736, s * 0.045), [0.018, 0.007, 0.01], bib, part, 0.3);
  }
  if (asleep) {
    // Curled on its side with the nose tucked against the hind leg.
    const curl = (a: number, r: number, y: number): Vec => [
      Math.cos(a) * r,
      y,
      Math.sin(a) * r * 0.86,
    ];
    loft(
      [
        [...curl(-0.55, 0.215, 0.105), 0.074, 0.082],
        [...curl(0.3, 0.23, 0.125), 0.115, 0.12],
        [...curl(1.5, 0.22, 0.115), 0.12, 0.111],
        [...curl(2.7, 0.22, 0.125), 0.12, 0.12],
        [...curl(3.6, 0.22, 0.11), 0.079, 0.089],
        [...curl(4.05, 0.226, 0.091), 0.061, 0.067],
      ],
      (_t, side) => (side > 0.55 ? bib : fur),
      0,
      16,
      "level",
    );
    ball([0.099, 0.084, -0.034], [0.127, 0.082, 0.073], fur, 0, 0.18, -0.19);
    loft(
      [
        [0.128, 0.086, -0.063, 0.045, 0.04],
        [0.064, 0.036, -0.083, 0.031, 0.03],
        [-0.039, 0.026, -0.11, 0.025, 0.019],
      ],
      bib,
      0,
      9,
    );
    loft(
      [
        [...curl(-0.28, 0.255, 0.104), 0.036, 0.034],
        [...curl(-0.65, 0.319, 0.057), 0.033, 0.032],
        [...curl(-1.09, 0.321, 0.034), 0.029, 0.029],
        [...curl(-1.52, 0.31, 0.033), 0.024, 0.023],
        [...curl(-1.94, 0.293, 0.032), 0.006, 0.007],
      ],
      (t) => (t > 0.69 ? bib : sable),
      0,
      9,
    );
    return { geometry: geometry(), pivot: [0, 0] };
  }
  loft(
    [
      [-0.352, 0.461, 0, 0.037, 0.043],
      [-0.286, 0.45, 0, 0.103, 0.114],
      [-0.138, 0.457, 0, 0.083, 0.093],
      [-0.028, 0.438, 0, 0.094, 0.105],
      [0.148, 0.427, 0, 0.123, 0.144],
      [0.233, 0.454, 0, 0.108, 0.141],
      [0.308, 0.476, 0, 0.064, 0.093],
      [0.335, 0.49, 0, 0.031, 0.051],
    ],
    (_t, _side, top) => (top < -0.66 ? bib : top > 0.67 ? [0xe5d1b8, 1] : fur),
    0,
    16,
    "vertical",
  );
  loft(
    [
      [0.195, 0.467, 0, 0.08, 0.096],
      [0.264, 0.547, 0, 0.089, 0.1],
      [0.332, 0.615, 0, 0.065, 0.08],
      [0.382, 0.686, 0, 0.055, 0.056],
    ],
    (_t, _side, top) => (top < -0.54 ? bib : fur),
    1,
  );
  for (const s of [-1, 1]) {
    for (const hind of [true, false]) {
      const x = hind ? -0.269 - s * 0.041 : 0.203 + s * 0.03,
        z = s * 0.068;
      const upper: Ring[] = hind
        ? [
            [-0.271, 0.521, s * 0.035, 0.028, 0.033],
            [-0.261, 0.411, z, 0.063, 0.089],
            [-0.196, 0.29, z, 0.042, 0.054],
            [x - 0.032, 0.161, z, 0.024, 0.026],
          ]
        : [
            [0.197, 0.535, s * 0.039, 0.036, 0.038],
            [0.175, 0.391, z, 0.056, 0.063],
            [0.16, 0.29, z, 0.033, 0.039],
            [x - 0.012, 0.155, z, 0.019, 0.021],
          ];
      loft(
        [
          ...upper,
          [x - 0.012, 0.077, z, 0.017, 0.019],
          [x, 0.029, z, 0.022, 0.026],
        ],
        (t) => (t > 0.72 ? bib : fur),
        0,
        10,
      );
      ball([x + 0.012, 0.022, z], [0.038, 0.021, 0.027], bib);
      for (const toe of [-1, 0, 1])
        ball([x + 0.037, 0.014, z + toe * 0.016], [0.021, 0.014, 0.011], bib);
    }
  }
  loft(
    [
      [-0.29, 0.49, 0, 0.032, 0.032],
      [-0.416, 0.562, 0, 0.03, 0.032],
      [-0.429, 0.667, 0, 0.027, 0.027],
      [-0.366, 0.718, 0.012, 0.023, 0.023],
      [-0.284, 0.69, 0.031, 0.017, 0.018],
      [-0.267, 0.641, 0.048, 0.004, 0.005],
    ],
    (t) => (t > 0.71 ? bib : sable),
    2,
    9,
  );
  return { geometry: geometry(), pivot: [0.26, 0.53] };
}

function egret() {
  const { loft, ball, geometry } = body();
  const snow = 0xfffdf4,
    pearl = 0xe3e5e4,
    straw = 0xf1c58c;
  loft(
    [
      [-0.235, 0.316, 0, 0.023, 0.012],
      [-0.126, 0.343, 0, 0.067, 0.055],
      [0.012, 0.356, 0, 0.075, 0.074],
      [0.082, 0.375, 0, 0.062, 0.064],
      [0.119, 0.392, 0, 0.036, 0.038],
    ],
    (_t, _side, top) => (top < -0.5 ? pearl : snow),
  );
  loft(
    [
      [0.07, 0.371, 0, 0.042, 0.052],
      [0.142, 0.43, 0, 0.031, 0.036],
      [0.131, 0.483, 0, 0.022, 0.026],
      [0.095, 0.549, 0, 0.02, 0.021],
      [0.112, 0.596, 0, 0.021, 0.025],
      [0.152, 0.609, 0, 0.023, 0.026],
      [0.18, 0.606, 0, 0.015, 0.017],
    ],
    (t, _side, top) => (t > 0.59 && top > 0.35 ? straw : snow),
    1,
    12,
  );
  loft(
    [
      [0.163, 0.606, 0, 0.016, 0.016],
      [0.207, 0.602, 0, 0.01, 0.011],
      [0.275, 0.59, 0, 0.001, 0.001],
    ],
    (t, _side, top) => (t > 0.82 || top < -0.3 ? 0xb66422 : 0xf6b539),
    1,
    8,
  );
  for (const s of [-1, 1]) {
    ball([0.156, 0.613, s * 0.022], [0.009, 0.009, 0.005], 0xecad3a, 1);
    ball([0.157, 0.614, s * 0.026], [0.005, 0.005, 0.003], eye, 1);
    // Overlapping flight feathers below the rounded leading edge.
    loft(
      [
        [-0.235, 0.337, s * 0.028, 0.009, 0.005],
        [-0.104, 0.369, s * 0.054, 0.029, 0.039],
        [0.009, 0.378, s * 0.055, 0.031, 0.051],
        [0.069, 0.37, s * 0.042, 0.011, 0.017],
      ],
      (_t, _side, top) => (top < -0.46 ? pearl : snow),
      0,
      12,
      "vertical",
    );
    for (let i = 0; i < 3; i++) {
      const y = 0.342 - i * 0.012;
      loft(
        [
          [-0.232 + i * 0.031, y - 0.022, s * 0.032, 0.003, 0.003],
          [-0.133 + i * 0.025, y, s * 0.064, 0.011, 0.012],
          [-0.02, y + 0.019, s * 0.07, 0.011, 0.015],
        ],
        i === 0 ? snow : pearl,
        0,
        7,
      );
    }
    const z = s * 0.032,
      x = 0.008 + s * 0.034;
    loft(
      [
        [0.006, 0.33, z, 0.014, 0.015],
        [-0.019, 0.218, z, 0.008, 0.008],
        [-0.026, 0.17, z, 0.01, 0.011],
        [x, 0.013, z, 0.006, 0.006],
      ],
      0x4e483e,
      0,
      7,
    );
    for (const toe of [-1, 0, 1])
      loft(
        [
          [x - 0.008, 0.009, z, 0.006, 0.006],
          [x + 0.03, 0.006, z + toe * 0.014, 0.004, 0.004],
          [x + (toe ? 0.059 : 0.081), 0.003, z + toe * 0.029, 0.001, 0.002],
        ],
        0x514739,
        0,
        5,
      );
  }
  return { geometry: geometry(), pivot: [0.09, 0.4] };
}

const makers: Record<
  Species,
  () => { geometry: T.BufferGeometry; pivot: number[] }
> = {
  cow: () => cattle("standing"),
  grazing: () => cattle("grazing"),
  resting: () => cattle("resting"),
  monkey: macaque,
  dog: () => pariah(false),
  asleep: () => pariah(true),
  egret,
};

// uv.x picks the moving part. Heads hold a look and then turn, rather than
// swaying, and a feeding muzzle works from side to side.
const MOTION = `
  vec3 origin=instanceMatrix[3].xyz;
  float phase=fract(origin.x*.713+origin.z*.377)*41.;
  float clock=time*PACE+phase;
  if(uv.x>.5&&uv.x<1.5){
    float beat=floor(clock),blend=smoothstep(0.,.28,fract(clock));
    float turn=mix(sin(beat*12.9),sin(beat*12.9+12.9),blend)*SWING;
    turn+=.05*sin(clock*5.1);
    vec3 q=position-vec3(PIVOT,0.);
    float nod=NOD*sin(clock*1.7);
    mat2 pitch=mat2(cos(nod),sin(nod),-sin(nod),cos(nod));
    mat2 yaw=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
    q.xy=pitch*q.xy;
    q.xz=yaw*q.xz;
    vec3 n=objectNormal;
    n.xy=pitch*n.xy;
    n.xz=yaw*n.xz;
    // Ease the skin back onto the shoulders so the neck bends, not breaks.
    float free=smoothstep(0.,.16,distance(position.xy,vec2(PIVOT))*REACH);
    transformed=mix(position,q+vec3(PIVOT,0.),free);
    objectNormal=normalize(mix(objectNormal,n,free));
  }else if(uv.x>1.5){
    float swish=.5+.5*sin(clock*.83);
    transformed.z+=LASH*swish*sin(clock*WAG)*smoothstep(0.,.5,distance(position.xy,vec2(TAIL)));
  }else{
    // Breathing.
    transformed.z*=1.+.018*sin(clock*2.3);
  }`;
type Motion = [
  pace: number,
  swing: number,
  nod: number,
  lash: number,
  wag: number,
];
const motion: Record<Species, Motion> = {
  cow: [0.31, 0.5, 0.05, 0.3, 4.2],
  grazing: [0.42, 0.24, 0.032, 0.26, 4.7],
  resting: [0.24, 0.42, 0.04, 0.16, 4.2],
  monkey: [0.75, 0.95, 0.08, 0.13, 2.2],
  dog: [0.6, 0.66, 0.06, 0.22, 10.5],
  asleep: [0.6, 0, 0, 0, 1],
  egret: [0.8, 0.55, 0.12, 0, 1],
};
const tails: Partial<Record<Species, number[]>> = {
  resting: [-0.9, 0.6],
  monkey: [-0.13, 0.07],
  dog: [-0.32, 0.5],
};

export function createFauna() {
  const models = new Map<
    Species,
    { geometry: T.BufferGeometry; material: T.Material }
  >();
  function model(kind: Species) {
    let made = models.get(kind);
    if (made) return made;
    const { geometry, pivot } = makers[kind]();
    const material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
    });
    const glsl = (n: number) => n.toFixed(4);
    const pair = (p: number[]) => p.map(glsl).join(",");
    const [pace, swing, nod, lash, wag] = motion[kind];
    const code = Object.entries({
      PACE: glsl(pace),
      SWING: glsl(swing),
      NOD: glsl(nod),
      LASH: glsl(lash),
      WAG: glsl(wag),
      PIVOT: pair(pivot),
      TAIL: pair(tails[kind] ?? [-0.9, 1.22]),
      REACH: glsl(
        kind === "egret" || kind === "monkey" ? 3 : kind === "dog" ? 1 : 0.48,
      ),
    }).reduce((text, [word, value]) => text.replaceAll(word, value), MOTION);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.time = windTime;
      shader.vertexShader =
        "uniform float time;\n" +
        patchShader(
          shader.vertexShader,
          [
            "#include <color_vertex>",
            `#include <color_vertex>
            #ifdef USE_INSTANCING_COLOR
              vColor.rgb = color.rgb * mix(vec3(1.), instanceColor.rgb, uv.y);
            #endif`,
          ],
          // Pose the surface and its normals together before lighting.
          ["#include <begin_vertex>", ""],
          [
            "#include <beginnormal_vertex>",
            "#include <beginnormal_vertex>\n#include <begin_vertex>\n{" +
              code +
              "\n}",
          ],
        );
    };
    material.customProgramCacheKey = () => "fauna-" + kind;
    made = { geometry, material };
    models.set(kind, made);
    return made;
  }
  const matrix = new T.Matrix4(),
    tone = new T.Color();
  return withSamples(
    (tile: Tile) => {
      const groups = new Map<Species, T.Matrix4[]>(),
        coats = new Map<Species, number[]>();
      for (const a of animals) {
        const s =
          approaches.get(a.site) ??
          (a.site === pier.id ? pier : districts.find((s) => s.id === a.site)!);
        const cos = Math.cos(s.yaw),
          sin = Math.sin(s.yaw);
        const x = s.x + a.u * cos + a.v * sin,
          z = s.z - a.u * sin + a.v * cos;
        if (
          Math.floor(x / TILE) !== tile.tx ||
          Math.floor(z / TILE) !== tile.tz
        )
          continue;
        const base = "y" in s ? s.y : groundAt(tile, x, z);
        const y =
          a.lift == null
            ? Math.max(
                groundAt(tile, x, z),
                a.site === "powai" ? base : -Infinity,
              )
            : base + a.lift + 0.025 * a.v;
        if (!groups.has(a.kind)) {
          groups.set(a.kind, []);
          coats.set(a.kind, []);
        }
        groups.get(a.kind)!.push(
          matrix
            .makeRotationY(s.yaw + a.yaw)
            .scale(new T.Vector3(a.size, a.size, a.size))
            .setPosition(x - tile.ox, y, z - tile.oz)
            .clone(),
        );
        coats.get(a.kind)!.push(a.coat);
      }
      return [...groups].map(([kind, list]) => {
        const { geometry, material } = model(kind);
        const mesh = new T.InstancedMesh(geometry, material, list.length);
        list.forEach((m, i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, tone.setHex(coats.get(kind)![i]));
        });
        mesh.name = "animal-" + kind;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        mesh.boundingSphere!.radius += 0.5;
        return mesh;
      });
    },
    () =>
      (Object.keys(makers) as Species[]).map((kind) => {
        const { geometry, material } = model(kind);
        return sampleOf(geometry, material, { tinted: true, shadow: true });
      }),
  );
}
