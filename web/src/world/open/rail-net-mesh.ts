// Draws the railway of rail-net.ts, a tile at a time: ballast, sleepers and
// rails, the masts with their wires, platforms, boundary walls and the trains
// waiting in the sidings. Uses the material of the landmarks (monuments.ts).
import * as T from "three";
import { cream, iron, tin } from "./district-props.ts";
import { PLASTER } from "./bazaars.ts";
import { PAVING, STONE, type Workshop } from "./heritage.ts";
import {
  cab,
  coach,
  engine,
  express,
  gangway,
  tanker,
  wagon,
} from "./local-train.ts";
import { GAUGE } from "./rail-track.ts";
import { BALLAST, TRACK } from "./railway.ts";
import {
  BED,
  END,
  KIND,
  PLATFORM,
  WALL,
  bendOf,
  frameOf,
  netIn,
  offsetOf,
  pointAt,
  railNet,
  roofPosts,
  slotAt,
  type Frame,
  type Line,
} from "./rail-net.ts";
import type { Tile } from "../../types/open-world.ts";

const stone = 0x85786b,
  steel = 0x8e8a84,
  rust = 0x5d4334,
  concrete = 0xa09a8c;
/** Walls are whitewashed, or painted over by whoever came last. */
const washes = [0xc9c0ab, 0xb9ae98, 0xc2a58c, 0xa9b0a4, 0xbfb8a8, 0xa88f7c];
const LOWER = 0.06; // m from the sleepers down to the plain ballast round them
/** m across that a piece of track is drawn, sleepers and all. */
export const ACROSS = 3.2;
const REACH = 9; // points at most between two masts that share wires
const WIRE = { contact: 5.18, carrier: 5.95, sag: 0.55 };

type Vec3 = [number, number, number];

/** Loose quads of one colour and finish, put into a workshop together. */
export function sheet(w: Workshop, colour: number, finish = 0) {
  const position: number[] = [],
    uv: number[] = [];
  return {
    /** Left and right of one end, then of the other, seen from outside. */
    quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, va = 0, vc = 0, vb = va, vd = vc) {
      position.push(...a, ...b, ...d, ...a, ...d, ...c);
      uv.push(0, va, 1, vb, 1, vd, 0, va, 1, vd, 0, vc);
    },
    done() {
      if (!position.length) return;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      w.put(g, 0, 0, 0, colour, finish);
    },
  };
}

