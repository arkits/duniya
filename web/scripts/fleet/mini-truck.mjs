// A one-tonne mini-truck on its milk round: a short cab over the front
// wheels and a ribbed steel tray with the cans roped in.
import * as T from "three";
import {
  body,
  sides,
  mix,
  pi,
  rubber,
  vinyl,
  steel,
  chrome,
  amber,
  lens,
  wheels,
} from "./body.mjs";
import { lowerBody, samples, windowPanel, wipers } from "./coach.mjs";

const axles = [-1.17, 0.96],
  radius = 0.272,
  front = -1.64,
  header = -1.27,
  back = -0.42,
  nose = -1.87,
  tail = 1.9;
const chassis = [0x33363a, 0.35, 0.6],
  bed = [0x4f555b, 0.4, 0.55],
  can = [0xc3c8cb, 0.8, 0.31],
  rope = [0xc9a25c, 0.02, 0.9];
const FLOOR = 0.7;

function cab(kit) {
  const { box, disc, ring, line, rod, surface, sign } = kit;
  const { side } = lowerBody(kit, {
    axles: [axles[0]],
    radius,
    sill: 0.33,
    roll: 0.026,
    crown: 0.018,
    lip: 0.066,
    front,
    rear: back - 0.004,
    sections: [
      [nose, 0.845, 0.668],
      [-1.81, 0.915, 0.714],
      [front, 0.98, 0.736],
      [-1.1, 1.0, 0.746],
      [back, 1.0, 0.746],
    ],
  });
  const screen = (u, v) => {
    const x = 2 * u - 1;
    return [
      x * mix(0.728, 0.652, v),
      0.985 + 0.735 * v + 0.012 * (1 - x * x) * (1 - v),
      mix(front, header, v) - 0.05 * (1 - x * x) * Math.sin(v * pi),
    ];
  };
  windowPanel(kit, screen, {
    bead: 0.014,
    left: 0.045,
    right: 0.045,
    top: 0.065,
    bottom: 0.045,
  });
  wipers(kit, screen);
  for (const s of sides) {
    const glazing = (u, v) => [
      s * mix(0.737, 0.655, v),
      1.0 + 0.72 * v,
      mix(mix(front + 0.01, header, v), back, u),
    ];
    windowPanel(kit, glazing, {
      left: 0.12,
      right: 0.12,
      top: 0.08,
      bottom: 0.05,
      bead: 0.014,
    });
    for (const cut of [-1.42, -0.47])
      line(
        vinyl,
        samples(14, (t) => side(s, cut, t)),
        0.004,
      );
    box(vinyl, s * 0.749, 0.905, -0.6, 0.024, 0.036, 0.14, 0.009);
    // A pressed swage and the maker's name on each door.
    surface(
      "paint",
      14,
      4,
      (u, v) => [
        s * (0.744 + 0.012 * Math.sin(v * pi)),
        0.705 + 0.045 * v,
        mix(-0.82, back - 0.02, u),
      ],
      s > 0,
    );
    rod(vinyl, [s * 0.72, 1.13, -1.52], [s * 0.86, 1.18, -1.53], 0.014);
    box(rubber, s * 0.875, 1.22, -1.53, 0.12, 0.215, 0.07, 0.024);
    box(steel, s * 0.875, 1.22, -1.492, 0.096, 0.182, 0.008, 0.003);
    // Swept headlamp, indicator beside it and a fog lamp in the bumper.
    box(vinyl, s * 0.51, 0.72, nose - 0.012, 0.29, 0.186, 0.06, 0.03);
    box(lens, s * 0.49, 0.72, nose - 0.034, 0.21, 0.15, 0.04, 0.026);
    disc(chrome, s * 0.49, 0.72, nose - 0.053, 0.058, 0.012);
    disc(lens, s * 0.49, 0.72, nose - 0.06, 0.047, 0.012);
    box(amber, s * 0.624, 0.72, nose - 0.032, 0.046, 0.14, 0.04, 0.014);
    ring(vinyl, s * 0.5, 0.46, nose - 0.082, 0.045, 0.01);
    disc(lens, s * 0.5, 0.46, nose - 0.08, 0.041, 0.012);
    box(amber, s * 0.75, 0.8, -1.36, 0.012, 0.03, 0.07, 0.005);
  }
  // Grille between the lamps, badge, and the bumper with its number plate.
  box(vinyl, 0, 0.735, nose - 0.012, 0.66, 0.1, 0.045, 0.02);
  for (const y of [0.712, 0.735, 0.758])
    box(steel, 0, y, nose - 0.036, 0.6, 0.008, 0.012, 0.003);
  ring(chrome, 0, 0.735, nose - 0.044, 0.042, 0.007);
  sign("Ace", 0, 0.847, nose - 0.012, 0.3, 0.06, pi);
  box(rubber, 0, 0.47, nose - 0.02, 1.36, 0.225, 0.13, 0.05);
  box(chassis, 0, 0.42, nose - 0.082, 0.62, 0.07, 0.02, 0.008);
  sign("plate24", 0, 0.51, nose - 0.092, 0.4, 0.112, pi);
  // Rear wall with its small window, and the roof.
  windowPanel(
    kit,
    (u, v) => [mix(0.737, 0.655, v) * (1 - 2 * u), 1.0 + 0.72 * v, back],
    { left: 0.2, right: 0.2, top: 0.2, bottom: 0.2, bead: 0.012 },
  );
  const crown = (u, v) => {
    const x = 2 * u - 1;
    return [
      x * 0.655,
      1.72 + 0.075 * Math.pow(1 - x ** 6, 0.6) * Math.min(1, 4 * v + 0.2),
      mix(header - 0.005, back, v),
    ];
  };
  surface("paint", 20, 12, crown, true);
  surface("paint", 20, 1, (u, v) => {
    const [x, y, z] = crown(u, 1);
    return [x, mix(1.715, y, v), z];
  });
  surface(
    "paint",
    20,
    1,
    (u, v) => {
      const [x, y, z] = crown(u, 0);
      return [x, mix(1.715, y, v), z];
    },
    true,
  );
  box(vinyl, 0, 0.62, -1.05, 1.36, 0.06, 1.2);
  kit.cabin(0.33, 1.07, -1.5, -0.62, 1.72, false);
  for (const s of sides)
    box(vinyl, s * 0.33, 0.8, -0.79, 0.47, 0.12, 0.42, 0.05);
}

