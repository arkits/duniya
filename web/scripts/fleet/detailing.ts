import * as T from "three";
import { carLayouts } from "../../src/vehicles/car-layouts.ts";
import {
  sides,
  mix,
  pi,
  rubber,
  vinyl,
  chrome,
  steel,
  lens,
  amber,
  wheel,
} from "./body.mjs";
import type { Profile } from "./profiles.ts";
import type { Kit, Point, Panel } from "./shell.ts";

const graphite = [0x414547, 0.4, 0.32],
  reflector = [0xb9c8cf, 0.54, 0.18],
  garnet = [0x771319, 0.3, 0.19];
const sample = (fn: (t: number) => Point, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => fn(i / n));

// Closed, swept lens units. Each pair describes the lower and upper edge of
// the lamp at one station, from the inboard corner around to the wing.
type Lamp = [Point, Point][];
const headlamps: Partial<Record<Profile["name"], Lamp>> = {
  EvoIX: [
    [
      [0.403, 0.561, -2.184],
      [0.414, 0.716, -2.185],
    ],
    [
      [0.594, 0.555, -2.182],
      [0.589, 0.741, -2.166],
    ],
    [
      [0.748, 0.611, -2.155],
      [0.737, 0.765, -2.117],
    ],
    [
      [0.835, 0.71, -2.019],
      [0.828, 0.783, -2.004],
    ],
  ],
  Santro: [
    [
      [0.316, 0.553, -1.724],
      [0.394, 0.769, -1.705],
    ],
    [
      [0.49, 0.575, -1.726],
      [0.531, 0.845, -1.631],
    ],
    [
      [0.674, 0.638, -1.654],
      [0.638, 0.88, -1.491],
    ],
    [
      [0.74, 0.781, -1.49],
      [0.69, 0.885, -1.398],
    ],
  ],
  Indica: [
    [
      [0.343, 0.564, -1.789],
      [0.35, 0.704, -1.783],
    ],
    [
      [0.535, 0.571, -1.779],
      [0.546, 0.761, -1.68],
    ],
    [
      [0.698, 0.631, -1.701],
      [0.703, 0.82, -1.553],
    ],
    [
      [0.796, 0.761, -1.513],
      [0.739, 0.822, -1.473],
    ],
  ],
  Octavia: [
    [
      [0.391, 0.587, -2.198],
      [0.432, 0.769, -2.197],
    ],
    [
      [0.586, 0.59, -2.196],
      [0.597, 0.782, -2.193],
    ],
    [
      [0.736, 0.593, -2.168],
      [0.723, 0.781, -2.157],
    ],
    [
      [0.803, 0.643, -2.074],
      [0.792, 0.784, -2.076],
    ],
  ],
  Corolla: [
    [
      [0.371, 0.579, -2.172],
      [0.42, 0.737, -2.169],
    ],
    [
      [0.549, 0.585, -2.168],
      [0.574, 0.802, -2.087],
    ],
    [
      [0.733, 0.667, -2.101],
      [0.712, 0.864, -1.929],
    ],
    [
      [0.815, 0.8, -1.894],
      [0.767, 0.876, -1.836],
    ],
  ],
  Innova: [
    [
      [0.446, 0.643, -2.204],
      [0.462, 0.787, -2.197],
    ],
    [
      [0.598, 0.644, -2.196],
      [0.604, 0.869, -2.121],
    ],
    [
      [0.758, 0.703, -2.124],
      [0.739, 0.924, -1.975],
    ],
    [
      [0.844, 0.832, -1.921],
      [0.794, 0.941, -1.853],
    ],
  ],
  City: [
    [
      [0.398, 0.603, -2.121],
      [0.421, 0.711, -2.118],
    ],
    [
      [0.572, 0.624, -2.121],
      [0.578, 0.797, -2.066],
    ],
    [
      [0.739, 0.704, -2.062],
      [0.721, 0.859, -1.934],
    ],
    [
      [0.824, 0.811, -1.853],
      [0.784, 0.886, -1.769],
    ],
  ],
  Creta: [
    [
      [0.412, 0.806, -2.034],
      [0.431, 0.902, -2.031],
    ],
    [
      [0.602, 0.789, -2.036],
      [0.604, 0.963, -1.996],
    ],
    [
      [0.777, 0.838, -1.978],
      [0.763, 1.004, -1.894],
    ],
    [
      [0.872, 0.934, -1.814],
      [0.846, 1.026, -1.747],
    ],
  ],
  Nano: [
    [
      [0.369, 0.574, -1.498],
      [0.443, 0.822, -1.302],
    ],
    [
      [0.465, 0.594, -1.489],
      [0.528, 0.832, -1.299],
    ],
    [
      [0.601, 0.641, -1.437],
      [0.628, 0.839, -1.279],
    ],
    [
      [0.677, 0.723, -1.347],
      [0.675, 0.839, -1.24],
    ],
  ],
  Swift: [
    [
      [0.426, 0.645, -1.91],
      [0.443, 0.694, -1.893],
    ],
    [
      [0.544, 0.652, -1.892],
      [0.542, 0.786, -1.86],
    ],
    [
      [0.727, 0.687, -1.821],
      [0.711, 0.875, -1.714],
    ],
    [
      [0.812, 0.776, -1.678],
      [0.822, 0.906, -1.557],
    ],
    [
      [0.857, 0.859, -1.523],
      [0.849, 0.913, -1.471],
    ],
  ],
  WagonR: [
    [
      [0.357, 0.612, -1.797],
      [0.391, 0.803, -1.78],
    ],
    [
      [0.537, 0.627, -1.794],
      [0.523, 0.865, -1.738],
    ],
    [
      [0.684, 0.679, -1.739],
      [0.659, 0.908, -1.643],
    ],
    [
      [0.739, 0.794, -1.602],
      [0.732, 0.927, -1.531],
    ],
  ],
  Esteem: [
    [
      [0.353, 0.531, -2.031],
      [0.409, 0.683, -2.025],
    ],
    [
      [0.533, 0.531, -2.029],
      [0.511, 0.716, -2.013],
    ],
    [
      [0.691, 0.541, -1.996],
      [0.652, 0.71, -1.98],
    ],
    [
      [0.756, 0.574, -1.94],
      [0.741, 0.665, -1.935],
    ],
  ],
  Scorpio: [
    [
      [0.432, 0.824, -2.196],
      [0.45, 1.062, -2.188],
    ],
    [
      [0.63, 0.823, -2.195],
      [0.629, 1.095, -2.176],
    ],
    [
      [0.789, 0.86, -2.131],
      [0.791, 1.123, -2.099],
    ],
    [
      [0.877, 0.974, -1.981],
      [0.877, 1.135, -1.95],
    ],
  ],
};