/** The ground works and everything that stands on them, in the tile's frame. */
export function* railwayOf(
  w: Workshop,
  tile: Pick<Tile, "ox" | "oz">,
): Generator<void, boolean> {
  const { fine } = w,
    { beds, pieces, platforms, gantries, walls } = netIn(tile);
  if (!beds.length && !walls.length && !gantries.length) return false;
  const at = (f: Frame, side: number, up: number): Vec3 => [
      f.x - tile.ox - f.dz * side,
      f.y + up,
      f.z - tile.oz + f.dx * side,
    ],
    place = (line: Line, u: number, off: number, up: number) =>
      at(frameOf(line, u, off), 0, up);
  /** A box on the line: along it, up, and across it. */
  const block = (
    f: Frame,
    side: number,
    up: number,
    run: number,
    high: number,
    across: number,
    colour: number,
    finish = 0,
  ) => {
    const [x, y, z] = at(f, side, up);
    w.box(x, y, z, run, high, across, colour, finish, Math.atan2(-f.dz, f.dx));
  };

  /** Into how many straight bits to cut a piece, for its curve to look round. */
  const cuts = (line: Line, i: number) => {
    const bend = bendOf(line, i);
    return bend < 0.02 ? 1 : fine && bend > 0.07 ? 4 : 2;
  };

  const bed = sheet(w, stone, BALLAST);
  for (const { line, i, lo, hi, open } of beds) {
    const edge = [
      [lo - BED.toe, -3],
      [lo - BED.toe, -BED.foot],
      [lo, -BED.top - LOWER],
      [hi, -BED.top - LOWER],
      [hi + BED.toe, -BED.foot],
      [hi + BED.toe, -3],
    ];
    const parts = cuts(line, i);
    for (let n = 0; n < parts; n++)
      for (let k = 1; k < edge.length; k++) {
        const [[a, p], [b, q]] = [edge[k - 1], edge[k]],
          u = i + n / parts,
          v = i + (n + 1) / parts;
        bed.quad(
          place(line, u, a, p),
          place(line, u, b, q),
          place(line, v, a, p),
          place(line, v, b, q),
        );
      }
    // Its end, where the next piece does not hide it.
    for (const way of [0, 1]) {
      if (!open[way]) continue;
      const u = i + way;
      const [a, b, c, d]: Vec3[] = [
        place(line, u, lo - BED.toe, -3),
        place(line, u, hi + BED.toe, -3),
        place(line, u, lo, -BED.top - LOWER),
        place(line, u, hi, -BED.top - LOWER),
      ];
      if (way) bed.quad(b, a, d, c);
      else bed.quad(a, b, c, d);
    }
  }
  bed.done();
  yield;

  const track = sheet(w, stone, TRACK),
    tops = sheet(w, steel),
    sides = sheet(w, rust);
  for (const { track: t, i } of pieces) {
    const { line, ends, from, to } = t;
    // A turnout bends within a piece.
    const swings =
        (ends[0] === END.turnout && i < from + 3) ||
        (ends[1] === END.turnout && i >= to - 3),
      parts = swings ? (fine ? 6 : 3) : cuts(line, i);
    for (let p = 0; p < parts; p++) {
      const u = i + p / parts,
        v = i + (p + 1) / parts,
        a = frameOf(line, u, offsetOf(t, u)),
        b = frameOf(line, v, offsetOf(t, v)),
        // Where one runs into another, the one that goes on is on top.
        low =
          -BED.top -
          (swings ? Math.min(0.05, 0.012 + 0.005 * Math.abs(t.k)) : 0),
        run = (s: number) => line.s[i] + (line.s[i + 1] - line.s[i]) * s;
      track.quad(
        at(a, -ACROSS / 2, low),
        at(a, ACROSS / 2, low),
        at(b, -ACROSS / 2, low),
        at(b, ACROSS / 2, low),
        run(p / parts),
        run((p + 1) / parts),
      );
      if (!fine) continue;
      for (const side of [-GAUGE / 2, GAUGE / 2]) {
        const l = side - 0.036,
          r = side + 0.036;
        tops.quad(at(a, l, 0), at(a, r, 0), at(b, l, 0), at(b, r, 0));
        sides.quad(at(a, l, -0.16), at(a, l, 0), at(b, l, -0.16), at(b, l, 0));
        sides.quad(at(a, r, 0), at(a, r, -0.16), at(b, r, 0), at(b, r, -0.16));
      }
    }
    for (const [end, u, way] of [
      [ends[0], from, -1],
      [ends[1], to, 1],
    ]) {
      if (end !== END.buffer || (way < 0 ? i !== from : i !== to - 1)) continue;
      const f = frameOf(line, u, slotAt(t.k));
      f.x -= f.dx * way * 0.6;
      f.z -= f.dz * way * 0.6;
      for (const r of [-0.8, 0.8]) block(f, r, 0.4, 0.2, 1.4, 0.16, iron);
      block(f, 0, 0.92, 0.26, 0.34, 2.5, 0xa8281f);
    }
  }
  track.done();
  tops.done();
  sides.done();
  yield;

  for (const g of gantries) masts(g);
  yield;
  for (const p of platforms) {
    platform(p);
    yield;
  }
  for (const { a, b, seed } of walls) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      long = Math.hypot(dx, dz),
      low = Math.min(a.y, b.y) - 2,
      top = Math.max(a.y, b.y) + WALL.high - BED.foot,
      x = (a.x + b.x) / 2 - tile.ox,
      z = (a.z + b.z) / 2 - tile.oz,
      yaw = Math.atan2(-dz, dx),
      wash = washes[(seed >> 2) % washes.length];
    w.box(
      x,
      (low + top) / 2,
      z,
      long,
      top - low,
      WALL.thick,
      wash,
      PLASTER,
      yaw,
    );
    if (!fine) continue;
    w.box(x, top + 0.04, z, long + 0.1, 0.1, 0.36, concrete, STONE, yaw);
    for (const t of [0, 0.5])
      w.box(
        a.x + dx * t - tile.ox,
        (low + top + 0.2) / 2,
        a.z + dz * t - tile.oz,
        0.36,
        top - low + 0.2,
        0.4,
        concrete,
        STONE,
        yaw,
      );
  }
  return true;

  function masts({ line, i, slots, posts, wired }: (typeof gantries)[number]) {
    const mid = frameOf(line, i, 0),
      to = (off: number) => {
        const f = frameOf(line, i, off);
        return { ...mid, x: f.x, y: f.y, z: f.z };
      };
    const top = Math.max(...posts.map((off) => to(off).y)) + 6.9;
    for (const off of posts) {
      const f = to(off),
        high = top - f.y + 0.8;
      block(f, 0, high / 2 - 0.8, 0.24, high, 0.24, steel);
      block(f, 0, -0.35, 0.7, 0.8, 0.7, concrete, STONE);
    }
    // One post holds out an arm. More of them carry a lattice beam.
    const from = posts.length > 1 ? posts[0] : slots[0] - 1.2,
      till = posts.at(-1)!,
      span = { ...to((from + till) / 2), y: top };
    block(span, 0, -0.12, 0.12, 0.12, till - from, steel);
    block(span, 0, -0.72, 0.1, 0.1, till - from, steel);
    if (!fine) return;
    if (posts.length > 1) {
      const n = Math.max(2, Math.round((till - from) / 1.7));
      for (let k = 0; k < n; k++) {
        const bay = (till - from) / n,
          a = at({ ...to(from + k * bay), y: top }, 0, k % 2 ? -0.12 : -0.72),
          b = at(
            { ...to(from + (k + 1) * bay), y: top },
            0,
            k % 2 ? -0.72 : -0.12,
          );
        rod(a, b, 0.06, steel);
      }
    }
    for (const off of slots) {
      const f = to(off),
        drop = top - 0.72 - (f.y + WIRE.contact);
      block(f, 0, WIRE.contact + drop / 2 + 0.2, 0.06, drop - 0.4, 0.06, steel);
      block(f, 0, WIRE.contact + 0.26, 0.13, 0.3, 0.13, cream);
    }
    // The wires on to the next one, unless a flyover is too low for them.
    if (!wired) return;
    const next = railNet.gantries.find(
      (g) => g.line === line && g.i > i && g.i - i <= REACH,
    );
    if (!next) return;
    const PARTS = 4;
    for (const t of railNet.tracks) {
      if (t.line !== line || t.from > i || t.to < next.i) continue;
      const a = place(line, i, offsetOf(t, i), 0),
        b = place(line, next.i, offsetOf(t, next.i), 0),
        along = (k: number, up: number): Vec3 => [
          a[0] + (b[0] - a[0]) * k,
          a[1] + (b[1] - a[1]) * k + up,
          a[2] + (b[2] - a[2]) * k,
        ],
        carrier = (k: number) => WIRE.carrier - 4 * WIRE.sag * k * (1 - k);
      rod(along(0, WIRE.contact), along(1, WIRE.contact), 0.03, iron);
      for (let k = 0; k < PARTS; k++) {
        rod(
          along(k / PARTS, carrier(k / PARTS)),
          along((k + 1) / PARTS, carrier((k + 1) / PARTS)),
          0.03,
          iron,
        );
        if (k)
          rod(
            along(k / PARTS, WIRE.contact),
            along(k / PARTS, carrier(k / PARTS)),
            0.02,
            iron,
          );
      }
    }
  }
  function rod(a: Vec3, b: Vec3, thick: number, colour: number) {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b),
      mid = p.clone().add(q).multiplyScalar(0.5),
      way = q.sub(p),
      g = new T.BoxGeometry(thick, way.length(), thick);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        way.normalize(),
      ),
    );
    w.put(g, mid.x, mid.y, mid.z, colour);
  }

  function platform(p: (typeof platforms)[number]) {
    const { line, k, from, to } = p,
      off = slotAt(k),
      { half, high, ramp } = PLATFORM,
      s0 = line.s[from],
      s1 = line.s[to];
    const stops = [s0, s0 + ramp];
    for (let i = from + 1; i < to; i++)
      if (line.s[i] > s0 + ramp + 0.1 && line.s[i] < s1 - ramp - 0.1)
        stops.push(line.s[i]);
    stops.push(s1 - ramp, s1);
    const top = sheet(w, 0xa39a8a, PAVING),
      side = sheet(w, 0x8d8371, STONE),
      lip = sheet(w, 0xcfc8b4),
      warn = sheet(w, 0xc79a3a);
    const level = (s: number) =>
      high -
      (high + BED.top) * (1 - Math.min(1, Math.min(s - s0, s1 - s) / ramp));
    for (let j = 1; j < stops.length; j++) {
      const [a, b] = [stops[j - 1], stops[j]].map((s) => ({
        f: frameOf(line, pointAt(line, s), off),
        y: level(s),
      }));
      const strip = (
        to: ReturnType<typeof sheet>,
        l: number,
        r: number,
        up: number,
      ) =>
        to.quad(
          at(a.f, l, a.y + up),
          at(a.f, r, a.y + up),
          at(b.f, l, b.y + up),
          at(b.f, r, b.y + up),
        );
      strip(top, -half, half, 0);
      side.quad(
        at(a.f, -half, -0.8),
        at(a.f, -half, a.y),
        at(b.f, -half, -0.8),
        at(b.f, -half, b.y),
      );
      side.quad(
        at(a.f, half, a.y),
        at(a.f, half, -0.8),
        at(b.f, half, b.y),
        at(b.f, half, -0.8),
      );
      for (const e of [-1, 1]) {
        const band = (to: typeof lip, near: number, wide: number) => {
          const x = e * (half - near);
          strip(to, Math.min(x, x - e * wide), Math.max(x, x - e * wide), 0.02);
        };
        band(lip, 0, 0.32);
        if (fine) band(warn, 0.7, 0.12);
      }
    }
    for (const s of [top, side, lip, warn]) s.done();

    if (p.bare) return;
    // The roof: two wings that shed the rain onto its gutter in the middle.
    const us = roofPosts(p),
      skin = sheet(w, 0x8f9089, tin),
      under = sheet(w, 0x6d6f6a, tin),
      edges = [pointAt(line, line.s[from] + 13), ...us.slice(1, -1)].concat(
        pointAt(line, line.s[to] - 13),
      );
    for (let j = 1; j < edges.length; j++) {
      const a = frameOf(line, edges[j - 1], off),
        b = frameOf(line, edges[j], off);
      for (const e of [-1, 1]) {
        const wing = (f: Frame, lift: number): [Vec3, Vec3] => {
            const inner = at(f, 0, high + 3.5 + lift),
              outer = at(f, e * 2.5, high + 4.05 + lift);
            return e < 0 ? [outer, inner] : [inner, outer];
          },
          [p0, p1] = wing(a, 0.08),
          [q0, q1] = wing(b, 0.08),
          [r0, r1] = wing(a, 0),
          [t0, t1] = wing(b, 0);
        skin.quad(p0, p1, q0, q1);
        under.quad(r1, r0, t1, t0);
      }
    }
    skin.done();
    under.done();
    us.forEach((u, j) => {
      const f = frameOf(line, u, off);
      // Everything here reaches a little into the paving, so as not to lie in it.
      block(f, 0, high + 1.74, 0.24, 3.52, 0.24, 0x4e5b57);
      for (const e of [-1, 1])
        rod(at(f, 0, high + 2.9), at(f, e * 2.3, high + 3.96), 0.1, 0x4e5b57);
      if (!fine) return;
      block(f, 0, high + 0.22, 0.5, 0.52, 0.5, 0x2d4b49);
      // Between the posts: a bench, a bin, or a tea stall with its shutter up.
      if (j === us.length - 1) return;
      const g = frameOf(line, (u + us[j + 1]) / 2, off);
      if (j % 4 === 2) {
        block(g, 0, high + 1.09, 2.6, 2.22, 1.5, 0x2f6d72, tin);
        block(g, 0, high + 2.3, 3.1, 0.12, 2.2, 0xc0452f, tin);
        for (const e of [-1, 1]) {
          block(g, e * 0.77, high + 1.4, 2.2, 0.9, 0.04, 0x2a2320);
          block(g, e * 0.95, high + 0.95, 2.4, 0.08, 0.42, cream);
        }
      } else
        for (const e of [-1, 1]) {
          block(g, e * 0.42, high + 0.45, 2, 0.07, 0.5, 0x8a3c2c);
          block(g, e * 0.14, high + 0.75, 2, 0.5, 0.07, 0x8a3c2c);
          for (const x of [-0.8, 0.8]) {
            const leg = { ...g, x: g.x + g.dx * x, z: g.z + g.dz * x };
            block(leg, e * 0.42, high + 0.2, 0.08, 0.46, 0.44, iron);
          }
        }
    });
  }
}

