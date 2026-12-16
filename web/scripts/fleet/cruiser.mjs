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
} from "./body.mjs";
import { samples } from "./coach.mjs";

const black = [0x171925, 0.33, 0.26],
  cast = [0x49494b, 0.58, 0.41],
  alloy = [0xb8baba, 0.57, 0.36],
  leather = [0x322c2a, 0.02, 0.76],
  trim = [0x826755, 0.09, 0.52];
const front = -0.745,
  rear = 0.745,
  tyreF = 0.297,
  tyreR = 0.308;

// The front disc and the rear drum carry different lacing patterns, wheel
// diameters and tyre sections. Both spin about local X.
function wheel({ part, add, rod, root }, leading) {
  const radius = leading ? tyreF : tyreR,
    rim = leading ? 0.216 : 0.191;
  const w = leading ? 0.045 : 0.065;
  const m = part(leading ? "WheelF_Cruiser" : "WheelR_Cruiser", () => {
    function revolve(mat, profile) {
      add(
        mat,
        new T.LatheGeometry(
          profile.map((p) => new T.Vector2(...p)),
          40,
        ).rotateZ(-pi / 2),
      );
    }
    revolve(
      [0x1d1c1e, 0.01, 0.82],
      [
        [rim, -w * 0.66],
        [radius - 0.048, -w],
        [radius - 0.018, -w * 0.83],
        [radius - 0.004, -w * 0.45],
        [radius, 0],
        [radius - 0.004, w * 0.45],
        [radius - 0.018, w * 0.83],
        [radius - 0.048, w],
        [rim, w * 0.66],
      ],
    );
    for (const s of sides) {
      revolve(chrome, [
        [rim + 0.009, s * w * 0.69],
        [rim - 0.008, s * w * 0.73],
        [rim - 0.021, s * w * 0.37],
        [rim - 0.021, 0],
      ]);
      revolve(cast, [
        [radius - 0.025, s * w * 0.94],
        [radius - 0.021, s * w * 0.92],
      ]);
      for (let j = 0; j < 18; j++) {
        const angle = (j * pi) / 9 + s * 0.056;
        const point = (x, r, a) => [s * x, r * Math.cos(a), r * Math.sin(a)];
        rod(
          chrome,
          point(0.036, 0.045, angle + (j % 2 ? 0.42 : -0.42)),
          point(0.008, rim - 0.014, angle),
          0.0026,
          5,
        );
      }
      for (let j = 0; j < 36; j++)
        add(
          rubber,
          new T.BoxGeometry(w * 0.77, 0.004, 0.008)
            .rotateY(s * 0.47)
            .rotateZ(-s * 0.288)
            .translate(s * w * 0.457, radius - 0.009, 0)
            .rotateX((j * pi) / 18),
        );
    }
    const hub = leading ? 0.05 : 0.085;
    revolve(alloy, [
      [0, -0.064],
      [hub, -0.059],
      [hub, 0.059],
      [0, 0.064],
    ]);
    if (leading) {
      revolve(steel, [
        [0.031, 0.061],
        [0.14, 0.061],
        [0.14, 0.067],
        [0.041, 0.067],
      ]);
      for (let j = 0; j < 30; j++) {
        add(
          cast,
          new T.CircleGeometry(0.004, 7)
            .rotateY(pi / 2)
            .translate(0.0675, 0.126, 0)
            .rotateX((j * pi) / 15),
        );
        if (j % 3 === 0)
          add(
            vinyl,
            new T.CircleGeometry(0.014, 8)
              .rotateY(pi / 2)
              .translate(0.0675, 0.086, 0)
              .rotateX((j * pi) / 15),
          );
      }
    }
  });
  m.position.set(0, radius, leading ? front : rear);
  root.add(m);
}

function mudguard({ surface, line }, z, r, w, a, b) {
  const arc = (u, v) => {
    const t = a + (b - a) * u,
      k = 2 * v - 1;
    return [
      w * k,
      r + (r + 0.039 - 0.022 * k * k) * Math.cos(t),
      z + (r + 0.039 - 0.022 * k * k) * Math.sin(t),
    ];
  };
  surface(black, 36, 8, arc);
  for (const v of [0, 1])
    line(
      black,
      samples(30, (t) => arc(t, v)),
      0.006,
    );
}

