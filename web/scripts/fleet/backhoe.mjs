// A backhoe loader, which everybody here calls a JCB whoever built it. The
// seat, wheel and dials are where the tractor has them, so its driver fits.
import * as T from "three";
import {
  body,
  sides,
  pi,
  rubber,
  steel,
  vinyl,
  chrome,
  lens,
  gold,
  amber,
  cream,
} from "./body.mjs";
import { axle } from "./tractor.mjs";

const yellow = "paint",
  black = [0x1b1d1f, 0.3, 0.55],
  iron = [0x5a5650, 0.55, 0.62],
  worn = [0x8e8a83, 0.7, 0.45],
  red = [0xb3241a, 0.2, 0.4];
const FRONT = -1.32,
  REAR = 0.92;

/** A tapered plate arm in the YZ plane, centred on x. */
function arm(kit, mat, x, wide, points, depths) {
  const outline = [];
  const n = points.length;
  const normal = (i) => {
    const [ay, az] = points[Math.max(0, i - 1)],
      [by, bz] = points[Math.min(n - 1, i + 1)];
    const l = Math.hypot(by - ay, bz - az);
    return [-(bz - az) / l, (by - ay) / l];
  };
  for (let i = 0; i < n; i++) {
    const [ny, nz] = normal(i);
    outline.push([
      points[i][0] + (ny * depths[i]) / 2,
      points[i][1] + (nz * depths[i]) / 2,
    ]);
  }
  for (let i = n - 1; i >= 0; i--) {
    const [ny, nz] = normal(i);
    outline.push([
      points[i][0] - (ny * depths[i]) / 2,
      points[i][1] - (nz * depths[i]) / 2,
    ]);
  }
  plate(kit, mat, x, wide, outline);
}
/** A flat plate cut to an outline of [y, z] points. */
function plate({ add }, mat, x, wide, outline) {
  const shape = new T.Shape(outline.map(([y, z]) => new T.Vector2(-z, y)));
  add(
    mat,
    new T.ExtrudeGeometry(shape, {
      depth: wide,
      bevelEnabled: false,
    })
      .rotateY(pi / 2)
      .translate(x - wide / 2, 0, 0),
  );
}
/** A hydraulic ram: painted barrel, chrome rod and an eye at either end. */
function ram({ rod, add }, a, b, r = 0.045, out = 0.45) {
  const at = a.map((v, i) => v + (b[i] - v) * (1 - out));
  rod(black, a, at, r, 12);
  rod(chrome, at, b, r * 0.55, 10);
  for (const [x, y, z] of [a, b])
    add(
      iron,
      new T.CylinderGeometry(r * 1.15, r * 1.15, r * 2.3, 12)
        .rotateZ(pi / 2)
        .translate(x, y, z),
    );
}

