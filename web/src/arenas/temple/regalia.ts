import * as T from "three";
import {
  ball,
  batch,
  expressiveFace,
  hairSheen,
  mesh,
  patch,
  ring,
  sweep,
} from "./sculpt.ts";
import { rng } from "./layout.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { metalwork } from "./sculpt.ts";

type Metals = Pick<ReturnType<typeof metalwork>, "gold" | "gem" | "bronze"> & {
  ornament: T.MeshStandardMaterial;
};

const { sin, cos, PI, abs, exp, pow } = Math;
const gaussian = (x: number, w: number) => exp(-(x * x) / (w * w));

// Shape the face in cross sections. Project the portrait across the front
// only, so the eyes and mouth don't stretch around the temples.
function portrait(head: T.Group, maps: Record<string, T.Texture>) {
  const face = new T.MeshStandardMaterial({
    map: maps.face,
    roughness: 0.48,
    emissiveMap: maps.face,
    emissive: 0xa78d8d,
  });
  const g = patch(80, 72, (u, v) => {
    const a = (u - 0.5) * PI * 2,
      h = 1 - v;
    const jaw = Math.sqrt(Math.min(1, h * 3.5));
    const width = (0.069 + 0.019 * sin(PI * h)) * (0.32 + 0.68 * jaw);
    const x = width * sin(a),
      y = 1.584 + 0.231 * h;
    const nose =
      0.031 * gaussian(x, 0.014) * gaussian(y - 1.673, 0.021) +
      0.015 * gaussian(x, 0.012) * gaussian(y - 1.699, 0.037);
    const lip = 0.009 * gaussian(x, 0.022) * gaussian(y - 1.639, 0.012);
    const cheek =
      0.009 * gaussian(abs(x) - 0.043, 0.023) * gaussian(y - 1.69, 0.02);
    const brow = 0.009 * gaussian(y - 1.741 - 0.23 * abs(x), 0.012);
    const socket =
      0.009 * gaussian(abs(x) - 0.037, 0.022) * gaussian(y - 1.722, 0.013);
    const depth = cos(a);
    const z =
      0.011 +
      0.097 * depth * (0.65 + 0.35 * jaw) +
      Math.max(0, depth) * (nose + lip + cheek + brow - socket);
    return [x, y, z];
  });
  const { position, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      0.5 + position.getX(i) / 0.155,
      (position.getY(i) - 1.595) / 0.184,
    );
  return expressiveFace(
    head,
    face,
    g,
    (x, v) => {
      // Draw the inner brows together, raising the cheeks below the sockets.
      const brow = gaussian(x - 0.156, 0.165) * gaussian(v - 0.2, 0.094);
      const cheek = gaussian(x - 0.29, 0.138) * gaussian(v - 0.44, 0.13);
      const lips = gaussian(x, 0.24) * gaussian(v - 0.84, 0.098);
      return [
        -0.007 * brow + 0.004 * cheek - 0.006 * lips,
        0.005 * brow + 0.004 * cheek + 0.002 * lips,
      ];
    },
    {
      iris: new T.Vector2(0.236, 0.306),
      mark: new T.Vector2(0.126, 0.03),
      light: new T.Color(2.1, 0.047, 0.021),
    },
  );
}

