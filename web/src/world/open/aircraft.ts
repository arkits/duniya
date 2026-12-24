// Aircraft face local +Z. The three commercial types share a lofted fuselage,
// but differ in their wing mounting, tail, powerplants and landing gear.
import * as T from "three";
import { aircraft, doorStation } from "./airport-layout.ts";
import { props } from "./district-props.ts";
import { LAMP, type Workshop } from "./heritage.ts";

const shell = 0xf4f2e9,
  metal = 0xa3acaf,
  tyre = 0x1e2227,
  pane = 0x142534;
// A tapered, cambered airfoil. Each station is span, chord, sweep and rise.
function wing(
  w: Workshop,
  side: number,
  y: number,
  z: number,
  stations: number[][],
  depth: number,
  colour: number,
) {
  const section = [
    [0, 0],
    [0.045, 0.32],
    [0.27, 0.6],
    [0.63, 0.41],
    [1, 0.03],
    [1, -0.05],
    [0.58, -0.26],
    [0.21, -0.4],
    [0.04, -0.28],
  ];
  const points: number[] = [],
    faces: number[] = [];
  const n = section.length;
  for (const [i, [span, chord, sweep, rise]] of stations.entries()) {
    for (const [j, [u, v]] of section.entries()) {
      points.push(
        side * span,
        rise + (depth * v * chord) / stations[0][1],
        (0.42 - u) * chord - sweep,
      );
      const a = i * n + j,
        b = i * n + ((j + 1) % n);
      if (i) faces.push(a - n, a, b, b, b - n, a - n);
      if (i === stations.length - 1 && j > 0 && j < n - 1)
        faces.push(i * n, a, a + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2),
  );
  g.setIndex(side > 0 ? faces : faces.reverse());
  g.computeVertexNormals();
  w.put(g, 0, y, z, colour);
}

type Airliner = Exclude<keyof typeof aircraft, "cessna" | "helicopter">;
// The fan rotates in a separate mesh about the axis of the cowling.
export function engine(kind: Airliner) {
  const { span, length, axis, radius } = aircraft[kind],
    prop = kind === "turboprop";
  const m = radius * (prop ? 0.41 : 0.55);
  return {
    x: span * 0.16,
    h: prop ? axis + 0.21 * radius : m + 0.52,
    z: 0.065 * length,
    m,
    rotor: prop ? 2.72 : 1.06,
  };
}

export function plane(w: Workshop, kind: Airliner, gear = w, fan?: Workshop) {
  const { length: l, span, radius: r, axis: y, paint, trim } = aircraft[kind],
    { put, box, ring, later, fine } = w;
  const prop = kind === "turboprop",
    heavy = kind === "widebody",
    sides = fine ? 40 : 20;
  const { bar } = props(w);
  const profile = [
    [0, -0.5],
    [0.18, -0.489],
    [0.57, -0.425],
    [0.89, -0.343],
    [1, -0.254],
    [1, 0.331],
    [0.97, 0.38],
    [0.84, 0.415],
    [0.62, 0.45],
    [0.46, 0.476],
    [0.32, 0.49],
    [0.18, 0.497],
    [0, 0.5],
  ];
  const body = new T.LatheGeometry(
    profile.map(([radius, z]) => new T.Vector2(radius * r, z * l)),
    sides,
  ).rotateX(Math.PI / 2);
  // Lift the tapered tailcone, drop the radome below the flight deck.
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getZ(i) / l;
    p.setY(
      i,
      p.getY(i) +
        r * (Math.max(0, -a - 0.28) * 2.2 - Math.max(0, a - 0.4) * 2.8),
    );
  }
  body.computeVertexNormals();
  put(body, 0, y, 0, shell);
  // Project individual flight-deck panes onto the same sections as the nose.
  function glass(side: number, from: number, to: number) {
    const g = new T.PlaneGeometry(1, 1, 10, 5);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = from + (to - from) * (0.5 + side * p.getX(i)),
        top = p.getY(i) + 0.5;
      const angle = 1.34 * t;
      const altitude = 0.155 + 0.28 * top;
      // Intersect a horizontal ray from inside the body with the loft.
      let low = 0,
        high = 2;
      for (let step = 0; step < 14; step++) {
        const distance = (low + high) / 2;
        const a = 0.37 + distance * 0.13 * Math.cos(angle);
        const k = profile.findIndex(([, z]) => z >= a);
        if (k < 0) {
          high = distance;
          continue;
        }
        const [a0, z0] = profile[k - 1],
          [a1, z1] = profile[k];
        const radius = a0 + ((a1 - a0) * (a - z0)) / (z1 - z0);
        if (
          Math.hypot(
            distance * Math.sin(angle),
            altitude + Math.max(0, a - 0.4) * 2.8,
          ) < radius
        )
          low = distance;
        else high = distance;
      }
      p.setXYZ(
        i,
        side * Math.sin(angle) * (low + 0.009) * r,
        altitude * r,
        l * (0.37 + 0.13 * (low + 0.009) * Math.cos(angle)),
      );
    }
    g.computeVertexNormals();
    put(g, 0, y, 0, pane);
  }
  // Fin in the vertical longitudinal plane, with a diagonal tail flash.
  function fin(points: number[][], width: number, color: number) {
    const path = new T.Shape(
      points.map(([a, b]) => new T.Vector2(-a * l, b * r)),
    );
    put(
      new T.ExtrudeGeometry(path, {
        depth: width,
        bevelEnabled: false,
      }).rotateY(Math.PI / 2),
      -width / 2,
      y,
      0,
      color,
    );
  }
  const top = prop ? 4.6 : 4;
  fin(
    [
      [-0.484, 0.25],
      [-0.291, 0.58],
      [-0.442, top],
      [-0.497, top],
    ],
    r * 0.17,
    paint,
  );
  fin(
    [
      [-0.486, 1.32],
      [-0.345, 1.92],
      [-0.368, 2.41],
      [-0.489, 1.73],
    ],
    r * 0.18,
    trim,
  );
  function wheels(x: number, z: number, d: number) {
    gear.ring(x, d, z, 0.12, y - d, metal, 0.11, 0, 8);
    for (const side of [-1, 1]) {
      const wheel = new T.CylinderGeometry(d, d, d * 0.61, 12).rotateZ(
        Math.PI / 2,
      );
      gear.put(wheel, x + side * d * 0.43, d, z, tyre);
      if (fine)
        gear.put(
          new T.CylinderGeometry(0.52 * d, 0.52 * d, 0.04, 10).rotateZ(
            Math.PI / 2,
          ),
          x + side * d * 0.75,
          d,
          z,
          metal,
        );
    }
  }
  wheels(0, 0.34 * l, r * 0.16);
  props(gear).bar(
    [0, r * 0.31, l * 0.34],
    [0, y - r * 0.72, l * 0.307],
    0.112,
    metal,
  );
  gear.box(0, r * 0.42, 0.34 * l, 0.47, 0.18, 0.28, tyre);
  for (const sign of [-1, 1])
    gear.box(
      sign * 0.131,
      r * 0.42,
      0.34 * l + 0.16,
      0.15,
      0.124,
      0.045,
      0xfff0c4,
      LAMP,
    );
  for (const side of [-1, 1])
    later(() => {
      const wingY = prop ? y + 0.8 * r : y - 0.28 * r,
        reach = span / 2,
        sweep = l * (prop ? 0.057 : 0.169),
        rise = prop ? 0 : span * 0.041;
      const chord = l * (prop ? 0.125 : 0.24);
      const stations = [
        [0, chord, 0, 0],
        [reach * 0.36, chord * (prop ? 0.94 : 0.59), sweep * 0.29, rise * 0.26],
        [reach, chord * (prop ? 0.46 : 0.19), sweep, rise],
      ];
      wing(w, side, wingY, 0, stations, r * 0.31, 0xdce1e2);
      wing(
        w,
        side,
        y + (prop ? top - 0.1 : 0.66) * r,
        -0.404 * l,
        [
          [0, l * 0.108, 0, 0],
          [span * 0.19, l * 0.04, l * 0.071, r * 0.42],
        ],
        r * 0.16,
        shell,
      );
      if (!prop) {
        wing(
          w,
          side,
          wingY,
          0,
          [
            stations[2],
            [reach + 0.22 * r, chord * 0.15, sweep + 0.12 * r, rise + 0.24 * r],
            [
              reach + 0.39 * r,
              chord * 0.054,
              sweep + 0.59 * r,
              rise + 1.04 * r,
            ],
          ],
          0.095 * r,
          paint,
        );
      }
      if (fine) {
        // Trailing edge panels, hinge fairings and metallic leading edges.
        for (let j = 1; j < stations.length; j++) {
          const ends = stations.slice(j - 1, j + 1);
          for (const u of [0.04, 0.76]) {
            const [a, b] = ends.map(
              ([span, c, back, h]): [number, number, number] => [
                side * span,
                wingY + h + ((r * c) / chord) * (u < 0.1 ? 0.095 : 0.09),
                c * (0.42 - u) - back,
              ],
            );
            bar(a, b, u < 0.1 ? 0.094 : 0.043, metal);
          }
        }
        for (const t of [0.13, 0.43, 0.72]) {
          const x = side * reach * (0.36 + t * 0.64),
            c = stations[1][1] * (1 - t) + stations[2][1] * t;
          const h = wingY + rise * (0.26 + 0.74 * t),
            back = sweep * (0.29 + 0.71 * t);
          put(
            new T.SphereGeometry(1, 10, 8).scale(
              0.095 * r,
              0.086 * r,
              c * 0.42,
            ),
            x,
            h - r * 0.054,
            -back - c * 0.36,
            metal,
          );
        }
      }
      box(
        side * reach,
        wingY + rise,
        -sweep + 0.21,
        0.17,
        0.17,
        0.26,
        side > 0 ? 0xff2334 : 0x29ff8a,
        LAMP,
      );
      const { x: offset, h, z, m, rotor: disc } = engine(kind);
      const x = side * offset;
      const nacelle = (
        front: number,
        rear: number,
        depth: number,
        offset: number,
        colour: number,
      ) =>
        put(
          new T.CylinderGeometry(front * m, rear * m, depth * m, sides).rotateX(
            Math.PI / 2,
          ),
          x,
          h,
          z + offset * m,
          colour,
        );
      box(
        x,
        (wingY + h) / 2,
        z - 1.05 * m,
        0.36,
        Math.abs(wingY - h) + 0.6,
        m * 2.5,
        metal,
      );
      // Leave the intake hollow in front of the recessed fan disk.
      nacelle(1, 0.79, prop ? 5 : 2.25, prop ? 0 : -0.2, paint);
      if (!prop) {
        nacelle(0.903, 0.88, 0.19, -0.31, trim);
        nacelle(0.41, 0.3, 0.41, -2.62, metal);
        nacelle(0.3, 0.025, 0.52, -3.07, tyre);
      }
      nacelle(0.66, 0.43, 1.27, prop ? -3 : -1.85, tyre);
      if (prop) {
        nacelle(0.96, 1, 0.18, 2.51, metal);
      } else {
        const lip = new T.LatheGeometry(
          [
            [1, 0.87],
            [1.01, 1.32],
            [0.995, 1.41],
            [0.95, 1.47],
            [0.898, 1.46],
            [0.86, 1.4],
            [0.852, 1.31],
            [0.852, 0.87],
          ].map(([r, z]) => new T.Vector2(m * r, m * z)),
          sides,
        ).rotateX(Math.PI / 2);
        put(lip, x, h, z, metal);
      }
      nacelle(0.88, 0.88, 0.05, disc - 0.084, pane);
      nacelle(0.02, 0.21, 0.42, disc + 0.12, metal);
      if ((fine || prop) && (!fan || side > 0))
        for (let i = 0; i < (prop ? 6 : 20); i++) {
          const a = (i * Math.PI) / (prop ? 3 : 10),
            b = prop ? 2.9 * m : 0.81 * m;
          const blade = prop
            ? new T.BoxGeometry(0.16, b, 0.064)
                .translate(0, b / 2, 0)
                .rotateZ(a)
            : new T.ExtrudeGeometry(
                new T.Shape()
                  .moveTo(0, 0)
                  .quadraticCurveTo(-m * 0.15, b * 0.64, 0, b)
                  .lineTo(m * 0.17, b)
                  .quadraticCurveTo(0, b * 0.68, m * 0.08, 0)
                  .closePath(),
                { depth: 0.035, bevelEnabled: false, curveSegments: 4 },
              ).rotateZ(a);
          const rotor = fan ?? w,
            cx = fan ? 0 : x,
            cy = fan ? 0 : h,
            cz = fan ? 0 : z + disc * m;
          rotor.put(blade, cx, cy, cz, prop ? tyre : 0x53616a);
          if (prop)
            rotor.box(
              cx - b * Math.sin(a),
              cy + b * Math.cos(a),
              cz,
              0.14,
              0.14,
              0.08,
              trim,
            );
        }
      for (const bogie of heavy ? [-0.55, 0.55] : [0])
        wheels(side * r * 1.4, -l * 0.07 + bogie, r * 0.204);
      for (const [a, b] of [
        [0.015, 0.345],
        [0.37, 0.67],
        [0.697, 1],
      ])
        glass(side, a, b);
      // Wrap the two painted ribbons around the curved body, sweeping
      // them up to the tail and tapering under the flight deck.
      for (const [offset, depth, colour] of [
        [-0.167, 0.164, paint],
        [-0.292, 0.047, trim],
      ]) {
        const band = new T.PlaneGeometry(1, 1, 64, 4);
        const positions = band.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          const station = 0.391 - (0.5 + side * positions.getX(i)) * 0.806;
          const k = profile.findIndex(([, z]) => z >= station);
          const [a, z0] = profile[k - 1],
            [b, z1] = profile[k];
          const size = a + ((b - a) * (station - z0)) / (z1 - z0);
          const lift = T.MathUtils.smoothstep(-station, 0.15, 0.435);
          const taper = 1 - T.MathUtils.smoothstep(station, 0.317, 0.391);
          const alt = offset + lift * 0.49 + positions.getY(i) * depth * taper;
          const x = Math.sqrt(size ** 2 - alt ** 2) + 0.005;
          positions.setXYZ(
            i,
            side * x * r,
            r * (alt + Math.max(0, -station - 0.28) * 2.2),
            station * l,
          );
        }
        band.computeVertexNormals();
        put(band, 0, y, 0, colour);
      }
      if (!fine) return;
      const leg = side * r * 1.4;
      props(gear).bar(
        [leg, 0.34 * r, -0.07 * l],
        [leg * 0.34, y, -0.07 * l],
        0.12,
        metal,
      );
      const window = new T.SphereGeometry(0.145, 7, 5).scale(0.45, 1.41, 1);
      for (let a = -0.25 * l; a < 0.345 * l; a += 0.81) {
        if (
          Math.abs(a + 0.23 * l) < 0.57 ||
          Math.abs(a) < 0.54 ||
          Math.abs(a - doorStation * l) < 0.53
        )
          continue;
        put(window, side * 0.99 * r, y + 0.126 * r, a, pane);
      }
      for (const a of [-0.23, 0, doorStation]) {
        box(side * r, y - 0.05 * r, a * l, 0.046, 1.94, 0.89, metal);
        box(side * (r + 0.024), y - 0.05 * r, a * l, 0.048, 1.82, 0.79, shell);
        box(
          side * (r + 0.055),
          y - 0.13,
          a * l + 0.16,
          0.04,
          0.055,
          0.24,
          metal,
        );
        box(side * (r + 0.051), y + 0.33, a * l, 0.024, 0.34, 0.23, pane);
      }
    });
  ring(0, y + r, 0, 0.095, 0.13, 0xff2222, 0.09, LAMP, 8);
}
export const aircraftBuilders = {
  jet: (w: Workshop) => plane(w, "jet"),
  turboprop: (w: Workshop) => plane(w, "turboprop"),
  widebody: (w: Workshop) => plane(w, "widebody"),
};