/** What one kind of vehicle looks like, in its own frame. */
export const VEHICLES: Record<string, (w: Workshop) => void> = {
  car(w) {
    coach(w, 0, 0, 0);
    gangway(w, 9.71, 0, 0);
  },
  /** With its driver at the end of larger x. */
  lead(w) {
    coach(w, 0, 0, 0);
    // Inside the one of the car that it may meet there.
    gangway(w, -9.71, 0, 0, 0.04);
    cab(w, 9.52, 0, 0);
  },
  express,
  engine,
  wagon,
  tanker,
};
/** Which of them stands where in a train. */
export function vehicleOf({ kind, end }: { kind: number; end: number }) {
  if (kind === KIND.local) return end ? "lead" : "car";
  if (kind === KIND.express) return end > 0 ? "engine" : "express";
  return kind === KIND.tank ? "tanker" : "wagon";
}
/** A shade over the paint: none of them was washed on the same day. */
export function grime(train: number, i: number, tone: T.Color) {
  const a = 0.5 + 0.5 * Math.sin(train * 12.9 + 1.7),
    b = 0.5 + 0.5 * Math.sin(train * 7.3 + i * 3.1);
  return tone.setRGB(
    0.8 + 0.2 * a + 0.06 * b,
    0.8 + 0.18 * a + 0.06 * b,
    0.76 + 0.2 * a + 0.06 * b,
  );
}