function fork(kit) {
  const { part, rod, add, box, line, disc, ring, surface, root } = kit;
  const stem = part("Fork", () => {
    mudguard(kit, front, tyreF, 0.066, -0.71, 1.646);
    for (const s of sides) {
      const x = s * 0.094;
      const leg = (y) => [x, y, front + (y - tyreF) * 0.625];
      rod(alloy, leg(0.273), leg(0.603), 0.031, 12);
      rod(chrome, leg(0.579), leg(0.96), 0.021, 12);
      for (const y of [0.566, 0.592, 0.846, 0.927])
        rod(cast, leg(y), leg(y + 0.021), 0.033, 10);
      rod(steel, [s * 0.097, 0.338, -0.73], [s * 0.058, 0.512, -0.538], 0.009);
      rod(alloy, [0, tyreF, front], [s * 0.13, tyreF, front], 0.018, 8);
      add(
        steel,
        new T.CylinderGeometry(0.024, 0.024, 0.018, 6)
          .rotateZ(pi / 2)
          .translate(s * 0.127, tyreF, front),
      );
      line(
        chrome,
        [
          [s * 0.038, 0.925, -0.349],
          [s * 0.077, 1.008, -0.291],
          [s * 0.126, 1.077, -0.252],
          [s * 0.233, 1.077, -0.215],
          [s * 0.399, 1.047, -0.174],
        ],
        0.014,
      );
      rod(
        rubber,
        [s * 0.261, 1.073, -0.208],
        [s * 0.391, 1.049, -0.175],
        0.021,
        12,
      );
      rod(
        chrome,
        [s * 0.391, 1.049, -0.175],
        [s * 0.403, 1.047, -0.172],
        0.021,
      );
      box(cast, s * 0.234, 1.072, -0.215, 0.056, 0.069, 0.067, 0.012);
      box(redButton, s * 0.234, 1.079, -0.179, 0.023, 0.022, 0.009);
      line(
        chrome,
        [
          [s * 0.226, 1.083, -0.23],
          [s * 0.253, 1.061, -0.287],
          [s * 0.388, 1.028, -0.247],
        ],
        0.006,
      );
      line(
        chrome,
        [
          [s * 0.215, 1.094, -0.215],
          [s * 0.239, 1.198, -0.232],
          [s * 0.348, 1.244, -0.248],
        ],
        0.008,
      );
      box(chrome, s * 0.339, 1.259, -0.246, 0.135, 0.086, 0.046, 0.023);
      box(
        [0x94a7b3, 0.84, 0.098],
        s * 0.339,
        1.259,
        -0.22,
        0.121,
        0.072,
        0.01,
        0.004,
      );
      line(
        rubber,
        [
          [s * 0.211, 1.043, -0.215],
          [s * 0.107, 0.994, -0.222],
          [s * 0.067, 0.914, -0.238],
          [s * 0.097, 0.831, -0.426],
        ],
        0.006,
      );
      rod(
        chrome,
        [s * 0.076, 0.793, -0.498],
        [s * 0.173, 0.793, -0.498],
        0.013,
      );
      disc(chrome, s * 0.171, 0.793, -0.506, 0.041, 0.089);
      disc(amber, s * 0.171, 0.793, -0.554, 0.034, 0.018);
    }
    box(cast, 0.093, 0.371, -0.65, 0.062, 0.109, 0.061, 0.016, -0.55);
    for (const y of [0.825, 0.921])
      box(cast, 0, y, front + 0.625 * (y - tyreF), 0.245, 0.042, 0.082, 0.014);
    // Deep chrome headlamp bucket and fluted lens.
    add(
      chrome,
      new T.SphereGeometry(1, 24, 14)
        .scale(0.107, 0.107, 0.143)
        .translate(0, 0.869, -0.526),
    );
    disc(chrome, 0, 0.869, -0.601, 0.109, 0.083);
    disc(lens, 0, 0.869, -0.649, 0.095, 0.016);
    ring(chrome, 0, 0.869, -0.654, 0.099, 0.009);
    for (let j = -4; j <= 4; j++)
      box(
        steel,
        j * 0.019,
        0.869,
        -0.658,
        0.0018,
        2 * Math.sqrt(0.091 ** 2 - (j * 0.019) ** 2),
        0.002,
      );
    const screen = (u, v) => {
      const k = 2 * u - 1;
      return [
        k * (0.194 - 0.038 * v ** 4),
        0.945 + 0.39 * v - 0.041 * k * k * v ** 4,
        -0.627 + 0.218 * v + 0.051 * k * k,
      ];
    };
    surface("glass", 16, 12, screen);
    for (const s of sides) {
      line(
        chrome,
        samples(10, (v) => screen(0.5 + s * 0.322, 0.39 * v)),
        0.009,
      );
      rod(
        steel,
        [s * 0.102, 0.87, -0.403],
        screen(0.5 + s * 0.322, 0.125),
        0.008,
      );
      line(
        steel,
        samples(12, (v) => screen(s > 0 ? 1 : 0, v)),
        0.0025,
      );
    }
    line(
      chrome,
      samples(16, (u) => screen(u, 0.113)),
      0.009,
    );
    // Instrument pod points back towards the rider.
    add(
      chrome,
      new T.CylinderGeometry(0.076, 0.066, 0.085, 28)
        .rotateX(0.62)
        .translate(0, 1.012, -0.338),
    );
    ring(rubber, 0, 1.048, -0.312, 0.071, 0.007, -0.951);
  });
  stem.geometry.translate(0, -tyreF, -front);
  stem.position.set(0, tyreF, front);
  root.add(stem);
}
const redButton = [0xa7281c, 0.07, 0.35];

