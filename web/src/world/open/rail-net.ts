// The railway outside Bandra: every line the map has room for, several tracks
// wide, with its platforms, parked trains, masts and walls. rail-net-data.ts
// has the surveyed lines, rail-net-mesh.ts draws them and rail-line.ts is the
// stretch at Bandra station, which some of these run on from. No three.js.
import { csmt, end, inTerminus } from "./csmt-layout.ts";
import { CELL, CELLS, TILE } from "./geo.ts";
import { solidBox } from "./solid-box.ts";
import { heightAt } from "./tile.ts";
import { net } from "./rail-net-data.ts";
import type { Box, Tile } from "../../types/open-world.ts";

/** As scripts/mumbai/rail-net.mjs writes it. Places along a line are points. */
export interface NetData {
  /** x and z in dm, height of the rails in cm, and slope across in mm per m. */
  lines: number[][];
  /** line, slot, from, to, and how it begins and ends. */
  tracks: number[][];
  /** line, slot, from, to, and 1 for one without a roof */
  platforms: number[][];
  /** line, slot, metres along, vehicles, kind */
  trains: number[][];
  /** line, point */
  gantries: number[][];
  /** line, side, from, to */
  walls: number[][];
  /** Name, line, from, to. Bandra has its own platforms and -1 for its place. */
  stations: [name: string, line: number, from: number, to: number][];
}

export const PITCH = 4.7; // m between tracks
export const END = { buffer: 0, turnout: 1, open: 2, fan: 3 } as const;
/** The ballast: m below the rails on top and at its foot, and its shoulder. */
export const BED = { top: 0.17, foot: 0.62, toe: 1 };
export const PLATFORM = { half: 2.6, high: 0.9, ramp: 8 };
/** m from the last track to the masts and to the wall beyond them. */
export const MAST = 2.75,
  WALL = { off: 3.5, high: 1.9, thick: 0.22 };
export const CAR = { length: 19.45, width: 3.1, high: 3.75 };
/** The kinds of train. Wagons are shorter. */
export const KIND = { local: 0, express: 1, wagon: 2, tank: 3 } as const;
export const carLength = (kind: number) => (kind < KIND.wagon ? 19.45 : 11.6);

const TURNOUT = 3; // points that one takes to run into the next track
/** The tracks of CSMT lie further apart, and these spread out to meet them. */
export const FAN = { points: 6, pitch: 7 };
const HASH = 32; // m

/** m from the middle of a line to a slot, to the right of the way it runs. */
export const slotAt = (k: number) => (k + 0.5) * PITCH;

export interface Line {
  id: number;
  n: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  tilt: Float32Array;
  s: Float32Array;
  /** To the right, long enough that tracks keep their distance in a bend. */
  nx: Float32Array;
  nz: Float32Array;
}
export interface Track {
  line: Line;
  k: number;
  from: number;
  to: number;
  ends: [number, number];
}
export interface Frame {
  x: number;
  y: number;
  z: number;
  /** Along the line. */
  dx: number;
  dz: number;
}