// The liftback has a square lamp block. The two saloons wrap round the wings.
const tailLamps: Partial<Record<Profile["name"], Lamp>> = {
  Octavia: [
    [
      [0.515, 0.555, 2.196],
      [0.515, 0.908, 2.196],
    ],
    [
      [0.712, 0.567, 2.194],
      [0.713, 0.911, 2.194],
    ],
    [
      [0.821, 0.59, 2.067],
      [0.821, 0.915, 2.067],
    ],
  ],
  Innova: [
    [
      [0.601, 0.728, 2.203],
      [0.604, 1.049, 2.203],
    ],
    [
      [0.708, 0.722, 2.194],
      [0.704, 1.061, 2.191],
    ],
    [
      [0.813, 0.764, 2.114],
      [0.806, 1.07, 2.112],
    ],
    [
      [0.866, 0.893, 1.922],
      [0.853, 1.066, 1.913],
    ],
  ],
  City: [
    [
      [0.471, 0.746, 2.114],
      [0.486, 0.914, 2.111],
    ],
    [
      [0.658, 0.704, 2.107],
      [0.654, 0.968, 2.101],
    ],
    [
      [0.779, 0.752, 2.026],
      [0.768, 1.003, 2.006],
    ],
    [
      [0.836, 0.892, 1.843],
      [0.821, 0.993, 1.819],
    ],
  ],
  Creta: [
    [
      [0.498, 0.883, 2.023],
      [0.507, 1.043, 2.021],
    ],
    [
      [0.668, 0.846, 2.016],
      [0.666, 1.089, 2.011],
    ],
    [
      [0.826, 0.879, 1.941],
      [0.819, 1.117, 1.926],
    ],
    [
      [0.901, 1.013, 1.743],
      [0.889, 1.126, 1.728],
    ],
  ],
  Corolla: [
    [
      [0.462, 0.652, 2.17],
      [0.49, 0.882, 2.17],
    ],
    [
      [0.671, 0.59, 2.166],
      [0.642, 0.959, 2.165],
    ],
    [
      [0.79, 0.647, 2.087],
      [0.778, 0.984, 2.071],
    ],
    [
      [0.846, 0.877, 1.896],
      [0.83, 0.965, 1.869],
    ],
  ],
  EvoIX: [
    [
      [0.446, 0.666, 2.185],
      [0.456, 0.81, 2.183],
    ],
    [
      [0.679, 0.606, 2.18],
      [0.679, 0.899, 2.18],
    ],
    [
      [0.792, 0.62, 2.137],
      [0.803, 0.92, 2.122],
    ],
    [
      [0.86, 0.798, 1.925],
      [0.847, 0.92, 1.932],
    ],
  ],
  Santro: [
    [
      [0.499, 0.608, 1.723],
      [0.509, 1.027, 1.723],
    ],
    [
      [0.628, 0.611, 1.719],
      [0.623, 1.027, 1.719],
    ],
    [
      [0.728, 0.692, 1.636],
      [0.727, 1.028, 1.635],
    ],
    [
      [0.766, 0.814, 1.491],
      [0.762, 0.986, 1.489],
    ],
  ],
};
function light(kit: Kit, s: number, lamp: Lamp, tail = false) {
  const { line, surface } = kit;
  const rails = [0, 1].map(
    (i) => new T.CatmullRomCurve3(lamp.map((p) => new T.Vector3(...p[i]))),
  );
  const at: Panel = (u, v) => {
    const p = rails[0].getPoint(u).lerp(rails[1].getPoint(u), v);
    return [s * p.x, p.y, p.z + (tail ? 1 : -1) * 0.017 * Math.sin(pi * v)];
  };
  const bands: [number, number, number[] | string][] = tail
    ? [
        [0, 0.24, "brake"],
        [0.24, 0.39, lens],
        [0.39, 0.51, amber],
        [0.51, 1, "brake"],
      ]
    : [
        [0, 0.16, steel],
        [0.16, 0.74, reflector],
        [0.74, 0.92, lens],
        [0.92, 1, steel],
      ];
  for (const [a, b, mat] of bands)
    surface(mat, 12, 2, (u: number, v: number) => at(u, mix(a, b, v)));
  for (const end of [0, 1])
    for (const horizontal of [false, true]) {
      const edge = (t: number) => (horizontal ? at(t, end) : at(end, t)),
        n = horizontal ? 12 : 5;
      surface(tail ? garnet : vinyl, n, 1, (u: number, v: number) => {
        const [x, y, z] = edge(u);
        return [
          x - s * 0.074 * v,
          y - 0.039 * v,
          z + (tail ? -1 : 1) * v * 0.083,
        ];
      });
      line(tail ? garnet : rubber, sample(edge, n), 0.012);
    }
  if (!tail) {
    line(
      lens,
      sample((t) => at(0.067 + 0.808 * t, 0.109 + 0.61 * t ** 5)),
      0.009,
    );
    line(
      amber,
      sample((t) => at(0.805 + 0.146 * t, 0.41), 4),
      0.018,
    );
  }
}