function chassis(kit) {
  const { box, disc, ring, sign, rod, line } = kit;
  axle(kit, true, {
    r: 0.43,
    track: 0.86,
    z: FRONT,
    w: 0.15,
    lip: 0.23,
    rim: cream,
    boss: iron,
  });
  axle(kit, false, {
    r: 0.72,
    track: 0.88,
    z: REAR,
    w: 0.215,
    lip: 0.36,
    rim: cream,
    boss: iron,
  });
  box(black, 0, 0.62, -0.1, 0.62, 0.3, 3.4, 0.03);
  box(iron, 0, 0.5, -0.5, 0.42, 0.24, 1.1, 0.06);
  // Bonnet falling towards the nose, grille and side vents.
  plate(kit, yellow, 0, 0.94, [
    [0.74, -0.28],
    [1.52, -0.28],
    [1.4, -1.5],
    [1.31, -1.78],
    [1.18, -1.86],
    [0.74, -1.86],
  ]);
  box(black, 0, 0.98, -1.868, 0.74, 0.38, 0.03, 0.01);
  for (let i = -5; i <= 5; i++)
    box(iron, i * 0.062, 0.98, -1.888, 0.018, 0.35, 0.012);
  box(black, 0, 0.68, -1.86, 1.0, 0.16, 0.16, 0.03);
  sign("plate27", 0, 0.7, -1.948, 0.42, 0.118, pi);
  for (const s of sides) {
    for (let i = 0; i < 9; i++)
      box(
        black,
        s * 0.474,
        1.12,
        -1.6 + i * 0.07,
        0.012,
        0.26,
        0.036,
        0.004,
        0.2,
      );
    box(black, s * 0.36, 1.31, -1.8, 0.15, 0.1, 0.08, 0.02, 0.4);
    // Mudguards, steps and tanks between the axles.
    const guard = (r, a) => [REAR + r * Math.sin(a), 0.72 + r * Math.cos(a)];
    kit.surface(
      yellow,
      22,
      1,
      (u, v) => {
        const [z, y] = guard(0.82, -1.25 + 2.35 * u);
        return [s * (0.62 + 0.5 * v), y, z];
      },
      s < 0,
    );
    kit.surface(
      yellow,
      22,
      1,
      (u, v) => {
        const [z, y] = guard(0.82 - 0.07 * v, -1.25 + 2.35 * u);
        return [s * 1.12, y, z];
      },
      s < 0,
    );
    kit.surface(
      black,
      14,
      1,
      (u, v) => {
        const a = -1.1 + 2.1 * u;
        return [
          s * (0.7 + 0.32 * v),
          0.43 + 0.5 * Math.cos(a),
          FRONT + 0.5 * Math.sin(a),
        ];
      },
      s < 0,
    );
    box(black, s * 0.62, 0.62, -0.42, 0.42, 0.34, 0.62, 0.05);
    for (const y of [0.42, 0.66]) {
      box(iron, s * 0.86, y, -0.1, 0.24, 0.03, 0.32, 0.008);
      for (let i = 0; i < 4; i++)
        box(worn, s * 0.86, y + 0.02, -0.21 + i * 0.075, 0.22, 0.014, 0.02);
    }
    line(
      black,
      [
        [s * 0.74, 0.42, 0.05],
        [s * 0.74, 0.86, 0.05],
      ],
      0.016,
    );
    disc(steel, s * 0.86, 0.43, FRONT, 0.05, 0.02);
  }
  // Exhaust stack and pre-cleaner on the bonnet.
  rod(black, [0.3, 1.42, -1.2], [0.3, 2.05, -1.2], 0.055, 12);
  line(
    steel,
    [
      [0.3, 2.03, -1.2],
      [0.3, 2.2, -1.2],
      [0.3, 2.28, -1.27],
    ],
    0.034,
  );
  rod(black, [-0.28, 1.4, -1.1], [-0.28, 1.68, -1.1], 0.045, 10);
  rod(black, [-0.28, 1.66, -1.1], [-0.28, 1.78, -1.1], 0.09, 14);
  ring(iron, 0, 0.72, -1.95, 0.05, 0.016);
}

