import * as T from "three";
import { props, tin, cream, iron } from "./district-props.ts";
import { BRIDGE, backFoot, piers, trestles } from "./bandra-bridges.ts";
import { GLASS, STONE, type Workshop } from "./heritage.ts";

const steel = 0x646664,
  granite = 0x9c9588;
const roofing = 0x92928b;

/** Heads downhill along +u, -u, +v or -v from the top step at (u, v). */
interface Flight {
  u: number;
  v: number;
  du: number;
  dv: number;
  run: number;
  top: number;
  drop: number;
  steps: number;
}
function flight(w: Workshop, f: Flight) {
  const { box, put, fine } = w,
    { bar } = props(w);
  const { u, v, du, dv, run, top, drop, steps } = f;
  const turn = Math.atan2(-dv, du),
    au = Math.sin(turn),
    av = Math.cos(turn);
  // `s` metres down the flight and `a` across it.
  const at = (s: number, a: number, y: number): [number, number, number] => [
    u + du * s + au * a,
    y,
    v + dv * s + av * a,
  ];
  const tread = (s: number, y: number, deep: number, h: number, wide: number) =>
    box(
      ...at(s, 0, y),
      Math.abs(du) * deep + Math.abs(dv) * wide,
      h,
      Math.abs(dv) * deep + Math.abs(du) * wide,
      h < 0.1 ? cream : granite,
    );
  for (let i = 0; i < steps; i++) {
    const s = ((i + 0.5) * run) / steps,
      y = top - (drop * i) / steps;
    tread(s, y - 0.14, run / steps + 0.008, 0.28, 3.08);
    if (fine) tread(s + 0.144, y + 0.006, 0.046, 0.024, 3.1);
  }
  for (const edge of [-1, 1]) {
    const side = 1.49 * edge;
    for (const y of [-0.28, 1.02])
      bar(
        at(0, side, top + y),
        at(run, side, top - drop + y),
        y < 0 ? 0.31 : 0.086,
        steel,
      );
    for (let i = 0; i <= steps; i += 2) {
      const post = i % 6 === 0;
      if (!fine && !post) continue;
      const h = post ? 2.86 : 1.21;
      box(
        ...at((i * run) / steps, side, top - (drop * i) / steps + h / 2 - 0.15),
        0.09,
        h,
        0.095,
        steel,
      );
    }
    put(
      new T.BoxGeometry(Math.hypot(drop, run) + 0.16, 0.11, 1.97)
        .rotateX(edge * 0.22)
        .rotateZ(-Math.atan2(drop, run))
        .rotateY(turn),
      ...at(run / 2, edge * 0.94, top - drop / 2 + 2.76),
      roofing,
      tin,
    );
    if (fine)
      bar(
        at(run, side, top - drop + 2.56),
        at(0, side, top + 2.56),
        0.12,
        iron,
      );
  }
}
function bridge(w: Workshop, side: number) {
  const { box, put, fine } = w,
    { bar } = props(w);
  const { rise: h, head, end, foot, deck, front, back, beyond } = BRIDGE;
  const z = BRIDGE.landing,
    length = end - head,
    x = (side * (head + end)) / 2,
    inner = side * head;
  // Steel trestles carry the landing and covered stairway.
  box(x, h - 0.235, z, length, 0.47, BRIDGE.width, granite);
  for (const edge of [-1, 1]) {
    const v = z + 1.48 * edge;
    box(x, h - 0.41, v, length, 0.21, 0.19, steel);
    put(
      new T.BoxGeometry(length + 0.5, 0.098, 1.97).rotateX(edge * 0.235),
      x,
      h + 2.76,
      z + edge * 0.94,
      roofing,
      tin,
    );
    for (const at of trestles) {
      const u = side * at;
      box(u, (h - 2.4) / 2, v, 0.24, h + 2.4, 0.24, steel);
      box(u, -0.79, v, 0.65, 2.42, 0.64, granite, STONE);
      box(u, h - 0.47, v, 0.51, 0.24, 0.51, steel);
    }
    if (fine) {
      for (let i = 0; i <= 6; i++)
        box(
          inner + (side * length * i) / 6,
          h + 1.32,
          v,
          0.092,
          2.68,
          0.093,
          steel,
        );
      // Leave the way through to the deck over the tracks open.
      const spans =
        edge > 0
          ? [[head, end]]
          : [
              [head, deck - 1.45],
              [deck + 1.45, end],
            ];
      for (const y of [0.27, 0.68, 1.11])
        for (const [a, b] of spans)
          box((side * (a + b)) / 2, h + y, v, b - a, 0.068, 0.074, steel);
      for (const u of [inner + side * 0.4, inner + side * 7.9]) {
        for (const sign of [1, -1])
          bar(
            [u, sign > 0 ? 0.1 : h - 0.48, v],
            [u + side * 7.5, sign > 0 ? h - 0.48 : 0.1, v],
            0.102,
            steel,
          );
      }
    }
  }
  if (fine)
    for (const y of [0.27, 0.68, 1.11])
      box(side * end, h + y, z, 0.074, 0.068, 2.96, steel);
  flight(w, {
    u: inner,
    v: z,
    du: -side,
    dv: 0,
    run: head - foot,
    top: h,
    drop: h,
    steps: BRIDGE.steps[0],
  });
  // The turn takes the span over the tracks and down the other side.
  const u = side * deck,
    middle = (front + back) / 2,
    across = front - back;
  box(u, h - 0.24, middle, BRIDGE.width, 0.48, across, granite);
  for (const edge of [-1, 1]) {
    const a = u + edge * 1.45;
    for (let k = 0; k <= 6; k++)
      box(a, h + 1.29, 8.9 - k * 4.3, 0.12, 2.64, 0.12, steel);
    for (const v of piers) box(a, h / 2 - 1, v, 0.28, h + 2, 0.28, steel);
    for (const y of [0.61, 1.09])
      box(a, h + y, middle, 0.075, 0.083, across, steel);
    put(
      new T.BoxGeometry(1.95, 0.12, across + 0.2).rotateZ(-edge * 0.24),
      u + edge * 0.93,
      h + 2.74,
      middle,
      roofing,
      tin,
    );
  }
  flight(w, {
    u,
    v: back,
    du: 0,
    dv: -1,
    run: back - backFoot,
    top: h,
    drop: h - beyond,
    steps: BRIDGE.steps[1],
  });
}

