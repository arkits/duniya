// The Royal Enfield Bullet 350: an upright single in a tubular cradle, with a
// teardrop tank, a long bench, valanced mudguards and a peashooter down the
// right. Saddle, pegs, grips and front fork are where motorbike.py has them,
// so its riders fit this one as well.
import * as T from "three";
import {
  body,
  pi,
  sides,
  chrome,
  steel,
  lens,
  rubber,
  vinyl,
  amber,
  gold,
} from "./body.mjs";
import { samples } from "./coach.mjs";

const black = [0x141416, 0.35, 0.24],
  cast = [0x55555a, 0.6, 0.44],
  alloy = [0xc3c4c2, 0.68, 0.27],
  iron = [0x2c2c2f, 0.4, 0.55],
  hide = [0x231c1a, 0.03, 0.72],
  piping = [0xb9b0a0, 0.05, 0.5],
  red = [0xb0241a, 0.07, 0.35];
const tyre = 0.318,
  front = -0.68,
  rear = 0.69;
// The fork leans back along this line through the front axle.
const RAKE = [0.678, 0.232];
const onFork = (t, x = 0, ahead = 0) => [
  x,
  tyre + RAKE[0] * t,
  front + RAKE[1] * t - ahead,
];

/** Spoked wheels with drum brakes, the front one on the left. */
function wheel({ part, add, rod, root }, leading) {
  const w = leading ? 0.041 : 0.047,
    rim = 0.236;
  const m = part(leading ? "WheelF_Bullet" : "WheelR_Bullet", () => {
    const revolve = (mat, profile, n = 44) =>
      add(
        mat,
        new T.LatheGeometry(
          profile.map((p) => new T.Vector2(...p)),
          n,
        ).rotateZ(-pi / 2),
      );
    revolve(
      [0x1c1b1c, 0.01, 0.84],
      [
        [rim, -w * 0.7],
        [tyre - 0.045, -w],
        [tyre - 0.014, -w * 0.78],
        [tyre, 0],
        [tyre - 0.014, w * 0.78],
        [tyre - 0.045, w],
        [rim, w * 0.7],
      ],
    );
    // Ribs in front, blocks behind.
    if (leading)
      for (const x of [-0.5, 0, 0.5])
        revolve(rubber, [
          [tyre - 0.006, x * w - 0.006],
          [tyre + 0.001, x * w],
          [tyre - 0.006, x * w + 0.006],
        ]);
    else
      for (let i = 0; i < 44; i++)
        for (const s of sides)
          add(
            rubber,
            new T.BoxGeometry(w * 0.62, 0.005, 0.024)
              .rotateY(s * 0.3)
              .translate(s * w * 0.4, tyre - 0.0035, 0)
              .rotateX(((i + (s > 0 ? 0.5 : 0)) * pi) / 22),
          );
    for (const s of sides) {
      revolve(chrome, [
        [rim + 0.012, s * w * 0.72],
        [rim - 0.006, s * w * 0.76],
        [rim - 0.02, s * w * 0.4],
        [rim - 0.022, 0],
      ]);
      for (let j = 0; j < 18; j++) {
        const angle = (j * pi) / 9 + s * 0.08;
        const at = (x, r, a) => [s * x, r * Math.cos(a), r * Math.sin(a)];
        rod(
          chrome,
          at(0.052, 0.082, angle + (j % 2 ? 0.55 : -0.55)),
          at(0.007, rim - 0.016, angle),
          0.0024,
          5,
        );
      }
    }
    // Full-width hub with cooling ribs, and the brake plate.
    const plate = leading ? -1 : 1;
    revolve(alloy, [
      [0, -0.07],
      [0.088, -0.066],
      [0.096, -0.05],
      [0.096, 0.05],
      [0.088, 0.066],
      [0, 0.07],
    ]);
    for (const x of [-0.034, -0.012, 0.012, 0.034])
      revolve(cast, [
        [0.095, x - 0.004],
        [0.101, x],
        [0.095, x + 0.004],
      ]);
    revolve(cast, [
      [0.082, plate * 0.067],
      [0.07, plate * 0.076],
      [0.03, plate * 0.08],
      [0, plate * 0.08],
    ]);
  });
  m.position.set(0, tyre, leading ? front : rear);
  root.add(m);
}