function cab(kit) {
  const { box, rod, surface, add, disc, ring } = kit;
  const low = 0.74,
    sill = 1.18,
    top = 2.62,
    fore = -0.3,
    aft = 1.36,
    wide = 0.74;
  box(black, 0, low - 0.02, 0.5, 1.46, 0.06, 1.7, 0.012);
  box(rubber, 0, low + 0.02, 0.2, 0.9, 0.014, 0.9);
  for (const s of sides) {
    // Four posts and a door rail; the lower panels are painted.
    for (const [z, lean] of [
      [fore, 0.05],
      [0.62, 0],
      [aft, -0.05],
    ])
      rod(
        black,
        [s * wide, z === 0.62 ? sill : low, z],
        [s * (wide - 0.04), top, z + lean],
        0.032,
        8,
      );
    box(
      yellow,
      s * wide,
      (low + sill) / 2,
      0.98,
      0.035,
      sill - low,
      0.78,
      0.012,
    );
    box(yellow, s * wide, 0.86, 0.17, 0.035, 0.24, 0.92, 0.012);
    rod(black, [s * wide, sill, fore], [s * wide, sill, aft], 0.022);
    rod(
      black,
      [s * (wide + 0.03), 1.3, 0.5],
      [s * (wide + 0.03), 1.62, 0.5],
      0.014,
    );
    for (const [a, b, base] of [
      [fore, 0.62, 0.98],
      [0.62, aft, sill],
    ])
      surface("glass", 1, 1, (u, v) => [
        s * (wide - 0.04 * v),
        base + (top - base) * v,
        a + (b - a) * u,
      ]);
    // Mirrors out on stalks.
    rod(black, [s * wide, 2.2, fore], [s * 1.02, 2.24, fore - 0.12], 0.014);
    box(black, s * 1.05, 2.12, fore - 0.12, 0.17, 0.3, 0.05, 0.02);
    box(steel, s * 1.05, 2.12, fore - 0.09, 0.14, 0.26, 0.01, 0.003);
    // Work lamps at the four corners of the roof.
    for (const [z, d] of [
      [fore - 0.13, -1],
      [aft + 0.12, 1],
    ]) {
      box(black, s * 0.55, top + 0.01, z, 0.19, 0.12, 0.09, 0.02);
      box(lens, s * 0.55, top + 0.01, z + d * 0.046, 0.15, 0.085, 0.012, 0.005);
    }
  }
  surface("glass", 1, 1, (u, v) => [
    (u - 0.5) * 1.4,
    1.62 + (top - 1.62) * v,
    aft - 0.05 * v,
  ]);
  box(yellow, 0, 1.4, aft, 1.44, 0.44, 0.035, 0.012);
  for (const z of [fore + 0.05, aft - 0.05])
    rod(black, [-0.7, top, z], [0.7, top, z], 0.03, 8);
  box(yellow, 0, top + 0.09, 0.53, 1.62, 0.13, 1.98, 0.055);
  box(black, 0, top + 0.02, 0.53, 1.56, 0.05, 1.88, 0.02);
  // Amber beacon on the roof.
  add(
    black,
    new T.CylinderGeometry(0.075, 0.085, 0.05, 16).translate(
      0.5,
      top + 0.18,
      1.1,
    ),
  );
  add(
    amber,
    new T.CylinderGeometry(0.055, 0.07, 0.13, 16).translate(
      0.5,
      top + 0.26,
      1.1,
    ),
  );
  // Seat, dash, column, dials and levers.
  box(black, 0, 0.93, 0.771, 0.4, 0.34, 0.4, 0.04);
  box(rubber, 0, 1.151, 0.745, 0.535, 0.132, 0.477, 0.06);
  box(rubber, 0, 1.42, 0.948, 0.513, 0.52, 0.13, 0.052, 0.19);
  box(black, 0, 1.08, 0.02, 0.56, 0.46, 0.22, 0.05);
  for (const x of [-0.147, 0, 0.147]) {
    disc(chrome, x, 1.225, 0.138, 0.062, 0.016);
    disc(rubber, x, 1.225, 0.15, 0.052, 0.013);
    for (let j = -5; j <= 5; j++) {
      const a = j * 0.455;
      const mark = (r) => [x + r * Math.sin(a), 1.225 + r * Math.cos(a), 0.158];
      rod(j >= 4 ? red : cream, mark(0.035), mark(0.047), 0.002);
    }
  }
  // vehicle-visuals.ts finds these two by name to turn them.
  const needle = kit.part("LoaderNeedle", () =>
    rod(gold, [0, 0, 0], [0, 0.037, 0], 0.003),
  );
  needle.position.set(-0.147, 1.225, 0.16);
  needle.rotation.z = 2.275;
  kit.root.add(needle);
  rod(black, [0, 1.117, 0.084], [0, 1.464, 0.283], 0.033);
  const steering = kit.part("LoaderSteering", () => {
    ring(rubber, 0, 0, 0, 0.201, 0.017);
    for (let j = 0; j < 3; j++) {
      const a = (j * 2 * pi) / 3;
      rod(
        vinyl,
        [0, 0, 0],
        [0.201 * Math.cos(a), 0.201 * Math.sin(a), 0],
        0.015,
      );
    }
    disc(vinyl, 0, 0, 0, 0.049, 0.052);
  });
  steering.position.set(0, 1.464, 0.283);
  steering.rotation.x = -1.04;
  kit.root.add(steering);
  for (const [x, z] of [
    [0.4, 0.42],
    [0.47, 0.42],
    [-0.4, 0.42],
  ]) {
    rod(steel, [x, 0.8, z], [x, 1.2, z - 0.03], 0.011);
    add(
      rubber,
      new T.SphereGeometry(0.035, 10, 6).translate(x, 1.21, z - 0.03),
    );
  }
}

