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

/** One animal under construction. Part 1 turns with the head, 2 is the tail. */
function body() {
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, colour: number, part = 0) {
    const flat = g.index ? g.toNonIndexed() : g;
    const n = flat.attributes.position.count,
      rgb = new Float32Array(n * 3),
      uv = new Float32Array(n * 2),
      tone = new T.Color(colour);
    for (let i = 0; i < n; i++) {
      tone.toArray(rgb, i * 3);
      uv[i * 2] = part;
    }
    flat.setAttribute("color", new T.BufferAttribute(rgb, 3));
    flat.setAttribute("uv", new T.BufferAttribute(uv, 2));
    parts.push(flat);
  }
  /** Skin a spine of elliptical rings, rounded off at both ends. */
  function loft(rings: Ring[], colour: number, part = 0, sides = 12) {
    const spine = new T.CatmullRomCurve3(
      rings.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    const girth = new T.CatmullRomCurve3(
      rings.map(([, , , w, h]) => new T.Vector3(w, h, 0)),
    );
    const steps = (rings.length - 1) * 3;
    const position: number[] = [],
      index: number[] = [];
    const across = new T.Vector3(),
      up = new T.Vector3(),
      tangent = new T.Vector3(),
      p = new T.Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      spine.getPoint(t, p);
      const { x: w, y: h } = girth.getPoint(t);
      spine.getTangent(t, tangent);
      // Keep the width sideways unless the limb itself points that way.
      across.set(0, 0, 1);
      if (Math.abs(tangent.z) > 0.9) across.set(1, 0, 0);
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
        index.push(a0, a1, a0 + sides, a1, a1 + sides, a0 + sides);
      }
    }
    for (const [ring, flip] of [
      [0, false],
      [steps, true],
    ] as [number, boolean][]) {
      const centre = position.length / 3;
      const [x, y, z] = rings[ring ? rings.length - 1 : 0];
      position.push(x, y, z);
      for (let k = 0; k < sides; k++) {
        const a = ring * sides + k,
          b = ring * sides + ((k + 1) % sides);
        index.push(...(flip ? [centre, a, b] : [centre, b, a]));
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    add(g, colour, part);
  }
  function ball(
    [x, y, z]: Vec,
    [a, b, c]: Vec,
    colour: number,
    part = 0,
    tilt = 0,
    roll = 0,
  ) {
    const g = new T.SphereGeometry(1, 12, 8)
      .scale(a, b, c)
      .rotateZ(tilt)
      .rotateX(roll)
      .translate(x, y, z);
    g.deleteAttribute("uv");
    add(g, colour, part);
  }
  return { loft, ball, geometry: () => mergeGeometries(parts) };
}

const hoof = 0x2d2622,
  horn = 0x57483d,
  nose = 0x3a2d2b;

