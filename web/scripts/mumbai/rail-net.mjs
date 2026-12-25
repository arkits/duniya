// Lays the railway everywhere but Bandra station: src/world/open/rail-net-data.ts.
// node scripts/mumbai/rail-net.mjs, after a bake and after rail-line.mjs.
// The bake marks the ground a railway covers (COVER.rail). This follows the
// middle of it and fits in as many tracks as there is room for, then platforms,
// parked trains, masts and boundary walls, keeping all of them off the streets.
import fs from "node:fs";
import { createStreets } from "../../src/world/open/streets.ts";
import {
  BOUNDS,
  CELL,
  CELLS,
  COVER,
  FOOTPATH,
  RANGE,
  TILE,
  isOpen,
  tileKey,
} from "../../src/world/open/geo.ts";
import { coverAt, decodeTile, groundAt } from "../../src/world/open/tile.ts";
import { corners } from "../../src/world/open/plans.ts";
import { inDistrict } from "../../src/world/open/district-layout.ts";
import { LANDMARKS } from "../../src/world/open/landmarks.ts";
import {
  csmt,
  end,
  inTerminus,
  trackAt,
} from "../../src/world/open/csmt-layout.ts";
import { onForecourt, petrolPumps } from "../../src/world/open/petrol.ts";
import { corridors } from "../../src/world/open/transmission.ts";
import { FIRST } from "../../src/world/open/rail-line.ts";
import { SERVICES } from "../../src/world/open/rail-services.ts";
import { LAST, lineAt } from "../../src/world/open/rail-track.ts";
import {
  END,
  KIND,
  PITCH,
  WALL,
  carLength,
  createNet,
  frameOf,
  gantryAt,
  makeLine,
  offsetOf,
  pointAt,
  slotAt,
} from "../../src/world/open/rail-net.ts";
import { smooth, thin, tidy, trace } from "./graph.mjs";

const STEP = 10, // m between the points of a line
  HEAD = 0.46, // m from the ground to the top of the rails
  ROOM = 2.45, // m a track needs on each side
  SHORTEST = 9, // points of a siding worth laying
  MET = 2.4, // m from a track at which another has run into it
  STUB = 6; // points past a street that are too few to cross it for
const root = new URL("../../", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root));
const map = JSON.parse(read("public/mumbai/map.json"));
const streets = createStreets(map);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));
let seed = 1853; // the first train left Bori Bunder
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

// --- The ground -------------------------------------------------------------
const NX = (BOUNDS.x1 - BOUNDS.x0) / CELL + 1,
  NZ = (BOUNDS.z1 - BOUNDS.z0) / CELL + 1;
const cover = new Uint8Array(NX * NZ),
  tiles = new Map(),
  built = new Uint8Array(((NX - 1) * CELL * ((NZ - 1) * CELL)) / 4); // 2 m cells
const BX = ((NX - 1) * CELL) / 2;
for (const key of map.tiles) {
  const [tx, tz] = key.split("_").map(Number),
    tile = decodeTile(
      new Uint8Array(read("public/mumbai/tiles/" + key + ".bin")).buffer,
      tx,
      tz,
    );
  tiles.set(key, tile);
  for (let j = 0; j <= CELLS; j++)
    for (let i = 0; i <= CELLS; i++)
      cover[((tz - RANGE.z0) * CELLS + j) * NX + (tx - RANGE.x0) * CELLS + i] =
        tile.cover[coverAt(i, j)];
  for (const b of tile.buildings) {
    const ring = corners(b),
      xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1]);
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += 1)
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) {
        const dx = x - b.x,
          dz = z - b.z;
        if (
          Math.abs(dx * b.cos - dz * b.sin) <= b.w / 2 &&
          Math.abs(dx * b.sin + dz * b.cos) <= b.d / 2
        )
          built[
            Math.floor((z - BOUNDS.z0) / 2) * BX +
              Math.floor((x - BOUNDS.x0) / 2)
          ] = 1;
      }
  }
}
const houseAt = (x, z) =>
  built[
    Math.floor((z - BOUNDS.z0) / 2) * BX + Math.floor((x - BOUNDS.x0) / 2)
  ] === 1;
const coverOf = (x, z) =>
  cover[
    Math.round((z - BOUNDS.z0) / CELL) * NX + Math.round((x - BOUNDS.x0) / CELL)
  ];
const ground = (x, z) => {
  const tile = tiles.get(tileKey(Math.floor(x / TILE), Math.floor(z / TILE)));
  return tile ? groundAt(tile, x, z) : 0;
};
const onBandra = (z) => z >= FIRST && z <= LAST;
const station = LANDMARKS.find((s) => s.id === "bandraStation");
const pumps = [...petrolPumps.values()];
/** Where the four tracks of CSMT leave it, due north. */
const mouth = {
  x: csmt.x - (trackAt(1, end) + trackAt(2, end)) / 2,
  z: csmt.z + end,
  y: csmt.level + 0.17,
};
const THROAT = 11; // points that its tracks take to reach the ground of the line
/** Ground that something else was built on by hand. */
const taken = (x, z) =>
  !isOpen(x, z) ||
  inDistrict(x, z, 3) ||
  inTerminus(x, z, 2) ||
  pumps.some((p) => onForecourt(p, x, z, 4)) ||
  LANDMARKS.some(
    (s) =>
      !s.wetland &&
      Math.hypot(x - s.x, z - s.z) < (s === station ? 84 : s.yard + 4),
  );
