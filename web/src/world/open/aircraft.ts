// Parked aircraft face local +Z. The three types share a lofted fuselage,
// but differ in their wing mounting, tail, powerplants and landing gear.
import * as T from "three";
import { aircraft } from "./airport-layout.ts";
import { props } from "./district-props.ts";
import { LAMP, type Workshop } from "./heritage.ts";

const shell = 0xf4f2e9,
  metal = 0xa3acaf,
  tyre = 0x1e2227,
  pane = 0x142534;
function plane(w: Workshop, kind: keyof typeof aircraft) {
  const { length: l, span, radius: r, axis: y, paint, trim } = aircraft[kind],
    { put, box, ring, later, fine } = w;
  const prop = kind === "turboprop",
    heavy = kind === "widebody",
    sides = fine ? 24 : 12;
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
    [0.27, 0.492],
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
  // A swept surface specified by the root and tip chord, sweep and dihedral.
  function foil(
    side: number,
    base: number,
    z: number,
    width: number,
    chord: number,
    sweep: number,
    rise: number,
    thickness: number,
    colour: number,
  ) {
    const shape = new T.Shape()
      .moveTo(0, -chord * 0.58)
      .lineTo(side * width, -sweep - chord * 0.12)
      .lineTo(side * width, -sweep + chord * 0.12)
      .lineTo(0, chord * 0.42)
      .closePath();
    const wing = new T.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
    }).rotateX(Math.PI / 2);
    const pos = wing.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.abs(pos.getX(i)) / width;
      pos.setY(i, pos.getY(i) * (1 - t * 0.77) + rise * t);
    }
    wing.computeVertexNormals();
    put(wing, 0, base, z, colour);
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
    ring(x, d, z, 0.12, y - d, metal, 0.11, 0, 8);
    for (const side of [-1, 1]) {
      const wheel = new T.CylinderGeometry(d, d, d * 0.61, 12).rotateZ(
        Math.PI / 2,
      );
      put(wheel, x + side * d * 0.43, d, z, tyre);
      if (fine)
        put(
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
  for (const side of [-1, 1])
    later(() => {
      const wingY = prop ? y + 0.8 * r : y - 0.28 * r,
        reach = span / 2,
        sweep = l * (prop ? 0.057 : 0.169),
        rise = prop ? 0 : span * 0.041;
      foil(
        side,
        wingY,
        0,
        reach,
        l * (prop ? 0.128 : 0.235),
        sweep,
        rise,
        r * 0.31,
        0xc8cfd1,
      );
      foil(
        side,
        y + (prop ? top - 0.1 : 0.66) * r,
        -0.404 * l,
        span * 0.19,
        l * 0.108,
        l * 0.071,
        r * 0.42,
        r * 0.16,
        shell,
      );
      if (!prop)
        bar(
          [side * reach, wingY + rise, -sweep],
          [side * (reach + 0.39), wingY + rise + r, -sweep - 0.46],
          0.49,
          paint,
        );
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
      const x = side * span * 0.16,
        m = r * (prop ? 0.41 : 0.55),
        h = prop ? y + 0.21 * r : m + 0.52,
        z = 0.065 * l;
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
      nacelle(1, 0.79, prop ? 5 : 2.65, 0, paint);
      nacelle(0.66, 0.43, 1.27, prop ? -3 : -1.85, tyre);
      const lip = prop ? 2.5 : 1.34;
      nacelle(1, 1, 0.17, lip, metal);
      nacelle(0.88, 0.88, 0.09, lip + 0.1, pane);
      nacelle(0.02, 0.21, 0.42, lip + 0.34, metal);
      if (fine || prop)
        for (let i = 0; i < (prop ? 6 : 12); i++) {
          const a = (i * Math.PI) / (prop ? 3 : 6),
            b = prop ? 2.9 * m : 0.81 * m;
          const blade = new T.BoxGeometry(prop ? 0.16 : 0.074, b, 0.064)
            .translate(0, b / 2, 0)
            .rotateZ(a);
          put(blade, x, h, z + (lip + 0.22) * m, prop ? tyre : 0x53616a);
          if (prop)
            box(
              x - b * Math.sin(a),
              h + b * Math.cos(a),
              z + (lip + 0.22) * m,
              0.14,
              0.14,
              0.08,
              trim,
            );
        }
      for (const bogie of heavy ? [-0.55, 0.55] : [0])
        wheels(side * r * 1.4, -l * 0.07 + bogie, r * 0.204);
      // Windshield wraps around the shoulder of the nose.
      box(
        side * 0.324 * r,
        y + 0.26 * r,
        l * 0.438,
        0.78 * r,
        0.35 * r,
        0.125 * r,
        pane,
        side * 0.55,
      );
      box(
        side * 0.759 * r,
        y + 0.28 * r,
        l * 0.414,
        0.12 * r,
        0.32 * r,
        0.049 * l,
        pane,
        side * 0.32,
      );
      box(
        side * 0.987 * r,
        y - 0.18 * r,
        l * 0.036,
        0.045 * r,
        0.18 * r,
        l * 0.596,
        paint,
      );
      box(
        side * 0.983 * r,
        y - 0.31 * r,
        l * 0.036,
        0.036 * r,
        0.048 * r,
        l * 0.592,
        trim,
      );
      if (!fine) return;
      box(
        side * 0.605 * r,
        y + 0.28 * r,
        l * 0.43,
        0.088 * r,
        0.37 * r,
        0.11 * r,
        shell,
        side * 0.55,
      );
      // Scissor links and chocks under the main gear.
      const leg = side * r * 1.4;
      bar([leg, 0.34 * r, -0.07 * l], [leg * 0.34, y, -0.07 * l], 0.12, metal);
      for (const end of [-1, 1])
        box(
          leg,
          0.142,
          -0.07 * l + end * (r * 0.2 + (heavy ? 0.55 : 0)),
          0.86,
          0.23,
          0.26,
          0xe09c21,
        );
      const window = new T.SphereGeometry(0.145, 7, 5).scale(0.45, 1.41, 1);
      for (let a = -0.25 * l; a < 0.345 * l; a += 0.81) {
        if (Math.abs(a) < 0.54 || Math.abs(a - 0.305 * l) < 0.53) continue;
        put(window, side * 0.99 * r, y + 0.126 * r, a, pane);
      }
      for (const a of [-0.23, 0, 0.305]) {
        box(side * r, y - 0.05 * r, a * l, 0.046, 1.94, 0.89, metal);
        box(side * (r + 0.024), y - 0.05 * r, a * l, 0.048, 1.82, 0.79, shell);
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
