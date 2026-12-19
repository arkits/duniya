// The vehicles that stand on the railway: the local train, the blue coaches of
// an express with its engine, and two kinds of wagon. Each lies along x with
// the rails `rail` m high. Drawn into a workshop: once at Bandra station, and
// into shared geometry for the parked ones (rail-net-mesh.ts).
import * as T from "three";
import { cream, iron, tin } from "./district-props.ts";
import { GLASS, type Workshop } from "./heritage.ts";

const steel = 0x646664,
  granite = 0x9c9588,
  pane = 0x35424a,
  // Wheels are drawn this far above the foot of the rails.
  FOOT = 0.17;

/** The same workshop, with everything moved to the middle of a vehicle. */
function set(w: Workshop, x0: number, v0: number, rail: number) {
  const box: Workshop["box"] = (x, y, z, ...rest) =>
      w.box(x + x0, y + rail - FOOT, z + v0, ...rest),
    put: Workshop["put"] = (g, x, y, z, ...rest) =>
      w.put(g, x + x0, y + rail - FOOT, z + v0, ...rest);
  return { box, put, fine: w.fine };
}
type Set = ReturnType<typeof set>;

function bogies({ box, put }: Set, apart: number) {
  for (const k of [-1, 1]) {
    box(k * apart, 0.43, 0, 3, 0.39, 2.92, iron);
    for (const j of [-1, 1])
      put(
        new T.CylinderGeometry(0.409, 0.409, 2.29, 10).rotateX(Math.PI / 2),
        k * apart + j * 0.92,
        0.46,
        0,
        iron,
      );
  }
}
const barrel = (long: number, wide: number) =>
  new T.CylinderGeometry(1, 1, long, 16)
    .rotateZ(Math.PI / 2)
    .scale(1, 0.56, wide);

/** A car of the local train. */
export function coach(
  w: Workshop,
  x: number,
  v: number,
  rail: number,
  stripe = 0x894c88,
) {
  const s = set(w, x, v, rail),
    { box, put, fine } = s;
  box(0, 0.64, 0, 18.86, 0.6, 2.72, iron);
  box(0, 2.17, 0, 19.04, 2.73, 3.09, 0xdad5c6);
  box(0, 1.26, 0, 19.08, 0.89, 3.114, stripe);
  put(barrel(19.07, 1.546), 0, 3.54, 0, 0xa19e94);
  if (!fine) {
    // From afar the windows run together into one dark band.
    for (const face of [-1, 1])
      box(0, 2.49, face * 1.56, 18.2, 1.06, 0.05, pane, GLASS);
    return;
  }
  bogies(s, 6.65);
  for (let j = -5; j <= 5; j++) {
    const door = Math.abs(j) === 3;
    for (const face of [-1, 1]) {
      const u = j * 1.686,
        z = face * 1.57;
      if (door) {
        box(u, 2.04, z, 1.56, 2.41, 0.057, 0x3c3436);
        for (const dx of [-0.58, 0.58])
          box(u + dx, 2.04, z + face * 0.06, 0.064, 2.35, 0.068, cream);
      } else {
        box(u, 2.49, z, 1.32, 1.26, 0.055, iron);
        box(u, 2.49, z + face * 0.045, 1.2, 1.14, 0.05, pane, GLASS);
        for (const y of [2.18, 2.4, 2.62])
          box(u, y, z + face * 0.087, 1.22, 0.036, 0.032, granite);
      }
    }
  }
}
/** The bellows between two cars. */
export function gangway(
  w: Workshop,
  x: number,
  v: number,
  rail: number,
  less = 0,
) {
  set(w, x, v, rail).box(0, 2.09, 0, 0.49, 2.83 - less, 2.6 - less, iron);
}
/** A driver's cab on the end of a car. It looks the same from both sides. */
export function cab(w: Workshop, x: number, v: number, rail: number) {
  const { box, fine } = set(w, x, v, rail);
  const face = (
    out: number,
    y: number,
    off: number,
    high: number,
    wide: number,
    colour: number,
    finish = 0,
  ) => box(0, y, off, out * 2, high, wide, colour, finish);
  face(0.05, 2.75, 0, 1.3, 2.84, iron);
  face(0.03, 3.72, 0, 0.34, 1.5, iron);
  for (const side of [-1, 1]) {
    face(0.08, 2.78, side * 0.7, 1.04, 1.24, pane, GLASS);
    face(0.1, 1.4, side * 1.08, 0.24, 0.4, cream);
    face(0.36, 0.78, side * 0.86, 0.3, 0.3, iron);
  }
  if (!fine) return;
  face(0.05, 3.72, 0, 0.2, 1.2, 0xd9a648);
  face(0.4, 0.74, 0, 0.26, 0.24, steel);
  for (const side of [-1, 1]) face(0.11, 2.6, side * 0.62, 0.72, 0.035, iron);
}