// Deep guards in chrome, so that they go with whatever colour the tank is.
function mudguard({ surface, line, rod }, z, w, from, to) {
  const arc = (u, v) => {
    const t = from + (to - from) * u,
      k = 2 * v - 1,
      r = tyre + 0.043 - 0.05 * Math.abs(k) ** 3;
    return [w * k, tyre + r * Math.cos(t), z + r * Math.sin(t)];
  };
  surface(chrome, 40, 10, arc);
  for (const v of [0, 1])
    line(
      steel,
      samples(32, (u) => arc(u, v)),
      0.005,
    );
  return arc;
}

function fork(kit) {
  const { part, rod, add, box, line, disc, ring, root } = kit;
  const stem = part("Fork", () => {
    const guard = mudguard(kit, front, 0.073, -1.02, 1.85);
    for (const s of sides) {
      const x = s * 0.092;
      rod(alloy, onFork(-0.045, x), onFork(0.4, x), 0.031, 14);
      rod(chrome, onFork(0.4, x), onFork(0.5, x), 0.02, 12);
      // Shrouded upper legs, as on the old ones.
      rod(black, onFork(0.47, x), onFork(0.93, x), 0.034, 16);
      for (const t of [0.4, 0.47])
        rod(chrome, onFork(t, x), onFork(t + 0.018, x), 0.036, 16);
      rod(steel, [0, tyre, front], [s * 0.128, tyre, front], 0.016, 10);
      // Stays of the mudguard.
      for (const u of [0.06, 0.86])
        rod(
          steel,
          [s * 0.112, tyre + 0.02, front],
          guard(u, s > 0 ? 1 : 0),
          0.006,
        );
      // Bars: out over the yoke, up and back to the grips.
      line(
        chrome,
        [
          [0, 0.994, -0.447],
          [s * 0.105, 0.996, -0.447],
          [s * 0.155, 1.014, -0.428],
          [s * 0.19, 1.046, -0.4],
          [s * 0.238, 1.048, -0.372],
          [s * 0.363, 1.048, -0.35],
        ],
        0.0135,
      );
      rod(
        rubber,
        [s * 0.242, 1.048, -0.371],
        [s * 0.363, 1.048, -0.35],
        0.02,
        14,
      );
      rod(
        steel,
        [s * 0.363, 1.048, -0.35],
        [s * 0.372, 1.048, -0.348],
        0.019,
        12,
      );
      box(iron, s * 0.219, 1.05, -0.383, 0.046, 0.046, 0.045, 0.01);
      // The button on the left is the horn (hornButtons in rider.ts).
      box(
        s < 0 ? red : steel,
        s * 0.224,
        1.077,
        -0.352,
        0.017,
        0.014,
        0.014,
        0.004,
      );
      line(
        chrome,
        [
          [s * 0.21, 1.046, -0.4],
          [s * 0.25, 1.038, -0.437],
          [s * 0.365, 1.026, -0.405],
        ],
        0.006,
      );
      // Round mirrors on tall stalks.
      line(
        chrome,
        [
          [s * 0.21, 1.055, -0.392],
          [s * 0.23, 1.15, -0.41],
          [s * 0.3, 1.206, -0.416],
        ],
        0.006,
      );
      disc(chrome, s * 0.318, 1.222, -0.417, 0.053, 0.02);
      disc([0x94a7b3, 0.84, 0.098], s * 0.318, 1.222, -0.405, 0.047, 0.006);
      line(
        rubber,
        [
          [s * 0.2, 1.044, -0.402],
          [s * 0.13, 0.97, -0.5],
          [s * 0.082, 0.88, -0.52],
          [s * 0.085, 0.76, -0.46],
        ],
        0.005,
      );
      rod(iron, [s * 0.08, 0.79, -0.53], [s * 0.172, 0.79, -0.53], 0.009);
      disc(chrome, s * 0.178, 0.79, -0.532, 0.034, 0.062);
      disc(amber, s * 0.178, 0.79, -0.567, 0.029, 0.014);
      // Pilot lamps either side on top of the casquette.
      disc(chrome, s * 0.078, 0.985, -0.566, 0.021, 0.034);
      disc(amber, s * 0.078, 0.985, -0.585, 0.016, 0.008);
    }
    for (const t of [0.7, 0.93])
      box(black, ...onFork(t), 0.232, 0.036, 0.078, 0.013, 0.33);
    // The casquette holds the lamp, the speedometer and the ammeter.
    add(
      black,
      new T.SphereGeometry(1, 28, 18)
        .scale(0.122, 0.112, 0.125)
        .translate(0, 0.918, -0.52),
    );
    add(
      black,
      new T.SphereGeometry(1, 24, 14)
        .scale(0.12, 0.034, 0.1)
        .rotateX(0.3)
        .translate(0, 0.982, -0.485),
    );
    disc(chrome, 0, 0.91, -0.628, 0.114, 0.05);
    disc(lens, 0, 0.91, -0.652, 0.098, 0.016);
    ring(chrome, 0, 0.91, -0.656, 0.103, 0.009);
    for (let i = -5; i <= 5; i++)
      box(
        steel,
        i * 0.0165,
        0.91,
        -0.6605,
        0.0016,
        2 * Math.sqrt(0.094 ** 2 - (i * 0.0165) ** 2),
        0.002,
      );
    // A short peak over the lens.
    add(
      chrome,
      new T.CylinderGeometry(0.119, 0.119, 0.045, 24, 1, true, -1, 2)
        .rotateX(-pi / 2)
        .translate(0, 0.91, -0.665),
    );
    add(
      chrome,
      new T.CylinderGeometry(0.06, 0.058, 0.03, 28)
        .rotateX(0.62)
        .translate(-0.032, 1.013, -0.462),
    );
    add(
      iron,
      new T.CylinderGeometry(0.02, 0.02, 0.02, 16)
        .rotateX(0.62)
        .translate(0.06, 1.007, -0.47),
    );
    rod(red, [0.055, 1.016, -0.463], [0.068, 1.02, -0.461], 0.0018);
  });
  stem.geometry.translate(0, -tyre, -front);
  stem.position.set(0, tyre, front);
  root.add(stem);
}

