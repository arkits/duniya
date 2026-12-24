import * as T from "three";
import { carLayouts } from "../../src/vehicles/car-layouts.ts";
import {
  body,
  wheels,
  sides,
  mix,
  pi,
  rubber,
  vinyl,
  steel,
  chrome,
  amber,
} from "./body.mjs";
import { profiles, type Profile } from "./profiles.ts";
import { detailing } from "./detailing.ts";

export type Kit = ReturnType<typeof body>;
export type Point = [number, number, number];
export type Panel = (u: number, v: number) => Point;
type Finish = string | number[];
const steps = (n: number, point: (u: number) => Point) =>
  Array.from({ length: n + 1 }, (_, i) => point(i / n));

// Interpolate the stations with a cubic Hermite curve. Keep Z linear so
// wheel cut-outs, panel gaps and trim sample exactly the same body surface.
function shape(rows: Profile["sections"], z: number, column: 1 | 2) {
  if (z >= rows.at(-1)![0]) return rows.at(-1)![column];
  const i = Math.max(
    1,
    rows.findIndex((r) => r[0] >= z),
  );
  const a = rows[i - 1],
    b = rows[i],
    span = b[0] - a[0];
  const t = T.MathUtils.clamp((z - a[0]) / span, 0, 1);
  const slope = (l: Point, r: Point) => (r[column] - l[column]) / (r[0] - l[0]);
  return (
    mix(a[column], b[column], t * t * (3 - 2 * t)) +
    span *
      t *
      (1 - t) *
      ((1 - t) * slope(rows[i - 2] ?? a, b) - t * slope(a, rows[i + 1] ?? b))
  );
}