// A tapered opening with a radiused perimeter, grille bars and a bright lip.
function grille(
  kit: Kit,
  z: number,
  y: number,
  w: number,
  h: number,
  taper: number,
  n: number,
  vertical = false,
  bright = true,
) {
  const point: Panel = (u, v) => {
    const k = 2 * u - 1;
    return [
      k *
        (w / 2 +
          taper * (v - 0.5) -
          Math.min(h * 0.24, 0.068) * (2 * v - 1) ** 6),
      y + h * (v - 0.5),
      z - Math.sign(z) * 0.004 * k * k,
    ];
  };
  kit.surface(rubber, 14, 12, point, true);
  for (const i of [0, 1]) {
    kit.line(
      bright ? chrome : vinyl,
      sample((t) => point(i, t)),
      0.012,
    );
    kit.line(
      bright ? chrome : vinyl,
      sample((t) => point(t, i)),
      0.012,
    );
  }
  for (let i = 1; i <= n; i++) {
    const k = i / (n + 1);
    kit.line(
      vertical ? steel : graphite,
      sample((t) => {
        const [x, y, z] = vertical ? point(k, t) : point(t, k);
        return [x, y, z + Math.sign(z) * 0.006];
      }, 6),
      vertical ? 0.016 : 0.006,
    );
  }
}

function emblem(
  { line, disc, ring, surface }: Kit,
  name: Profile["name"],
  y: number,
  z: number,
) {
  const dir = Math.sign(z);
  if (name === "EvoIX") {
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * pi) / 3;
      const diamond = (x: number, dy: number): Point => [
        x * Math.cos(a) - dy * Math.sin(a),
        y + x * Math.sin(a) + dy * Math.cos(a),
        z,
      ];
      surface(chrome, 1, 1, (u: number, v: number) =>
        diamond(0.019 * (u - v), 0.032 * (u + v)),
      );
    }
    return;
  }
  if (name === "City") {
    // The slanted uprights and crossbar of the H, in its rounded frame.
    const frame: Point[] = [
      [0.034, y - 0.036, z],
      [0.046, y + 0.036, z],
      [-0.046, y + 0.036, z],
      [-0.034, y - 0.036, z],
      [0.034, y - 0.036, z],
    ];
    line(chrome, frame, 0.005);
    for (const s of sides)
      line(
        chrome,
        [
          [s * 0.014, y - 0.027, z + dir * 0.004],
          [s * 0.025, y + 0.027, z + dir * 0.004],
        ],
        0.007,
      );
    line(
      chrome,
      [
        [-0.018, y, z + dir * 0.004],
        [0.018, y, z + dir * 0.004],
      ],
      0.007,
    );
    return;
  }
  const toyota = name === "Corolla" || name === "Innova",
    hyundai = name === "Santro" || name === "Creta";
  if (hyundai || toyota || name === "Nano" || name === "Indica") {
    const oval = (w: number, h: number, dy = 0) =>
      line(
        chrome,
        sample(
          (t) => [
            w * Math.sin(2 * pi * t),
            y + dy + h * Math.cos(2 * pi * t),
            z,
          ],
          24,
        ),
        0.005,
      );
    oval(0.061, 0.039);
    if (toyota) {
      oval(0.014, 0.036);
      oval(0.05, 0.014, 0.013);
    } else if (hyundai) {
      for (const s of sides)
        line(
          chrome,
          [
            [s * 0.017 - 0.014, y - 0.027, z],
            [s * 0.017 + 0.014, y + 0.027, z],
          ],
          0.006,
        );
      line(
        chrome,
        [
          [-0.019, y - 0.004, z],
          [0.019, y + 0.004, z],
        ],
        0.006,
      );
    } else {
      for (const s of sides)
        line(
          chrome,
          [
            [s * 0.049, y + 0.015, z],
            [s * 0.016, y + 0.008, z],
            [s * 0.007, y - 0.009, z],
            [s * 0.005, y - 0.034, z],
          ],
          0.006,
        );
    }
    return;
  }
  if (name === "Octavia") {
    disc(vinyl, 0, y, z, 0.055, 0.012);
    ring(chrome, 0, y, z + dir * 0.006, 0.052, 0.005);
    const green = [0x62a74b, 0.36, 0.23];
    for (let i = 0; i < 3; i++)
      line(
        green,
        [
          [-0.033 + i * 0.012, y + 0.023, z + dir * 0.009],
          [0.002, y - 0.016, z + dir * 0.009],
          [0.034, y - 0.016, z + dir * 0.009],
        ],
        0.006,
      );
    return;
  }
  if (name === "Swift" || name === "WagonR" || name === "Esteem") {
    for (const s of sides)
      line(
        chrome,
        [
          [0.041 * s, y + 0.026 * s, z],
          [0.004 * s, y + 0.046 * s, z],
          [-0.034 * s, y + 0.024 * s, z],
          [0.031 * s, y - 0.019 * s, z],
        ],
        0.009,
      );
  } else {
    disc(vinyl, 0, y, z, 0.046, 0.014);
    ring(chrome, 0, y, z + dir * 0.008, 0.044, 0.005);
    for (const s of sides)
      line(
        chrome,
        [
          [s * 0.034, y + 0.014, z + dir * 0.011],
          [s * 0.009, y + 0.009, z + dir * 0.012],
          [s * 0.025, y - 0.025, z + dir * 0.011],
        ],
        0.006,
      );
  }
}