export function makeLine(flat: number[], id: number): Line {
  const n = flat.length / 4,
    at = (k: number, unit: number) =>
      Float32Array.from({ length: n }, (_, i) => flat[i * 4 + k] / unit);
  const line = {
    id,
    n,
    x: at(0, 10),
    z: at(1, 10),
    y: at(2, 100),
    tilt: at(3, 1000),
    s: new Float32Array(n),
    nx: new Float32Array(n),
    nz: new Float32Array(n),
  };
  const { x, z, s, nx, nz } = line;
  const way = (i: number) => {
    const dx = x[i + 1] - x[i],
      dz = z[i + 1] - z[i],
      l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  for (let i = 0; i < n; i++) {
    if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
    const a = way(Math.max(0, i - 1)),
      b = way(Math.min(n - 2, i)),
      u = a[0] + b[0],
      v = a[1] + b[1],
      l = (u * u + v * v) / 2 || 1;
    nx[i] = -v / l;
    nz[i] = u / l;
  }
  return line;
}

/** A place `u` points along a line and `off` metres to its right. */
export function frameOf(line: Line, u: number, off: number): Frame {
  const i = Math.min(line.n - 2, Math.max(0, Math.floor(u))),
    t = u - i,
    mix = (a: Float32Array) => a[i] + (a[i + 1] - a[i]) * t,
    // A curve through the points, so that rails bend rather than kink.
    curve = (a: Float32Array) => {
      const [p, q] = [a[i], a[i + 1]],
        into = i ? (q - a[i - 1]) / 2 : q - p,
        out = i + 2 < line.n ? (a[i + 2] - p) / 2 : q - p,
        bow = (into - (q - p)) * (1 - t) - (out - (q - p)) * t;
      return p + (q - p) * t + t * (1 - t) * bow;
    };
  const nx = curve(line.nx),
    nz = curve(line.nz),
    l = Math.hypot(nx, nz) || 1;
  return {
    x: curve(line.x) + nx * off,
    y: mix(line.y) + mix(line.tilt) * off,
    z: curve(line.z) + nz * off,
    dx: nz / l,
    dz: -nx / l,
  };
}
/** rad: how much a line turns at whichever end of a piece turns more. */
export function bendOf({ n, nx, nz }: Line, i: number) {
  const turn = (a: number, b: number) =>
    a < 0 || b >= n ? 0 : Math.hypot(nx[b] - nx[a], nz[b] - nz[a]);
  return Math.max(turn(i - 1, i), turn(i, i + 1), turn(i + 1, i + 2));
}
/** The point, with its fraction, that is so many metres along. */
export function pointAt(line: Line, s: number) {
  let i = 0;
  while (i < line.n - 2 && line.s[i + 1] < s) i++;
  return i + (s - line.s[i]) / (line.s[i + 1] - line.s[i]);
}
/** m from the middle of its line to a track, which swings over at a turnout. */
export function offsetOf({ k, from, to, ends }: Track, u: number) {
  const next = k > 0 ? slotAt(k - 1) : slotAt(k + 1);
  let t = 0;
  if (ends[0] === END.turnout) t = Math.max(t, 1 - (u - from) / TURNOUT);
  if (ends[1] === END.turnout) t = Math.max(t, 1 - (to - u) / TURNOUT);
  t = Math.min(1, Math.max(0, t));
  const off = slotAt(k) + (next - slotAt(k)) * t * t * (3 - 2 * t);
  if (ends[0] !== END.fan) return off;
  const f = Math.min(1, Math.max(0, 1 - (u - from) / FAN.points));
  return off * (1 + (FAN.pitch / PITCH - 1) * f * f * (3 - 2 * f));
}

interface Platform {
  line: Line;
  k: number;
  from: number;
  to: number;
  bare?: boolean;
}
/** Where the posts of a mast stand, and the tracks it holds the wires over. */
export function gantryAt(
  line: Line,
  i: number,
  tracks: Track[],
  platforms: Platform[],
) {
  const here = (t: Platform) => t.line === line && t.from <= i && t.to >= i,
    slots = tracks
      .filter(here)
      .map((t) => offsetOf(t, i))
      .sort((a, b) => a - b),
    taken = new Set(platforms.filter(here).map((p) => p.k)),
    left = slots[0] - MAST,
    right = slots.at(-1)! + MAST,
    posts = [right];
  if (slots.length > 2) posts.push(left);
  // No beam spans more than four tracks.
  for (let k = Math.ceil(left / PITCH) + 3; k * PITCH < right - 9; k += 4)
    if (!taken.has(k) && !taken.has(k - 1)) posts.push(k * PITCH);
  return { line, i, slots, posts: posts.sort((a, b) => a - b) };
}

/** Everything the data describes, with lookups. The script tries its own. */
export function createNet(data: NetData) {
  const lines = data.lines.map(makeLine);
  const tracks: Track[] = data.tracks.map(([l, k, from, to, a, b]) => ({
    line: lines[l],
    k,
    from,
    to,
    ends: [a, b],
  }));
  const platforms: Platform[] = data.platforms.map(
    ([l, k, from, to, bare]) => ({
      line: lines[l],
      k,
      from,
      to,
      bare: bare === 1,
    }),
  );
  // The ballast: slots side by side, per piece of a line, share one bed.
  const beds: {
    line: Line;
    i: number;
    lo: number;
    hi: number;
    /** Whether either end shows: the next piece is narrower, or there is none. */
    open: [boolean, boolean];
  }[] = [];
  {
    const fans = new Set(
      tracks.filter((t) => t.ends[0] === END.fan).map((t) => t.line.id),
    );
    const used = new Map<string, Set<number>>();
    for (const { line, k, from, to } of [...tracks, ...platforms])
      for (let i = from; i < to; i++) {
        const at = line.id + "_" + i;
        if (!used.has(at)) used.set(at, new Set());
        used.get(at)!.add(k);
      }
    for (const [at, slots] of used) {
      const [l, i] = at.split("_").map(Number),
        pitch = fans.has(l) && i < FAN.points ? FAN.pitch : PITCH,
        list = [...slots].sort((a, b) => a - b);
      let lo = list[0];
      list.forEach((k, j) => {
        if (list[j + 1] === k + 1) return;
        const shows = (next: number) => {
          const beside = used.get(l + "_" + next);
          for (let n = lo; n <= k; n++) if (!beside?.has(n)) return true;
          return false;
        };
        beds.push({
          line: lines[l],
          i,
          lo: lo * pitch,
          hi: (k + 1) * pitch,
          open: [shows(i - 1), shows(i + 1)],
        });
        lo = list[j + 1];
      });
    }
  }
  const grid = new Map<number, typeof beds>();
  const bucket = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  for (const bed of beds) {
    const { line, i, lo, hi } = bed,
      pad = 7;
    const corners = [i, i + 1].flatMap((u) =>
      [lo, hi].map((off) => frameOf(line, u, off)),
    );
    const xs = corners.map((p) => p.x),
      zs = corners.map((p) => p.z);
    for (
      let a = Math.floor((Math.min(...xs) - pad) / HASH);
      a <= (Math.max(...xs) + pad) / HASH;
      a++
    )
      for (
        let b = Math.floor((Math.min(...zs) - pad) / HASH);
        b <= (Math.max(...zs) + pad) / HASH;
        b++
      ) {
        const k = bucket(a, b);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k)!.push(bed);
      }
  }
  /** The bed nearest a point: m outside it, and the level of its rails. */
  function bedAt(x: number, z: number, reach: number) {
    const list = grid.get(bucket(Math.floor(x / HASH), Math.floor(z / HASH)));
    if (!list) return null;
    let best = reach,
      y = NaN;
    for (const { line, i, lo, hi } of list) {
      const ax = line.x[i],
        az = line.z[i],
        dx = line.x[i + 1] - ax,
        dz = line.z[i + 1] - az,
        l = Math.hypot(dx, dz) || 1,
        off = ((z - az) * dx - (x - ax) * dz) / l,
        // Joints fan out in a bend, so measure along at this distance out.
        a = (line.nx[i] * dx + line.nz[i] * dz) / l,
        b = (line.nx[i + 1] * dx + line.nz[i + 1] * dz) / l,
        run = ((x - ax) * dx + (z - az) * dz) / l,
        from = a * off,
        to = l + b * off,
        side = Math.max(lo - off, off - hi),
        end = Math.max(from - run, run - to),
        out = Math.max(side, end);
      if (!(out < best)) continue;
      best = out;
      const t = Math.min(1, Math.max(0, (run - from) / (to - from || 1))),
        w = Math.min(hi, Math.max(lo, off));
      y =
        line.y[i] +
        (line.y[i + 1] - line.y[i]) * t +
        (line.tilt[i] + (line.tilt[i + 1] - line.tilt[i]) * t) * w;
    }
    return best < reach ? { out: Math.max(0, best), y } : null;
  }
  const middles = platforms.map(({ line, k, from, to }) => ({
    mid: frameOf(line, (from + to) / 2, slotAt(k)),
    reach: (line.s[to] - line.s[from]) / 2 + 12,
  }));
  /** The platform over a point, or null. */
  function platformAt(x: number, z: number) {
    for (const [j, { line, k, from, to }] of platforms.entries()) {
      const { mid, reach } = middles[j];
      if (Math.abs(x - mid.x) > reach || Math.abs(z - mid.z) > reach) continue;
      for (let i = from; i < to; i++) {
        const a = frameOf(line, i, slotAt(k)),
          b = frameOf(line, i + 1, slotAt(k)),
          dx = b.x - a.x,
          dz = b.z - a.z,
          l = Math.hypot(dx, dz),
          run = ((x - a.x) * dx + (z - a.z) * dz) / l;
        if (
          run < (i === from ? 0 : -0.1) ||
          run > l + (i === to - 1 ? 0 : 0.1) ||
          Math.abs((z - a.z) * dx - (x - a.x) * dz) / l > PLATFORM.half
        )
          continue;
        const s = line.s[i] + run - line.s[from],
          end = Math.min(s, line.s[to] - line.s[from] - s);
        return (
          a.y +
          ((b.y - a.y) * run) / l -
          BED.top +
          (PLATFORM.high + BED.top) * Math.min(1, end / PLATFORM.ramp)
        );
      }
    }
    return null;
  }
  const trains = data.trains.map(([l, k, s, n, kind]) => ({
    line: lines[l],
    k,
    s,
    n,
    kind,
  }));
  /** Every vehicle of the parked trains, on its own chord of the track. */
  const cars = trains.flatMap(({ line, k, s, n, kind }, train) =>
    Array.from({ length: n }, (_, i) => {
      const long = carLength(kind),
        at = s + (i + 0.5) * long,
        a = frameOf(line, pointAt(line, at - long * 0.34), slotAt(k)),
        b = frameOf(line, pointAt(line, at + long * 0.34), slotAt(k)),
        run = Math.hypot(b.x - a.x, b.z - a.z);
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        z: (a.z + b.z) / 2,
        yaw: Math.atan2(-(b.z - a.z), b.x - a.x),
        pitch: Math.atan2(b.y - a.y, run),
        kind,
        train,
        /** -1 and 1 for the ends of the train. */
        end: i === 0 ? -1 : i === n - 1 ? 1 : 0,
      };
    }),
  );
  const gantries = data.gantries.map(([l, i, wired]) => ({
    ...gantryAt(lines[l], i, tracks, platforms),
    /** Whether its wires run on to the next one. */
    wired: wired === 1,
  }));
  /** m from the middle of a line to the outside of its ballast, per piece. */
  const edges = lines.map((line) => ({
    [-1]: new Float32Array(line.n),
    [1]: new Float32Array(line.n),
  }));
  for (const { line, i, lo, hi } of beds) {
    const edge = edges[line.id];
    edge[-1][i] = Math.min(edge[-1][i], lo);
    edge[1][i] = Math.max(edge[1][i], hi);
  }
  const walls = data.walls.flatMap(([l, side, from, to]) => {
    const line = lines[l],
      off = (i: number) =>
        edges[l][side as 1 | -1][i] + side * (WALL.off - PITCH / 2),
      // One post serves the pieces on both sides of it.
      post = (i: number) =>
        i === from
          ? off(from)
          : i === to
            ? off(to - 1)
            : (off(i - 1) + off(i)) / 2;
    return Array.from({ length: to - from }, (_, j) => ({
      a: frameOf(line, from + j, post(from + j)),
      b: frameOf(line, from + j + 1, post(from + j + 1)),
      seed: (l * 31 + from * 7 + j * 13 + side) & 255,
    }));
  });
  return {
    data,
    lines,
    tracks,
    platforms,
    beds,
    edges,
    bedAt,
    platformAt,
    cars,
    gantries,
    walls,
  };
}
export type Net = ReturnType<typeof createNet>;