const free = (x, z) =>
  coverOf(x, z) === COVER.rail && !taken(x, z) && !houseAt(x, z);

// --- Lines ------------------------------------------------------------------
const grid = cover.map((c) => +(c === COVER.rail));
// Close pinholes, which would each become a loop.
for (let at = NX + 1; at < grid.length - NX - 1; at++)
  if (
    !grid[at] &&
    grid[at - 1] + grid[at + 1] + grid[at - NX] + grid[at + NX] >= 3
  )
    grid[at] = 1;
thin(grid, NX, NZ);
const graph = tidy(trace(grid, NX), { stub: 9, merge: 6 });
const world = ([i, j]) => [BOUNDS.x0 + i * CELL, BOUNDS.z0 + j * CELL];
let strokes = graph.edges.map((e) => ({ a: e.a, b: e.b, p: e.p.map(world) }));
// Join what runs straight on through a junction into one line.
for (;;) {
  let best = null,
    least = 0.75; // radians
  for (const e of strokes)
    for (const f of strokes) {
      if (e === f) continue;
      for (const n of [e.a, e.b])
        if (n === f.a || n === f.b) {
          const out = (s) => {
            const p = s.a === n ? s.p : s.p.slice().reverse(),
              q = p[Math.min(p.length - 1, 8)];
            return Math.atan2(q[1] - p[0][1], q[0] - p[0][0]);
          };
          let turn = Math.abs(out(e) - out(f)) % (2 * Math.PI);
          turn = Math.abs(Math.PI - turn);
          if (turn < least) [least, best] = [turn, [e, f, n]];
        }
    }
  if (!best) break;
  const [e, f, n] = best,
    head = e.b === n ? e.p : e.p.slice().reverse(),
    tail = f.a === n ? f.p : f.p.slice().reverse();
  strokes = strokes.filter((s) => s !== e && s !== f);
  strokes.push({
    a: e.b === n ? e.a : e.b,
    b: f.a === n ? f.b : f.a,
    p: [...head, ...tail.slice(1)],
  });
}
const long = (p) =>
  p
    .slice(1)
    .reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
// Nor does a street that breaks the ground between two ends make two lines.
const APART = 100;
for (let done = false; !done;) {
  done = true;
  for (const e of strokes) {
    const f = strokes.find((q) => {
      if (q === e) return false;
      for (const a of [0, 1])
        for (const b of [0, 1]) {
          const p = a ? e.p.slice().reverse() : e.p,
            r = b ? q.p.slice().reverse() : q.p,
            [x, z] = p.at(-1),
            [u, v] = r[0];
          if (Math.hypot(u - x, v - z) > APART) continue;
          const back = p[Math.max(0, p.length - 9)],
            on = r[Math.min(r.length - 1, 8)],
            one = Math.atan2(z - back[1], x - back[0]),
            two = Math.atan2(on[1] - v, on[0] - u);
          const gap = Math.hypot(u - x, v - z),
            straight = Math.cos(Math.atan2(v - z, u - x) - one);
          if (Math.cos(one - two) < 0.8 || (gap > 8 && straight < 0.8))
            continue;
          // Several lines may meet here, and one of them has run on already.
          if (
            strokes.some(
              (s) =>
                s !== e &&
                s !== q &&
                long(s.p) > 90 &&
                s.p.some((o) => Math.hypot(o[0] - x, o[1] - z) < 24),
            )
          )
            continue;
          e.p = [...p, ...r];
          e.a = a ? e.b : e.a;
          e.b = b ? q.a : q.b;
          return true;
        }
      return false;
    });
    if (!f) continue;
    strokes = strokes.filter((s) => s !== f);
    done = false;
    break;
  }
}
// Thinning wears the ends back. Run them on to where the ground ends.
for (const s of strokes)
  for (const at of [0, 1]) {
    if (at) s.p.reverse();
    const node = at ? s.b : s.a;
    if (strokes.filter((q) => q.a === node || q.b === node).length === 1) {
      const [x, z] = s.p[0],
        [bx, bz] = s.p[Math.min(6, s.p.length - 1)],
        l = Math.hypot(x - bx, z - bz) || 1,
        [u, v] = [(x - bx) / l, (z - bz) / l];
      let d = 0;
      while (
        d < 160 &&
        coverOf(x + u * (d + 4), z + v * (d + 4)) === COVER.rail
      )
        d += 4;
      if (d) s.p.unshift([x + u * d, z + v * d]);
    }
    if (at) s.p.reverse();
  }
strokes = strokes
  .filter((s) => long(s.p) > 90)
  .sort((a, b) => long(b.p) - long(a.p));

