import * as T from "three";
import {
  body,
  wheels,
  sides,
  mix,
  pi,
  steel,
  chrome,
  vinyl,
  rubber,
  amber,
  lens,
  cream,
} from "./body.mjs";
import { samples, lowerBody, windowPanel, wipers } from "./coach.mjs";

export function padmini() {
  const axles = [-1.322, 1.018],
    radius = 0.306;
  const kit = body("Padmini", 0x279fae, {
    model: "Padmini",
    halfWidth: 0.732,
    wheelbase: 2.34,
    mass: 895,
    doorZ: -0.36,
    doorCuts: [-0.799, 0.096, 0.979],
  });
  const { box, rod, disc, ring, line, surface, sign, add, finish } = kit;
  const nose = -1.91,
    tail = 1.917,
    front = -0.903,
    header = -0.598,
    back = 0.824,
    rear = 1.192;
  const { deck, side, section } = lowerBody(kit, {
    axles,
    radius,
    sill: 0.206,
    front,
    rear,
    roll: 0.053,
    crown: 0.034,
    lip: 0.061,
    sections: [
      [nose, 0.817, 0.645],
      [-1.842, 0.894, 0.702],
      [-1.63, 0.918, 0.718],
      [-1.322, 0.935, 0.724],
      [front, 0.952, 0.728],
      [-0.45, 0.945, 0.731],
      [0.096, 0.943, 0.732],
      [0.76, 0.942, 0.731],
      [rear, 0.944, 0.73],
      [1.68, 0.924, 0.721],
      [1.858, 0.91, 0.705],
      [tail, 0.871, 0.664],
    ],
  });
  const roof = (z) => 1.419 - 0.037 * ((z - 0.115) / 0.713) ** 4;
  const pane = (s, z, h, v) => [
    s * mix(section(z).z - 0.053, 0.604, v),
    mix(section(z).y, roof(h), v),
    mix(z, h, v),
  ];
  surface(
    "paint",
    20,
    22,
    (u, v) => {
      const k = 2 * u - 1;
      return [
        0.604 * k,
        roof(mix(header, back, v)) + 0.04 * (1 - k * k),
        mix(header, back, v),
      ];
    },
    true,
  );
  for (const s of sides) {
    const z = s < 0 ? front : rear,
      h = s < 0 ? header : back;
    const screen = (u, v) => {
      const [x, y, q] = pane(1, z, h, v),
        k = 2 * u - 1;
      return [
        x * k,
        y + (0.034 + 0.006 * v) * (1 - k * k),
        q + 0.048 * s * (1 - k * k) * Math.sin(pi * v),
      ];
    };
    windowPanel(kit, screen, {
      left: 0.036,
      right: 0.036,
      top: 0.083,
      bottom: 0.06,
      bright: true,
      bead: 0.017,
    });
    if (s < 0) wipers(kit, screen);
    const breaks = [
      [front, header],
      [0.096, 0.104],
      [rear, back],
    ];
    for (const i of [0, 1]) {
      const [a, b] = breaks[i],
        [c, d] = breaks[i + 1];
      const glass = (u, v) => pane(s, mix(a, c, u), mix(b, d, u), v);
      windowPanel(kit, glass, {
        left: 0.043,
        right: i ? 0.178 : 0.049,
        bottom: 0.053,
        top: 0.084,
        bead: 0.012,
        bright: true,
      });
      if (!i)
        line(
          chrome,
          samples(12, (t) => glass(mix(0.311, 0.119, t), 0.055 + 0.854 * t)),
          0.013,
        );
    }
    for (const [z, h] of breaks)
      line(
        "paint",
        samples(10, (v) => pane(s, z, h, v)),
        0.025,
      );
    line(
      chrome,
      samples(22, (t) => pane(s, mix(front, rear, t), mix(header, back, t), 1)),
      0.011,
    );
    // The long rub strip runs through the front and rear wings.
    const moulding = samples(44, (t) => {
      const z = mix(-1.818, 1.845, t);
      return [s * (section(z).z + 0.004), 0.771 - 0.036 * (2 * t - 1) ** 4, z];
    });
    line(rubber, moulding, 0.016);
    line(
      chrome,
      moulding.map(([x, y, z]) => [x + s * 0.01, y + 0.006, z]),
      0.009,
    );
    if (s > 0)
      line(
        chrome,
        samples(16, (u) => deck(0.5, mix(nose + 0.04, front - 0.023, u))),
        0.005,
      );
    line(
      vinyl,
      samples(16, (u) =>
        deck(0.5 + s * 0.385, mix(rear + 0.04, tail - 0.012, u)),
      ),
      0.004,
    );
    for (const cut of kit.root.userData.doorCuts)
      line(
        vinyl,
        samples(16, (t) => side(s, cut, t)),
        0.004,
      );
    for (const k of [0.096, 0.979]) {
      const z = k - 0.134;
      box(vinyl, s * 0.73, 0.847, z, 0.016, 0.037, 0.149, 0.008);
      box(chrome, s * 0.748, 0.855, z, 0.031, 0.024, 0.16, 0.011);
      rod(
        chrome,
        [s * 0.728, 0.82, z + 0.055],
        [s * 0.75, 0.82, z + 0.055],
        0.011,
      );
    }
    box(chrome, s * 0.725, 0.247, -0.139, 0.015, 0.032, 1.608, 0.007);
    rod(chrome, [s * 0.679, 0.948, -0.574], [s * 0.812, 1.048, -0.563], 0.011);
    disc(chrome, s * 0.812, 1.048, -0.564, 0.066, 0.038);
    disc(steel, s * 0.812, 1.048, -0.541, 0.059, 0.009);
    box(amber, s * 0.724, 0.669, -1.625, 0.018, 0.031, 0.076, 0.009);
    // Headlamp nacelles flow back into the front wings.
    const x = 0.563 * s;
    surface("paint", 24, 14, (u, v) => {
      const a = u * 2 * pi;
      return [
        x + 0.134 * Math.cos(a) * (1 - 0.39 * v),
        0.799 + 0.088 * v + 0.137 * Math.sin(a) * (1 - 0.82 * v),
        -1.938 + 0.792 * v,
      ];
    });
    disc(vinyl, x, 0.799, -1.941, 0.133, 0.04);
    ring(chrome, x, 0.799, -1.974, 0.12, 0.014);
    add(
      lens,
      new T.SphereGeometry(1, 22, 12)
        .scale(0.111, 0.111, 0.039)
        .translate(x, 0.799, -1.967),
    );
    for (let j = -4; j <= 4; j++) {
      const dx = 0.022 * j;
      const point = (t) => [
        x + dx,
        0.799 + t * 0.92 * Math.sqrt(0.111 ** 2 - dx ** 2),
        -1.967 -
          0.04 *
            Math.sqrt(1 - (dx / 0.111) ** 2) *
            Math.sqrt(1 - (t * 0.92) ** 2),
      ];
      line(
        steel,
        samples(8, (t) => point(2 * t - 1)),
        0.0015,
      );
    }
    box(chrome, x, 0.561, -1.929, 0.166, 0.092, 0.062, 0.038);
    box(amber, x, 0.561, -1.961, 0.146, 0.066, 0.025, 0.022);
    // Upright rear corner lenses with a pressed chrome edge.
    box(chrome, s * 0.598, 0.698, 1.928, 0.129, 0.311, 0.07, 0.033);
    box("brake", s * 0.598, 0.689, 1.965, 0.103, 0.135, 0.026, 0.014);
    box(amber, s * 0.598, 0.796, 1.965, 0.103, 0.065, 0.026, 0.014);
    box(lens, s * 0.598, 0.585, 1.965, 0.103, 0.052, 0.026, 0.014);
    for (const end of sides) {
      box(chrome, s * 0.41, 0.427, end * 2.003, 0.069, 0.183, 0.101, 0.028);
      box(rubber, s * 0.41, 0.427, end * 2.045, 0.045, 0.158, 0.044, 0.019);
    }
    line(
      chrome,
      [
        [s * 0.573, 0.402, s * 1.992],
        [s * 0.669, 0.402, s * 1.98],
        [s * 0.722, 0.402, s * 1.907],
        [s * 0.725, 0.402, s * 1.72],
      ],
      0.042,
    );
    box(chrome, 0, 0.401, s * 1.988, 1.264, 0.089, 0.109, 0.042);
  }
  box(chrome, 0, 0.695, -1.93, 0.874, 0.309, 0.08, 0.062);
  box(rubber, 0, 0.695, -1.956, 0.844, 0.282, 0.058, 0.048);
  for (let i = -12; i <= 12; i++)
    box(
      steel,
      i * 0.033,
      0.696,
      -1.987,
      0.005,
      0.264 - 0.035 * (i / 12) ** 8,
      0.007,
    );
  for (let i = -5; i <= 5; i++)
    box(
      chrome,
      0,
      0.696 + i * 0.023,
      -1.99,
      0.816 - 0.018 * (i / 5) ** 8,
      0.004,
      0.009,
    );
  for (let i = -4; i <= 4; i++)
    box(rubber, i * 0.079, 0.492, -1.915, 0.053, 0.02, 0.015, 0.006);
  for (const z of [-2, 1.932]) {
    disc(chrome, 0, 0.706, z, 0.043, 0.026);
    disc(
      [0x942029, 0.19, 0.32],
      0,
      0.706,
      z + Math.sign(z) * 0.014,
      0.035,
      0.01,
    );
    line(
      chrome,
      [
        [-0.096, 0.704, z * 1.012],
        [0, 0.672, z * 1.012],
        [0.096, 0.704, z * 1.012],
      ],
      0.007,
    );
  }
  box(chrome, 0, 0.807, 1.937, 0.184, 0.032, 0.048, 0.011);
  sign("padmini", 0.372, 0.813, 1.921, 0.242, 0.05);
  sign("plate13", 0, 0.312, -2.044, 0.406, 0.109, pi);
  sign("plate13", 0, 0.549, 1.932, 0.439, 0.122);
  disc(steel, -0.423, 0.221, 1.972, 0.03, 0.216);
  disc(rubber, -0.423, 0.221, 2.082, 0.024, 0.007);
  // Tobacco vinyl, pleated benches, slim rim and a painted steel fascia.
  const hide = [0x925236, 0.03, 0.74];
  box(vinyl, 0, 0.362, 0.073, 1.301, 0.08, 2.156);
  for (const z of [0.206, 1.006]) {
    box(hide, 0, 0.554, z - 0.193, 1.294, 0.161, 0.519, 0.072);
    box(hide, 0, 0.792, z, 1.277, 0.543, 0.152, 0.063, -0.155);
    for (let j = -8; j <= 8; j++)
      box(
        hide,
        0.068 * j,
        0.797,
        z - 0.072,
        0.064,
        0.404,
        0.031,
        0.013,
        -0.155,
      );
    box(cream, 0, 1.038, z + 0.006, 1.173, 0.011, 0.041, 0.005);
  }
  box("paint", 0, 0.866, -0.714, 1.32, 0.165, 0.268, 0.04);
  box(vinyl, 0, 0.944, -0.719, 1.341, 0.065, 0.289, 0.029);
  rod(vinyl, [0.338, 0.792, -0.63], [0.338, 1.008, -0.428], 0.022);
  ring(rubber, 0.338, 1.008, -0.428, 0.181, 0.012, -0.428);
  box(chrome, 0.338, 1.008, -0.428, 0.351, 0.019, 0.022);
  rod(steel, [0, 1.424, -0.576], [0, 1.324, -0.581], 0.008);
  box(vinyl, 0, 1.317, -0.583, 0.232, 0.064, 0.026, 0.011);
  wheels(kit.root, "classic", 0.619, radius, axles);
  return finish();
}
