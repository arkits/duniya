// Basalt armour below the sea walls of Worli and Carter Road: the boulders that
// are drawn, and the ground they make for whoever climbs out of the sea there.
import * as T from "three";
import { shores } from "./district-layout.ts";

type Shore = (typeof shores)[number];
const ROWS = 4,
  PER_ROW = 50,
  GAP = 1.61, // m between the boulders of a row
  REACH = 1.75; // m, half the width of the largest one

// It falls away from the lip to a broken tide line. Offset adjacent courses so
// the seams never form a continuous trench.
function boulder(shore: Shore, row: number, i: number) {
  const k = row * PER_ROW + i;
  const v = -39.6 + i * GAP + 0.67 * (row % 2) + 0.28 * Math.sin(17 * k);
  const size = 0.88 + 0.52 * Math.sin(k * 68.13) ** 2;
  return {
    k,
    u: -shore.edge - 7.84 - row * 1.39 + 0.28 * Math.cos(k * 19),
    v,
    y:
      shore.grade * v -
      1.24 -
      0.27 * row -
      0.16 * row * row +
      0.17 * Math.sin(k * 31),
    shape: new T.DodecahedronGeometry(size)
      .scale(1.12, 0.82, 1.19)
      .rotateY(k)
      .rotateZ(0.44 * Math.cos(k * 5)),
    color: [0x5c5449, 0x716357, 0x47403e, 0x373a39, 0x827569][
      (i + 3 * row) % 5
    ],
  };
}
export const BOULDERS = ROWS * PER_ROW;
/** All of them, or some: they take a while. */
export const boulders = (shore: Shore, from = 0, to = BOULDERS) =>
  Array.from({ length: Math.min(to, BOULDERS) - from }, (_, i) => {
    const k = from + i;
    return boulder(shore, Math.floor(k / PER_ROW), k % PER_ROW);
  });

/** The faces of a boulder that look up or down: y = a + b u + c v. */
interface Hull {
  u: number;
  v: number;
  over: number[][];
  under: number[][];
}
const hulls = new Map<Shore, Hull[]>();
function hullsOf(shore: Shore) {
  let list = hulls.get(shore);
  if (list) return list;
  list = boulders(shore).map(({ u, v, y, shape }) => {
    const { position } = shape.attributes,
      face = new T.Plane(),
      [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    const over: number[][] = [],
      under: number[][] = [];
    // Three triangles to each of the twelve faces.
    for (let i = 0; i < position.count; i += 9) {
      face.setFromCoplanarPoints(
        a.fromBufferAttribute(position, i),
        b.fromBufferAttribute(position, i + 1),
        c.fromBufferAttribute(position, i + 2),
      );
      const { x, y: up, z } = face.normal;
      if (Math.abs(up) < 1e-4) continue;
      (up > 0 ? over : under).push([y - face.constant / up, -x / up, -z / up]);
    }
    return { u, v, over, under };
  });
  hulls.set(shore, list);
  return list;
}
/** The top of the boulders over a point in the frame of a shore, or null. */
function topAt(list: Hull[], u: number, v: number) {
  let best: number | null = null;
  const i = Math.round((v + 39.6) / GAP);
  for (let row = 0; row < ROWS; row++)
    for (let j = Math.max(0, i - 2); j <= Math.min(PER_ROW - 1, i + 2); j++) {
      const rock = list[row * PER_ROW + j],
        du = u - rock.u,
        dv = v - rock.v;
      if (Math.abs(du) > REACH || Math.abs(dv) > REACH) continue;
      let top = Infinity,
        bottom = -Infinity;
      for (const [a, b, c] of rock.over)
        top = Math.min(top, a + b * du + c * dv);
      for (const [a, b, c] of rock.under)
        bottom = Math.max(bottom, a + b * du + c * dv);
      if (top >= bottom && (best === null || top > best)) best = top;
    }
  return best;
}
const ABREAST = 0.35;
const around = [
  [0, 0],
  [ABREAST, 0],
  [-ABREAST, 0],
  [0, ABREAST],
  [0, -ABREAST],
];
/**
 * The boulders underfoot, or null. Boots get the rock itself, and the body a
 * smoother line over them, `bed` being the ground between.
 */
export function seaRocks(
  x: number,
  z: number,
  bed: number,
  boot = false,
): number | null {
  for (const s of shores) {
    const dx = x - s.x,
      dz = z - s.z;
    if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
    const u = dx * s.cos - dz * s.sin,
      v = dx * s.sin + dz * s.cos;
    // From the face of the wall to the foot of the last row.
    const out = -s.edge - 6.9 - u;
    if (out < 0 || out > 7.2 || Math.abs(v) > 41.5) continue;
    const list = hullsOf(s);
    if (boot) {
      const top = topAt(list, u, v);
      return top === null ? null : Math.max(bed, s.y + top);
    }
    let sum = 0,
      met = false;
    for (const [a, b] of around) {
      const top = topAt(list, u + a, v + b);
      if (top !== null) met = true;
      sum += top === null ? bed : Math.max(bed, s.y + top);
    }
    return met ? sum / around.length : null;
  }
  return null;
}