function car(spec: Profile) {
  const { name, sections, axles, radius: r, posts, sill } = spec;
  const layout = carLayouts[name];
  const { front, header, back, rear, roof } = layout;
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
    suv = thar || scorpio;
  const nose = sections[0][0],
    tail = sections.at(-1)![0],
    width = Math.max(...sections.map((row) => row[2]));
  // Share the panel boundaries with the damage system, including the
  // longer pair of doors on the short-wheelbase Thar.
  const start = nano ? -0.783 : thar ? -0.723 : front + 0.096;
  const doorEnd = nano ? 0.926 : posts.at(-1)![0];
  const doorCuts = [...new Set([start, posts[0][0], doorEnd])];
  const kit = body(name, spec.color, {
    model: name,
    halfWidth: thar ? 0.928 : width,
    mass: spec.mass,
    wheelbase: axles[1] - axles[0],
    doorZ: (start + posts[0][0]) / 2,
    doorCuts,
  });
  const { box, line, surface, rod } = kit;
  const belt = (z: number) => shape(sections, z, 1);
  const beam = (z: number) => shape(sections, z, 2);
  const arch = r + (suv ? 0.093 : creta ? 0.071 : 0.048);
  const shoulder = thar ? 0.023 : wagon || scorpio || creta ? 0.042 : 0.069;
  const crown = thar ? 0.016 : nano ? 0.035 : 0.049;
  function flank(s: number, z: number, t: number): Point {
    const dist = Math.min(...axles.map((a) => Math.abs(z - a)));
    const bottom =
      dist <= arch
        ? r + Math.sqrt(Math.max(0, arch * arch - dist * dist))
        : sill;
    const y = mix(Math.max(sill, bottom), belt(z), t);
    const flare =
      (evo ? 0.039 : swift ? 0.028 : 0.012) *
      Math.exp(-(((Math.hypot(dist, y - r) - arch) / 0.125) ** 2));
    const roll = shoulder * (t ** 8 + 0.49 * (1 - t) ** 5);
    const crease = 0.012 * Math.sin(t * 2 * pi) * (thar ? 0 : 1);
    return [s * (beam(z) - roll + flare * (1 - t) - crease), y, z];
  }
  const deck = (u: number, z: number): Point => {
    const k = 2 * u - 1;
    return [k * (beam(z) - shoulder), belt(z) + crown * (1 - k * k), z];
  };
  const cut = [nose, tail, front, rear, ...sections.map((p) => p[0])];
  for (const a of axles) {
    for (let i = 0; i <= 28; i++) cut.push(a + arch * Math.cos((pi * i) / 28));
    for (const s of sides) cut.push(a + s * (arch + 0.003));
  }
  const stations = Array.from(new Set(cut))
    .sort((a, b) => a - b)
    .flatMap((z, i, all) => {
      const n = i ? Math.ceil((z - all[i - 1]) / 0.086) : 1;
      return Array.from(
        { length: n },
        (_, j) => z - ((n - j - 1) * (z - (all[i - 1] ?? z))) / n,
      );
    });
  const at = (u: number) => stations[Math.round(u * (stations.length - 1))];
  for (const s of sides) {
    surface(
      "paint",
      stations.length - 1,
      12,
      (u: number, v: number) => flank(s, at(u), v),
      s > 0,
    );
    surface(rubber, stations.length - 1, 1, (u: number, v: number) => {
      const [x, y, z] = flank(s, at(u), 0);
      return [mix(x, s * (width - 0.344), v), y, z];
    });
    for (const a of axles) {
      const liner = new T.CircleGeometry(arch + 0.032, 32, 0, pi)
        .rotateY(pi / 2)
        .translate(s * (width - 0.309), r, a);
      kit.add(rubber, liner);
      // The outer face, turned edge and dark liner of each wheel arch.
      const arc = (u: number, v: number): Point => {
        const theta = pi * u,
          size = arch + v * (thar ? 0.108 : scorpio || creta ? 0.071 : 0.032);
        const z = a + size * Math.cos(theta);
        const x =
          beam(z) +
          (thar
            ? 0.099
            : scorpio
              ? 0.045
              : creta
                ? 0.024
                : evo
                  ? 0.035
                  : swift
                    ? 0.021
                    : 0.007) -
          v * v * (suv ? 0.023 : 0.008);
        return [s * x, Math.max(sill, r + size * Math.sin(theta)), z];
      };
      const finish = thar || creta ? vinyl : "paint";
      surface(finish, 32, 4, arc);
      for (const edge of [0, 1])
        surface(finish, 32, 1, (u: number, v: number) => {
          const [x, y, z] = arc(u, edge);
          return [
            x - s * v * (suv ? 0.16 : 0.055),
            y + (edge ? 0.016 : -0.012) * v,
            z,
          ];
        });
    }
    for (const z of doorCuts) {
      line(
        rubber,
        steps(16, (t) => {
          const [x, y, along] = flank(
            s,
            z + (z === doorEnd ? (nano ? -0.22 : -0.08) : 0) * (1 - t) ** 2,
            t,
          );
          return [x + s * 0.0025, y, along];
        }),
        0.0042,
      );
    }
    for (const z of swift || thar ? [posts[0][0]] : [posts[0][0], doorEnd]) {
      const [, y] = flank(s, z - 0.144, 0.788);
      const x = s * (beam(z - 0.144) + 0.004);
      box(rubber, x, y, z - 0.144, 0.026, 0.053, 0.17, 0.012);
      box(
        thar ? vinyl : scorpio || innova || creta ? chrome : "paint",
        x + s * 0.018,
        y + 0.009,
        z - 0.144,
        0.032,
        0.03,
        0.15,
        0.012,
      );
    }
    const lower = axles[0] + arch,
      upper = axles[1] - arch;
    box(
      suv || creta ? vinyl : "paint",
      s * (width - (creta ? 0.021 : 0.035)),
      sill + (creta ? 0.042 : 0.022),
      (lower + upper) / 2,
      0.085,
      creta ? 0.147 : 0.082,
      upper - lower,
      0.024,
    );
    if (suv) {
      box(
        vinyl,
        s * (width + 0.024),
        sill - 0.055,
        0,
        0.19,
        0.074,
        upper - lower,
        0.02,
      );
      box(
        steel,
        s * (width + 0.116),
        sill - 0.05,
        0,
        0.014,
        0.028,
        upper - lower - 0.08,
      );
    }
    if (nano) {
      // The rear-engine intake rises into the rear door shut line.
      const scoop: Panel = (u, v) => [
        s * (0.757 + 0.006 * Math.sin(pi * v)),
        0.286 + 0.382 * u,
        0.364 + 0.352 * u + 0.08 * u * u + (0.123 - 0.092 * u) * v,
      ];
      surface(rubber, 12, 3, scoop);
      for (const v of [0, 1])
        line(
          "paint",
          steps(12, (u) => scoop(u, v)),
          0.013,
        );
      for (let i = 1; i < 7; i++)
        line(
          vinyl,
          steps(3, (v) => scoop(i / 7, v)),
          0.006,
        );
      line(
        "paint",
        [
          [s * 0.749, 0.32, -0.718],
          [s * 0.753, 0.335, -0.022],
          [s * 0.755, 0.392, 0.323],
          [s * 0.759, 0.498, 0.589],
        ],
        0.013,
      );
    }
    if (santro || indica || octavia || corolla || innova) {
      const trim = corolla || innova ? "paint" : vinyl;
      const y = santro
        ? 0.545
        : indica
          ? 0.508
          : octavia
            ? 0.592
            : innova
              ? 0.571
              : 0.608;
      // A broad protective moulding, interrupted at the door shuts.
      const joints = [
        lower,
        ...doorCuts.filter((z) => z > lower && z < upper),
        upper,
      ];
      for (let i = 1; i < joints.length; i++) {
        const z0 = joints[i - 1],
          z1 = joints[i];
        if (z1 - z0 < 0.05) continue;
        const strip: Panel = (u, v) => {
          const z = mix(z0 + 0.009, z1 - 0.009, u);
          return [
            s * (beam(z) + 0.006 + 0.012 * Math.sin(pi * v)),
            y + z * 0.03 + v * (santro ? 0.067 : 0.047),
            z,
          ];
        };
        surface(trim, 10, 4, strip);
        if (octavia || innova)
          line(
            chrome,
            steps(10, (t) => strip(t, 0.84)),
            0.004,
          );
      }
    }
    if (esteem || scorpio || wagon) {
      line(
        esteem ? vinyl : "paint",
        steps(24, (t) => flank(s, mix(lower, upper, t), scorpio ? 0.23 : 0.43)),
        scorpio ? 0.036 : 0.012,
      );
    }
    if (thar)
      for (const y of [0.694, 1.065]) {
        box(vinyl, s * 0.855, y, -0.71, 0.032, 0.062, 0.117, 0.011);
        rod(
          steel,
          [s * 0.876, y - 0.039, -0.725],
          [s * 0.876, y + 0.039, -0.725],
          0.013,
        );
      }
    const mz = nano ? -0.69 : start + 0.131,
      my = belt(mz) + 0.094;
    rod(
      rubber,
      [s * (width - 0.075), my - 0.089, mz],
      [s * (width + 0.082), my, mz],
      0.026,
    );
    box(
      thar ? vinyl : "paint",
      s * (width + 0.103),
      my,
      mz,
      0.194,
      suv ? 0.157 : 0.115,
      0.132,
      0.05,
    );
    box(
      rubber,
      s * (width + 0.103),
      my,
      mz + 0.051,
      0.189,
      suv ? 0.148 : 0.109,
      0.044,
      0.019,
    );
    box(
      steel,
      s * (width + 0.103),
      my,
      mz + 0.073,
      0.16,
      suv ? 0.123 : 0.087,
      0.009,
      0.004,
    );
    if (s === -1 && !thar && !nano) {
      const z = axles[1] + 0.086;
      const [x, y] = flank(s, z, 0.55);
      kit.add(
        vinyl,
        new T.TorusGeometry(0.067, 0.004, 4, 22)
          .rotateY(pi / 2)
          .translate(x - 0.003, y, z),
      );
    }
    if (!thar)
      box(
        amber,
        s * beam(start - 0.087),
        belt(start - 0.087) - 0.15,
        start - 0.087,
        0.019,
        0.029,
        0.073,
        0.009,
      );
    const z = s < 0 ? nose : tail,
      end = s < 0 ? front : rear;
    surface(
      "paint",
      16,
      18,
      (u: number, v: number) => deck(u, mix(z, end, v)),
      s < 0,
    );
    surface(
      "paint",
      16,
      12,
      (u: number, v: number) => {
        const [x, y] = flank(1, z, v),
          k = 2 * u - 1;
        return [k * x, y + crown * (1 - k * k) * v, z];
      },
      s < 0,
    );
    for (const k of sides)
      line(
        vinyl,
        steps(15, (t) => deck(0.5 + k * 0.381, mix(z, end, t))),
        0.0036,
      );
  }
  box(rubber, 0, sill + 0.068, 0, width * 2 - 0.455, 0.144, tail - nose - 0.19);

  // Rounded roof rails. The same edge curves form the glass and its surround.
  const rw = width - spec.taper;
  const rise = spec.rise ?? 0.086;
  function roofEdge(z: number) {
    return (
      roof - 0.043 - rise * ((2 * (z - header)) / (back - header) - 1) ** 2
    );
  }
  const paneEdge = (s: number, z: number, h: number, v: number): Point => [
    s *
      (mix(beam(z) - shoulder, rw, v) +
        (suv ? 0.008 : 0.027) * Math.sin(pi * v)),
    mix(belt(z), roofEdge(h), v) + Math.sin(pi * v) * (nano ? 0.055 : 0.012),
    mix(z, h, v),
  ];
  function screen(s: number, u: number, v: number): Point {
    const [x, y, z] = paneEdge(
      1,
      s < 0 ? front : rear,
      s < 0 ? header : back,
      v,
    );
    const k = 2 * u - 1;
    return [
      x * k,
      y + mix(crown, 0.043, v) * (1 - k * k),
      z + s * (suv ? 0.018 : 0.062) * (1 - k * k) * Math.sin(pi * v),
    ];
  }
  function frame(
    fn: Panel,
    left: number,
    right: number,
    mat: Finish,
    reverse: boolean,
  ) {
    const glass: Panel = (u, v) => {
      const rounding = (thar ? 0.044 : 0.084) * (2 * v - 1) ** 6;
      return fn(
        mix(left + rounding, 1 - right - rounding, u),
        mix(0.043, 0.92, v),
      );
    };
    surface("glass", 12, 10, glass, reverse);
    for (const end of [0, 1])
      for (const horizontal of [true, false]) {
        const point = (panel: Panel, u: number) =>
          horizontal ? panel(u, end) : panel(end, u);
        const n = horizontal ? 12 : 10;
        surface(mat, n, 2, (u: number, v: number) => {
          const a = point(fn, u),
            b = point(glass, u);
          return a.map((x, i) => mix(x, b[i], v));
        });
        line(
          rubber,
          steps(n, (t) => point(glass, t)),
          0.014,
        );
      }
  }
  for (const s of sides) {
    if (nano) {
      // A stationary triangular pane behind the rear door.
      line(
        rubber,
        steps(10, (v) => paneEdge(s, 0.926, 0.811, v)),
        0.016,
      );
      line(
        "paint",
        steps(10, (v) => paneEdge(s, 0.951, 0.836, v)),
        0.014,
      );
    }
    if (nano)
      line(
        rubber,
        steps(8, (v) => {
          const t = 0.42 * v;
          return paneEdge(s, (-0.768 - t * header) / (1 - t), header, t);
        }),
        0.017,
      );
    frame(
      (u, v) => screen(s, u, v),
      0.049,
      0.049,
      thar && s > 0 ? vinyl : "paint",
      s < 0,
    );
    if (swift) {
      // The black sail panel hides the high-mounted rear door pull.
      surface(vinyl, 8, 6, (u: number, v: number) => {
        const [x, y, z] = paneEdge(
          s,
          mix(0.909, 1.174, u),
          mix(0.916, 1.179, u),
          v,
        );
        return [x + s * 0.009, y, z];
      });
    }
    const breaks = [[front, header], ...posts, [rear, back]];
    for (let i = 1; i < breaks.length; i++) {
      const [z0, h0] = breaks[i - 1],
        [z1, h1] = breaks[i];
      const last = i === breaks.length - 1;
      const window: Panel = (u, v) =>
        paneEdge(s, mix(z0, z1, u), mix(h0, h1, u), v);
      if (last && (corolla || evo || indica || octavia || santro || city)) {
        // A painted sail panel beyond the rear door, following the glass rake.
        surface("paint", 8, 10, window, s > 0);
        line(
          "paint",
          steps(10, (v) => window(0, v)),
          0.018,
        );
        continue;
      }
      frame(
        window,
        0.05,
        last ? (swift ? 0.48 : nano ? 0.219 : 0.164) : 0.05,
        swift || evo || (thar && last) ? vinyl : "paint",
        s > 0,
      );
      if (swift && last)
        box(vinyl, s * 0.805, 1.255, 1.066, 0.04, 0.145, 0.04, 0.016, -0.177);
      if (i > 1 || swift)
        line(
          swift || evo || thar ? rubber : "paint",
          steps(10, (v) => window(0, v)),
          0.026,
        );
    }
    line(
      thar ? vinyl : "paint",
      steps(20, (v) => paneEdge(s, rear, back, v)),
      thar ? 0.033 : nano ? 0.008 : 0.024,
    );
    if (!nano || s > 0)
      line(
        rubber,
        steps(9, (t) =>
          screen(
            -1,
            nano ? 0.161 + t * 0.64 : 0.305 + s * 0.205 + 0.366 * t,
            0.086 + 0.047 * t,
          ),
        ),
        0.009,
      );
    if (wagon || scorpio || creta) {
      const x = s * (rw - 0.082);
      const rail = steps(8, (t) => [
        x,
        roof + 0.04 - 0.028 * (2 * t - 1) ** 2,
        mix(header + 0.1, back - 0.09, t),
      ]);
      line(creta ? steel : vinyl, rail, 0.026);
      for (const p of [rail[0], rail[8]])
        box(vinyl, x, roof - 0.029, p[2], 0.076, 0.112, 0.159, 0.026);
    }
  }
  surface(
    thar ? vinyl : "paint",
    20,
    20,
    (u: number, v: number) => {
      const k = 2 * u - 1,
        z = mix(header, back, v);
      return [k * rw, roofEdge(z) + 0.043 * (1 - k * k), z];
    },
    true,
  );
  detailing(kit, spec, screen, deck);
  wheels(kit.root, spec.rim, thar ? 0.796 : width - r * 0.369, r, axles);
  return kit.finish();
}

export const modelCars = () => profiles.map(car);
