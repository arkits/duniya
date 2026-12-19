// The lesser streets of the suburbs. At a third of their real spacing most of
// them would run into each other, so the longest go first and the rest only
// where they leave room for a row of houses between.
import { inDistrict } from "../../src/world/open/district-layout.ts";
import { excludesRoad } from "../../src/world/open/landmarks.ts";

const APART = 62; // m between two that run alongside each other
const BESIDE = 46; // m from a larger street, the same
const STEP = 6; // m between the points worked with
const SHORTEST = 70; // m, of a piece worth keeping
const STEEP = 0.085; // of the land, for a street to climb it
const GRID = 64;

/** Where something is already laid, and which way it runs. */
function ledger() {
  const cells = new Map();
  const key = (x, z) => Math.floor(x / GRID) + "_" + Math.floor(z / GRID);
  return {
    add(x, z, dx, dz, owner) {
      const k = key(x, z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push({ x, z, dx, dz, owner });
    },
    /** Does anything run alongside within `reach`? */
    beside(x, z, dx, dz, reach, owner) {
      const r = Math.ceil(reach / GRID);
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (const q of cells.get(key(x + i * GRID, z + j * GRID)) ?? [])
            if (
              q.owner !== owner &&
              Math.hypot(q.x - x, q.z - z) < reach &&
              Math.abs(q.dx * dx + q.dz * dz) > 0.72
            )
              return true;
      return false;
    },
  };
}

/** [x, z, dx, dz] every few metres along a line. */
function paces(p) {
  const out = [];
  for (let k = 1; k < p.length; k++) {
    const [ax, az] = p[k - 1],
      [bx, bz] = p[k],
      l = Math.hypot(bx - ax, bz - az);
    if (!l) continue;
    const n = Math.max(1, Math.ceil(l / STEP)),
      dx = (bx - ax) / l,
      dz = (bz - az) / l;
    for (let s = out.length ? 1 : 0; s <= n; s++)
      out.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n, dx, dz]);
  }
  return out;
}
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;

/** Join the pieces of each street end to end, as far as they run straight on. */
function join(ways) {
  const lines = [];
  for (const { p, name } of ways) {
    let line = p;
    for (let k = 0; k < lines.length; k++) {
      const o = lines[k];
      if (o.name !== name) continue;
      const pairs = [
        [o.p, line],
        [line, o.p],
        [o.p, line.slice().reverse()],
        [line.slice().reverse(), o.p],
      ];
      const fit = pairs.find(([a, b]) => same(a.at(-1), b[0]));
      if (!fit) continue;
      line = fit[0].concat(fit[1].slice(1));
      lines.splice(k, 1);
      k = -1;
    }
    lines.push({ p: line, name });
  }
  return lines;
}
const size = (p) =>
  p.reduce(
    (l, q, k) =>
      l + (k ? Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0),
    0,
  );

/**
 * @param lesser [{ p: [[x, z]...], name }] to choose from
 * @param larger lines already on the map
 * @param rise (x, z, dx, dz) => steepness of the land, up or down the way
 * @returns the pieces to draw, in the same form
 */
export function sideStreets(lesser, larger, rise) {
  const laid = ledger();
  for (const p of larger)
    for (const [x, z, dx, dz] of paces(p)) laid.add(x, z, dx, dz, null);
  const placed = ledger(),
    out = [];
  const lines = join(lesser).sort((a, b) => size(b.p) - size(a.p));
  lines.forEach(({ p, name }, owner) => {
    let run = [];
    const flush = () => {
      if (size(run) >= SHORTEST) {
        out.push({ p: run.map(([x, z]) => [x, z]), name });
        for (const [x, z, dx, dz] of run) placed.add(x, z, dx, dz, owner);
      }
      run = [];
    };
    for (const q of paces(p)) {
      const [x, z, dx, dz] = q;
      if (
        laid.beside(x, z, dx, dz, BESIDE) ||
        placed.beside(x, z, dx, dz, APART, owner) ||
        excludesRoad(x, z, 12) ||
        inDistrict(x, z, 14) ||
        rise(x, z, dx, dz) > STEEP
      )
        flush();
      else run.push(q);
    }
    flush();
  });
  return out;
}