export const railNet = createNet(net);

/** One map stroke per corridor. Either of the two through tracks can drop
 * out beside a road, as happens on the Western line approaching Dadar. */
export function throughRoutes() {
  const routes: { line: Line; from: number; to: number }[] = [];
  const main = railNet.tracks
    .filter(({ k }) => k === 0 || k === -1)
    .sort((a, b) => a.line.id - b.line.id || a.from - b.from);
  for (const { line, from, to } of main) {
    const last = routes.at(-1);
    if (last && last.line === line && from <= last.to)
      last.to = Math.max(last.to, to);
    else routes.push({ line, from, to });
  }
  return routes;
}

/** The ballast under a point, or null. */
export function bedUnder(x: number, z: number) {
  const at = railNet.bedAt(x, z, BED.toe);
  return at && at.y - BED.top - (at.out / BED.toe) * (BED.foot - BED.top);
}
/** Is a disc, or the footprint of a building, on one of the lines? */
export function onNet(
  x: number,
  z: number,
  r: number,
  b: Pick<Box, "x" | "z" | "w" | "d" | "cos" | "sin"> | null = null,
) {
  if (!b) return railNet.bedAt(x, z, r + 0.01) !== null;
  // The slots leave room beside the trains, so the very edge does not count.
  const cols = Math.ceil(b.w / 3),
    rows = Math.ceil(b.d / 3);
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j <= rows; j++) {
      const u = (i / cols - 0.5) * b.w,
        v = (j / rows - 0.5) * b.d,
        at = railNet.bedAt(
          b.x + u * b.cos + v * b.sin,
          b.z - u * b.sin + v * b.cos,
          0.01,
        );
      if (at) return true;
    }
  return false;
}
/** Level the land under the ballast, and keep it from burying the edges. */
export function layNet(tile: Pick<Tile, "ox" | "oz" | "heights">) {
  for (let j = -1; j <= CELLS + 1; j++)
    for (let i = -1; i <= CELLS + 1; i++) {
      const x = tile.ox + i * CELL,
        z = tile.oz + j * CELL,
        at = railNet.bedAt(x, z, 6.9);
      // CSMT is level right up to where its tracks end.
      if (!at || (z >= csmt.z + end - 0.01 && inTerminus(x, z, 9))) continue;
      const k = heightAt(i, j),
        bed = at.y - BED.foot;
      tile.heights[k] = at.out ? Math.min(tile.heights[k], bed + 0.2) : bed;
    }
}
const within = (tile: Pick<Tile, "ox" | "oz">, x: number, z: number) =>
  x >= tile.ox && x < tile.ox + TILE && z >= tile.oz && z < tile.oz + TILE;