// Trains need whole lines. Where three ends of track meet, the straightest pair
// is not always the one that they run along: let `branch` go on into the half
// of `main` that passes `onto`, and leave the other half to end there.
function rejoin(branch, main, onto) {
  const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]),
    find = (at) =>
      strokes.reduce((a, b) => {
        const d = (s) => Math.min(...s.p.map((q) => gap(q, at)));
        return d(b) < d(a) ? b : a;
      }),
    from = find(branch),
    to = find(main),
    off = (q) => Math.min(...to.p.map((r) => gap(q, r)));
  if (from === to) throw new Error("One line already: " + branch);
  if (off(from.p[0]) < off(from.p.at(-1))) from.p.reverse();
  const last = from.p.at(-1),
    near = to.p.reduce(
      (a, q, i) => (gap(q, last) < gap(to.p[a], last) ? i : a),
      0,
    ),
    halves = [to.p.slice(0, near + 1).reverse(), to.p.slice(near)];
  const reach = (p) => Math.min(...p.map((q) => gap(q, onto)));
  if (reach(halves[0]) > reach(halves[1])) halves.reverse();
  strokes = strokes.filter((q) => q !== from && q !== to);
  strokes.push(
    { a: -1, b: -1, p: [...from.p, ...halves[0]] },
    { a: -1, b: -1, p: halves[1] },
  );
}
// The Western line on to Dadar and Mumbai Central, and CSMT to Byculla.
rejoin([900, -8000], [1300, -4000], [-140, -1390]);
rejoin([327, -1866], [900, -2100], [500, -560]);
strokes = strokes
  .filter((s) => long(s.p) > 90)
  .sort((a, b) => long(b.p) - long(a.p));

const average = (list, width) =>
  list.map((_, i) => {
    let sum = 0,
      n = 0;
    for (let k = -width; k <= width; k++) {
      if (list[i + k] === undefined) continue;
      const w = 1 - Math.abs(k) / (width + 1);
      sum += list[i + k] * w;
      n += w;
    }
    return sum / n;
  });

/** Moves a line to the middle of the ground it runs over, smoothly. */
function centre(p) {
  for (let pass = 0; pass < 6; pass++) {
    const line = makeLine(
      p.flatMap(([x, z]) => [x * 10, z * 10, 0, 0]),
      0,
    );
    const out = (i, side) => {
      let off = 0;
      while (off < 60) {
        const f = frameOf(line, i, side * (off + 1));
        if (coverOf(f.x, f.z) !== COVER.rail || houseAt(f.x, f.z)) break;
        off++;
      }
      return off;
    };
    const aside = p.map((_, i) => clamp((out(i, 1) - out(i, -1)) / 2, -12, 12));
    // A branch or a street corner widens the ground on one side for a moment.
    const steady = average(
      aside.map((_, i) => {
        const near = aside
          .slice(Math.max(0, i - 6), i + 7)
          .sort((a, b) => a - b);
        return near[near.length >> 1];
      }),
      5,
    );
    p = p.map((_, i) => {
      const f = frameOf(line, i, steady[i] * 0.7);
      return [f.x, f.z];
    });
    p = smooth(p, STEP, 5);
  }
  return p;
}

/** The service that runs along a line, or undefined. */
const serviceOn = (p) =>
  SERVICES.find(({ via }) =>
    p.some(([x, z]) => Math.hypot(x - via[0], z - via[1]) < 25),
  );
/** A street that runs beside a point of a line, rather than across it. */
function alongside(x, z, dx, dz, margin) {
  let hit = false;
  streets.roads(x, z, (street, d, _, at) => {
    if (d > street.half + margin) return;
    const q = streets.along(street, at);
    hit ||= Math.abs(q.dx * dx + q.dz * dz) > 0.72;
  });
  return hit;
}
/** Moves a line that needs both its tracks off the streets that run beside it. */
function dodge(p) {
  const line = makeLine(
      p.flatMap(([x, z]) => [x * 10, z * 10, 0, 0]),
      0,
    ),
    shifts = [0];
  for (let d = 1; d <= 12; d++) shifts.push(d, -d);
  const by = p.map(([, z], i) => {
    if (onBandra(z)) return 0;
    const free = shifts.find((d) =>
      [-PITCH / 2, PITCH / 2].every((off) => {
        const f = frameOf(line, i, off + d);
        return !alongside(f.x, f.z, f.dx, f.dz, 1);
      }),
    );
    return free ?? 0;
  });
  // A street that crosses at a slant is no reason to go round it.
  for (let i = 0, j; i < by.length; i = j + 1) {
    for (j = i; by[j]; j++);
    if (j - i < 6) by.fill(0, i, j);
  }
  // As far as the worst of what is near, and back again gently.
  const wide = by.map((_, i) =>
      by
        .slice(Math.max(0, i - 4), i + 5)
        .reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)),
    ),
    steady = average(wide, 4);
  return smooth(
    p.map((q, i) => {
      if (!steady[i]) return q;
      const f = frameOf(line, i, steady[i]);
      return [f.x, f.z];
    }),
    STEP,
    2,
  );
}