function loader(kit) {
  const { box, rod, add, surface, sign, decal } = kit;
  for (const s of sides) {
    const x = s * 0.6;
    // Lift arm, dropped at the elbow, with its rams alongside the bonnet.
    arm(
      kit,
      yellow,
      x,
      0.085,
      [
        [1.42, -0.42],
        [1.3, -1.2],
        [1.02, -1.86],
        [0.46, -2.28],
      ],
      [0.2, 0.24, 0.25, 0.16],
    );
    add(
      "print",
      decal(
        "loader",
        new T.PlaneGeometry(0.42, 0.166)
          .rotateY((s * pi) / 2)
          .rotateX(-0.152)
          .translate(x + s * 0.046, 1.365, -0.78),
      ),
    );
    box(yellow, x, 1.1, -0.42, 0.1, 0.78, 0.2, 0.02);
    ram(
      kit,
      [x - s * 0.08, 0.78, -0.5],
      [x - s * 0.08, 1.1, -1.55],
      0.045,
      0.4,
    );
    arm(
      kit,
      iron,
      x - s * 0.01,
      0.05,
      [
        [1.2, -1.75],
        [0.86, -2.24],
      ],
      [0.1, 0.1],
    );
    ram(
      kit,
      [x - s * 0.02, 1.42, -0.95],
      [x - s * 0.02, 1.2, -1.76],
      0.036,
      0.3,
    );
  }
  rod(iron, [-0.6, 1.02, -1.92], [0.6, 1.02, -1.92], 0.05, 10);
  // Bucket: a curled plate with closed ends, a bolted edge and teeth.
  const curl = (u) => {
    const a = -0.35 + 2.45 * u;
    return [0.52 - 0.34 * Math.cos(a), -2.52 + 0.3 * Math.sin(a)];
  };
  const w = 1.12;
  const profile = [
    [0.2, -2.98],
    ...Array.from({ length: 13 }, (_, i) => curl(i / 12)),
    [0.94, -2.62],
  ];
  for (const lift of [0, 0.02])
    surface(yellow, profile.length - 1, 1, (u, v) => {
      const [y, z] = profile[Math.round(u * (profile.length - 1))];
      return [(v * 2 - 1) * w, y + lift, z - lift];
    });
  for (const s of sides) plate(kit, yellow, s * w, 0.03, profile);
  box(worn, 0, 0.195, -2.96, 2 * w + 0.04, 0.03, 0.16, 0.008);
  for (let i = -4; i <= 4; i++)
    box(worn, i * 0.27, 0.195, -3.06, 0.075, 0.045, 0.16, 0.014);
  box(iron, 0, 0.93, -2.61, 2 * w + 0.02, 0.05, 0.05, 0.012);
  add(iron, new T.BoxGeometry(1.3, 0.1, 0.06).translate(0, 0.62, -2.2));
  sign("hazard", -0.82, 0.62, -2.205, 0.3, 0.19);
  sign("hazard", 0.82, 0.62, -2.205, 0.3, 0.19);
}