/** The parts of the railway that belong to a tile. */
export function netIn(tile: Pick<Tile, "ox" | "oz">) {
  const mid = (line: Line, i: number, off = 0) => {
    const p = frameOf(line, i + 0.5, off);
    return within(tile, p.x, p.z);
  };
  return {
    beds: railNet.beds.filter((b) => mid(b.line, b.i, (b.lo + b.hi) / 2)),
    pieces: railNet.tracks.flatMap((track) => {
      const out: { track: Track; i: number }[] = [];
      for (let i = track.from; i < track.to; i++)
        if (mid(track.line, i, slotAt(track.k))) out.push({ track, i });
      return out;
    }),
    platforms: railNet.platforms.filter((p) =>
      mid(p.line, (p.from + p.to) / 2 - 0.5, slotAt(p.k)),
    ),
    cars: railNet.cars.filter((c) => within(tile, c.x, c.z)),
    gantries: railNet.gantries.filter((g) => mid(g.line, g.i - 0.5)),
    walls: railNet.walls.filter(({ a, b }) =>
      within(tile, (a.x + b.x) / 2, (a.z + b.z) / 2),
    ),
  };
}
/** u along a platform, in points, where a post of its roof stands. */
export function roofPosts(p: Net["platforms"][number]) {
  if (p.bare) return [];
  const a = p.line.s[p.from] + 16,
    b = p.line.s[p.to] - 16,
    n = Math.max(1, Math.round((b - a) / 9));
  return Array.from({ length: n + 1 }, (_, i) =>
    pointAt(p.line, a + ((b - a) * i) / n),
  );
}
/** Trains, masts, walls and what stands on the platforms. */
export function netWalls(tile: Tile): Box[] {
  const { cars, gantries, walls, platforms } = netIn(tile),
    boxes: Box[] = [];
  for (const c of cars) {
    const long = carLength(c.kind);
    boxes.push(
      solidBox(c.x, c.y - 0.6, c.z, long, CAR.high + 0.6, CAR.width, c.yaw),
    );
  }
  for (const { line, i, posts } of gantries)
    for (const off of posts) {
      const p = frameOf(line, i, off);
      boxes.push(solidBox(p.x, p.y - 1, p.z, 0.3, 8, 0.3, 0));
    }
  for (const { a, b } of walls) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      low = Math.min(a.y, b.y) - 2;
    boxes.push(
      solidBox(
        (a.x + b.x) / 2,
        low,
        (a.z + b.z) / 2,
        Math.hypot(dx, dz),
        Math.max(a.y, b.y) - low + WALL.high - BED.foot,
        WALL.thick,
        Math.atan2(-dz, dx),
      ),
    );
  }
  for (const p of platforms)
    for (const u of roofPosts(p)) {
      const f = frameOf(p.line, u, slotAt(p.k));
      boxes.push(solidBox(f.x, f.y + PLATFORM.high, f.z, 0.36, 3.4, 0.36, 0));
    }
  // The sides of the platforms, which only whoever stands up there clears.
  for (const { line, k, from, to } of platforms) {
    const a = line.s[from] + PLATFORM.ramp / 2,
      b = line.s[to] - PLATFORM.ramp / 2,
      n = Math.round((b - a) / 8);
    for (let i = 0; i < n; i++)
      for (const side of [-1, 1]) {
        const [p, q] = [i, i + 1].map((j) =>
            frameOf(
              line,
              pointAt(line, a + ((b - a) * j) / n),
              slotAt(k) + side * (PLATFORM.half - 0.1),
            ),
          ),
          dx = q.x - p.x,
          dz = q.z - p.z,
          top = Math.min(p.y, q.y) + (i && i < n - 1 ? PLATFORM.high : 0.3);
        boxes.push(
          solidBox(
            (p.x + q.x) / 2,
            top - 2,
            (p.z + q.z) / 2,
            Math.hypot(dx, dz),
            1.97,
            0.2,
            Math.atan2(-dz, dx),
          ),
        );
      }
  }
  return boxes;
}
