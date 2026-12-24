// The tarmac of the runways, cut into tiles, with the lights and windsocks
// beside it. Its markings are drawn in the shader (RUNWAY in monuments.ts), but
// for the numbers.
import * as T from "three";
import { cream } from "./district-props.ts";
import { LAMP, type Workshop } from "./heritage.ts";
import { sheet } from "./rail-net-mesh.ts";
import {
  HALF,
  RISE,
  STRIPS,
  pointOn,
  socksIn,
  tarmacUnder,
  type Strip,
} from "./juhu-airfield.ts";
import { TILE } from "./geo.ts";
import type { Tile } from "../../types/open-world.ts";

/** Tarmac with its markings, in monuments.ts. */
export const RUNWAY = 63;
const PIECE = 20; // m
const tar = 0x55534f,
  paint = 0xd9d6cc,
  orange = 0xd8602a;

// Seven strokes to a digit: which are drawn, and where they lie.
const DIGITS = [
  "abcdef",
  "bc",
  "abged",
  "abgcd",
  "fgbc",
  "afgcd",
  "afgedc",
].concat(["abc", "abcdefg", "abcdfg"]);
const STROKES: Record<string, number[]> = {
  a: [0, 1, 1, 1],
  b: [1, 0.5, 1, 1],
  c: [1, 0, 1, 0.5],
  d: [0, 0, 1, 0],
  e: [0, 0, 0, 0.5],
  f: [0, 0.5, 0, 1],
  g: [0, 0.5, 1, 0.5],
};
const DIGIT = { wide: 3.4, high: 8, thick: 0.95, apart: 6.4, from: 29 };

export function tarmacOf(w: Workshop, tile: Pick<Tile, "ox" | "oz">) {
  let built = false;
  const inside = ({ x, z }: { x: number; z: number }) =>
    x >= tile.ox && x < tile.ox + TILE && z >= tile.oz && z < tile.oz + TILE;
  const top = sheet(w, tar, RUNWAY),
    side = sheet(w, 0x6d675d),
    marks = sheet(w, paint);
  for (const s of STRIPS) {
    const at = (
      along: number,
      off: number,
      up = 0,
    ): [number, number, number] => {
      const p = pointOn(s, along, off);
      return [p.x - tile.ox, p.y + up, p.z - tile.oz];
    };
    for (const row of rows(s)) {
      const [a, b] = row,
        mid = (a[0] + a[1] + b[0] + b[1]) / 4;
      if (!inside(pointOn(s, mid, 0))) continue;
      built = true;
      // Measured from the nearer end, for the markings to start from both.
      const from = (v: number) => Math.min(v, s.long - v);
      top.quad(
        at(a[0], -HALF),
        at(a[1], HALF),
        at(b[0], -HALF),
        at(b[1], HALF),
        from(a[0]),
        from(b[0]),
        from(a[1]),
        from(b[1]),
      );
      const deep = -RISE - 1.6;
      side.quad(
        at(a[0], -HALF, deep),
        at(a[0], -HALF),
        at(b[0], -HALF, deep),
        at(b[0], -HALF),
      );
      side.quad(
        at(a[1], HALF),
        at(a[1], HALF, deep),
        at(b[1], HALF),
        at(b[1], HALF, deep),
      );
      if (a[0] === 0)
        side.quad(
          at(0, HALF, deep),
          at(0, HALF),
          at(0, -HALF, deep),
          at(0, -HALF),
        );
      if (b[0] === s.long)
        side.quad(
          at(s.long, -HALF, deep),
          at(s.long, -HALF),
          at(s.long, HALF, deep),
          at(s.long, HALF),
        );
    }
    if (!w.fine) continue;
    for (const [end, name] of s.names.entries()) {
      // Seen by whoever comes in over this end.
      const spot = (along: number, off: number) =>
        end ? at(s.long - along, -off, 0.03) : at(along, off, 0.03);
      if (!inside(pointOn(s, end ? s.long - 33 : 33, 0))) continue;
      [...name].forEach((digit, k) => {
        const left = (k - 0.5) * DIGIT.apart - DIGIT.wide / 2,
          t = DIGIT.thick / 2;
        for (const stroke of DIGITS[+digit]) {
          const [x0, y0, x1, y1] = STROKES[stroke],
            flat = y0 === y1,
            // Strokes meet without lying over one another.
            [l, r] = [
              left + x0 * DIGIT.wide + (flat ? t : -t),
              left + x1 * DIGIT.wide + (flat ? -t : t),
            ],
            [lo, hi] = [
              DIGIT.from + y0 * DIGIT.high + (flat ? -t : 0),
              DIGIT.from + y1 * DIGIT.high + (flat ? t : 0),
            ];
          marks.quad(spot(lo, l), spot(lo, r), spot(hi, l), spot(hi, r));
        }
      });
    }
    const lamp = (along: number, off: number, colour: number) => {
      const p = pointOn(s, along, off);
      if (!inside(p) || tarmacUnder(p.x, p.z) !== null) return;
      const [x, y, z] = at(along, off);
      w.box(x, y - RISE + 0.14, z, 0.12, 0.34, 0.12, orange);
      w.box(x, y - RISE + 0.37, z, 0.2, 0.13, 0.2, colour, LAMP);
    };
    for (let v = 0; v <= s.long; v += 30)
      for (const e of [-1, 1]) lamp(v, e * (HALF + 0.8), 0xffe9b8);
    for (let v = -16; v <= 16; v += 4) {
      lamp(-0.9, v, 0x58e07a);
      lamp(s.long + 0.9, v, 0x58e07a);
    }
  }
  top.done();
  side.done();
  marks.done();
  for (const p of socksIn(tile)) {
    built = true;
    sock(w, p.x - tile.ox, p.y - RISE, p.z - tile.oz);
  }
  return built;
}