// 1.4 m at the withers, with the hump, dewlap and drooping ears of a zebu.
function cattle(pose: "standing" | "grazing" | "resting") {
  const { loft, ball, geometry } = body();
  const coat = 0xffffff,
    lying = pose === "resting",
    drop = lying ? -0.62 : 0;
  const rings = (list: Ring[]) =>
    list.map(([x, y, z, w, h]): Ring => [x, y + drop, z, w, h]);
  loft(
    rings([
      [-0.93, 1.14, 0, 0.08, 0.11],
      [-0.84, 1.12, 0, 0.22, 0.25],
      [-0.6, 1.07, 0, 0.29, 0.32],
      [-0.22, 0.99, 0, lying ? 0.39 : 0.34, 0.36],
      [0.2, 0.98, 0, lying ? 0.37 : 0.32, 0.36],
      [0.52, 1.04, 0, 0.26, 0.36],
      [0.74, 1.09, 0, 0.18, 0.28],
      [0.86, 1.12, 0, 0.1, 0.17],
    ]),
    coat,
    0,
    16,
  );
  ball([0.49, 1.39 + drop, 0], [0.2, 0.17, 0.11], 0xe4ddd2, 0, 0.12);
  // Pin bones break up the smooth line of the rump.
  for (const s of [-1, 1])
    ball([-0.68, 1.28 + drop, s * 0.15], [0.14, 0.07, 0.07], coat, 0, 0.2);
  const down = pose === "grazing";
  const neck: Ring[] = down
    ? [
        [0.62, 1.13, 0, 0.16, 0.28],
        [0.95, 0.95, 0, 0.115, 0.2],
        [1.13, 0.68, 0, 0.1, 0.14],
        [1.2, 0.5, 0, 0.09, 0.11],
      ]
    : [
        [0.62, 1.13, 0, 0.16, 0.28],
        [0.93, 1.27, 0, 0.115, 0.2],
        [1.13, 1.42, 0, 0.1, 0.13],
        [1.22, 1.46, 0, 0.085, 0.1],
      ];
  loft(rings(neck), coat, 1);
  const tilt = down ? -1.38 : -0.62,
    [hx, hy] = down ? [1.17, 0.56] : [1.16, 1.48];
  const at = (along: number, over: number, z = 0): Vec => [
    hx + along * Math.cos(tilt) - over * Math.sin(tilt),
    hy + drop + along * Math.sin(tilt) + over * Math.cos(tilt),
    z,
  ];
  loft(
    (
      [
        [0, 0, 0.075, 0.09],
        [0.11, 0.01, 0.112, 0.125],
        [0.25, -0.005, 0.092, 0.108],
        [0.4, -0.015, 0.066, 0.076],
        [0.49, -0.02, 0.07, 0.067],
      ] as [number, number, number, number][]
    ).map(([a, o, w, h]): Ring => [...at(a, o), w, h]),
    coat,
    1,
  );
  ball(at(0.515, -0.02), [0.045, 0.058, 0.066], nose, 1, tilt);
  for (const s of [-1, 1]) {
    ball(at(0.2, 0.045, s * 0.094), [0.024, 0.021, 0.014], 0x17110f, 1, tilt);
    ball(
      at(0.05, 0.0, s * 0.2),
      [0.05, 0.026, 0.125],
      0xd8c5b4,
      1,
      tilt,
      s * 0.42,
    );
    const base = at(0.03, 0.1, s * 0.062),
      tip = at(-0.1, 0.34, s * 0.13),
      mid = at(-0.07, 0.2, s * 0.155);
    loft(
      [
        [...base, 0.026, 0.026],
        [...mid, 0.02, 0.02],
        [...tip, 0.005, 0.005],
      ],
      horn,
      1,
      7,
    );
  }
  // Dewlap: a thin fold from the jaw to the brisket.
  if (!down)
    loft(
      rings([
        [1.12, 1.25, 0, 0.02, 0.05],
        [0.97, 1.05, 0, 0.026, 0.12],
        [0.8, 0.86, 0, 0.032, 0.1],
        [0.62, 0.76, 0, 0.05, 0.06],
      ]),
      0xe8dfd3,
      0,
      8,
    );
  for (const s of [-1, 1]) {
    if (lying) {
      loft(
        [
          [0.55, 0.3, s * 0.2, 0.1, 0.11],
          [0.86, 0.16, s * 0.24, 0.065, 0.065],
          [0.72, 0.07, s * 0.22, 0.05, 0.05],
          [0.5, 0.06, s * 0.2, 0.045, 0.045],
        ],
        coat,
      );
      loft(
        [
          [-0.6, 0.33, s * 0.27, 0.11, 0.19],
          [-0.3, 0.19, s * 0.37, 0.085, 0.11],
          [-0.12, 0.08, s * 0.39, 0.05, 0.055],
          [-0.45, 0.06, s * 0.42, 0.042, 0.042],
        ],
        coat,
      );
      continue;
    }
    for (const [x, step] of [
      [0.54, s * 0.055],
      [-0.66, -s * 0.07],
    ]) {
      const hind = x < 0;
      loft(
        [
          [x, 0.97, s * 0.15, 0.1, hind ? 0.2 : 0.13],
          [
            x + (hind ? 0.07 : 0.01),
            0.71,
            s * 0.17,
            0.078,
            hind ? 0.12 : 0.085,
          ],
          [x - (hind ? 0.08 : 0) + step * 0.5, 0.45, s * 0.16, 0.053, 0.062],
          [x - (hind ? 0.04 : 0) + step, 0.22, s * 0.155, 0.04, 0.043],
          [x + step, 0.07, s * 0.155, 0.052, 0.055],
        ],
        coat,
        0,
        9,
      );
      ball([x + step + 0.02, 0.04, s * 0.155], [0.075, 0.045, 0.06], hoof);
    }
  }
  loft(
    rings([
      [-0.9, 1.22, 0, 0.032, 0.032],
      [-0.99, 1.03, 0, 0.022, 0.022],
      [-1.0, 0.74, 0, 0.016, 0.016],
    ]),
    coat,
    2,
    7,
  );
  ball([-1.0, 0.65 + drop, 0], [0.036, 0.13, 0.036], hoof, 2);
  return { geometry: geometry(), pivot: [0.7, 1.1 + drop] };
}