const lines = [];
for (const s of strokes) {
  let p = centre(smooth(smooth(s.p, STEP, 10), STEP, 6));
  const service = serviceOn(p);
  if (service) p = dodge(p);
  // Another leaves CSMT, and begins at the mouth of the station.
  const terminus = p.some(([x, z]) => inTerminus(x, z));
  if (terminus) {
    const away = ([x, z]) => Math.hypot(x - csmt.x, z - csmt.z);
    if (away(p[0]) > away(p.at(-1))) p.reverse();
    p = p.slice(p.findLastIndex((q) => q[1] > mouth.z - STEP / 2) + 1);
    const straight = (q) => {
      const t = ease(1.04 - (mouth.z - q[1]) / 106);
      return [q[0] + (mouth.x - q[0]) * t, q[1]];
    };
    p = smooth([[mouth.x, mouth.z], ...p].map(straight), STEP, 2).map(straight);
  }
  // One of them passes Bandra. It becomes the line already there.
  const near = (q) => onBandra(q[1]) && Math.abs(lineAt(q[1]).x - q[0]) < 30;
  const hit = p.filter(near);
  if (hit.length > 20) {
    const shift = (z) => {
      const x = lineAt(z).x,
        q = hit.reduce((a, b) =>
          Math.abs(b[1] - z) < Math.abs(a[1] - z) ? b : a,
        );
      return x - q[0];
    };
    const ends = [FIRST + 0.5, LAST - 0.5].map((z) => [z, shift(z)]);
    p = p.map(([x, z]) => {
      if (onBandra(z)) return [near([x, z]) ? lineAt(z).x : x, z];
      const [end, by] = z < FIRST ? ends[0] : ends[1];
      return [x + by * (1 - ease(Math.abs(z - end) / 130)), z];
    });
    p = smooth(p, STEP, 1);
    // A point just where the two meet, so that neither stops short.
    for (const z of [FIRST, LAST]) {
      const i = p.findIndex(
        (q, n) =>
          near(q) &&
          [p[n - 1], p[n + 1]].some(
            (o) => o && !onBandra(o[1]) && Math.abs(o[1] - z) < 2 * STEP,
          ),
      );
      if (i < 0) continue;
      p[i] = [lineAt(z).x, z];
      // Come in along its own direction, for the rails not to kink.
      const { x, slope } = lineAt(z);
      p = p.map((q) => {
        const d = Math.abs(q[1] - z);
        if (onBandra(q[1]) || d > 90) return q;
        const t = ease(1 - d / 90);
        return [q[0] + (x + slope * (q[1] - z) - q[0]) * t, q[1]];
      });
    }
  }
  const line = makeLine(
    p.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10), 0, 0]),
    lines.length,
  );
  line.terminus = terminus;
  line.service = service;
  line.bandra = p.map((q) => hit.length > 20 && near(q));
  lines.push(line);
}

// The carriage yard on the ground that CSMT leaves free to the east of it.
{
  // It sweeps round beside the station's last track, up to Carnac Road.
  const beside = Array.from({ length: 22 }, (_, i) => {
    const u = -34 - i * STEP;
    return [csmt.x - trackAt(3, u) + 22, csmt.z + u];
  });
  const line = makeLine(
    smooth(beside, STEP, 2).flatMap(([x, z]) => [
      Math.round(x * 10),
      Math.round(z * 10),
      0,
      0,
    ]),
    lines.length,
  );
  line.yard = true;
  line.bandra = Array.from({ length: line.n }, () => false);
  lines.push(line);
}

// --- Levels: follow the ground, flush with every street crossed -------------
const roadAt = (x, z) => {
  const on = streets.surfaceAt(x, z);
  return on && !on.kerb ? on.y : null;
};
for (const line of lines) {
  const index = Array.from({ length: line.n }, (_, i) => i);
  const side = (i, off) => {
    const f = frameOf(line, i, off);
    return roadAt(f.x, f.z) ?? ground(f.x, f.z) + HEAD;
  };
  let y = average(
      index.map((i) => side(i, 0)),
      5,
    ),
    tilt = average(
      index.map((i) => clamp((side(i, 8) - side(i, -8)) / 16, -0.03, 0.03)),
      4,
    );
  const roads = index.map((i) => {
    const f = frameOf(line, i, 0);
    return roadAt(f.x, f.z);
  });
  const flush = (i) => {
    let best = null;
    for (let k = -6; k <= 6; k++)
      if (roads[i + k] != null && (!best || Math.abs(k) < Math.abs(best.k)))
        best = { k, y: roads[i + k] + 0.02 };
    return best;
  };
  y = y.map((v, i) => {
    const r = flush(i);
    return r ? r.y + (v - r.y) * ease((Math.abs(r.k) - 1) / 5) : v;
  });
  // Level with the track at Bandra, on it and leading up to it.
  const met = index.filter((i) => line.bandra[i]);
  if (met.length) {
    const fit = (i) => {
      const a = clamp(i, met[0], met.at(-1)),
        t = 1 - ease(Math.abs(i - a) / 10);
      const target = lineAt(clamp(line.z[a], FIRST, LAST)).y;
      y[i] += (target - y[i]) * t;
      tilt[i] *= 1 - t;
    };
    index.forEach(fit);
  }
  if (line.yard) {
    y.fill(csmt.level + HEAD);
    tilt.fill(0);
  }
  if (line.terminus)
    index.forEach((i) => {
      const t = 1 - ease(i / 12);
      y[i] += (mouth.y - y[i]) * t;
      tilt[i] *= 1 - t;
    });
  line.y.set(y);
  line.tilt.set(tilt);
}