export function cruiser() {
  const kit = body("Avenger", 0x171928, {
    model: "Avenger",
    bike: true,
    riderPose: "cruiser",
    halfWidth: 0.405,
    wheelbase: rear - front,
    mass: 238,
  });
  const { root, part, surface, sign, box, add, line, disc, rod, finish } = kit;
  wheel(kit, true);
  wheel(kit, false);
  fork(kit);
  mudguard(kit, rear, tyreR, 0.093, -0.671, 1.206);
  // Longitudinal oval sections shape the teardrop tank and stepped saddle.
  const skin = (mat, rows) => {
    const curve = (dim) =>
      new T.CatmullRomCurve3(
        rows.map(([z, y, w, h]) =>
          dim ? new T.Vector3(w, h, 0) : new T.Vector3(z, y, 0),
        ),
        false,
        "catmullrom",
      );
    const centre = curve(false),
      size = curve(true);
    const point = (u, v) => {
      const { x: z, y } = centre.getPoint(v),
        { x: w, y: h } = size.getPoint(v);
      return [w * Math.cos(2 * pi * u), y + h * Math.sin(2 * pi * u), z];
    };
    surface(mat, 32, 36, point);
    return point;
  };
  const tank = skin("paint", [
    [-0.414, 0.773, 0.021, 0.056],
    [-0.354, 0.8, 0.134, 0.112],
    [-0.248, 0.817, 0.186, 0.135],
    [-0.119, 0.801, 0.182, 0.118],
    [0.024, 0.765, 0.134, 0.078],
    [0.112, 0.736, 0.076, 0.053],
    [0.143, 0.721, 0.008, 0.011],
  ]);
  const saddle = skin(leather, [
    [0.036, 0.695, 0.046, 0.036],
    [0.115, 0.688, 0.122, 0.058],
    [0.257, 0.664, 0.161, 0.073],
    [0.381, 0.681, 0.166, 0.061],
    [0.512, 0.756, 0.132, 0.067],
    [0.731, 0.773, 0.13, 0.06],
    [0.866, 0.773, 0.102, 0.052],
    [0.907, 0.768, 0.016, 0.016],
  ]);
  for (const s of sides) {
    const stripe = (u, v) => {
      const t = 0.171 + 0.64 * u;
      const a =
        0.052 +
        0.113 * Math.cos(u * 2.56) -
        0.176 * Math.exp(-u * 14) +
        v * (0.0005 + 0.047 * Math.sin(pi * u));
      const [x, y, z] = tank(a, t);
      return [s * (x + 0.002), y + 0.002, z];
    };
    surface(chrome, 28, 2, stripe);
    line(
      [0xa18c63, 0.46, 0.34],
      samples(24, (u) => stripe(u, 0)),
      0.002,
    );
    line(
      trim,
      samples(32, (t) => saddle(s < 0 ? 0.396 : 0.104, t)),
      0.0028,
    );
    // Twin down tubes, rear subframe, swingarm and forward-mounted controls.
    line(
      black,
      [
        [s * 0.067, 0.847, -0.363],
        [s * 0.112, 0.534, -0.319],
        [s * 0.108, 0.249, -0.185],
        [s * 0.102, 0.217, -0.086],
        [s * 0.102, 0.217, 0.204],
        [s * 0.118, 0.57, 0.389],
        [s * 0.045, 0.822, -0.34],
      ],
      0.024,
    );
    line(
      black,
      [
        [s * 0.11, 0.264, 0.247],
        [s * 0.103, 0.647, 0.576],
        [s * 0.106, 0.721, 0.858],
      ],
      0.018,
    );
    rod(cast, [s * 0.107, 0.303, 0.216], [s * 0.099, tyreR, rear], 0.029, 10);
    for (const [z, y] of [
      [-0.248, 0.265],
      [0.387, 0.347],
    ]) {
      rod(chrome, [s * 0.091, y, z], [s * 0.257, y, z], 0.014);
      rod(rubber, [s * 0.174, y, z], [s * 0.251, y, z], 0.022, 10);
    }
    line(
      chrome,
      [
        [s * 0.082, 0.514, -0.314],
        [s * 0.256, 0.511, -0.314],
        [s * 0.28, 0.472, -0.314],
        [s * 0.272, 0.299, -0.268],
        [s * 0.087, 0.273, -0.262],
      ],
      0.016,
    );
    box(black, s * 0.109, 0.545, 0.31, 0.084, 0.162, 0.361, 0.039, -0.08);
    box(chrome, s * 0.152, 0.556, 0.312, 0.012, 0.051, 0.254, 0.006);
    sign("cruise", s * 0.16, 0.556, 0.312, 0.201, 0.042, (s * pi) / 2);
    const shock = (t) => [s * 0.133, 0.323 + 0.341 * t, 0.728 - 0.171 * t];
    rod(chrome, shock(0), shock(1), 0.022, 12);
    rod(steel, shock(0.71), shock(0.97), 0.036, 12);
    line(
      alloy,
      samples(108, (t) => {
        const [x, y, z] = shock(0.075 + 0.668 * t);
        return [
          x + 0.033 * Math.cos(18 * pi * t),
          y + 0.014 * Math.sin(18 * pi * t),
          z + 0.029 * Math.sin(18 * pi * t),
        ];
      }),
      0.006,
    );
    line(
      chrome,
      [
        [s * 0.155, 0.678, 0.508],
        [s * 0.141, 0.695, 0.837],
        [s * 0.106, 0.772, 0.934],
        [s * 0.091, 0.966, 1.008],
      ],
      0.019,
    );
    rod(chrome, [s * 0.135, 0.694, 0.824], [s * 0.103, 0.681, 0.939], 0.012);
    disc(chrome, s * 0.149, 0.61, 0.989, 0.042, 0.088);
    disc(amber, s * 0.149, 0.61, 1.036, 0.038, 0.014);
  }
  box(leather, 0, 0.949, 0.983, 0.23, 0.169, 0.079, 0.036, 0.203);
  box(chrome, 0, 0.955, 1.018, 0.185, 0.108, 0.021, 0.01, 0.203);
  box(vinyl, 0, 0.639, 1, 0.192, 0.116, 0.126, 0.038);
  box("brake", 0, 0.651, 1.062, 0.173, 0.077, 0.036, 0.018);
  box(rubber, 0, 0.499, 1.066, 0.224, 0.236, 0.031, 0.011, 0.204);
  sign("plate15", 0, 0.518, 1.104, 0.216, 0.078);
  // Oil-cooled single, cooling fins, right-side crankcase and exhaust shield.
  box(cast, 0, 0.372, 0.045, 0.289, 0.224, 0.354, 0.065);
  box(vinyl, 0, 0.568, -0.086, 0.183, 0.261, 0.164, 0.029, -0.19);
  for (let j = 0; j < 12; j++)
    box(
      j % 4 === 3 ? steel : cast,
      0,
      0.448 + j * 0.019,
      -0.062 - j * 0.004,
      0.202,
      0.009,
      0.191,
      0.004,
      -0.19,
    );
  for (const s of sides) {
    for (const [r, x, m] of [
      [0.104, 0.132, alloy],
      [0.08, 0.157, steel],
      [0.039, 0.173, chrome],
    ])
      add(
        m,
        new T.CylinderGeometry(r, r, 0.033, 24)
          .rotateZ(pi / 2)
          .translate(s * x, 0.363, 0.068),
      );
    for (let j = 0; j < 7; j++)
      add(
        chrome,
        new T.CylinderGeometry(0.006, 0.006, 0.014, 6)
          .rotateZ(pi / 2)
          .translate(
            s * 0.155,
            0.363 + 0.091 * Math.cos((2 * pi * j) / 7),
            0.068 + 0.091 * Math.sin((2 * pi * j) / 7),
          ),
      );
    line(
      rubber,
      [
        [s * 0.091, 0.639, -0.053],
        [s * 0.12, 0.668, -0.087],
        [s * 0.12, 0.514, -0.191],
        [s * 0.091, 0.42, -0.084],
      ],
      0.008,
    );
  }
  line(
    chrome,
    [
      [0.07, 0.582, -0.124],
      [0.106, 0.557, -0.257],
      [0.134, 0.456, -0.304],
      [0.141, 0.229, -0.191],
      [0.143, 0.192, -0.094],
      [0.143, 0.192, 0.343],
    ],
    0.024,
  );
  const pipe = (z, y, r, R, d, m) =>
    add(
      m,
      new T.CylinderGeometry(R, r, d, 26)
        .rotateX(pi / 2 - 0.148)
        .translate(0.155, y, z),
    );
  pipe(0.579, 0.242, 0.029, 0.071, 0.721, chrome);
  pipe(0.781, 0.272, 0.063, 0.069, 0.339, alloy);
  pipe(0.947, 0.297, 0.051, 0.05, 0.024, vinyl);
  pipe(0.966, 0.301, 0.026, 0.026, 0.022, rubber);
  // Chain drive on the left.
  for (const y of [0.24, 0.395])
    rod(cast, [-0.107, y, 0.153], [-0.107, y, 0.741], 0.01);
  add(
    chrome,
    new T.CylinderGeometry(0.044, 0.05, 0.026, 22).translate(0, 0.951, -0.238),
  );
  root.add(
    part("Stand", () => {
      rod(steel, [-0.078, 0.278, 0.198], [-0.24, 0.016, 0.372], 0.012);
      box(vinyl, -0.237, 0.012, 0.373, 0.056, 0.024, 0.084, 0.006);
    }),
  );
  const bike = finish();
  const bars = bike.getObjectByName("Fork");
  const screen = bike.getObjectByName("Avenger_glass");
  screen.material = screen.material.clone();
  screen.material.name = "CruiserScreen";
  screen.material.opacity = 0.235;
  bars.attach(screen);
  // The speedometer and its needle travel with the handlebar assembly.
  const face = new T.Mesh(
    kit.decal("dial", new T.CircleGeometry(0.067, 40)),
    bike.getObjectByName("Avenger_print").material,
  );
  face.name = "CruiserDial";
  face.position.set(0, 1.052, -0.309);
  face.rotation.x = -0.951;
  const needle = part("CruiserNeedle", () => {
    box(redButton, 0, 0.022, 0.003, 0.004, 0.058, 0.003);
    disc(chrome, 0, 0, 0.005, 0.008, 0.006);
  });
  needle.rotation.z = 2.3;
  face.add(needle);
  bars.attach(face);
  return bike;
}