// Sitting on its haunches, hands on its knees, with the tail hanging behind.
function macaque() {
  const { loft, ball, geometry } = body();
  const fur = 0xffffff,
    skin = 0xdba58a;
  loft(
    [
      [-0.06, 0.02, 0, 0.1, 0.09],
      [-0.07, 0.12, 0, 0.125, 0.12],
      [-0.03, 0.25, 0, 0.1, 0.1],
      [0.01, 0.35, 0, 0.088, 0.075],
      [0.03, 0.41, 0, 0.05, 0.05],
    ],
    fur,
  );
  ball([0.035, 0.18, 0], [0.05, 0.11, 0.075], 0xe8dcc8);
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
        [0.01, 0.34, s * 0.085, 0.036, 0.036],
        [0.045, 0.24, s * 0.13, 0.027, 0.027],
        [0.12, 0.185, s * 0.125, 0.019, 0.019],
      ],
      fur,
      0,
      8,
    );
    ball([0.145, 0.185, s * 0.12], [0.03, 0.016, 0.021], skin);
    ball([0.02, 0.495, s * 0.083], [0.018, 0.025, 0.014], skin, 1);
    ball([0.107, 0.508, s * 0.026], [0.008, 0.009, 0.009], 0x1b1310, 1);
  }
  ball([0.03, 0.49, 0], [0.078, 0.082, 0.077], fur, 1);
  ball([0.078, 0.485, 0], [0.04, 0.056, 0.05], skin, 1);
  ball([0.11, 0.465, 0], [0.034, 0.029, 0.031], skin, 1);
  ball([0.022, 0.562, 0], [0.056, 0.026, 0.048], 0x94836f, 1); // the bonnet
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
  const coat = 0xffffff,
    muzzle = 0x4d3a2f;
  if (asleep) {
    // Curled on its side with the nose tucked against the hind leg.
    const curl = (a: number, r: number, y: number): Vec => [
      Math.cos(a) * r,
      y,
      Math.sin(a) * r * 0.86,
    ];
    loft(
      [
        [...curl(-0.5, 0.22, 0.1), 0.06, 0.07],
        [...curl(0.3, 0.23, 0.125), 0.115, 0.12],
        [...curl(1.5, 0.22, 0.115), 0.12, 0.105],
        [...curl(2.7, 0.22, 0.125), 0.12, 0.12],
        [...curl(3.6, 0.22, 0.11), 0.07, 0.08],
      ],
      coat,
    );
    loft(
      [
        [...curl(3.5, 0.22, 0.12), 0.06, 0.065],
        [...curl(4.15, 0.24, 0.11), 0.062, 0.067],
        [...curl(4.7, 0.2, 0.09), 0.038, 0.04],
        [...curl(5.05, 0.17, 0.07), 0.026, 0.026],
      ],
      coat,
    );
    ball(curl(5.2, 0.16, 0.07), [0.022, 0.02, 0.022], 0x1d1614);
    for (const r of [0.17, 0.3])
      ball(curl(3.75, r, 0.18), [0.035, 0.05, 0.015], 0xb7916f, 0, 0.5);
    loft(
      [
        [...curl(0.1, 0.14, 0.05), 0.04, 0.045],
        [...curl(4.9, 0.1, 0.035), 0.025, 0.025],
        [-0.09, 0.025, -0.1, 0.022, 0.018],
      ],
      coat,
      0,
      8,
    );
    loft(
      [
        [...curl(-0.45, 0.24, 0.08), 0.026, 0.026],
        [...curl(-0.95, 0.31, 0.04), 0.024, 0.024],
        [...curl(-1.5, 0.31, 0.03), 0.013, 0.013],
      ],
      coat,
      0,
      7,
    );
    return { geometry: geometry(), pivot: [0, 0] };
  }
  loft(
    [
      [-0.34, 0.47, 0, 0.05, 0.06],
      [-0.27, 0.46, 0, 0.092, 0.11],
      [-0.06, 0.455, 0, 0.083, 0.09],
      [0.16, 0.44, 0, 0.098, 0.13],
      [0.28, 0.48, 0, 0.073, 0.11],
      [0.34, 0.51, 0, 0.04, 0.06],
    ],
    coat,
  );
  loft(
    [
      [0.24, 0.5, 0, 0.066, 0.09],
      [0.34, 0.61, 0, 0.053, 0.062],
      [0.4, 0.69, 0, 0.055, 0.055],
    ],
    coat,
    1,
  );
  loft(
    [
      [0.35, 0.71, 0, 0.045, 0.05],
      [0.42, 0.715, 0, 0.064, 0.064],
      [0.5, 0.69, 0, 0.044, 0.044],
      [0.59, 0.67, 0, 0.026, 0.027],
    ],
    coat,
    1,
  );
  ball([0.575, 0.665, 0], [0.04, 0.025, 0.027], muzzle, 1);
  ball([0.61, 0.677, 0], [0.013, 0.013, 0.016], 0x171110, 1);
  for (const s of [-1, 1]) {
    ball(
      [0.39, 0.79, s * 0.044],
      [0.03, 0.058, 0.014],
      0xc7a384,
      1,
      0.22,
      s * 0.25,
    );
    ball([0.48, 0.722, s * 0.039], [0.011, 0.01, 0.008], 0x171110, 1);
    for (const [x, step] of [
      [0.2, s * 0.03],
      [-0.26, -s * 0.045],
    ]) {
      const hind = x < 0;
      loft(
        [
          [x, 0.42, s * 0.055, 0.042, hind ? 0.08 : 0.05],
          [
            x + (hind ? 0.05 : -0.01),
            0.28,
            s * 0.06,
            0.029,
            hind ? 0.043 : 0.031,
          ],
          [x - (hind ? 0.05 : 0) + step, 0.15, s * 0.058, 0.019, 0.02],
          [x + step, 0.03, s * 0.058, 0.019, 0.02],
        ],
        coat,
        0,
        8,
      );
      ball(
        [x + step + 0.018, 0.018, s * 0.058],
        [0.037, 0.02, 0.023],
        0xd6c3a8,
      );
    }
  }
  loft(
    [
      [-0.32, 0.5, 0, 0.026, 0.026],
      [-0.43, 0.6, 0, 0.026, 0.026],
      [-0.39, 0.71, 0, 0.022, 0.022],
      [-0.3, 0.69, 0, 0.012, 0.012],
    ],
    coat,
    2,
    7,
  );
  return { geometry: geometry(), pivot: [0.26, 0.53] };
}