function excavator(kit) {
  const { box, rod, sign, line } = kit;
  // Slide frame, kingpost and stabilisers.
  box(black, 0, 0.72, 1.74, 2.12, 0.34, 0.16, 0.02);
  box(iron, 0, 0.95, 1.77, 2.1, 0.07, 0.1, 0.01);
  for (const s of sides) {
    box(yellow, s * 1.0, 0.92, 1.76, 0.17, 1.16, 0.2, 0.02);
    box(worn, s * 1.0, 0.33, 1.76, 0.12, 0.22, 0.14, 0.01);
    box(iron, s * 1.0, 0.22, 1.76, 0.3, 0.05, 0.34, 0.012);
    sign("hazard", s * 1.0, 1.12, 1.865, 0.15, 0.36);
    box(black, s * 0.72, 1.02, 1.83, 0.24, 0.12, 0.06, 0.015);
    box("brake", s * 0.77, 1.02, 1.865, 0.1, 0.085, 0.015, 0.006);
    box(amber, s * 0.66, 1.02, 1.865, 0.06, 0.085, 0.015, 0.006);
  }
  sign("plate27", 0.36, 0.72, 1.826, 0.42, 0.118);
  box(yellow, 0, 0.88, 1.92, 0.36, 0.62, 0.3, 0.04);
  // Boom folded up behind the cab, dipper hanging from it, bucket curled in.
  arm(
    kit,
    yellow,
    0,
    0.2,
    [
      [0.96, 2.02],
      [1.6, 1.86],
      [2.3, 1.86],
      [2.92, 2.12],
    ],
    [0.2, 0.32, 0.28, 0.17],
  );
  for (const s of sides)
    arm(
      kit,
      yellow,
      s * 0.13,
      0.03,
      [
        [3.0, 2.0],
        [2.86, 2.3],
        [2.1, 2.52],
        [1.16, 2.62],
      ],
      [0.12, 0.26, 0.24, 0.14],
    );
  box(yellow, 0, 2.0, 2.53, 0.24, 1.5, 0.12, 0.02, -0.12);
  ram(kit, [0, 1.12, 2.16], [0, 2.02, 2.06], 0.055, 0.35);
  ram(kit, [0, 2.02, 1.66], [0, 2.98, 1.98], 0.05, 0.3);
  ram(kit, [0, 2.3, 2.58], [0, 1.3, 2.72], 0.045, 0.4);
  const scoop = [
    [1.2, 2.56],
    [1.28, 2.8],
    [1.12, 2.93],
    [0.86, 2.95],
    [0.64, 2.82],
    [0.56, 2.6],
    [0.6, 2.36],
  ];
  for (const s of sides) plate(kit, iron, s * 0.29, 0.025, scoop);
  kit.surface(iron, scoop.length - 1, 1, (u, v) => {
    const [y, z] = scoop[Math.round(u * (scoop.length - 1))];
    return [(v * 2 - 1) * 0.29, y, z];
  });
  for (let i = -2; i <= 2; i++)
    box(worn, i * 0.125, 0.62, 2.3, 0.055, 0.045, 0.15, 0.012, -0.2);
  rod(iron, [-0.18, 1.18, 2.62], [0.18, 1.18, 2.62], 0.04, 10);
  for (const s of sides)
    line(
      rubber,
      [
        [s * 0.07, 1.1, 1.86],
        [s * 0.14, 1.7, 1.66],
        [s * 0.14, 2.5, 1.72],
        [s * 0.09, 2.96, 2.0],
      ],
      0.017,
    );
}

export function backhoe() {
  const kit = body("Loader", 0xf0aa12, {
    model: "Loader",
    riderPose: "tractor",
    mass: 7400,
    wheelbase: REAR - FRONT,
    halfWidth: 1.12,
    doorZ: 0.16,
  });
  chassis(kit);
  cab(kit);
  loader(kit);
  excavator(kit);
  return kit.finish();
}