/** A coach of a long-distance train. */
export function express(w: Workshop) {
  const s = set(w, 0, 0, 0),
    { box, put, fine } = s;
  const blue = 0x2d5482,
    pale = 0x9db9cc;
  box(0, 0.7, 0, 18.7, 0.5, 2.7, iron);
  box(0, 2.1, 0, 19, 2.6, 3.08, blue);
  put(barrel(19.02, 1.54), 0, 3.4, 0, 0x8b8f8e);
  for (const x of [-1, 1]) box(x * 9.57, 2.1, 0, 0.28, 2.7, 1.5, iron);
  for (const face of [-1, 1]) {
    box(0, 2.5, face * 1.545, 18.96, 1.02, 0.05, pale);
    if (!fine) {
      box(0, 2.5, face * 1.57, 15.4, 0.72, 0.05, pane, GLASS);
      continue;
    }
    for (let j = -6; j <= 6; j++) {
      box(j * 1.18, 2.5, face * 1.575, 0.92, 0.76, 0.05, iron);
      box(j * 1.18, 2.5, face * 1.605, 0.82, 0.66, 0.03, pane, GLASS);
      box(j * 1.18, 2.5, face * 1.625, 0.84, 0.03, 0.025, granite);
    }
    for (const x of [-1, 1]) {
      box(x * 8.75, 2.05, face * 1.56, 0.86, 2.25, 0.06, 0x24486f);
      box(x * 8.75, 2.5, face * 1.6, 0.46, 0.62, 0.04, pane, GLASS);
      for (const dx of [-0.52, 0.52])
        box(x * 8.75 + dx, 1.9, face * 1.6, 0.04, 1.5, 0.06, cream);
      box(x * 8.75, 0.62, face * 1.5, 0.8, 0.08, 0.4, iron);
    }
  }
  if (fine) bogies(s, 6.9);
}
/** Its electric engine. */
export function engine(w: Workshop) {
  const s = set(w, 0, 0, 0),
    { box, put, fine } = s;
  const red = 0xa83226;
  box(0, 0.78, 0, 18.5, 0.62, 2.8, iron);
  box(0, 2.15, 0, 16.6, 2.3, 3.04, red);
  box(0, 1.55, 0, 18.3, 1.1, 3.05, red);
  box(0, 1.62, 0, 18.36, 0.34, 3.09, cream);
  box(0, 3.4, 0, 15.6, 0.24, 2.7, 0x77797a);
  for (const x of [-1, 1]) {
    // A raked windscreen.
    put(
      new T.BoxGeometry(0.12, 1.42, 2.7).rotateZ(x * 0.62),
      x * 8.62,
      2.62,
      0,
      pane,
      GLASS,
    );
    box(x * 8.2, 2.2, 0, 1.1, 0.5, 3, red);
    box(x * 9.2, 1.4, 0, 0.1, 0.26, 2.1, cream);
    for (const side of [-1, 1])
      box(x * 9.3, 0.95, side * 0.86, 0.5, 0.3, 0.3, iron);
  }
  if (!fine) return;
  for (const face of [-1, 1])
    for (let j = -3; j <= 3; j++)
      box(j * 1.9, 2.5, face * 1.54, 1.2, 0.8, 0.05, 0x5c2620, tin);
  // One pantograph folded, one against the wire.
  box(-4.4, 3.66, 0, 1.9, 0.07, 1.5, steel);
  for (const side of [-1, 1]) {
    for (const [x, y, turn] of [
      [4.1, 3.95, 0.72],
      [4.1, 4.75, -0.72],
    ])
      put(
        new T.BoxGeometry(0.06, 1.1, 0.06).rotateZ(turn),
        x,
        y,
        side * 0.5,
        steel,
      );
  }
  box(4.4, 5.28, 0, 0.3, 0.06, 1.7, steel);
  bogies(s, 5.6);
}
/** An open wagon, heaped with coal. */
export function wagon(w: Workshop) {
  const s = set(w, 0, 0, 0),
    { box, fine } = s;
  const rust = 0x7c4231;
  box(0, 0.86, 0, 10.9, 0.3, 2.6, iron);
  for (const face of [-1, 1]) {
    box(0, 2, face * 1.45, 10.8, 2, 0.1, rust, tin);
    box(face * 5.4, 2, 0, 0.1, 2, 2.9, rust, tin);
    box(0, 3.02, face * 1.47, 10.9, 0.12, 0.16, 0x693628);
    if (fine)
      for (let j = -4; j <= 4; j++)
        box(j * 1.3, 2, face * 1.53, 0.12, 2, 0.1, 0x693628);
  }
  box(0, 2.5, 0, 10.7, 0.3, 2.8, 0x25231f);
  if (!fine) return;
  for (const x of [-3.6, -1.2, 1.3, 3.7])
    s.put(
      new T.ConeGeometry(1.9, 0.85, 8).scale(1, 1, 0.66),
      x,
      3,
      0,
      0x2b2925,
    );
  box(5.8, 0.85, 0, 0.8, 0.24, 0.24, iron); // and the next one couples to it
  bogies(s, 3.7);
}
/** A tank wagon. */
export function tanker(w: Workshop) {
  const s = set(w, 0, 0, 0),
    { box, put, fine } = s;
  box(0, 0.86, 0, 10.9, 0.28, 2.3, iron);
  const tank = (r: number, long: number) =>
    new T.CylinderGeometry(r, r, long, fine ? 18 : 10).rotateZ(Math.PI / 2);
  put(tank(1.36, 10.3), 0, 2.36, 0, 0x8f8f88);
  put(tank(1.375, 0.9), 0, 2.36, 0, 0x2f3331);
  put(new T.CylinderGeometry(0.42, 0.42, 0.4, 10), 0, 3.84, 0, steel);
  if (!fine) return;
  for (const x of [-3.4, 3.4]) {
    put(tank(1.39, 0.1), x, 2.36, 0, iron);
    box(x, 1.2, 0, 0.3, 0.5, 2.3, iron);
  }
  box(0, 3.82, 0, 5.2, 0.05, 1.1, iron);
  for (const x of [-0.62, 0.62]) box(x, 2.5, 1.46, 0.05, 2.7, 0.05, steel);
  for (let y = 1.3; y < 3.8; y += 0.35)
    box(0, y, 1.46, 1.24, 0.04, 0.04, steel);
  box(5.8, 0.85, 0, 0.8, 0.24, 0.24, iron); // and the next one couples to it
  bogies(s, 3.7);
}