function interior(kit: Kit, spec: Profile) {
  const { box, ring, rod } = kit;
  const {
    eye: [x, y, z],
    seat,
    dash,
    trim,
    front,
    header,
    back,
    roof,
    width: w,
    rear,
  } = carLayouts[spec.name];
  const hide = [seat, 0.03, 0.85],
    pad = [dash, 0.06, 0.62],
    insert = [trim, 0.055, 0.66];
  const centre = spec.name === "Nano",
    dy = y - 1.225;
  const dashZ = z - 0.688;
  const top = spec.sections.find(([station]) => station === front)![1] - 0.037;
  box(
    pad,
    0,
    top - 0.127,
    (front + dashZ) / 2,
    2 * w - 0.16,
    0.254,
    dashZ - front + 0.018,
    0.036,
  );
  box(insert, 0, top - 0.113, dashZ, 2 * w - 0.143, 0.163, 0.088, 0.027);
  box(
    pad,
    centre ? 0 : x,
    top + 0.012,
    dashZ - 0.053,
    0.32,
    0.17,
    0.222,
    0.079,
  );
  box(vinyl, 0, top - 0.146, dashZ + 0.041, 0.259, 0.271, 0.077, 0.024);
  box(rubber, 0, dy + 0.392, (front + rear) / 2, w * 1.8, 0.105, rear - front);
  box(vinyl, 0, dy + 0.517, z, 0.172, 0.175, 0.822, 0.035);
  rod(steel, [0, dy + 0.58, z - 0.314], [0, dy + 0.742, z - 0.266], 0.015);
  box(rubber, 0, dy + 0.744, z - 0.263, 0.059, 0.058, 0.057, 0.026);
  const rows = [z + 0.219, Math.min(z + 1.005, rear - 0.342)];
  if (spec.name === "Scorpio" || spec.name === "Innova") rows.push(1.684);
  for (const s of sides) {
    const cx = s * x;
    box(
      pad,
      s * (w - 0.053),
      top - 0.195,
      (front + rear) / 2,
      0.054,
      0.39,
      rear - front - 0.439,
    );
    for (const row of rows) {
      const broad = row !== rows[0] && spec.name !== "Thar";
      const sw = broad ? w - 0.081 : w * 0.739,
        bx = broad ? s * sw * 0.5 : cx;
      box(hide, bx, dy + 0.586, row - 0.181, sw, 0.152, 0.481, 0.062);
      box(hide, bx, dy + 0.858, row, sw, 0.561, 0.146, 0.069, 0.154);
      box(
        insert,
        bx,
        dy + 0.863,
        row - 0.066,
        sw * 0.6,
        0.402,
        0.041,
        0.019,
        0.154,
      );
      for (const k of sides)
        rod(
          steel,
          [cx + k * 0.068, dy + 1.089, row + 0.03],
          [cx + k * 0.068, dy + 1.198, row + 0.049],
          0.008,
        );
      box(hide, cx, dy + 1.218, row + 0.054, 0.271, 0.157, 0.124, 0.052, 0.15);
    }
  }
  ring(rubber, x, dy + 0.913, z - 0.458, 0.166, 0.018, -0.39);
  box(vinyl, x, dy + 0.913, z - 0.458, 0.318, 0.048, 0.037, 0.015);
  box(pad, x, dy + 0.913, z - 0.458, 0.134, 0.1, 0.07, 0.031);
  rod(pad, [x, dy + 0.913, z - 0.458], [x, dy + 0.815, dashZ], 0.042);
  rod(
    vinyl,
    [0, roof - 0.116, header + 0.12],
    [0, roof - 0.208, header + 0.117],
    0.01,
  );
  box(rubber, 0, roof - 0.208, header + 0.117, 0.216, 0.061, 0.042, 0.017);
  box(
    pad,
    0,
    dy + 0.834,
    (back + rear) / 2,
    1.73 * w,
    0.117,
    rear - back + 0.084,
    0.03,
  );
}