// --- Tracks -----------------------------------------------------------------
const tracks = []; // { line, k, from, to, ends }
const laid = new Map(); // 8 m bucket -> points of the tracks laid so far
const bucket = (x, z) => Math.floor(x / 8) * 100003 + Math.floor(z / 8);
function lay(track) {
  tracks.push(track);
  for (let u = track.from; u <= track.to; u += 0.25) {
    const f = frameOf(track.line, u, offsetOf(track, u)),
      b = bucket(f.x, f.z);
    if (!laid.has(b)) laid.set(b, []);
    laid.get(b).push({ x: f.x, z: f.z, line: track.line.id });
  }
}
for (let z = FIRST; z <= LAST; z += 2) {
  const at = lineAt(z),
    n = Math.hypot(1, at.slope);
  for (const t of [-2.35, 2.35]) {
    const x = at.x + t / n,
      v = z - (t * at.slope) / n,
      b = bucket(x, v);
    if (!laid.has(b)) laid.set(b, []);
    laid.get(b).push({ x, z: v, line: -1 });
  }
}
const gapTo = (x, z, own) => {
  let least = 9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const p of laid.get(bucket(x + i * 8, z + j * 8)) ?? [])
        if (p.line !== own)
          least = Math.min(least, Math.hypot(p.x - x, p.z - z));
  return least;
};
// Under a flyover only where there is room, and more of it for the wires.
const headroom = (x, y, z, room = 2.5) => {
  const up = streets.surfaceAt(x, z, 1e6);
  return !up?.street?.deck || up.y - y > room;
};
/** Do the wires clear every flyover between two points of a line? */
const wired = (line, from, to) => {
  for (let u = from; u <= to; u += 0.25)
    for (const t of tracks) {
      if (t.line !== line || t.from > from || t.to < to) continue;
      const f = frameOf(line, u, offsetOf(t, u));
      if (!headroom(f.x, f.y, f.z, 6.6)) return false;
    }
  return true;
};
const onRoad = (line, u, off, margin = 0) => {
  const f = frameOf(line, u, off);
  return streets.paved(f.x, f.z, null, margin);
};
/** Would a buffer stop here stand on a street or its footpath? */
const blocks = (line, u, off) =>
  [-1.3, 0, 1.3].some((w) => onRoad(line, u, off + w, FOOTPATH));
for (const line of lines) {
  const index = Array.from({ length: line.n }, (_, i) => i);
  // How far the ground is clear to either side.
  const extent = (side, test) =>
    index.map((i) => {
      let off = 0;
      while (off < 70) {
        const f = frameOf(line, i, side * (off + 1));
        if (!test(f.x, f.z)) break;
        off += 1;
      }
      return off;
    });
  // A street that the line crosses narrows it for a moment, not for good.
  const close = (list, width) => {
    const fold = (from, pick) =>
      from.map((_, i) =>
        pick(...from.slice(Math.max(0, i - width), i + width + 1)),
      );
    return fold(fold(list, Math.max), Math.min);
  };
  const room = Object.fromEntries(
    [-1, 1].map((side) => {
      const bare = extent(side, free),
        open = close(
          extent(side, (x, z) => free(x, z) && !streets.surfaceAt(x, z)),
          3,
        );
      return [side, bare.map((v, i) => Math.min(v, open[i]))];
    }),
  );
  line.room = room;
  const most = Math.ceil(70 / PITCH);
  const slots = [0, -1];
  for (let k = 1; k < most; k++) slots.push(k, -1 - k);
  const inner = new Map();
  for (const k of slots) {
    const main = k === 0 || k === -1,
      side = k < 0 ? -1 : 1,
      off = slotAt(k);
    const fits = index.map((i) => {
      const f = frameOf(line, i, off);
      // Trains run through here, whatever is in the way.
      if (line.service && main && !line.bandra[i] && isOpen(f.x, f.z))
        return true;
      // A tight bend folds the ground on its inside.
      const a = frameOf(line, Math.max(0, i - 1), off),
        b = frameOf(line, Math.min(line.n - 1, i + 1), off),
        run = Math.hypot(b.x - a.x, b.z - a.z),
        mid = line.s[Math.min(line.n - 1, i + 1)] - line.s[Math.max(0, i - 1)];
      if (run < 0.6 * mid) return false;
      if (
        main &&
        line.bandra[i] &&
        line.bandra[i - 1] !== false &&
        line.bandra[i + 1] !== false
      )
        return false;
      if (line.terminus && i < THROAT) return k >= -2 && k <= 1;
      if (!isOpen(f.x, f.z) || !headroom(f.x, line.y[i], f.z)) return false;
      if (main) return !taken(f.x, f.z) || line.bandra[i];
      if (
        !inner.get(k - side)?.[i] &&
        !(line.bandra[i] && (k === 1 || k === -2))
      )
        return false;
      return room[side][i] >= Math.abs(off) + ROOM && !taken(f.x, f.z);
    });
    // Run into the tracks already laid at a slant, but not along them.
    const gap = index.map((i) => {
      const f = frameOf(line, i, off);
      return gapTo(f.x, f.z, line.id);
    });
    const clear = gap.map((g) => g >= PITCH - 0.4);
    let ok = fits.map((v, i) => v && clear[i]);
    const joins = new Set();
    for (const way of [-1, 1])
      for (const i of index)
        if (ok[i] && clear[i] && fits[i + way] && !clear[i + way])
          for (let j = i + way, n = 0; n < 5 && fits[j]; j += way, n++) {
            ok[j] = true;
            joins.add(j);
            if (gap[j] < 1.2) break;
          }
    // Nor along a street for longer than it takes to cross one.
    for (let i = 0; i < line.n; i++) {
      const on = (j) => {
        const f = frameOf(line, j, off);
        return streets.paved(f.x, f.z, null, 2);
      };
      if (!on(i)) continue;
      let j = i;
      while (j < line.n && on(j)) j++;
      if (j - i > 7 && !(line.service && main)) ok.fill(false, i + 2, j - 2);
      i = j;
    }
    const kept = index.map(() => false);
    for (let i = 0; i < line.n; i++) {
      if (!ok[i]) continue;
      let j = i;
      while (j + 1 < line.n && ok[j + 1]) j++;
      const least = main ? 4 : SHORTEST,
        resume = j;
      if (j - i >= least) {
        const next = inner.get(k - side);
        const end = (at, way) => {
          const last = at === 0 || at === line.n - 1;
          if (main && line.bandra[at + way]) return END.open;
          if (joins.has(at) && gap[at] < MET) return END.open;
          if (line.terminus && at === 0) return END.fan;
          const f = frameOf(line, at, off);
          if (
            last &&
            Math.min(
              f.x - BOUNDS.x0,
              BOUNDS.x1 - f.x,
              f.z - BOUNDS.z0,
              BOUNDS.z1 - f.z,
            ) < 60
          )
            return END.open;
          if (main || last) return END.buffer;
          // Run on into the next track where that goes on.
          return next?.[at - way * 3] && next[at] && next[at + way]
            ? END.turnout
            : END.buffer;
        };
        // A dead end stops short of a street or another track, and does not
        // cross a street just to stop on the far side.
        const pull = (at, way) => {
          for (let n = 0; n <= STUB && j - i >= least;) {
            if (end(at, way) !== END.buffer) break;
            const u = at - way * n;
            if (n ? onRoad(line, u, off) : !clear[at] || blocks(line, u, off)) {
              at -= way * (Math.floor(n) + 1);
              if (way < 0) i = at;
              else j = at;
              n = 0;
            } else n += 0.25;
          }
        };
        pull(i, -1);
        pull(j, 1);
        if (j - i >= least) {
          lay({ line, k, from: i, to: j, ends: [end(i, -1), end(j, 1)] });
          kept.fill(true, i, j + 1);
        }
      }
      i = resume;
    }
    inner.set(k, kept);
  }
}