// High-wing trainer with a braced mainplane, fixed tricycle gear and
// a two-blade propeller. The cabin sides slope into the rear windows.
export function trainer(w: Workshop, propeller: Workshop) {
  const { put, box, ring } = w,
    { bar } = props(w);
  const { paint, trim } = aircraft.cessna;
  function panel(
    path: number[][],
    width: number,
    colour: number,
    bevel = 0.02,
  ) {
    const shape = new T.Shape(path.map(([z, y]) => new T.Vector2(-z, y)));
    const g = new T.ExtrudeGeometry(shape, {
      depth: width,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
    }).rotateY(Math.PI / 2);
    put(g, -width / 2, 0, 0, colour);
  }
  // The cone narrows towards the tail while its keel rises.
  const body = new T.LatheGeometry(
    [
      [-4.19, 0.045],
      [-3.79, 0.16],
      [-1.2, 0.37],
      [0, 0.57],
      [1.8, 0.59],
      [2.55, 0.51],
      [3.28, 0.48],
      [3.61, 0.37],
    ].map(([z, r]) => new T.Vector2(r, z)),
    24,
  ).rotateX(Math.PI / 2);
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    pos.setY(i, 1.27 + Math.max(0, -z) * 0.092 + pos.getY(i) * 0.88);
  }
  body.computeVertexNormals();
  put(body, 0, 0, 0, shell);
  panel(
    [
      [-1.47, 1.52],
      [0.14, 2.16],
      [1.84, 2.16],
      [2.54, 1.48],
      [2.27, 1.03],
      [0, 1.04],
    ],
    1.02,
    shell,
    0.08,
  );
  panel(
    [
      [-0.94, 1.56],
      [0.19, 2.086],
      [1.88, 2.086],
      [2.48, 1.56],
    ],
    1.2,
    pane,
  );
  // Front and rear windscreens sit just proud of the sloping cabin shell.
  put(new T.BoxGeometry(0.98, 0.025, 0.69).rotateX(0.77), 0, 1.84, 2.315, pane);
  put(
    new T.BoxGeometry(0.95, 0.028, 1.02).rotateX(-0.378),
    0,
    1.85,
    -0.888,
    pane,
  );
  panel(
    [
      [-4.19, 1.54],
      [-4.08, 2.78],
      [-3.61, 2.78],
      [-2.74, 1.87],
      [-1.75, 1.59],
    ],
    0.092,
    paint,
  );
  panel(
    [
      [-4.14, 2.24],
      [-3.54, 2.58],
      [-3.4, 2.44],
      [-4.14, 2.04],
    ],
    0.104,
    shell,
  );
  panel(
    [
      [-4.14, 2],
      [-3.36, 2.41],
      [-3.29, 2.33],
      [-4.14, 1.9],
    ],
    0.105,
    trim,
  );
  ring(0, 2.8, -3.93, 0.064, 0.085, 0xff211e, 0.058, LAMP, 10);
  const tyreMesh = new T.CylinderGeometry(0.237, 0.237, 0.15, 20).rotateZ(
    Math.PI / 2,
  );
  function wheel(x: number, z: number) {
    put(tyreMesh, x, 0.237, z, tyre);
    put(
      new T.CylinderGeometry(0.109, 0.109, 0.163, 16).rotateZ(Math.PI / 2),
      x,
      0.237,
      z,
      metal,
    );
    put(
      new T.SphereGeometry(1, 16, 10).scale(0.141, 0.153, 0.39),
      x,
      0.366,
      z - 0.05,
      shell,
    );
    box(x, 0.38, z, 0.283, 0.046, 0.41, paint);
  }
  wheel(0, 2.92);
  bar([0, 0.38, 2.92], [0, 1.04, 2.73], 0.116, metal);
  for (const s of [-1, 1]) {
    wing(
      w,
      s,
      2.18,
      1.04,
      [
        [0, 1.71, 0, 0],
        [2.7, 1.63, 0, 0.052],
        [5.45, 1.04, 0.19, 0.16],
      ],
      0.21,
      shell,
    );
    wing(
      w,
      s,
      2.18,
      1.04,
      [
        [5.26, 1.09, 0.177, 0.149],
        [5.51, 1.04, 0.19, 0.164],
      ],
      0.154,
      paint,
    );
    wing(
      w,
      s,
      1.62,
      -3.46,
      [
        [0, 1.13, 0, 0],
        [1.82, 0.61, 0.26, 0.04],
      ],
      0.112,
      shell,
    );
    // Fuel caps, flap and aileron seams, red outboard tips.
    ring(s * 1.25, 2.329, 1.29, 0.089, 0.016, metal, 0.089, 0, 12);
    bar([s * 0.64, 2.246, 0.43], [s * 2.7, 2.283, 0.458], 0.024, metal);
    bar([s * 2.7, 2.283, 0.458], [s * 5.28, 2.376, 0.488], 0.026, metal);
    bar([s * 3.14, 2.266, 0.124], [s * 3.14, 2.299, 0.465], 0.022, metal);
    bar([s * 0.45, 0.99, 1.2], [s * 3.48, 2.24, 1.23], 0.087, shell);
    bar([s * 0.39, 1.04, 0.48], [s * 1.14, 0.28, 0.21], 0.105, shell);
    wheel(s * 1.14, 0.21);
    for (const [a, b] of [
      [0.16, -0.53],
      [0.92, 0.92],
      [1.83, 2.28],
    ])
      bar([s * 0.609, 2.12, a], [s * 0.609, 1.51, b], 0.066, shell);
    box(s * 0.61, 1.428, 1.12, 0.04, 0.039, 0.18, metal);
    for (const [y, d, col] of [
      [1.22, 0.128, paint],
      [1.1, 0.05, trim],
    ]) {
      bar([s * 0.608, y, 2.29], [s * 0.608, y, 0.04], d, col);
      bar([s * 0.608, y, 0.04], [s * 0.16, y + 0.42, -3.73], d, col);
      bar([s * 0.608, y, 2.29], [s * 0.41, y + 0.09, 3.51], d, col);
    }
    put(
      new T.SphereGeometry(0.077, 10, 8),
      s * 5.47,
      2.34,
      1.15,
      s > 0 ? 0xff171b : 0x19ff82,
      LAMP,
    );
    put(
      new T.SphereGeometry(1, 12, 8).scale(0.146, 0.093, 0.03),
      s * 0.209,
      1.38,
      3.614,
      tyre,
    );
    propeller.put(
      new T.SphereGeometry(1, 12, 10).scale(0.089, 0.512, 0.034).rotateY(0.32),
      0,
      s * 0.54,
      0,
      tyre,
    );
    propeller.box(0, s * 0.957, 0, 0.101, 0.07, 0.058, 0xffcb31);
  }
  put(
    new T.CylinderGeometry(0.38, 0.38, 0.05, 24).rotateX(Math.PI / 2),
    0,
    1.27,
    3.59,
    shell,
  );
  put(
    new T.CylinderGeometry(0.028, 0.173, 0.394, 24).rotateX(Math.PI / 2),
    0,
    1.27,
    3.857,
    paint,
  );
  bar([0, 2.13, 2.05], [0, 1.55, 2.63], 0.055, shell);
  bar([0, 2.19, 0.41], [0, 2.57, 0.25], 0.038, trim);
}