export function bullet() {
  const kit = body("Bullet", 0x17171a, {
    model: "Bullet",
    bike: true,
    halfWidth: 0.4,
    wheelbase: rear - front,
    mass: 255,
  });
  const { root, part, surface, sign, box, add, line, disc, rod, finish } = kit;
  wheel(kit, true);
  wheel(kit, false);
  fork(kit);
  const guard = mudguard(kit, rear, 0.09, -0.75, 1.62);

  // Superellipse sections along the machine: [z, middle, half width, half height].
  const skin = (mat, rows, squareness = 1, cols = 32) => {
    const curve = (pick) =>
      new T.CatmullRomCurve3(rows.map((r) => new T.Vector3(...pick(r), 0)));
    const centre = curve(([z, y]) => [z, y]),
      size = curve(([, , w, h]) => [w, h]);
    const bulge = (v) => Math.sign(v) * Math.abs(v) ** squareness;
    const point = (u, v) => {
      const { x: z, y } = centre.getPoint(v),
        { x: w, y: h } = size.getPoint(v);
      return [
        w * bulge(Math.cos(2 * pi * u)),
        y + h * bulge(Math.sin(2 * pi * u)),
        z,
      ];
    };
    surface(mat, cols, 40, point);
    return point;
  };
  const tank = skin(
    "paint",
    [
      [-0.428, 0.822, 0.018, 0.03],
      [-0.408, 0.821, 0.086, 0.074],
      [-0.345, 0.82, 0.144, 0.112],
      [-0.25, 0.812, 0.168, 0.131],
      [-0.14, 0.798, 0.164, 0.128],
      [-0.03, 0.776, 0.139, 0.104],
      [0.05, 0.757, 0.104, 0.071],
      [0.083, 0.748, 0.03, 0.03],
    ],
    0.86,
  );
  for (const s of sides) {
    // Hand-drawn gold lines round the badge, and the rubber knee pads.
    const flank = (t, a) => {
      const [x, y, z] = tank(a, t);
      return [s * (Math.abs(x) + 0.0022), y, z];
    };
    for (const [grow, r] of [
      [1, 0.0024],
      [0.86, 0.0012],
    ])
      line(
        gold,
        samples(44, (u) => {
          const a = 2 * pi * u;
          return flank(
            0.42 + 0.3 * grow * Math.cos(a),
            0.035 + 0.075 * grow * Math.sin(a) * (1 - 0.35 * Math.cos(a)),
          );
        }),
        r,
      );
    surface(rubber, 12, 6, (u, v) => {
      const [x, y, z] = flank(0.63 + 0.17 * u, -0.055 + 0.12 * v);
      const lift = 0.009 * Math.sin(pi * u) ** 0.4 * Math.sin(pi * v) ** 0.4;
      return [x + s * lift, y, z];
    });
    sign("bullet", s * 0.1665, 0.842, -0.222, 0.128, 0.0155, (s * pi) / 2);
  }
  add(
    chrome,
    new T.CylinderGeometry(0.036, 0.04, 0.022, 24).translate(0, 0.948, -0.23),
  );
  line(
    chrome,
    samples(14, (t) => {
      const [, y, z] = tank(0.25, 0.16 + 0.66 * t);
      return [0, y + 0.002, z];
    }),
    0.004,
  );

  // The bench: flat, ribbed across, piped along both edges.
  const bench = skin(
    hide,
    [
      [0.018, 0.768, 0.07, 0.03],
      [0.042, 0.757, 0.112, 0.046],
      [0.15, 0.734, 0.142, 0.05],
      [0.32, 0.742, 0.15, 0.052],
      [0.47, 0.764, 0.142, 0.055],
      [0.66, 0.772, 0.134, 0.055],
      [0.78, 0.774, 0.12, 0.051],
      [0.815, 0.774, 0.06, 0.03],
    ],
    0.55,
  );
  for (const u of [0.07, 0.43])
    line(
      piping,
      samples(40, (t) => bench(u, 0.02 + 0.96 * t)),
      0.0032,
    );
  for (let i = 0; i < 12; i++)
    line(
      [0x171211, 0, 0.8],
      samples(10, (t) => {
        const [x, y, z] = bench(0.09 + 0.32 * t, 0.2 + i * 0.062);
        return [x, y + 0.001, z];
      }),
      0.0026,
    );
  // Grab handle behind the pillion.
  line(
    chrome,
    [
      [-0.128, 0.735, 0.62],
      [-0.142, 0.79, 0.74],
      [-0.1, 0.83, 0.85],
      [0.1, 0.83, 0.85],
      [0.142, 0.79, 0.74],
      [0.128, 0.735, 0.62],
    ],
    0.009,
  );

  // One tube down the front, a pair round the back.
  rod(black, [0, 0.82, -0.41], [0, 0.31, -0.262], 0.021, 14);
  rod(black, [0, 0.83, -0.4], [0, 0.72, 0.08], 0.022, 14);
  rod(black, onFork(0.72), onFork(0.95), 0.034, 16);
  for (const s of sides) {
    line(
      black,
      [
        [s * 0.03, 0.735, 0.03],
        [s * 0.1, 0.62, 0.12],
        [s * 0.105, 0.36, 0.19],
        [s * 0.1, 0.23, 0.17],
        [s * 0.09, 0.215, 0.05],
      ],
      0.018,
    );
    line(
      black,
      [
        [s * 0.07, 0.71, 0.06],
        [s * 0.11, 0.695, 0.36],
        [s * 0.115, 0.7, 0.62],
        [s * 0.105, 0.69, 0.8],
      ],
      0.016,
    );
    line(
      black,
      [
        [s * 0.105, 0.36, 0.19],
        [s * 0.12, 0.53, 0.42],
        [s * 0.115, 0.7, 0.6],
      ],
      0.013,
    );
    rod(iron, [s * 0.105, 0.335, 0.2], [s * 0.106, tyre, rear], 0.024, 12);
    rod(steel, [0, tyre, rear], [s * 0.135, tyre, rear], 0.014, 10);
    // Shrouded springs.
    const shock = (t) => [s * 0.13, 0.35 + 0.345 * t, 0.665 - 0.085 * t];
    rod(chrome, shock(0), shock(0.5), 0.017, 12);
    rod(black, shock(0.42), shock(1), 0.031, 16);
    rod(chrome, shock(0.4), shock(0.45), 0.034, 16);
    for (const u of [0.42, 0.93])
      rod(steel, [s * 0.115, 0.56, 0.62], guard(u, s > 0 ? 1 : 0), 0.007);

    // The triangular toolbox on the left and the air filter's on the right.
    const chest = (u, v) => {
      const a = 2 * pi * u,
        n = 0.62;
      const wide = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** n,
        high = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** n;
      return [
        s * (0.1 + 0.044 * Math.min(1, v * 2.4)),
        0.575 + 0.087 * (v > 0.42 ? (1 - v) / 0.58 : 1) * high,
        0.34 + (0.128 - 0.025 * high) * (v > 0.42 ? (1 - v) / 0.58 : 1) * wide,
      ];
    };
    surface("paint", 36, 14, chest);
    line(
      gold,
      samples(36, (u) => {
        const [x, y, z] = chest(u, 0.5);
        return [x + s * 0.001, y, z];
      }),
      0.0018,
    );
    sign("bullet", s * 0.146, 0.578, 0.34, 0.15, 0.019, (s * pi) / 2);

    // Pegs, where the rider's boots go, and the pillion's.
    rod(steel, [s * 0.09, 0.317, 0.08], [s * 0.247, 0.317, 0.08], 0.011, 10);
    rod(rubber, [s * 0.168, 0.317, 0.08], [s * 0.245, 0.317, 0.08], 0.02, 12);
    rod(steel, [s * 0.105, 0.42, 0.4], [s * 0.225, 0.41, 0.42], 0.01, 10);
    rod(rubber, [s * 0.16, 0.4125, 0.41], [s * 0.225, 0.41, 0.42], 0.017, 12);
    // The crash guard that hardly any of them goes without.
    line(
      chrome,
      [
        [s * 0.022, 0.6, -0.36],
        [s * 0.2, 0.585, -0.365],
        [s * 0.262, 0.55, -0.36],
        [s * 0.262, 0.4, -0.33],
        [s * 0.2, 0.345, -0.31],
        [s * 0.022, 0.335, -0.29],
      ],
      0.0125,
    );
    // Indicators behind.
    rod(iron, [s * 0.09, 0.69, 0.85], [s * 0.175, 0.69, 0.87], 0.008);
    disc(chrome, s * 0.178, 0.69, 0.876, 0.034, 0.06);
    disc(amber, s * 0.178, 0.69, 0.91, 0.029, 0.014);
  }

  // The engine: egg-shaped cases, a tall finned barrel standing straight up
  // and a separate gearbox behind.
  const lump = (mat, x, y, z, w, h, d) =>
    add(mat, new T.SphereGeometry(1, 28, 18).scale(w, h, d).translate(x, y, z));
  lump(alloy, 0, 0.335, -0.08, 0.112, 0.128, 0.15);
  lump(alloy, 0, 0.335, 0.13, 0.1, 0.098, 0.105);
  box(cast, 0, 0.222, -0.03, 0.15, 0.035, 0.3, 0.012);
  const cylinder = (mat, y, r, h, squash = 1) =>
    add(
      mat,
      new T.CylinderGeometry(r, r, h, 28)
        .scale(1, 1, squash)
        .translate(0, y, -0.1),
    );
  cylinder(iron, 0.52, 0.062, 0.17);
  for (let i = 0; i < 8; i++) cylinder(iron, 0.452 + i * 0.0185, 0.094, 0.0065);
  for (let i = 0; i < 5; i++)
    cylinder(alloy, 0.603 + i * 0.0165, 0.098 - i * 0.004, 0.0065, 1.12);
  cylinder(alloy, 0.634, 0.066, 0.09);
  box(alloy, 0, 0.691, -0.1, 0.1, 0.03, 0.15, 0.014);
  for (const z of [-0.145, -0.055]) disc(chrome, 0, 0.7, z, 0.012, 0.03);
  // Pushrod tubes up the right, round timing cover with its bolts.
  for (const z of [-0.13, -0.095])
    rod(chrome, [0.092, 0.4, z], [0.075, 0.605, z + 0.012], 0.009, 10);
  const side = (mat, x, y, z, r, d, squash = 1) =>
    add(
      mat,
      new T.CylinderGeometry(r, r * 1.05, d, 30)
        .rotateZ(-pi / 2)
        .scale(Math.sign(x), 1, squash)
        .translate(x, y, z),
    );
  side(alloy, 0.118, 0.35, -0.095, 0.082, 0.034);
  side(chrome, 0.137, 0.35, -0.095, 0.05, 0.012);
  side(alloy, 0.108, 0.335, 0.13, 0.068, 0.03);
  for (let i = 0; i < 7; i++) {
    const a = (i * 2 * pi) / 7;
    side(
      steel,
      0.137,
      0.35 + 0.067 * Math.sin(a),
      -0.095 + 0.067 * Math.cos(a),
      0.006,
      0.008,
    );
  }
  // The long polished primary chaincase on the left.
  const primary = (r, x, mat) => {
    const shape = new T.Shape();
    shape.absarc(0.1, 0, r * 0.88, -pi / 2, pi / 2);
    shape.absarc(-0.1, 0, r, pi / 2, (3 * pi) / 2);
    add(
      mat,
      new T.ExtrudeGeometry(shape, {
        depth: 0.018,
        bevelSize: 0.01,
        bevelThickness: 0.012,
        bevelSegments: 3,
        curveSegments: 18,
      })
        .rotateY(-pi / 2)
        .translate(-x, 0.335, 0.02),
    );
  };
  primary(0.083, 0.108, chrome);
  side(alloy, -0.146, 0.335, -0.08, 0.03, 0.012);
  // Chain, half hidden by its guard.
  for (const y of [-0.06, 0.06])
    rod(cast, [-0.095, 0.335 + y, 0.18], [-0.095, tyre + y, rear], 0.008);
  box(chrome, -0.098, 0.405, 0.45, 0.03, 0.03, 0.4, 0.01, 0.03);
  // Carburettor between the barrel and the filter.
  rod(alloy, [0, 0.6, -0.02], [0.03, 0.585, 0.07], 0.026, 16);
  box(alloy, 0.034, 0.578, 0.08, 0.05, 0.085, 0.05, 0.012);
  rod(rubber, [0.035, 0.58, 0.1], [0.085, 0.575, 0.22], 0.024, 14);
  // Kick start and gear lever.
  line(
    chrome,
    [
      [0.12, 0.36, 0.155],
      [0.155, 0.37, 0.17],
      [0.16, 0.5, 0.215],
      [0.215, 0.515, 0.22],
    ],
    0.009,
  );
  rod(rubber, [0.17, 0.504, 0.217], [0.222, 0.516, 0.221], 0.014, 10);
  line(
    chrome,
    [
      [-0.15, 0.3, 0.08],
      [-0.165, 0.29, -0.03],
      [-0.215, 0.292, -0.045],
    ],
    0.007,
  );

  // Header round the front of the cases, then the silencer all the way back.
  line(
    chrome,
    new T.CatmullRomCurve3(
      [
        [0.035, 0.615, -0.17],
        [0.062, 0.612, -0.262],
        [0.092, 0.53, -0.315],
        [0.115, 0.36, -0.3],
        [0.13, 0.25, -0.225],
        [0.143, 0.227, -0.1],
        [0.15, 0.228, 0.12],
      ].map((p) => new T.Vector3(...p)),
    )
      .getPoints(48)
      .map((p) => p.toArray()),
    0.0215,
  );
  const silencer = new T.LatheGeometry(
    [
      [0.022, 0],
      [0.026, 0.02],
      [0.044, 0.14],
      [0.047, 0.2],
      [0.047, 0.58],
      [0.04, 0.68],
      [0.026, 0.755],
      [0.024, 0.77],
      [0.017, 0.768],
      [0.016, 0.72],
    ].map((p) => new T.Vector2(...p)),
    28,
  );
  add(chrome, silencer.rotateX(pi / 2 - 0.06).translate(0.155, 0.228, 0.11));
  rod(iron, [0.11, 0.34, 0.42], [0.152, 0.28, 0.44], 0.009);
  rod(steel, [0.12, 0.34, 0.66], [0.155, 0.29, 0.66], 0.008);

  // Lamp and plate at the end of the mudguard.
  box(black, 0, 0.685, 0.952, 0.1, 0.11, 0.1, 0.03);
  add(
    "brake",
    new T.SphereGeometry(1, 20, 14)
      .scale(0.043, 0.046, 0.028)
      .translate(0, 0.69, 1.003),
  );
  disc(chrome, 0, 0.69, 0.996, 0.051, 0.014);
  box(iron, 0, 0.555, 0.99, 0.2, 0.118, 0.012, 0.005, 0.1);
  sign("plateBullet", 0, 0.555, 1.0, 0.19, 0.05);
  rod(iron, [0, 0.61, 0.95], [0, 0.6, 0.99], 0.02);

  root.add(
    part("Stand", () => {
      rod(steel, [-0.085, 0.24, 0.12], [-0.235, 0.016, 0.21], 0.011, 10);
      box(vinyl, -0.238, 0.012, 0.213, 0.05, 0.022, 0.07, 0.006);
    }),
  );
  const bike = finish();
  // The dial turns with the bars, and its needle with the road.
  const bars = bike.getObjectByName("Fork");
  const face = new T.Mesh(
    kit.decal("dial", new T.CircleGeometry(0.053, 36)),
    bike.getObjectByName("Bullet_print").material,
  );
  face.name = "BulletDial";
  face.position.set(-0.032, 1.0265, -0.4524);
  face.rotation.x = -0.951;
  const needle = part("BulletNeedle", () => {
    box(red, 0, 0.017, 0.003, 0.0032, 0.045, 0.0025);
    disc(chrome, 0, 0, 0.004, 0.0065, 0.005);
  });
  needle.rotation.z = 2.3;
  face.add(needle);
  bars.attach(face);
  return bike;
}
