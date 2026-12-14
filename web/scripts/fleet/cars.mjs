import * as T from "three";
import {
  body,
  wheels,
  sides,
  pi,
  mix,
  rubber,
  vinyl,
  steel,
  chrome,
  lens,
  amber,
} from "./body.mjs";

// Each profile is a row of [station along Z, shoulder height, half width].
// The four greenhouse stations are the windscreen foot and header, then
// the rear roof edge and the foot of the backlight.
const cars = [
  {
    name: "Ambassador",
    color: 0xeee6ce,
    style: "classic",
    mass: 1280,
    r: 0.334,
    axles: [-1.27, 1.19],
    roof: 1.59,
    inset: 0.153,
    cabin: [-0.93, -0.49, 0.82, 1.42],
    posts: [0.13],
    profile: [
      [-2.12, 0.835, 0.69],
      [-2.01, 0.94, 0.792],
      [-1.73, 1.005, 0.854],
      [-1.28, 1.028, 0.865],
      [-0.93, 1.018, 0.841],
      [-0.52, 0.975, 0.817],
      [0.34, 0.962, 0.81],
      [0.98, 0.995, 0.863],
      [1.42, 1.025, 0.857],
      [1.82, 1.01, 0.824],
      [2.04, 0.94, 0.778],
      [2.12, 0.867, 0.694],
    ],
  },
  {
    name: "Maruti800",
    color: 0x4987ac,
    style: "steel",
    mass: 690,
    r: 0.265,
    axles: [-1.09, 1.085],
    roof: 1.405,
    inset: 0.105,
    cabin: [-1.01, -0.44, 1.08, 1.481],
    posts: [0.17],
    profile: [
      [-1.59, 0.724, 0.66],
      [-1.46, 0.795, 0.704],
      [-1.01, 0.884, 0.717],
      [0.17, 0.896, 0.72],
      [1.481, 0.935, 0.708],
      [1.59, 0.911, 0.68],
    ],
  },
  {
    name: "Nano",
    color: 0xf0ab1c,
    style: "steel",
    mass: 645,
    r: 0.263,
    axles: [-1.105, 1.125],
    roof: 1.65,
    inset: 0.152,
    cabin: [-1.177, -0.315, 0.665, 1.35],
    posts: [0.184],
    profile: [
      [-1.475, 0.62, 0.557],
      [-1.38, 0.785, 0.68],
      [-1.177, 0.951, 0.73],
      [-0.67, 0.989, 0.744],
      [0.29, 1.034, 0.74],
      [0.99, 1.102, 0.753],
      [1.35, 1.117, 0.701],
      [1.475, 1.024, 0.621],
    ],
  },
  {
    name: "Swift",
    color: 0xb61426,
    style: "alloy",
    mass: 935,
    r: 0.305,
    axles: [-1.208, 1.233],
    roof: 1.523,
    inset: 0.15,
    cabin: [-1.136, -0.391, 1.021, 1.694],
    posts: [0.165, 1.005],
    profile: [
      [-1.835, 0.73, 0.646],
      [-1.73, 0.813, 0.777],
      [-1.48, 0.901, 0.855],
      [-1.136, 0.977, 0.861],
      [-0.42, 1.003, 0.84],
      [0.24, 1.029, 0.84],
      [1.09, 1.109, 0.865],
      [1.694, 1.098, 0.791],
      [1.835, 1.025, 0.68],
    ],
  },
  {
    name: "Bolero",
    color: 0xddd8c9,
    style: "alloy",
    mass: 1680,
    r: 0.371,
    axles: [-1.298, 1.382],
    roof: 1.893,
    inset: 0.092,
    cabin: [-1.025, -0.65, 1.735, 1.853],
    posts: [0.19, 1.05],
    profile: [
      [-1.89, 1.037, 0.791],
      [-1.77, 1.082, 0.841],
      [-1.025, 1.13, 0.855],
      [1.853, 1.137, 0.855],
      [1.89, 1.11, 0.813],
    ],
  },
];

