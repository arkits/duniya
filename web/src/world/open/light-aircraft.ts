// What is parked at Juhu (juhu-airfield.ts), each with its nose along x and
// its wheels on y 0. Drawn once into shared geometry for each paint.
import * as T from "three";
import { iron } from "./district-props.ts";
import { GLASS, type Workshop } from "./heritage.ts";
import type { Craft } from "./juhu-airfield.ts";

const white = 0xe9e7e0,
  dark = 0x2b3136,
  tyre = 0x1d1c1b,
  metal = 0xb8babb,
  // Nobody's real colours: stripe and tail.
  PAINTS = [
    [0xd2682a, 0x7c2d4d],
    [0x1f6b74, 0xe0a53a],
    [0x8b2332, 0x24406e],
  ];

/** Station along x, height of the middle, and radius up and across. */
type Rib = [x: number, y: number, up: number, across: number];
/** A skin over ribs, between two angles from the top, on both sides. */
function skin(
  { put }: Workshop,
  ribs: Rib[],
  from: number,
  to: number,
  colour: number,
  finish = 0,
  steps = 6,
) {
  for (const side of [-1, 1]) {
    const position: number[] = [],
      index: number[] = [];
    for (const [x, y, up, across] of ribs)
      for (let k = 0; k <= steps; k++) {
        const a = from + ((to - from) * k) / steps;
        position.push(x, y + up * Math.cos(a), side * across * Math.sin(a));
      }
    for (let i = 0; i + 1 < ribs.length; i++)
      for (let k = 0; k < steps; k++) {
        const a = i * (steps + 1) + k,
          b = a + steps + 1;
        if (side > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute((position.length / 3) * 2, 2),
    );
    g.setIndex(index);
    g.computeVertexNormals();
    put(g, 0, 0, 0, colour, finish);
  }
}
/** Trailing and leading edge, height or side, and thickness. */
type Chord = [back: number, front: number, at: number, thick: number];
/** A wing from `root` at `a` to `tip` at `b`, flat or standing like a fin. */
function wing(
  { put }: Workshop,
  root: Chord,
  tip: Chord,
  a: number,
  b: number,
  colour: number,
  fin = false,
) {
  const g = new T.BoxGeometry(1, 1, 1).toNonIndexed(),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const out = fin ? p.getY(i) : p.getZ(i),
      through = fin ? p.getZ(i) : p.getY(i),
      // The box keeps its corners in order whichever way it reaches.
      far = b > a ? out > 0 : out < 0,
      [back, front, at, thick] = far ? tip : root,
      x = p.getX(i) > 0 ? front : back,
      reach = far ? b : a;
    if (fin) p.setXYZ(i, x, reach, at + through * thick);
    else p.setXYZ(i, x, at + through * thick, reach);
  }
  g.computeVertexNormals();
  put(g, 0, 0, 0, colour);
}
const along = (r: number, long: number, n: number, end = r) =>
  new T.CylinderGeometry(end, r, long, n).rotateZ(-Math.PI / 2);
function wheel(
  { put, fine }: Workshop,
  x: number,
  z: number,
  r: number,
  wide: number,
) {
  put(
    new T.CylinderGeometry(r, r, wide, fine ? 14 : 8).rotateX(Math.PI / 2),
    x,
    r,
    z,
    tyre,
  );
}