// --- What stands beside them ------------------------------------------------
const paved = (line, u, off, margin) => {
  const f = frameOf(line, u, off);
  return (
    streets.paved(f.x, f.z, null, margin) ||
    streets.surfaceAt(f.x, f.z, 1e6)?.street?.deck
  );
};
/** m of a track, from its start, that no street runs over. */
function stretches(track, from, to, width, margin = 5.5) {
  const { line, k } = track,
    out = [];
  let start = null;
  // One step past the end closes the last of them.
  for (let s = from; s <= to + 2; s += 2) {
    const u = pointAt(line, s),
      shut =
        s > to ||
        [-width, 0, width].some((w) => paved(line, u, slotAt(k) + w, margin));
    if (shut) {
      if (start !== null && s - 2 - start > 30) out.push([start, s - 2]);
      start = null;
    } else start ??= s;
  }
  return out;
}

// A platform takes the place of a siding next to the through lines. One every
// half a kilometre or so, and rows of them where a line ends.
const platforms = [];
function cut(track, from, to) {
  const { line, k, ends } = track;
  tracks.splice(tracks.indexOf(track), 1);
  if (from - 1 - track.from >= 5)
    tracks.push({
      line,
      k,
      from: track.from,
      to: from - 1,
      ends: [ends[0], END.buffer],
    });
  if (track.to - to - 1 >= 5)
    tracks.push({
      line,
      k,
      from: to + 1,
      to: track.to,
      ends: [END.buffer, ends[1]],
    });
}
const LENGTH = 10; // points
const stops = [];
const nearestTo = (line, z) =>
  line.z.reduce(
    (a, v, i) => (Math.abs(v - z) < Math.abs(line.z[a] - z) ? i : a),
    0,
  );