function passengerCar(spec, i) {
  const { name, color, style, mass, r, axles, roof, inset, profile, posts } =
    spec;
  const [a, b, c, d] = spec.cabin;
  const ambassador = i === 0,
    maruti = i === 1,
    nano = i === 2,
    swift = i === 3,
    bolero = i === 4;
  const length = profile.at(-1)[0],
    width = Math.max(...profile.map((p) => p[2]));
  const kit = body(name, color, {
    model: name,
    halfWidth: width,
    mass,
    wheelbase: axles[1] - axles[0],
  });
  const { root, box, rod, line, surface, cabin } = kit;
  // Rounded shoulders on the saloon and superminis, crisp folds on the
  // eighties hatch and the slab-sided utility.
  const angular = maruti || bolero;
  const contour = new T.CatmullRomCurve3(
    profile.map((p) => new T.Vector3(...p)),
  );
  function section(z) {
    const j = Math.max(
      1,
      profile.findIndex((p) => p[0] >= Math.min(z, length)),
    );
    const p = profile[j - 1],
      q = profile[j],
      t = T.MathUtils.clamp((z - p[0]) / (q[0] - p[0]), 0, 1);
    if (angular) return [mix(p[1], q[1], t), mix(p[2], q[2], t)];
    const v = contour.getPoint((j - 1 + t) / (profile.length - 1));
    return [v.y, v.z];
  }
  const sill = bolero ? 0.384 : 0.201;
  const arch = r + (bolero ? 0.103 : 0.06);
  const round = angular ? 0.041 : ambassador ? 0.116 : 0.082;
  const lip = bolero ? 0.047 : 0.019;
  function sidePoint(s, z, t) {
    const [y, w] = section(z);
    const along = Math.min(...axles.map((ax) => Math.abs(z - ax)));
    const edge = along < arch ? r + Math.sqrt(arch ** 2 - along ** 2) : sill;
    const flare = Math.exp(-(((along - arch) / 0.135) ** 2)) * lip;
    return [
      s * (w + flare * (1 - t) - round * (t ** 7 + 0.55 * (1 - t) ** 6)),
      mix(edge, y, t),
      z,
    ];
  }
  for (const s of sides) {
    surface(
      "paint",
      88,
      9,
      (u, t) => sidePoint(s, mix(-length, length, u), t),
      s > 0,
    );
    // Return the cut edge of the wheel opening into a dark inner liner.
    surface(rubber, 88, 1, (u, t) => {
      const [x, y, z] = sidePoint(s, mix(-length, length, u), 0);
      return [mix(x, s * (width - 0.32), t), y, z];
    });
    for (const ax of axles) {
      const arc = Array.from({ length: 23 }, (_, j) => {
        const t = (pi * j) / 22,
          z = ax + arch * Math.cos(t);
        return [
          s * (section(z)[1] - round * 0.49 + 0.013),
          r + arch * Math.sin(t),
          z,
        ];
      });
      line(
        bolero ? vinyl : ambassador ? chrome : "paint",
        arc,
        bolero ? 0.042 : 0.013,
      );
    }
    const seam = ambassador ? chrome : rubber;
    for (const z of [
      a + 0.04,
      ...posts.slice(0, 1),
      Math.min(d - 0.08, axles[1] - 0.105),
    ]) {
      const points = Array.from({ length: 12 }, (_, j) =>
        sidePoint(s, z, j / 11),
      );
      line(rubber, points, 0.005);
    }
    for (const z of [posts[0] - 0.142, Math.min(d - 0.235, axles[1] - 0.18)]) {
      const [y, w] = section(z);
      box(rubber, s * w, y - 0.131, z, 0.019, 0.048, 0.178, 0.008);
      box(
        ambassador || bolero ? chrome : angular ? vinyl : "paint",
        s * (w + 0.016),
        y - 0.119,
        z,
        0.04,
        0.027,
        0.152,
        0.012,
      );
    }
    const sideStrip = Array.from({ length: 26 }, (_, j) => {
      const z = mix(-length + 0.105, length - 0.105, j / 25);
      const [y, w] = section(z);
      return [s * (w + 0.004), y - 0.21, z];
    });
    if (ambassador || maruti || bolero)
      line(seam, sideStrip, ambassador ? 0.013 : 0.019);
    box(
      angular ? vinyl : "paint",
      s * (width - 0.045),
      sill + 0.039,
      0,
      0.072,
      0.082,
      axles[1] - axles[0] - arch * 2,
      0.018,
    );
    if (bolero) {
      box(steel, s * 0.884, 0.34, 0.075, 0.215, 0.056, 1.69, 0.023);
      rod(vinyl, [s * 0.753, 1.924, -0.43], [s * 0.753, 1.924, 1.526], 0.029);
      for (const z of [-0.43, 1.526])
        box(vinyl, s * 0.753, 1.875, z, 0.084, 0.12, 0.138, 0.025);
    }
    if (nano)
      for (let j = 0; j < 4; j++)
        box(
          vinyl,
          s * 0.752,
          0.45 + j * 0.038,
          0.63,
          0.024,
          0.024,
          0.18 - j * 0.016,
        );
    const mz = a + (nano ? 0.432 : 0.238),
      my = section(mz)[0] + 0.089;
    rod(
      seam,
      [s * (width - 0.104), my - 0.092, mz],
      [s * (width + 0.11), my, mz],
      0.022,
    );
    box(
      ambassador ? chrome : angular ? vinyl : "paint",
      s * (width + 0.105),
      my,
      mz,
      0.188,
      0.112,
      0.105,
      0.04,
    );
    box(steel, s * (width + 0.105), my, mz + 0.052, 0.154, 0.08, 0.011, 0.005);
  }
  box(rubber, 0, sill + 0.102, 0, 2 * width - 0.47, 0.18, 2 * length - 0.16);
  // Bonnet, deck lid and end panels meet the rolled shoulder at its tangent.
  const crown = ambassador ? 0.074 : angular ? 0.014 : 0.041;
  function deck(u, z) {
    const [y, w] = section(z),
      k = 2 * u - 1;
    return [k * (w - round), y + crown * (1 - k * k), z];
  }
  for (const s of sides) {
    const z = s * length;
    surface("paint", 14, 9, (u, v) => deck(u, mix(z, s < 0 ? a : d, v)), s < 0);
    surface(
      "paint",
      10,
      8,
      (u, v) => {
        const [x, y] = sidePoint(1, z, v);
        return [x * (2 * u - 1), y + crown * (1 - (2 * u - 1) ** 2) * v, z];
      },
      s < 0,
    );
    for (const j of sides) {
      const f = j * 0.35 + 0.5;
      line(
        vinyl,
        Array.from({ length: 16 }, (_, k) =>
          deck(f, mix(z, s < 0 ? a : d, k / 15)),
        ),
        0.004,
      );
    }
  }

  // Real glazed openings. Each frame wraps a curved sheet with a rubber
  // reveal, separate painted pillars and an unbroken roof pressing.
  const top = roof - (angular ? 0.058 : 0.095);
  function sideWindow(s, foot, head, t) {
    const [y, w] = section(foot);
    const bow = angular ? 0 : 0.033 * Math.sin(pi * t);
    return [
      s * (mix(w - round, width - inset, t) + bow),
      mix(y, top, t),
      mix(foot, head, t),
    ];
  }
  function screen(s, u, v) {
    const foot = s < 0 ? a : d,
      head = s < 0 ? b : c;
    const [x, y] = deck(u, foot),
      k = 2 * u - 1;
    return [
      mix(x, k * (width - inset), v) +
        k * (angular ? 0 : 0.033 * Math.sin(pi * v)),
      mix(y, top + 0.029 * (1 - k * k), v),
      mix(foot, head, v) +
        s * (angular ? 0.014 : 0.086) * (1 - k * k) * Math.sin(pi * v),
    ];
  }
  function pane(fn, rev, side) {
    const edge = side ? 0.052 : 0.033;
    const paneAt = (u, v) => {
      const radius = angular ? 0 : 0.051 * (2 * v - 1) ** 6;
      return fn(mix(edge + radius, 1 - edge - radius, u), mix(0.049, 0.94, v));
    };
    surface("glass", 6, 8, paneAt, rev);
    for (const end of [0, 1]) {
      for (const horizontal of [false, true]) {
        const rimAt = (u) => (horizontal ? paneAt(u, end) : paneAt(end, u));
        surface(
          "paint",
          8,
          1,
          (u, v) => {
            const p = horizontal ? fn(u, end) : fn(end, u);
            const q = rimAt(u);
            return p.map((x, j) => mix(x, q[j], v));
          },
          horizontal ? rev === Boolean(end) : rev !== Boolean(end),
        );
        const rim = Array.from({ length: 9 }, (_, j) => rimAt(j / 8));
        line(ambassador ? chrome : rubber, rim, 0.014);
      }
    }
  }
  for (const s of sides) {
    pane((u, v) => screen(s, u, v), s < 0, false);
    const breaks = [[a, b], ...posts.map((z) => [z, z + 0.025]), [d, c]];
    for (let j = 1; j < breaks.length; j++) {
      const [lo, lt] = breaks[j - 1],
        [hi, ht] = breaks[j];
      pane(
        (u, v) => sideWindow(s, mix(lo, hi, u), mix(lt, ht, u), v),
        s > 0,
        true,
      );
    }
    for (const [lo, hi] of breaks) {
      line(
        "paint",
        Array.from({ length: 8 }, (_, k) => sideWindow(s, lo, hi, k / 7)),
        0.028,
      );
    }
    const wipe = [
      screen(-1, s > 0 ? 0.56 : 0.115, 0.084),
      screen(-1, s > 0 ? 0.892 : 0.481, 0.157),
    ];
    line(rubber, wipe, 0.012);
  }
  surface(
    "paint",
    16,
    10,
    (u, v) => {
      const k = 2 * u - 1;
      return [
        k * (width - inset),
        top + (1 - k * k) * (0.029 + (roof - top - 0.029) * Math.sin(pi * v)),
        mix(b, c, v),
      ];
    },
    true,
  );
  if (swift || nano) {
    const [, y, z] = screen(1, 0.5, 0.92);
    box(vinyl, 0, y, z - 0.028, 0.326, 0.062, 0.074, 0.014);
    box("brake", 0, y, z + 0.012, 0.281, 0.034, 0.031);
  }
  const seat = posts[0] - 0.09;
  cabin(
    width * 0.45,
    section(0)[0],
    a + 0.151,
    seat,
    top,
    true,
    Math.min(d - 0.16, seat + 0.745),
  );
  box(vinyl, 0, section(0)[0] - 0.292, (a + d) / 2, width * 1.68, 0.12, d - a);
  fascia(kit, i, length, profile[0][2], profile.at(-1)[2]);
  wheels(root, style, width - r * 0.375, r, axles);
  return kit.finish();
}