function propeller(w: Workshop, paint: number) {
  const { box, put, fine } = w,
    [stripe, tail] = PAINTS[paint],
    n = fine ? 5 : 3;
  const ribs: Rib[] = [
    [-4.5, 1.5, 0.14, 0.08],
    [-1.6, 1.42, 0.44, 0.36],
    [-0.6, 1.52, 0.76, 0.54],
    [0.9, 1.5, 0.74, 0.56],
    [1.5, 1.3, 0.46, 0.5],
    [2.9, 1.26, 0.38, 0.4],
    [3.1, 1.26, 0.2, 0.2],
  ];
  skin(w, ribs, 0, 1.5, white, 0, n);
  skin(w, ribs, 1.5, 1.85, stripe, 0, 2);
  skin(w, ribs, 1.85, Math.PI, white, 0, n);
  const cabin = ribs
    .slice(2, 5)
    .map(([x, y, up, across]): Rib => [x + 0.12, y + 0.02, up, across + 0.02]);
  skin(w, cabin, 0.55, 1.3, dark, GLASS, 3);
  for (const side of [-1, 1]) {
    wing(
      w,
      [-0.75, 0.85, 2.28, 0.2],
      [-0.55, 0.6, 2.42, 0.1],
      0,
      side * 5.4,
      white,
    );
    wing(
      w,
      [-0.556, 0.606, 2.42, 0.106],
      [-0.5, 0.5, 2.432, 0.09],
      side * 4.7,
      side * 5.5,
      stripe,
    );
    wing(
      w,
      [-4.6, -3.7, 1.56, 0.08],
      [-4.6, -4, 1.56, 0.05],
      0,
      side * 1.7,
      white,
    );
    box(0.1, 0.62, side * 0.82, 0.12, 0.1, 1, metal, 0);
    wheel(w, 0.1, side * 1.24, 0.24, 0.16);
    if (!fine) continue;
    const strut = new T.BoxGeometry(0.1, 2, 0.05).rotateX(side * 0.95);
    put(strut, 0.3, 1.72, side * 1.36, metal);
  }
  wing(w, [-4.7, -3.4, 0, 0.1], [-4.8, -4.2, 0, 0.06], 1.5, 2.9, tail, true);
  wheel(w, 2.4, 0, 0.2, 0.14);
  box(2.4, 0.6, 0, 0.08, 0.7, 0.08, metal);
  put(along(0.12, 0.3, 8, 0.03), 3.25, 1.26, 0, stripe);
  box(3.16, 1.26, 0, 0.05, 1.9, 0.14, iron);
}

function helicopter(w: Workshop, paint: number) {
  const { box, put, fine } = w,
    [stripe, tail] = PAINTS[paint],
    n = fine ? 6 : 3;
  const ribs: Rib[] = [
    [-2.2, 1.95, 0.3, 0.26],
    [-1.4, 1.75, 0.9, 0.82],
    [0, 1.6, 1.15, 1.08],
    [1.7, 1.55, 1.1, 1.05],
    [2.9, 1.4, 0.76, 0.8],
    [3.5, 1.25, 0.2, 0.24],
  ];
  skin(w, ribs, 0, 1.65, white, 0, n);
  skin(w, ribs, 1.65, Math.PI, stripe, 0, n);
  const front = ribs
    .slice(3)
    .map(([x, y, up, across]): Rib => [x + 0.03, y, up + 0.02, across + 0.02]);
  skin(w, front, 0.3, 1.5, dark, GLASS, 4);
  put(along(0.14, 5.4, 10, 0.3), -4.6, 2.05, 0, white);
  wing(w, [-7.9, -6.9, 0, 0.1], [-8.4, -7.8, 0, 0.07], 2, 3.5, tail, true);
  for (const side of [-1, 1]) {
    wing(
      w,
      [-6.4, -5.8, 2.1, 0.07],
      [-6.4, -5.9, 2.1, 0.05],
      0,
      side * 1.1,
      tail,
    );
    box(0.4, 0.1, side * 1.15, 4.2, 0.09, 0.09, metal);
    for (const x of [-0.8, 1.6])
      put(
        new T.BoxGeometry(0.08, 0.9, 0.08).rotateX(side * -0.5),
        x,
        0.5,
        side * 0.95,
        metal,
      );
    if (fine) box(0.3, 1.9, side * 1.09, 1.3, 0.8, 0.05, dark, GLASS);
  }
  box(-0.4, 2.85, 0, 1.9, 0.5, 0.8, stripe);
  put(new T.CylinderGeometry(0.09, 0.12, 0.6, 8), 0, 3.35, 0, iron);
  for (const turn of [0.4, 0.4 + Math.PI / 2])
    box(0, 3.62 + turn * 0.02, 0, 10.4, 0.05, 0.3, iron, 0, turn);
  box(-8, 2.6, 0.22, 0.1, 1.7, 0.05, iron);
}

function tug(w: Workshop, paint: number) {
  const { box } = w,
    body = paint ? 0xe0a53a : 0xd8d4c6;
  box(0, 0.72, 0, 3.3, 0.6, 1.7, body);
  box(-0.95, 1.25, 0, 1.2, 0.6, 1.5, body);
  box(-0.9, 1.66, 0, 0.9, 0.3, 1.34, dark, GLASS);
  box(0.8, 1.06, 0, 1.4, 0.1, 1.5, iron);
  box(1.95, 0.5, 0, 0.8, 0.1, 0.14, iron);
  for (const x of [-1.05, 1.05])
    for (const side of [-1, 1]) wheel(w, x, side * 0.8, 0.38, 0.26);
}

export const CRAFT: Record<Craft, (w: Workshop, paint: number) => void> = {
  propeller,
  helicopter,
  tug,
};