/** Where a strip is cut across: left and right, from and to. */
function* rows(s: Strip): Generator<[number[], number[]]> {
  const cuts = [0, s.long / 2, s.long];
  for (let v = PIECE; v < s.long; v += PIECE) cuts.push(v);
  const stops = [...new Set(cuts)]
    .filter(
      (v) =>
        !s.gap ||
        v < Math.min(...s.gap.from) - 1 ||
        v > Math.max(...s.gap.to) + 1,
    )
    .sort((a, b) => a - b)
    .map((v) => [v, v]);
  if (s.gap) {
    const k = stops.findIndex(([v]) => v > Math.max(...s.gap!.to));
    stops.splice(k, 0, s.gap.from, s.gap.to);
  }
  for (let i = 1; i < stops.length; i++)
    if (stops[i - 1] !== s.gap?.from) yield [stops[i - 1], stops[i]];
}

export function sock(
  { box, put, fine }: Workshop,
  x: number,
  y: number,
  z: number,
) {
  for (let k = 0; k < 5; k++)
    box(x, y + 0.6 + k * 1.2, z, 0.14, 1.2, 0.14, k % 2 ? cream : orange);
  // The sea breeze fills it. Its far end hangs.
  let u = 0.15,
    v = 0;
  for (let k = 0; k < 5; k++) {
    const r = 0.44 - k * 0.055,
      tilt = 0.12 + k * 0.1;
    put(
      new T.CylinderGeometry(
        r - 0.055,
        r,
        0.66,
        fine ? 12 : 6,
        1,
        true,
      ).rotateZ(-Math.PI / 2 - tilt),
      x + u + Math.cos(tilt) * 0.33,
      y + 5.7 + v - Math.sin(tilt) * 0.33,
      z,
      k % 2 ? cream : orange,
    );
    u += Math.cos(tilt) * 0.66;
    v -= Math.sin(tilt) * 0.66;
  }
}