// Where the trains call: a platform on either side of the through tracks, as
// near as there is room to where the station really is.
const stations = [];
for (const line of lines) {
  if (!line.service) continue;
  for (const { name, z, built } of line.service.stations) {
    if (built) {
      // Bandra has a platform beside one of its tracks. The other gets one here,
      // out of the way of the footbridges that come down behind it.
      const near = line.bandra.some(Boolean) ? nearestTo(line, z) : -1;
      if (near < 0) {
        stations.push([name, line.id, -1, -1]);
        continue;
      }
      const from = near - LENGTH / 2,
        to = from + LENGTH;
      platforms.push({ line, k: -2, from, to, bare: true });
      stations.push([name, line.id, from, to]);
      continue;
    }
    const room = (i) => {
      for (let u = i - 1; u <= i + LENGTH + 1; u += 0.5)
        for (const off of [
          slotAt(-2) - 3,
          slotAt(-2),
          slotAt(-1),
          slotAt(0),
          slotAt(1),
          slotAt(1) + 3,
        ]) {
          const f = frameOf(line, u, off);
          if (!isOpen(f.x, f.z) || taken(f.x, f.z) || paved(line, u, off, 1.5))
            return false;
        }
      return true;
    };
    const turn = (i) => {
      const a = frameOf(line, i, 0),
        b = frameOf(line, i + LENGTH, 0);
      return Math.acos(clamp(a.dx * b.dx + a.dz * b.dz, -1, 1));
    };
    let best = -1,
      least = Infinity;
    for (let i = 2; i < line.n - LENGTH - 2; i++) {
      const away = Math.abs((line.z[i] + line.z[i + LENGTH]) / 2 - z),
        cost = away + 600 * turn(i);
      if (away > 330 || cost >= least || !room(i)) continue;
      [least, best] = [cost, i];
    }
    if (best < 0) throw new Error("No room for a station at " + name);
    const [from, to] = [best, best + LENGTH];
    for (const k of [1, -2]) {
      for (const t of tracks.filter(
        (t) =>
          t.line === line && t.k === k && t.from < to + 1 && t.to > from - 1,
      ))
        cut(t, from, to);
      platforms.push({ line, k, from, to });
    }
    stations.push([name, line.id, from, to]);
  }
  // Trains change over to the other track outside the stations that they turn
  // round at. This is where the ones on slot 0 get onto slot -1.
  const ends = stations.filter(([, l]) => l === line.id),
    along = ends.map(([, , from]) => from);
  for (const [name, , from, to] of ends) {
    if (!line.service.turns.includes(name)) continue;
    const first = from === Math.min(...along),
      at = first ? to + 3 : from - 6;
    tracks.push({
      line,
      k: -1,
      from: at,
      to: at + 3,
      ends: [END.turnout, END.open],
    });
  }
  if (line.terminus)
    tracks.push({
      line,
      k: -1,
      from: 9,
      to: 12,
      ends: [END.turnout, END.open],
    });
}
for (const line of lines) {
  // The terminus: every third slot, back from the buffers.
  for (const last of [0, line.n - 1]) {
    const ends = tracks.some(
      (t) =>
        t.line === line &&
        (t.k === 0 || t.k === -1) &&
        (last ? t.to === last : t.from === 0) &&
        t.ends[last ? 1 : 0] === END.buffer,
    );
    const [from, to] = last ? [last - 19, last - 6] : [6, 19],
      across = tracks.filter(
        (t) => t.line === line && t.from <= from && t.to >= to,
      );
    if (!ends || across.length < 8) continue;
    for (const t of across) {
      if ((t.k + 300) % 3 !== 1) continue;
      const [clear] = stretches(t, line.s[from], line.s[to], 3, 1);
      if (!clear || clear[1] - clear[0] < line.s[to] - line.s[from] - 6)
        continue;
      cut(t, from, to);
      platforms.push({ line, k: t.k, from, to });
      stops.push(frameOf(line, (from + to) / 2, slotAt(t.k)));
    }
  }
  if (line.yard || line.service) continue;
  for (const t of tracks.filter(
    (t) => t.line === line && (t.k === 1 || t.k === -2),
  )) {
    for (const [a, b] of stretches(
      t,
      line.s[t.from] + 40,
      line.s[t.to] - 40,
      3,
    )) {
      if (b - a < (LENGTH + 1) * STEP) continue;
      const from = Math.ceil(pointAt(line, (a + b) / 2)) - LENGTH / 2,
        to = from + LENGTH,
        mid = frameOf(line, from + LENGTH / 2, slotAt(t.k));
      if (
        !tracks.includes(t) ||
        from <= t.from + 3 ||
        to >= t.to - 3 ||
        stops.some((p) => Math.hypot(p.x - mid.x, p.z - mid.z) < 520)
      )
        continue;
      cut(t, from, to);
      platforms.push({ line, k: t.k, from, to });
      stops.push(mid);
    }
  }
}

// Trains wait in the sidings. The through lines stay clear, but for a terminus.
const trains = [];
const pylons = corridors.flat();
for (const t of tracks) {
  const { line, k } = t,
    main = !line.yard && (k === 0 || k === -1),
    inside = (at) =>
      t.ends[at] === END.turnout
        ? 36
        : t.ends[at] === END.fan
          ? 75
          : t.ends[at] === END.open
            ? 45
            : 4;
  if (main && line.service) continue;
  const list = stretches(
    t,
    line.s[t.from] + inside(0),
    line.s[t.to] - inside(1),
    1.6,
  );
  for (const [a, b] of list) {
    let at = a + rand() * 8;
    while (at < b - 40) {
      const goods = main ? 0 : rand() < (Math.abs(k) > 2 ? 0.42 : 0.16),
        kind = goods
          ? rand() < 0.6
            ? KIND.wagon
            : KIND.tank
          : rand() < 0.78
            ? KIND.local
            : KIND.express,
        unit = carLength(kind),
        n = Math.min(
          Math.floor((b - at) / unit),
          goods ? 3 + Math.floor(rand() * 7) : 3 + Math.floor(rand() * 4),
        );
      if (n < 2) break;
      const stay = main ? 0.06 : 0.8;
      if (rand() < stay) {
        const ok = Array.from({ length: n * 4 + 1 }, (_, i) => {
          const f = frameOf(
            line,
            pointAt(line, at + (i * unit) / 4),
            slotAt(k),
          );
          return (
            !taken(f.x, f.z) &&
            gapTo(f.x, f.z, line.id) > 3.9 &&
            pylons.every(([x, , z]) => Math.hypot(x - f.x, z - f.z) > 5)
          );
        }).every(Boolean);
        if (ok) trains.push({ line, k, s: at, n, kind });
      }
      at += n * unit + 12 + rand() * 40;
    }
  }
}

const gantries = [],
  walls = [];
const slotsOn = (line, i) =>
  tracks.filter((t) => t.line === line && t.from <= i && t.to >= i);
const draft = () =>
  createNet({
    lines: lines.map((l) =>
      Array.from({ length: l.n }, (_, i) => [
        Math.round(l.x[i] * 10),
        Math.round(l.z[i] * 10),
        Math.round(l.y[i] * 100),
        Math.round(l.tilt[i] * 1000),
      ]).flat(),
    ),
    tracks: tracks.map((t) => [t.line.id, t.k, t.from, t.to, ...t.ends]),
    platforms: platforms.map((p) =>
      [p.line.id, p.k, p.from, p.to].concat(p.bare ? 1 : []),
    ),
    stations,
    trains: trains.map((t) => [t.line.id, t.k, Math.round(t.s), t.n, t.kind]),
    gantries,
    walls,
  });