function fascia({ box, disc, ring, sign, rod, add, surface }, i, l, fw, rw) {
  const ambassador = i === 0,
    maruti = i === 1,
    nano = i === 2,
    swift = i === 3,
    bolero = i === 4;
  const bumperY = [0.403, 0.364, 0.32, 0.377, 0.527][i];
  for (const s of sides) {
    const w = s < 0 ? fw : rw;
    box(
      ambassador ? chrome : maruti || bolero ? vinyl : "paint",
      0,
      bumperY,
      s * (l - 0.014),
      w * 2 + 0.076,
      ambassador ? 0.122 : 0.21,
      0.26,
      0.065,
    );
    box(
      rubber,
      0,
      bumperY - 0.082,
      s * (l + 0.045),
      2 * w - 0.078,
      0.053,
      0.135,
      0.019,
    );
    if (ambassador)
      for (const k of sides)
        box(
          chrome,
          k * 0.439,
          bumperY + 0.03,
          s * (l + 0.108),
          0.066,
          0.197,
          0.068,
          0.029,
        );
    const py = s < 0 ? bumperY : bolero ? 0.526 : 0.638;
    const px = bolero && s > 0 ? -0.4 : 0;
    const z = s * (l + (py === bumperY || bolero ? 0.128 : 0.038));
    box(rubber, px, py, z - s * 0.014, 0.463, 0.127, 0.026, 0.009);
    sign("plate" + i, px, py, z + s * 0.002, 0.443, 0.108, s < 0 ? pi : 0);
  }
  const gy = [0.666, 0.598, 0.458, 0.578, 0.834][i],
    gw = [0.728, 0.711, 0.626, 0.815, 0.852][i],
    gh = [0.335, 0.166, 0.096, 0.317, 0.319][i];
  box(
    ambassador || bolero ? chrome : vinyl,
    0,
    gy,
    -l - 0.014,
    gw,
    gh,
    0.074,
    0.036,
  );
  box(rubber, 0, gy, -l - 0.051, gw - 0.038, gh - 0.038, 0.025, 0.012);
  const n = bolero ? 7 : ambassador ? 8 : nano ? 2 : 4;
  for (let j = 0; j < n; j++) {
    const k = (j + 0.5) / n - 0.5;
    if (bolero)
      box(
        chrome,
        k * (gw - 0.073),
        gy,
        -l - 0.071,
        0.045,
        gh - 0.044,
        0.025,
        0.011,
      );
    else
      box(
        ambassador ? chrome : vinyl,
        0,
        gy + k * (gh - 0.044),
        -l - 0.073,
        gw - 0.054,
        ambassador ? 0.018 : 0.012,
        0.017,
      );
  }
  if (!nano) {
    disc(chrome, 0, gy, -l - 0.091, 0.049, 0.022);
    disc(vinyl, 0, gy, -l - 0.105, 0.036, 0.012);
    rod(
      chrome,
      [-0.027, gy - 0.012, -l - 0.117],
      [0.027, gy + 0.012, -l - 0.117],
      0.007,
    );
  }
  for (const s of sides) {
    if (ambassador) {
      disc("paint", s * 0.559, 0.75, -l + 0.032, 0.163, 0.203);
      ring(chrome, s * 0.559, 0.75, -l - 0.076, 0.13, 0.022);
      disc(lens, s * 0.559, 0.75, -l - 0.074, 0.117, 0.038);
      for (let j = -3; j <= 3; j++)
        rod(
          steel,
          [s * 0.559 + j * 0.022, 0.669, -l - 0.094],
          [s * 0.559 + j * 0.022, 0.831, -l - 0.094],
          0.002,
        );
      disc(amber, s * 0.561, 0.535, -l - 0.024, 0.046, 0.049);
    } else if (swift || nano) {
      // Swept teardrop headlamps follow the rake of the front wings.
      const start = nano ? 0.36 : 0.432;
      const at = (u, v) => {
        const angle = u * pi * 0.5;
        const x = start + (nano ? 0.33 : 0.353) * Math.sin(angle);
        const z = -l - 0.029 + (nano ? 0.207 : 0.198) * (1 - Math.cos(angle));
        const h = (nano ? 0.101 : 0.147) * (1 - 0.67 * u * u);
        const y =
          (nano ? 0.513 : 0.598) + (nano ? 0.304 : 0.165) * u ** 1.7 + v * h;
        return [s * x, y, z + v * 0.012];
      };
      const segments = [
        [0, 0.43, steel],
        [0.43, 0.46, vinyl],
        [0.46, 0.785, lens],
        [0.785, 1, amber],
      ];
      for (const [left, right, mat] of segments)
        surface(mat, 6, 2, (u, v) => at(mix(left, right, u), v), s > 0);
      for (const end of [0, 1]) {
        for (const horizontal of [true, false]) {
          const edge = (t) => (horizontal ? at(t, end) : at(end, t));
          const steps = horizontal ? 18 : 1;
          // Return the lens perimeter into the wing to form the bezel.
          surface(vinyl, steps, 1, (t, v) => {
            const [x, y, z] = edge(t);
            return [x - s * v * 0.105, y, z + v * 0.103];
          });
          for (let j = 0; j < steps; j++)
            rod(chrome, edge(j / steps), edge((j + 1) / steps), 0.008);
        }
      }
      const [x, y, z] = at(0.2, 0.5);
      const radius = nano ? 0.039 : 0.053;
      disc(lens, x, y, z - 0.018, radius, 0.038);
      ring(steel, x, y, z - 0.039, radius, 0.009);
      disc(vinyl, s * (fw - 0.11), bumperY, -l - 0.113, 0.061, 0.03);
      disc(lens, s * (fw - 0.11), bumperY, -l - 0.131, 0.04, 0.01);
    } else {
      const x = bolero ? 0.61 : 0.51;
      box(
        rubber,
        s * x,
        gy,
        -l - 0.014,
        0.317,
        bolero ? 0.246 : 0.178,
        0.057,
        0.024,
      );
      box(
        lens,
        s * x,
        gy,
        -l - 0.046,
        0.246,
        bolero ? 0.196 : 0.135,
        0.033,
        0.016,
      );
      box(
        amber,
        s * (x + 0.124),
        gy,
        -l - 0.05,
        0.054,
        bolero ? 0.19 : 0.136,
        0.043,
        0.015,
      );
      for (let j = -3; j < 4; j++)
        box(steel, s * x + j * 0.023, gy, -l - 0.064, 0.003, 0.116, 0.004);
    }

    // Different lamp stacks matter most when following a vehicle.
    const h = [0.29, 0.135, 0.442, 0.285, 0.347][i],
      w = [0.115, 0.326, 0.107, 0.212, 0.145][i];
    const x = s * (rw - w / 2 - 0.027),
      y = [0.694, 0.626, 0.823, 0.857, 0.871][i];
    box(
      ambassador ? chrome : rubber,
      x,
      y,
      l + 0.014,
      w + 0.024,
      h + 0.02,
      0.071,
      0.029,
    );
    box("brake", x, y, l + 0.05, w, h, 0.045, 0.022);
    box(amber, x, y + h * 0.257, l + 0.071, w * 0.94, h * 0.227, 0.027, 0.011);
    box(lens, x, y - h * 0.201, l + 0.074, w * 0.94, h * 0.114, 0.022, 0.007);
    box("brake", s * (rw - 0.155), bumperY, l + 0.117, 0.118, 0.033, 0.013);
  }
  if (bolero) {
    add(
      rubber,
      new T.CylinderGeometry(0.365, 0.365, 0.196, 40)
        .rotateX(pi / 2)
        .translate(0.084, 1.035, l + 0.111),
    );
    disc("paint", 0.084, 1.035, l + 0.207, 0.298, 0.041);
    ring(steel, 0.084, 1.035, l + 0.223, 0.291, 0.013);
    disc(vinyl, 0.084, 1.035, l + 0.234, 0.088, 0.025);
    for (const s of sides)
      box(vinyl, s * 0.49, 0.902, l + 0.023, 0.053, 0.131, 0.041);
  } else {
    box(
      ambassador ? chrome : vinyl,
      0,
      0.767,
      l + 0.032,
      0.295,
      0.03,
      0.067,
      0.014,
    );
    disc(chrome, 0, 0.825, l + 0.034, 0.031, 0.033);
  }
}
export const passengerCars = () => cars.map(passengerCar);