function egret() {
  const { loft, ball, geometry } = body();
  loft(
    [
      [-0.24, 0.3, 0, 0.012, 0.01],
      [-0.12, 0.345, 0, 0.05, 0.047],
      [0.02, 0.37, 0, 0.062, 0.062],
      [0.11, 0.39, 0, 0.03, 0.035],
    ],
    0xffffff,
  );
  loft(
    [
      [0.08, 0.39, 0, 0.026, 0.03],
      [0.15, 0.46, 0, 0.018, 0.02],
      [0.1, 0.55, 0, 0.015, 0.016],
      [0.14, 0.61, 0, 0.021, 0.022],
      [0.18, 0.612, 0, 0.012, 0.012],
    ],
    0xffffff,
    1,
    8,
  );
  loft(
    [
      [0.17, 0.612, 0, 0.011, 0.011],
      [0.26, 0.6, 0, 0.003, 0.003],
    ],
    0xe2a43a,
    1,
    6,
  );
  for (const s of [-1, 1]) {
    ball([0.153, 0.618, s * 0.019], [0.005, 0.005, 0.004], 0x171110, 1);
    loft(
      [
        [0, 0.33, s * 0.026, 0.009, 0.009],
        [-0.015, 0.17, s * 0.026, 0.007, 0.007],
        [0.005, 0.005, s * 0.026, 0.007, 0.007],
        [0.06, 0.005, s * 0.03, 0.005, 0.004],
      ],
      0x35302b,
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
    q.xy=mat2(cos(nod),sin(nod),-sin(nod),cos(nod))*q.xy;
    q.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q.xz;
    // Ease the skin back onto the shoulders so the neck bends, not breaks.
    float free=smoothstep(0.,.16,distance(position.xy,vec2(PIVOT))*REACH);
    transformed=mix(position,q+vec3(PIVOT,0.),free);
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
  grazing: [0.42, 0.24, 0.07, 0.26, 4.7],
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
      REACH: glsl(kind === "egret" || kind === "monkey" ? 3 : 1),
    }).reduce((text, [word, value]) => text.replaceAll(word, value), MOTION);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.time = windTime;
      shader.vertexShader =
        "uniform float time;\n" +
        patchShader(shader.vertexShader, [
          "#include <begin_vertex>",
          "#include <begin_vertex>\n{" + code + "\n}",
        ]);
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