function tray(kit) {
  const { box, rod, sign, line, ring } = kit;
  const from = -0.36,
    mid = (from + tail) / 2,
    long = tail - from,
    height = 0.33;
  for (const s of sides) {
    box(chassis, s * 0.32, 0.53, 0.62, 0.075, 0.13, 2.5, 0.01);
    // Leaf springs and dampers over the rear axle.
    line(
      steel,
      [
        [s * 0.4, 0.44, axles[1] - 0.46],
        [s * 0.4, 0.33, axles[1] - 0.15],
        [s * 0.4, 0.32, axles[1] + 0.15],
        [s * 0.4, 0.44, axles[1] + 0.46],
      ],
      0.022,
    );
    // Drop side: top rail, ribs, hinges and latches.
    box(
      "paint",
      s * 0.735,
      FLOOR + height / 2,
      mid,
      0.028,
      height,
      long,
      0.008,
    );
    box("paint", s * 0.742, FLOOR + height, mid, 0.05, 0.04, long, 0.012);
    for (let i = 0; i <= 8; i++)
      box(
        "paint",
        s * 0.752,
        FLOOR + height / 2,
        from + 0.08 + (i * (long - 0.16)) / 8,
        0.022,
        height - 0.02,
        0.05,
        0.008,
      );
    for (const z of [0, 0.76, 1.5])
      box(chassis, s * 0.755, FLOOR - 0.01, z, 0.03, 0.07, 0.09, 0.008);
    for (let i = 0; i < 7; i++)
      ring(steel, s * 0.755, FLOOR - 0.03, from + 0.2 + i * 0.32, 0.018, 0.005);
    sign("milk", s * 0.7655, FLOOR + 0.17, 0.76, 0.92, 0.238, (s * pi) / 2);
    // Mudguards, rear lamps and the headboard's guard rails.
    box(rubber, s * 0.64, 0.4, axles[1] + 0.4, 0.2, 0.3, 0.014);
    box(rubber, s * 0.63, 0.612, axles[1], 0.21, 0.014, 0.66);
    box(vinyl, s * 0.6, 0.55, tail - 0.02, 0.27, 0.12, 0.05, 0.014);
    box("brake", s * 0.655, 0.55, tail + 0.008, 0.11, 0.085, 0.02, 0.008);
    box(amber, s * 0.56, 0.55, tail + 0.008, 0.06, 0.085, 0.02, 0.008);
    box(lens, s * 0.505, 0.55, tail + 0.008, 0.04, 0.085, 0.02, 0.008);
    rod(steel, [s * 0.68, FLOOR, from], [s * 0.68, 1.52, from], 0.018);
  }
  for (const y of [1.14, 1.33, 1.52])
    rod(steel, [-0.68, y, from], [0.68, y, from], 0.016);
  for (const x of [-0.34, 0, 0.34])
    rod(steel, [x, FLOOR, from], [x, 1.52, from], 0.012);
  box("paint", 0, FLOOR + height / 2, from, 1.47, height, 0.03, 0.008);
  box(bed, 0, FLOOR - 0.02, mid, 1.47, 0.05, long);
  for (let i = -6; i <= 6; i++)
    box(bed, i * 0.108, FLOOR + 0.012, mid, 0.05, 0.016, long - 0.05);
  for (let i = 0; i < 5; i++)
    box(chassis, 0, FLOOR - 0.075, from + 0.2 + i * 0.45, 1.4, 0.06, 0.05);
  // Tailgate.
  box("paint", 0, FLOOR + height / 2, tail, 1.47, height, 0.028, 0.008);
  box("paint", 0, FLOOR + height, tail, 1.47, 0.04, 0.05, 0.012);
  for (let i = -3; i <= 3; i++)
    box(
      "paint",
      i * 0.21,
      FLOOR + height / 2,
      tail + 0.015,
      0.04,
      height - 0.02,
      0.02,
      0.006,
    );
  for (const s of sides)
    box(chassis, s * 0.7, FLOOR + 0.27, tail + 0.022, 0.05, 0.08, 0.03, 0.008);
  sign("Ace", 0.42, FLOOR + 0.13, tail + 0.027, 0.36, 0.072);
  sign("plate24", 0, 0.545, tail + 0.03, 0.4, 0.112);
  box(chassis, 0, 0.545, tail + 0.012, 0.44, 0.14, 0.03, 0.008);
  box(chassis, 0, 0.41, tail - 0.07, 1.2, 0.07, 0.05, 0.012);
  // Drivetrain, fuel tank, spare wheel cradle and exhaust.
  rod(chassis, [-0.6, radius, axles[1]], [0.6, radius, axles[1]], 0.045, 10);
  rod(chassis, [0, 0.4, -0.5], [0, radius + 0.02, axles[1]], 0.03, 8);
  box(chassis, 0, radius, axles[1], 0.22, 0.2, 0.24, 0.07);
  box(vinyl, 0.53, 0.46, 0.18, 0.28, 0.23, 0.62, 0.05);
  box(chassis, -0.53, 0.46, 0.08, 0.24, 0.2, 0.3, 0.03);
  line(
    steel,
    [
      [-0.16, 0.36, -0.5],
      [-0.2, 0.34, 0.6],
      [-0.24, 0.42, 0.95],
      [-0.24, 0.36, tail - 0.05],
    ],
    0.022,
  );
}