// The GSR's exposed intercooler, pressed bonnet extractor and two-post wing.
function rallyTrim(kit: Kit, deck: Panel, fz: number, rz: number) {
  const { box, disc, ring, surface, line } = kit;
  grille(kit, fz - 0.009, 0.635, 0.808, 0.153, 0.048, 4, false, false);
  emblem(kit, "EvoIX", 0.639, fz - 0.026);
  grille(kit, fz - 0.009, 0.346, 0.987, 0.26, -0.047, 0, false, false);
  for (let i = 0; i < 10; i++)
    box(steel, 0, 0.243 + i * 0.019, fz - 0.017, 0.848, 0.009, 0.009);
  box(vinyl, 0, 0.171, fz + 0.019, 1.649, 0.052, 0.121, 0.018);
  for (const s of sides) {
    box(vinyl, s * 0.659, 0.349, fz - 0.002, 0.237, 0.265, 0.051, 0.025);
    for (let i = 0; i < 4; i++)
      box(
        graphite,
        s * 0.659,
        0.273 + 0.052 * i,
        fz - 0.032,
        0.22,
        0.014,
        0.023,
      );
    if (s < 0) {
      disc(rubber, -0.505, 0.501, fz - 0.018, 0.05, 0.03);
      ring(vinyl, -0.505, 0.501, fz - 0.037, 0.047, 0.009);
    }
    // Skirts and wing endplates follow the flare of each arch.
    box("paint", s * 0.845, 0.186, 0, 0.11, 0.117, 1.889, 0.025);
    box("paint", s * 0.661, 1.133, 1.972, 0.064, 0.347, 0.213, 0.027, 0.29);
    box("paint", s * 0.661, 1.291, 2.014, 0.072, 0.073, 0.321, 0.028, 0.08);
    for (let i = 0; i < 2; i++) {
      const x = s * (0.538 + 0.143 * i),
        r = i ? 0.096 : 0.065;
      disc(garnet, x, 0.744, rz - 0.025, r, 0.023);
      ring("brake", x, 0.744, rz - 0.01, r * 0.8, 0.013);
    }
  }
  box(graphite, 0, 1.287, 2.02, 1.331, 0.047, 0.21, 0.023, 0.11);
  box("brake", 0, 0.997, 2.125, 0.302, 0.024, 0.025, 0.008);
  const vent: Panel = (u, v) => {
    const [x, y, z] = deck(
      0.5 + (u - 0.5) * (0.488 - 0.096 * v),
      mix(-1.83, -1.503, v),
    );
    return [x, y + 0.009, z];
  };
  surface(rubber, 12, 7, vent);
  for (const k of [0, 1])
    line(
      "paint",
      sample((t) => vent(k, t)),
      0.016,
    );
  for (let i = 0; i <= 5; i++)
    line(
      graphite,
      sample((t) => vent(t, i / 5)),
      0.009,
    );
  box(vinyl, 0, 0.23, rz - 0.017, 1.19, 0.157, 0.089, 0.027);
  for (const x of [-0.35, -0.14, 0.14, 0.35])
    box(rubber, x, 0.2, rz - 0.008, 0.019, 0.113, 0.114);
  disc(steel, -0.488, 0.207, rz, 0.066, 0.125);
  disc(rubber, -0.488, 0.207, rz + 0.063, 0.056, 0.01);
}
export function detailing(
  kit: Kit,
  spec: Profile,
  screen: (s: number, u: number, v: number) => Point,
  deck: Panel,
) {
  const { name, sections } = spec;
  const { box, disc, ring, line, sign, rod } = kit;
  const nano = name === "Nano",
    swift = name === "Swift",
    thar = name === "Thar",
    scorpio = name === "Scorpio",
    wagon = name === "WagonR",
    esteem = name === "Esteem",
    evo = name === "EvoIX",
    santro = name === "Santro",
    indica = name === "Indica",
    octavia = name === "Octavia",
    corolla = name === "Corolla",
    innova = name === "Innova",
    city = name === "City",
    creta = name === "Creta",
    saloon = esteem || evo || octavia || corolla || city;
  const { roof, back } = carLayouts[name];
  const nose = sections[0][0],
    tail = sections.at(-1)![0];
  const [fw, rw, fy] = spec.bumpers;
  const fz = thar ? -1.985 : nose - 0.053,
    rz = tail + (thar ? 0.116 : 0.053);
  const bumper = thar ? vinyl : "paint";
  box(
    bumper,
    0,
    fy,
    fz + 0.151,
    fw,
    thar ? 0.266 : scorpio || creta ? 0.443 : nano ? 0.347 : 0.354,
    0.302,
    0.102,
  );
  box(bumper, 0, fy, rz - 0.134, rw, scorpio ? 0.416 : 0.312, 0.268, 0.095);
  box(
    rubber,
    0,
    fy - (scorpio || creta ? 0.205 : thar ? 0.124 : 0.159),
    fz + 0.098,
    fw - 0.155,
    0.058,
    0.152,
    0.023,
  );
  if (nano) {
    // Curved lower intake and the bonnet shut line between the swept lamps.
    const smile: Panel = (u, v) => {
      const k = 2 * u - 1;
      return [
        k * (0.397 + 0.045 * v),
        0.218 + 0.083 * v + 0.038 * k * k,
        fz - 0.011 + 0.006 * k * k,
      ];
    };
    kit.surface(rubber, 20, 4, smile);
    for (const h of [0, 0.48, 1])
      line(
        vinyl,
        sample((t) => smile(t, h)),
        0.009,
      );
    line(
      vinyl,
      sample((t) => deck(0.058 + 0.884 * t, -1.479 + 0.025 * (2 * t - 1) ** 2)),
      0.005,
    );
    for (const k of sides)
      line(
        "paint",
        sample((t) =>
          deck(0.5 + k * (0.31 + 0.101 * t), mix(-1.456, -1.132, t)),
        ),
        0.011,
      );
    disc(steel, 0, 0.168, rz - 0.023, 0.032, 0.115);
    disc(rubber, 0, 0.168, rz + 0.038, 0.024, 0.01);
    for (const k of sides) {
      box(vinyl, k * 0.351, 0.619, tail + 0.002, 0.237, 0.113, 0.027, 0.013);
      for (let i = -1; i <= 1; i++)
        box(
          "paint",
          k * 0.351,
          0.62 + 0.032 * i,
          tail + 0.017,
          0.245,
          0.012,
          0.019,
          0.005,
        );
    }
    grille(kit, rz + 0.009, 0.419, 0.993, 0.204, -0.126, 4, false, false);
    for (const s of sides)
      line(
        "paint",
        [
          [0, 0.229, rz + 0.018],
          [s * 0.068, 0.265, rz + 0.018],
          [s * 0.459, 0.265, rz + 0.018],
        ],
        0.019,
      );
    const [, y, z] = deck(0.5, -1.459);
    emblem(kit, name, y + 0.01, z - 0.026);
  } else if (evo) {
    rallyTrim(kit, deck, fz, rz);
  } else if (thar) {
    grille(kit, nose - 0.022, 0.918, 0.831, 0.442, 0.095, 6, true, false);
    box(steel, 0, 0.518, fz + 0.001, 0.96, 0.198, 0.068, 0.032);
    for (const s of sides) {
      box(vinyl, s * 0.778, 0.788, -1.762, 0.277, 0.307, 0.261, 0.048);
      box(amber, s * 0.798, 0.856, -1.898, 0.18, 0.064, 0.016, 0.008);
      box(lens, s * 0.798, 0.898, -1.898, 0.18, 0.02, 0.016, 0.008);
      disc("paint", s * 0.565, 0.97, nose, 0.159, 0.078);
      disc(rubber, s * 0.565, 0.97, nose - 0.043, 0.133, 0.021);
      disc(reflector, s * 0.565, 0.97, nose - 0.061, 0.109, 0.031);
      ring(chrome, s * 0.565, 0.97, nose - 0.079, 0.11, 0.009);
      disc(lens, s * 0.565, 0.97, nose - 0.082, 0.065, 0.009);
      for (let i = 0; i < 4; i++)
        box(
          rubber,
          s * 0.803,
          1.085,
          -1.231 + i * 0.047,
          0.027,
          0.122,
          0.023,
          0.009,
        );
      box(vinyl, s * 0.703, 1.159, -1.657, 0.079, 0.123, 0.043, 0.012);
    }
  } else if (spec.grille) {
    const [gy, width, height] = spec.grille;
    grille(
      kit,
      fz - 0.009,
      gy,
      width,
      height,
      swift ? 0.135 : 0.056,
      octavia ? 17 : scorpio ? 7 : swift ? 9 : 3,
      scorpio || octavia,
      !swift,
    );
    if (corolla || indica || santro)
      for (const dy of [-0.033, 0.033])
        box(
          chrome,
          0,
          gy + dy,
          fz - 0.023,
          corolla ? 0.736 : 0.587,
          0.014,
          0.018,
          0.004,
        );
    if (innova || city)
      // A deep chrome brow over the opening, which meets both lamps.
      box(
        chrome,
        0,
        gy + height * 0.43,
        fz - 0.021,
        width + 0.012,
        city ? 0.041 : 0.029,
        0.034,
        0.011,
      );
    if (creta) {
      for (let i = -1; i <= 1; i++)
        box(
          chrome,
          0,
          gy + i * 0.067,
          fz - 0.019,
          width * (0.93 + i * 0.049),
          0.027,
          0.024,
          0.009,
        );
      disc(vinyl, 0, gy, fz - 0.03, 0.071, 0.014);
      // Silver skid plates below the black lower bumpers.
      for (const z of [fz + 0.024, rz - 0.032]) {
        const dir = Math.sign(z);
        box(vinyl, 0, 0.351, z + dir * 0.004, 1.544, 0.131, 0.092, 0.033);
        box(steel, 0, 0.291, z + dir * 0.022, 0.802, 0.069, 0.083, 0.024);
      }
    }
    emblem(
      kit,
      name,
      gy + (swift ? 0.104 : octavia ? 0.095 : city ? 0.011 : 0),
      fz - 0.038,
    );
    if (!swift && !creta)
      grille(
        kit,
        fz - 0.007,
        scorpio ? 0.475 : innova ? 0.341 : 0.303,
        scorpio ? 1.063 : 0.885,
        scorpio ? 0.168 : 0.124,
        -0.064,
        3,
        false,
        false,
      );
    if (scorpio) {
      box("paint", 0, 1.195, -1.731, 0.676, 0.092, 0.454, 0.045, -0.102);
      box(rubber, 0, 1.177, -1.961, 0.554, 0.047, 0.029, 0.014);
    }
  }
  for (const s of sides) {
    const lamp = headlamps[name];
    if (lamp) {
      light(kit, s, lamp);
      const [a, b] = lamp[1],
        x = (s * (a[0] + b[0])) / 2,
        y = (a[1] + b[1]) / 2,
        z = (a[2] + b[2]) / 2 - 0.024;
      const r = nano || esteem || evo || octavia ? 0.057 : 0.068;
      const tilt = nano
        ? 0.66
        : santro
          ? 0.34
          : indica || corolla || innova || city || creta
            ? 0.42
            : wagon
              ? 0.24
              : 0.1;
      kit.add(
        lens,
        new T.CylinderGeometry(r, r, 0.022, 24)
          .rotateX(pi / 2 + tilt)
          .translate(x, y, z),
      );
      ring(swift || scorpio ? rubber : chrome, x, y, z - 0.009, r, 0.009, tilt);
      ring(steel, x, y, z - 0.016, r * 0.59, 0.004, tilt);
    }
    if (swift || scorpio) {
      const x = s * (swift ? 0.619 : 0.697);
      const y = swift ? 0.372 : 0.53;
      box(vinyl, x, y, fz + 0.008, 0.267, 0.172, 0.062, 0.03);
      for (let j = -1; j <= 1; j++)
        box(graphite, x, y + j * 0.037, fz - 0.026, 0.233, 0.011, 0.013);
      line(
        steel,
        [
          [x - s * 0.152, y - 0.046, fz - 0.036],
          [x - s * 0.117, y - 0.088, fz - 0.036],
          [x + s * 0.088, y - 0.088, fz - 0.036],
        ],
        0.009,
      );
    }
    if (!evo) {
      const x = s * (fw / 2 - (nano ? 0.147 : 0.159)),
        y = fy - (nano ? 0.019 : 0.029);
      box(
        vinyl,
        x,
        y,
        fz + 0.009,
        nano ? 0.126 : 0.213,
        nano ? 0.078 : 0.136,
        0.054,
        0.026,
      );
      disc(lens, x, y, fz - 0.038, nano ? 0.026 : 0.041, 0.019);
      ring(steel, x, y, fz - 0.047, nano ? 0.031 : 0.046, 0.005);
    }
    box(
      "brake",
      s * (rw * 0.5 - 0.133),
      fy - 0.039,
      rz + 0.006,
      0.111,
      0.029,
      0.014,
    );
    if (wagon || scorpio) {
      const x = wagon ? 0.663 : 0.804;
      kit.surface(garnet, 9, 5, (u: number, v: number) => [
        s * (x + (wagon ? 0.084 : 0.09) * Math.sin((u * pi) / 2)),
        (wagon ? 0.631 : 0.784) + 0.417 * v + 0.072 * u,
        tail + 0.038 - 0.165 * u ** 1.6,
      ]);
    }
    const rearLamp = tailLamps[name];
    if (rearLamp) light(kit, s, rearLamp, true);
    else if (indica) {
      // The Indica's tall lamps follow the outer edges of the rear glass.
      const stack: Panel = (u, v) => {
        const t = Math.max(0, (v - 0.42) / 0.58);
        const [x, y, z] = screen(1, 0.5 + s * 0.5, t * 0.945);
        return [
          x + s * (0.124 * u - 0.105 + 0.027 * Math.sin(pi * v)),
          y - 0.258 * Math.max(0, 1 - v / 0.42),
          z + 0.093 * (1 - t) ** 3 + 0.019 - 0.057 * u * u,
        ];
      };
      for (const [lo, hi, mat] of [
        [0, 0.22, "brake"],
        [0.22, 0.38, lens],
        [0.38, 0.5, amber],
        [0.5, 1, "brake"],
      ] as const)
        kit.surface(mat, 6, 8, (u: number, v: number) =>
          stack(u, mix(lo, hi, v)),
        );
      for (const k of [0, 1]) {
        line(
          garnet,
          sample((t) => stack(k, t)),
          0.011,
        );
        kit.surface(garnet, 12, 1, (u: number, v: number) => {
          const [x, y, z] = stack(k, u);
          return [x - s * 0.026 * v, y, z - 0.124 * v];
        });
      }
    } else if (swift || esteem) {
      light(
        kit,
        s,
        swift
          ? [
              [
                [0.448, 0.845, 1.912],
                [0.488, 1.014, 1.908],
              ],
              [
                [0.627, 0.811, 1.906],
                [0.619, 1.049, 1.883],
              ],
              [
                [0.765, 0.821, 1.825],
                [0.765, 1.077, 1.824],
              ],
              [
                [0.851, 0.939, 1.664],
                [0.848, 1.101, 1.646],
              ],
              [
                [0.871, 1.087, 1.526],
                [0.869, 1.117, 1.53],
              ],
            ]
          : [
              [
                [0.461, 0.577, 2.031],
                [0.505, 0.796, 2.031],
              ],
              [
                [0.666, 0.577, 2.026],
                [0.659, 0.802, 2.026],
              ],
              [
                [0.757, 0.595, 1.939],
                [0.762, 0.801, 1.924],
              ],
            ],
        true,
      );
    } else if (nano) {
      // Lamps climb either side of the backlight and tuck into its rake.
      const at: Panel = (u, v) => {
        const t = Math.max(0, (v - 0.46) / 0.54);
        return [
          s *
            (0.502 +
              0.12 * u +
              0.016 * Math.sin(v * pi) +
              0.052 * t * (1 - u) +
              0.016 * t -
              0.021 * t ** 5),
          0.68 + 0.758 * v,
          1.529 - 0.028 * u ** 2 - 0.146 * t - 0.192 * t * t,
        ];
      };
      for (const [lo, hi, mat] of [
        [0, 0.23, "brake"],
        [0.23, 0.43, lens],
        [0.43, 0.53, amber],
        [0.53, 1, "brake"],
      ] as const)
        kit.surface(mat, 5, 8, (u: number, v: number) => at(u, mix(lo, hi, v)));
      for (const k of [0, 1]) {
        line(
          garnet,
          sample((v) => at(k, v)),
          0.009,
        );
        kit.surface(garnet, 10, 1, (v: number, t: number) => {
          const [x, y, z] = at(k, v);
          return [x + s * t * (k ? 0.047 : -0.041), y, z - 0.108 * t];
        });
      }
    } else {
      const x = s * (wagon ? 0.591 : thar ? 0.677 : 0.743),
        y = thar ? 0.95 : wagon ? 0.841 : 0.994;
      const w = thar ? 0.194 : 0.132,
        h = thar ? 0.236 : 0.419;
      box(rubber, x, y, tail + 0.014, w + 0.027, h + 0.028, 0.091, 0.032);
      box("brake", x, y, tail + 0.047, w, h, 0.053, 0.022);
      box(lens, x, y, tail + 0.073, w * 0.87, h * 0.238, 0.019, 0.009);
      box(
        amber,
        x,
        y + h * 0.184,
        tail + 0.072,
        w * 0.87,
        h * 0.116,
        0.019,
        0.009,
      );
      if (scorpio)
        line(
          garnet,
          sample((t) => screen(1, 0.5 + 0.475 * s, t)),
          0.042,
        );
    }
  }
  if (!nano && !thar && !evo) {
    const y = scorpio ? 0.407 : 0.248;
    box(vinyl, 0, y, rz - 0.004, rw * 0.762, 0.064, 0.043, 0.018);
    disc(steel, -0.469, y - 0.053, rz - 0.026, 0.038, 0.109);
    disc(rubber, -0.469, y - 0.053, rz + 0.033, 0.029, 0.01);
  }
  if (!spec.hatch) {
    // Reuse the trail rim and tyre, without attaching a fifth wheel pivot.
    const spare = wheel("trail", false)
      .clone()
      .scale(0.388, 0.388, 0.388)
      .rotateY(-pi / 2)
      .translate(0, 1.119, 1.825);
    // Its vertex colours and PBR coordinates are already packed.
    kit.add("trim", spare);
    sign(name, 0.506, 1.092, tail + 0.014, 0.146, 0.038);
  } else {
    emblem(
      kit,
      name,
      spec.garnish
        ? spec.garnish[0]
        : nano
          ? 0.91
          : esteem
            ? 0.811
            : saloon
              ? 0.872
              : santro || indica
                ? 0.916
                : swift
                  ? 0.884
                  : 0.974,
      tail + 0.024,
    );
    if (!nano)
      box(
        wagon || saloon || spec.garnish ? chrome : vinyl,
        0,
        spec.garnish
          ? spec.garnish[1]
          : saloon
            ? 0.789
            : indica || santro
              ? 0.826
              : swift
                ? 0.776
                : 0.893,
        tail + 0.025,
        spec.garnish
          ? spec.garnish[2]
          : wagon
            ? 0.948
            : octavia || corolla
              ? 0.817
              : 0.351,
        0.036,
        0.058,
        0.016,
      );
    const [edge, shut] = spec.hatch;
    line(
      vinyl,
      [
        [-edge, shut + 0.216, tail + 0.003],
        [-edge, shut + 0.041, tail + 0.003],
        [-edge + 0.059, shut, tail + 0.003],
        [edge - 0.059, shut, tail + 0.003],
        [edge, shut + 0.041, tail + 0.003],
        [edge, shut + 0.216, tail + 0.003],
      ],
      0.004,
    );
    sign(
      name,
      edge - 0.123,
      nano ? 0.769 : shut + 0.081,
      tail + 0.01,
      0.173,
      0.039,
    );
  }
  const [frontY, rearY] = spec.plateHeight;
  for (const s of sides) {
    const y = s < 0 ? frontY : rearY,
      z = s < 0 ? fz - 0.053 : nano || thar ? rz + 0.04 : tail + 0.04;
    const x = evo && s < 0 ? 0.55 : 0;
    box(rubber, x, y, z - s * 0.028, 0.461, 0.125, 0.054, 0.009);
    sign(
      "plate" + spec.plate,
      x,
      y,
      z + s * 0.002,
      0.443,
      0.108,
      s < 0 ? pi : 0,
    );
  }
  if (saloon && !evo && !esteem) {
    const [, y, z] = screen(1, 0.5, 0.108);
    box(vinyl, 0, y, z - 0.029, 0.327, 0.061, 0.106, 0.021);
    box("brake", 0, y, z + 0.028, 0.276, 0.034, 0.019, 0.007);
  }
  if (!saloon) {
    const [, y, z] = screen(1, 0.5, 0.897);
    box(vinyl, 0, y, z - 0.026, 0.319, 0.055, 0.073, 0.016);
    box("brake", 0, y, z + 0.014, 0.267, 0.029, 0.019);
    if (nano) {
      for (let i = 1; i <= 6; i++)
        line(
          [0x6f4932, 0.1, 0.32],
          sample((t) => screen(1, 0.104 + t * 0.792, 0.088 + i * 0.108)),
          0.0019,
        );
      box(
        "paint",
        0,
        roof - 0.128,
        back + 0.016,
        1.08,
        0.051,
        0.164,
        0.023,
        0.17,
      );
    } else if (!thar)
      box(
        "paint",
        0,
        roof - (swift || santro || indica ? 0.114 : 0.069),
        back + 0.039,
        1.194,
        0.056,
        0.202,
        0.026,
      );
    if (!nano && !thar)
      line(
        rubber,
        sample((t) => screen(1, 0.497 + 0.319 * t, 0.099 + t * 0.056)),
        0.011,
      );
    if (swift || wagon || scorpio || innova || creta)
      rod(
        rubber,
        [0, roof - 0.061, back - 0.246],
        [0, roof + 0.119, back - 0.073],
        0.006,
      );
  }
  interior(kit, spec);
}