function wind(
  mat: T.MeshStandardMaterial,
  uniforms: { veinPower: { value: number }; time: { value: number } },
  start: number,
  strength: number,
) {
  mat.customProgramCacheKey = () => "temple-wind-" + start;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      "uniform float time, veinPower;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
    float drape=max(0.0,${start.toFixed(3)}-position.y);
    float phase=position.x*15.0+position.y*7.0+time*3.1;
    transformed.xz += drape * ${strength} * (0.35+veinPower) * vec2(sin(phase), cos(phase*.87)-.6);`,
      ]);
  };
}

function headdress(
  head: T.Group,
  { gold, gem, bronze, ornament }: Metals,
  uniforms: { veinPower: { value: number }; time: { value: number } },
) {
  const hair = new T.MeshStandardMaterial({ color: 0x221520, roughness: 0.3 });
  const horn = new T.MeshStandardMaterial({ color: 0x30232a, roughness: 0.32 });
  const tresses = hair.clone();
  wind(tresses, uniforms, 1.76, 0.103);
  hairSheen(tresses, 0x765d63);
  ball(head, hair, 0, 1.727, -0.042, 0.11, 0.132, 0.098);
  // The gold band wraps all the way around the head. The pierced crown
  // follows the brow in a curved arc with the centre jewel standing proud.
  ring(head, bronze, 0, 1.808, 0, 0.099, 0.018);
  mesh(
    head,
    ornament,
    patch(
      56,
      32,
      (u, v) => {
        const a = (u - 0.5) * 2.94;
        return [
          0.15 * sin(a),
          2.022 - 0.253 * v,
          0.128 * cos(a) - 0.027 * (1 - v),
        ];
      },
      (u, v) => [26 + 574 * u, 10 + 514 * v],
    ),
  );
  ball(head, gem, 0, 1.852, 0.122, 0.01, 0.014, 0.008);
  const rand = rng(87);
  for (const s of [-1, 1]) {
    // A fitted diadem dips towards the forehead stone, following the brow
    // to the temples. The gold ribs keep its silhouette against the hair.
    sweep(
      head,
      gold,
      [
        [0, 1.77, 0.118],
        [s * 0.035, 1.797, 0.112],
        [s * 0.078, 1.791, 0.101],
        [s * 0.114, 1.754, 0.065],
      ],
      (t) => 0.0041 * (1 - 0.48 * t),
      24,
      6,
    );
    mesh(
      head,
      bronze,
      patch(18, 5, (u, v) => {
        const t = s > 0 ? 1 - u : u;
        const a = t * 1.17;
        return [
          s * 0.125 * sin(a),
          1.777 + 0.033 * sin(PI * t) - 0.02 * t + 0.034 * v,
          0.116 * cos(a) + 0.006 * sin(PI * v),
        ];
      }),
    );
    sweep(
      head,
      gold,
      [
        [0, 1.774, 0.119],
        [s * 0.014, 1.796, 0.123],
        [0, 1.831, 0.128],
      ],
      () => 0.0032,
      16,
      6,
    );
    sweep(
      head,
      bronze,
      [
        [0, 1.835, 0.123],
        [s * 0.035, 1.877, 0.118],
        [s * 0.016, 1.93, 0.094],
        [0, 1.977, 0.097],
      ],
      (t) => 0.008 * (1 - 0.79 * t),
      24,
      7,
    );
    // Sloped ear rim and pendant chain leave the horn tips unobstructed.
    sweep(
      head,
      hair,
      [
        [s * 0.076, 1.678, 0.02],
        [s * 0.112, 1.714, 0.023],
        [s * 0.17, 1.758, 0.008],
      ],
      (t) => 0.026 * (1 - t ** 1.24),
      16,
      8,
    );
    sweep(
      head,
      bronze,
      [
        [s * 0.098, 1.707, 0.047],
        [s * 0.135, 1.676, 0.03],
        [s * 0.148, 1.724, 0.021],
      ],
      () => 0.0019,
      20,
      5,
    );
    ball(head, gold, s * 0.135, 1.667, 0.03, 0.004, 0.009, 0.004);
    const paths = [
      [
        [0.055, 1.805, 0],
        [0.091, 1.891, -0.017],
        [0.14, 1.984, -0.032],
        [0.086, 2.092, -0.015],
        [0.12, 2.172, 0.019],
      ],
      [
        [0.084, 1.795, -0.012],
        [0.155, 1.863, -0.034],
        [0.23, 1.901, -0.025],
        [0.219, 2.0, 0.01],
        [0.25, 2.047, 0.035],
      ],
      [
        [0.083, 1.764, -0.021],
        [0.154, 1.786, -0.02],
        [0.215, 1.778, 0.002],
        [0.268, 1.839, 0.018],
      ],
    ];
    for (const [k, path] of paths.entries()) {
      const points = path.map(([x, y, z]) => [s * x, y, z]);
      const radius = (t: number) =>
        (0.041 - k * 0.008) *
        pow(1 - t, 0.74) *
        (0.93 + 0.07 * cos(t * PI * 32));
      sweep(head, horn, points, radius, 96, 12);
      sweep(
        head,
        bronze,
        points.slice(0, 2),
        (t) => radius(t * 0.27) * 1.04 * (0.94 + 0.12 * cos(t * PI * 8)),
        32,
      );
    }
    // Curling locks, flyaways and two narrow strands falling over the collar.
    for (let i = 0; i < 38; i++) {
      const w = (i + rand()) / 38,
        length = 0.68 + rand() * 0.31,
        angle = 5.2 * w + s * 0.5 + rand() * 1.65;
      const locks = Array.from({ length: 23 }, (_, k) => {
        const t = k / 22;
        // Lift the outer locks past the ears, then let the ends trail down.
        // Adjacent locks share a curl and fan apart as they leave the crown.
        const wave = sin(t * 11 + angle);
        const x =
          0.055 +
          0.027 * w +
          0.061 * (1 - w ** 3) * wave * t +
          0.414 * w * (t + 0.32 * sin(t * PI));
        return [
          s * x,
          1.78 -
            t * length * (1 - 0.79 * w ** 3) +
            0.048 * sin(11 * t + angle) * w * w,
          -0.025 - 0.152 * t - 0.063 * sin(angle * 3 + t * 10) * t,
        ];
      });
      sweep(
        head,
        tresses,
        locks,
        (t) => (0.009 + 0.022 * (1 - w)) * (1 - t ** 1.62),
        36,
        6,
      );
    }
    for (let i = 0; i < 4; i++)
      sweep(
        head,
        tresses,
        [
          [s * 0.068, 1.797, 0.043],
          [s * 0.1, 1.713, 0.04],
          [s * (0.088 + i * 0.006), 1.61, 0.065],
          [s * 0.128, 1.49, 0.12],
          [s * (0.113 + i * 0.007), 1.405, 0.173],
          [s * 0.158, 1.32, 0.164],
        ],
        (t) => (0.014 - i * 0.002) * (1 - t),
        36,
        7,
      );
    ball(head, gold, s * 0.096, 1.69, 0.078, 0.009);
    for (const r of [0.019, 0.012])
      ring(head, gold, s * 0.097, 1.663, 0.078, r, 0.0025, true).scale.y = 1.22;
    ball(head, gem, s * 0.097, 1.664, 0.079, 0.008, 0.012, 0.006);
    for (let i = -1; i <= 1; i++)
      ball(
        head,
        gold,
        s * 0.097 + i * 0.009,
        1.63 + 0.009 * abs(i),
        0.078,
        0.004,
        0.009,
        0.004,
      );
  }
}

function costume(
  chest: T.Group,
  hips: T.Group,
  { gold, bronze, gem, ornament }: Metals,
  uniforms: { veinPower: { value: number }; time: { value: number } },
) {
  const silk = new T.MeshStandardMaterial({
    color: 0x610b18,
    side: T.DoubleSide,
    roughness: 0.73,
  });
  const drape = ornament.clone();
  wind(drape, uniforms, 1.01, 0.096);
  wind(silk, uniforms, 1.01, 0.12);
  // Wrap the bodice around a fitted elliptical rib cage, with separate
  // domes under the embroidery. Continuous UVs across the sternum.
  mesh(
    chest,
    ornament,
    patch(
      72,
      48,
      (u, v) => {
        const a = (u - 0.5) * PI,
          y = 1.571 - 0.364 * v;
        const bust = gaussian(v - 0.61, 0.227);
        const x = (0.181 + 0.034 * bust - 0.023 * v) * sin(a);
        const z =
          0.018 +
          cos(a) *
            (0.121 +
              0.051 * bust +
              0.037 * bust * gaussian(abs(x) - 0.079, 0.052) -
              0.005 * v);
        return [x, y, z];
      },
      (u, v) => [941 + 172 * sin((u - 0.5) * PI), 16 + 351 * v],
    ),
  );
  ball(chest, silk, 0, 1.363, -0.009, 0.166, 0.154, 0.119);
  for (let i = 0; i < 2; i++) {
    const line = Array.from({ length: 19 }, (_, k) => {
      const a = (k - 9) * 0.163;
      return [
        0.164 * sin(a),
        1.187 + 0.042 * abs(sin(a)) - i * 0.017,
        0.146 * cos(a) + 0.008,
      ];
    });
    sweep(chest, bronze, line, () => (i ? 0.004 : 0.01), 36);
    for (const [x, y, z] of line) ball(chest, gold, x, y, z, 0.005);
  }
  ball(chest, gold, 0, 1.176, 0.153, 0.023, 0.037, 0.013);
  ball(chest, gem, 0, 1.178, 0.165, 0.012, 0.022, 0.007);
  for (const s of [-1, 1]) {
    // Separate convex shoulder plates sweep back over the upper arms.
    ball(chest, bronze, s * 0.189, 1.493, 0, 0.09, 0.054, 0.082);
    mesh(
      chest,
      ornament,
      patch(
        36,
        28,
        (u, v) => [
          s * (0.091 + u * 0.211),
          1.609 - 0.19 * v,
          0.03 +
            0.081 * sin(PI * (0.1 + u * 0.85)) +
            0.027 * sin(PI * v) -
            0.026 * u,
        ],
        (u, v) => [674 + 555 * u, 574 + 617 * v],
      ),
    );
    for (let i = 0; i <= 23; i++) {
      const t = i / 23;
      ball(
        chest,
        gold,
        s * (0.099 - 0.093 * t * t),
        1.498 - 0.306 * t,
        0.149 + 0.082 * sin(t * PI * 0.895),
        0.006,
      );
    }
  }
  for (let i = 0; i < 3; i++)
    ring(chest, gold, 0, 1.558 - i * 0.013, 0, 0.076 + 0.007 * i, 0.005);
  ring(hips, bronze, 0, 1.015, 0, 0.176, 0.03).scale.z = 0.79;
  // Split overskirt. Side folds trail behind the knees. The centre panel
  // and the chains sit in front of the legs and can move independently.
  mesh(
    hips,
    silk,
    patch(96, 32, (u, v) => {
      const a = (u - 0.5) * 4.47,
        pleat = 0.016 * sin(32 * a + v * 3);
      const r = 0.176 + v * 0.25 + pleat;
      return [
        r * sin(a),
        1.04 - v * (0.73 + 0.097 * sin(a * 12) + 0.037 * sin(a * 47)),
        -r * 0.72 * cos(a) - 0.11 * v,
      ];
    }),
  );
  mesh(
    hips,
    drape,
    patch(
      80,
      50,
      (u, v) => {
        const a = (u - 0.5) * PI,
          x = (0.205 + 0.147 * v) * sin(a);
        const trail =
          gaussian(abs(u - 0.5) - 0.261, 0.098) * Math.min(1, 5 * v);
        return [
          x,
          1.074 - v * 0.685,
          0.018 +
            0.182 * cos(a) -
            trail * 0.183 +
            0.014 * sin(x * 75 + v * 6) +
            v * 0.069,
        ];
      },
      (u, v) => [314 + 257 * sin((u - 0.5) * PI), 565 + 678 * v],
    ),
  );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      ball(
        hips,
        gold,
        s * (0.048 + 0.163 * t),
        1.012 - 0.094 * sin(t * 2.48),
        0.2 - 0.163 * t * t,
        0.005,
      );
    }
  }
}

export function dressMatriarch(
  bind: (name: string) => T.Group,
  maps: Record<string, T.Texture>,
  metals: ReturnType<typeof metalwork>,
  uniforms: { veinPower: { value: number }; time: { value: number } },
) {
  const head = bind("head"),
    chest = bind("chest"),
    hips = bind("hips");
  const ornament = new T.MeshStandardMaterial({
    map: maps.regalia,
    bumpMap: maps.regalia,
    bumpScale: 0.001,
    emissiveMap: maps.regalia,
    emissive: 0x59443b,
    roughness: 0.37,
    metalness: 0.27,
    side: T.DoubleSide,
    alphaTest: 0.35,
  });
  const materials = { ...metals, ornament };
  const expression = portrait(head, maps);
  headdress(head, materials, uniforms);
  costume(chest, hips, materials, uniforms);
  for (const group of [head, chest, hips]) batch(group);
  return expression;
}