let net = draft();
const inBed = (x, z, margin) => net.bedAt(x, z, margin) !== null;
for (const line of lines) {
  for (let i = 2; i < line.n - 2;) {
    const on = slotsOn(line, i);
    if (!on.length || line.bandra[i]) {
      i++;
      continue;
    }
    const { posts } = gantryAt(line, i, tracks, platforms);
    const shut = posts.some((off) => {
      const f = frameOf(line, i, off);
      return (
        paved(line, i, off, 3.4) ||
        houseAt(f.x, f.z) ||
        taken(f.x, f.z) ||
        net.cars.some((c) => {
          const dx = f.x - c.x,
            dz = f.z - c.z;
          if (Math.hypot(dx, dz) > 12) return false;
          const v = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw);
          return Math.abs(v) < 1.85;
        }) ||
        tracks.some((t) => {
          if (t.line === line) return false;
          const j = Math.round(nearest(t.line, f.x, f.z));
          if (j < t.from || j > t.to) return false;
          const g = frameOf(t.line, j, offsetOf(t, j));
          return Math.hypot(g.x - f.x, g.z - f.z) < 5.5;
        })
      );
    });
    if (!shut) {
      const last = gantries.at(-1);
      if (last?.[0] === line.id && !wired(line, last[1], i)) last[2] = 0;
      gantries.push([line.id, i, 1]);
    }
    i += shut ? 1 : 5;
  }
  for (const side of [-1, 1]) {
    const open = (i) => {
      const edge = net.edges[line.id][side][i];
      if (!edge || line.bandra[i]) return false;
      // The way in to a station.
      if (
        stations.some(
          ([, l, a, b]) => l === line.id && i >= a - 2 && i <= b + 1,
        )
      )
        return false;
      const off = edge + side * (WALL.off - PITCH / 2);
      // Here and there a piece has come down, and people cut across.
      if (hashOf(line.id, i >> 1, side) < 0.1) return false;
      for (let u = 0; u <= 1; u += 0.25) {
        const f = frameOf(line, i + u, off);
        if (
          streets.surfaceAt(f.x, f.z) ||
          streets.surfaceAt(f.x, f.z, 1e6) ||
          houseAt(f.x, f.z) ||
          taken(f.x, f.z) ||
          inBed(f.x, f.z, 0.8) ||
          pylons.some(([x, , z]) => Math.hypot(x - f.x, z - f.z) < 4)
        )
          return false;
      }
      return true;
    };
    for (let i = 0; i < line.n - 1; i++) {
      if (!open(i)) continue;
      let j = i;
      while (j < line.n - 1 && open(j)) j++;
      walls.push([line.id, side, i, j]);
      i = j;
    }
  }
}
function hashOf(a, b, c) {
  let h = Math.imul(a + 7, 374761393) ^ Math.imul(b + 3, 668265263) ^ (c * 91);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function nearest(line, x, z) {
  let best = 0,
    least = Infinity;
  for (let i = 0; i < line.n; i++) {
    const d = (line.x[i] - x) ** 2 + (line.z[i] - z) ** 2;
    if (d < least) [least, best] = [d, i];
  }
  return best;
}
net = draft();

// --- Write ------------------------------------------------------------------
const { data } = net;
fs.writeFileSync(
  new URL("src/world/open/rail-net-data.ts", root),
  `// Generated by scripts/mumbai/rail-net.mjs. rail-net.ts says what it means.
import type { NetData } from "./rail-net.ts";
export const net: NetData = ${JSON.stringify(data)};
`,
);
const km = (list) =>
  (
    list.reduce((s, t) => s + t.line.s[t.to] - t.line.s[t.from], 0) / 1000
  ).toFixed(1);
let bare = 0,
  all = 0,
  lost = 0;
for (let z = BOUNDS.z0 + 4; z < BOUNDS.z1; z += CELL)
  for (let x = BOUNDS.x0 + 4; x < BOUNDS.x1; x += CELL)
    if (free(x, z) && !streets.surfaceAt(x, z)) {
      all++;
      if (!inBed(x, z, 5)) bare++;
    }
for (const tile of tiles.values())
  for (const b of tile.buildings) if (onNetIn(b)) lost++;
function onNetIn(b) {
  for (let u = -0.5; u <= 0.5; u += 0.125)
    for (let v = -0.5; v <= 0.5; v += 0.125)
      if (
        net.bedAt(
          b.x + u * b.w * b.cos + v * b.d * b.sin,
          b.z - u * b.w * b.sin + v * b.d * b.cos,
          0.01,
        )
      )
        return true;
  return false;
}
console.log(
  `${lines.length} lines, ${km(tracks)} km of track, ${platforms.length} platforms, ${trains.length} trains of ${net.cars.length}, ${gantries.length} masts, ${km(walls.map(([l, , from, to]) => ({ line: lines[l], from, to })))} km of wall`,
);
console.log(
  `${((bare * 64) / 1e4).toFixed(1)} of ${((all * 64) / 1e4).toFixed(1)} ha still bare, ${lost} buildings in the way`,
);