function localTrain({ box, put, fine }: Workshop) {
  const lilac = 0x894c88,
    ivory = 0xdad5c6;
  // The tracks run behind the ticket hall. Leave the doors and steps
  // visible at the two ends of the building.
  box(0, -1.21, -12, 101, 2.42, 4.45, 0x695f55, STONE);
  if (fine)
    for (let i = -61; i <= 61; i++)
      box(i * 0.81, 0.029, -12, 0.24, 0.104, 2.65, 0x483c34);
  for (const v of [-12.67, -11.33]) box(0, 0.085, v, 100, 0.17, 0.121, iron);
  for (let i = -2; i <= 2; i++) {
    const x = i * 19.45;
    box(x, 0.64, -12, 18.86, 0.6, 2.72, iron);
    box(x, 2.17, -12, 19.04, 2.73, 3.09, ivory);
    box(x, 1.26, -12, 19.08, 0.89, 3.114, lilac);
    put(
      new T.CylinderGeometry(1, 1, 19.07, 16)
        .rotateZ(Math.PI / 2)
        .scale(1, 0.56, 1.546),
      x,
      3.54,
      -12,
      0xa19e94,
    );
    if (i < 2) box(x + 9.71, 2.09, -12, 0.49, 2.83, 2.6, iron);
    if (!fine) continue;
    for (const k of [-1, 1]) {
      box(x + k * 6.65, 0.43, -12, 3, 0.39, 2.92, iron);
      for (const j of [-1, 1])
        put(
          new T.CylinderGeometry(0.409, 0.409, 2.29, 10).rotateX(Math.PI / 2),
          x + k * 6.65 + j * 0.92,
          0.46,
          -12,
          iron,
        );
    }
    for (let j = -5; j <= 5; j++) {
      const door = Math.abs(j) === 3;
      for (const face of [-1, 1]) {
        const u = x + j * 1.686,
          v = -12 + face * 1.57;
        if (door) {
          box(u, 2.04, v, 1.56, 2.41, 0.057, 0x3c3436);
          for (const dx of [-0.58, 0.58])
            box(u + dx, 2.04, v + face * 0.06, 0.064, 2.35, 0.068, cream);
        } else {
          box(u, 2.49, v, 1.32, 1.26, 0.055, iron);
          box(u, 2.49, v + face * 0.045, 1.2, 1.14, 0.05, 0x35424a, GLASS);
          for (const y of [2.18, 2.4, 2.62])
            box(u, y, v + face * 0.087, 1.22, 0.036, 0.032, granite);
        }
      }
    }
  }
}