function milkCans(kit) {
  const { add, rod, line, box } = kit;
  const profile = [
    [0, 0],
    [0.15, 0],
    [0.162, 0.02],
    [0.162, 0.33],
    [0.15, 0.37],
    [0.098, 0.44],
    [0.09, 0.5],
    [0.104, 0.515],
    [0.104, 0.535],
    [0, 0.55],
  ].map(([r, y]) => new T.Vector2(r, y));
  const at = [];
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 4; i++) {
      if (row === 4 && i > 1) continue;
      at.push([-0.51 + i * 0.34, -0.13 + row * 0.345]);
    }
  for (const [x, z] of at) {
    add(can, new T.LatheGeometry(profile, 18).translate(x, FLOOR + 0.02, z));
    for (const s of sides)
      line(
        can,
        [
          [x + s * 0.1, FLOOR + 0.45, z],
          [x + s * 0.165, FLOOR + 0.44, z],
          [x + s * 0.17, FLOOR + 0.35, z],
        ],
        0.011,
      );
  }
  // Crates of pouches beside the last two cans, and a rope over the lot.
  for (const [x, y, hue] of [
    [0.36, 0, 0x1c63a8],
    [0.36, 0.27, 0xb5372a],
  ]) {
    const crate = [hue, 0.03, 0.55],
      low = FLOOR + 0.03 + y;
    box(crate, x, low + 0.02, 1.4, 0.6, 0.03, 0.44);
    for (const s of sides) {
      for (const lift of [0.06, 0.14, 0.22]) {
        box(crate, x + s * 0.29, low + lift, 1.4, 0.022, 0.05, 0.44, 0.006);
        box(crate, x, low + lift, 1.4 + s * 0.21, 0.6, 0.05, 0.022, 0.006);
      }
    }
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++)
        box(
          [0xe9edf0, 0.02, 0.5],
          x - 0.2 + i * 0.133,
          low + 0.17,
          1.27 + j * 0.13,
          0.12,
          0.13,
          0.1,
          0.03,
          0.12 * ((i + j) % 3) - 0.1,
        );
  }
  for (const z of [0.05, 0.74]) {
    line(
      rope,
      [
        [-0.76, FLOOR + 0.3, z],
        [-0.68, FLOOR + 0.52, z],
        [-0.5, FLOOR + 0.58, z],
        [0.5, FLOOR + 0.58, z],
        [0.68, FLOOR + 0.52, z],
        [0.76, FLOOR + 0.3, z],
      ],
      0.009,
    );
  }
  rod(rope, [-0.3, FLOOR + 0.58, 0.05], [0.3, FLOOR + 0.58, 0.74], 0.008);
}

export function miniTruck() {
  const kit = body("Ace", 0xe9e6dc, {
    model: "Ace",
    mass: 1180,
    halfWidth: 0.765,
    wheelbase: axles[1] - axles[0],
    doorZ: -0.94,
    doorCuts: [-1.42, -0.47],
  });
  cab(kit);
  tray(kit);
  milkCans(kit);
  wheels(kit.root, "steel", 0.655, radius, axles);
  return kit.finish();
}