export function bandraPlatforms(w: Workshop) {
  for (const side of [-1, 1]) bridge(w, side);
  localTrain(w);
  if (!w.fine) return;
  const { bar, cable } = props(w);
  // The poles stand on the platform edge, their lines framing the roof.
  for (const side of [-1, 1]) {
    for (const v of [-8, 17]) {
      const u = side * 23.8;
      bar([u, -1, v], [u, 11.95, v], 0.145, iron);
      bar([u - 0.85, 11.6, v], [u + 0.85, 11.6, v], 0.092, steel);
      for (const dx of [-0.68, 0.62])
        w.ring(u + dx, 11.6, v, 0.068, 0.25, cream, 0.068, 0, 6);
    }
    for (const dx of [-0.68, 0.62])
      cable(
        [side * 23.8 + dx, 11.85, -8],
        [side * 23.8 + dx, 11.85, 17],
        1.76,
        iron,
        0,
        0.028,
      );
    const x = side * 23.8;
    if (side > 0) {
      // Feed the lamp on the approach from the platform crossarm.
      bar([24, -1.8, 32], [24, 9.1, 32], 0.148, iron);
      bar([23, 8.82, 32], [25, 8.82, 32], 0.115, steel);
      for (const dx of [-0.68, 0.62]) {
        w.ring(24 + dx, 8.82, 32, 0.071, 0.25, cream, 0.071, 0, 6);
        cable(
          [x + dx, 11.85, 17],
          [24 + dx, 9.07, 32],
          1.57 + dx * 0.25,
          iron,
          0,
          0.032,
        );
      }
      bar([24, 7.3, 32], [21.9, 8, 32], 0.096, iron);
      w.box(21.66, 8, 32, 0.75, 0.146, 0.34, steel);
    }
    w.box(x, 7.62, 17, 0.43, 0.81, 0.4, steel);
    bar([x, 7.87, 17], [x - side * 1.79, 8.39, 17], 0.106, iron);
    w.box(x - side * 1.95, 8.39, 17, 0.63, 0.14, 0.27, steel);
  }
}

// Four faces with raised brass bezels. The hands meet at the same
// local time on every side of the square lantern.
export function stationClock({ box, put, fine }: Workshop) {
  const teak = 0x53372b,
    brass = 0xae7c46;
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a);
    const face = (g: T.BufferGeometry, z: number, paint: number) =>
      put(g.rotateY(a), s * z, 14.25, c * z, paint);
    box(s * 2.76, 14.25, c * 2.76, 5.32, 2.75, 0.23, teak, 0, a);
    face(
      new T.CylinderGeometry(1.18, 1.18, 0.095, 32).rotateX(Math.PI / 2),
      2.96,
      cream,
    );
    face(new T.TorusGeometry(1.182, 0.1, 6, 32), 3.01, brass);
    if (!fine) continue;
    const stroke = (
      angle: number,
      offset: number,
      length: number,
      width: number,
      z: number,
    ) =>
      face(
        new T.BoxGeometry(width, length, 0.039)
          .translate(0, offset, 0)
          .rotateZ(angle),
        z,
        iron,
      );
    for (let j = 0; j < 12; j++)
      stroke((j * Math.PI) / 6, 1.008, j % 3 ? 0.148 : 0.218, 0.056, 3.036);
    stroke(-0.98, 0.394, 0.99, 0.069, 3.072);
    stroke(0.936, 0.241, 0.683, 0.09, 3.117);
    for (const edge of [-1, 1]) {
      for (const u of [1.65, 2.42])
        box(
          2.91 * s + edge * u * c,
          14.25,
          2.91 * c - edge * u * s,
          0.129,
          2.72,
          0.161,
          brass,
          0,
          a,
        );
      for (let j = 0; j < 8; j++)
        box(
          2.87 * s + edge * 2.04 * c,
          13.19 + j * 0.297,
          2.87 * c - edge * 2.04 * s,
          0.67,
          0.1,
          0.144,
          iron,
          0,
          a,
        );
    }
  }
}

export function bookingArch({ put, box, fine }: Workshop) {
  const sandstone = 0xcaad82;
  // Recess the opening under the gable. The span between the two
  // existing piers stays open from the pavement through to the doors.
  const r = 3.96,
    base = 2.16;
  const shape = new T.Shape()
    .moveTo(-r, base)
    .lineTo(-r, 4.44)
    .lineTo(r, 4.44)
    .lineTo(r, base);
  shape.absellipse(0, base, r, 1.93, 0, Math.PI, false, 0);
  put(
    new T.ExtrudeGeometry(shape, {
      depth: 0.69,
      bevelEnabled: false,
      curveSegments: 16,
    }),
    0,
    0,
    8.97,
    sandstone,
    STONE,
  );
  for (const edge of [-1, 1]) {
    box(4.29 * edge, 2.18, 9.34, 0.63, 4.42, 0.77, sandstone, STONE);
    for (const h of [0.42, base, 4.21])
      box(4.29 * edge, h, 9.37, 0.91, 0.24, 0.99, cream);
  }
  if (!fine) return;
  for (let i = 0; i < 27; i++) {
    const a = ((i + 0.5) * Math.PI) / 27,
      c = Math.cos(a),
      s = Math.sin(a);
    const tangent = Math.atan2(1.93 * c, -r * s);
    const len = (Math.hypot(r * s, 1.93 * c) * Math.PI) / 27;
    put(
      new T.BoxGeometry(len * 0.963, i === 13 ? 0.439 : 0.254, 0.163).rotateZ(
        tangent,
      ),
      r * c,
      base + 1.93 * s,
      9.712,
      i % 3 ? 0xdec7a4 : 0xb9976b,
    );
  }
}
