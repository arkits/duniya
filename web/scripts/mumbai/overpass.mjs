// Puts the flyovers on the street graph. Each runs over a chain of streets, on
// piers down the middle, and lands at a junction cut into the chain.
import { length, smooth } from "./graph.mjs";

export const RISE = 6.5; // m from the street below to the one above
const GRADE = 0.072; // of the ramps
const RAMP = RISE / GRADE + 8; // m, with the rounding at the top
const LOW = 70; // m of ramp that nothing can pass beneath
const CLEAR = 82; // m from the foot of a ramp to a street that turns in beneath it
const LEAST = 2 * RAMP + 12; // m, for the shortest
const LEAD = 20; // m on the level before a ramp, for traffic to take its side
const EXTRA = 80; // m an end may move out
const STEP = 6;
/** By class: half the deck, and half the street that passes on both sides. */
const DECK = [4.2, 4.6, 5.6],
  SHOULDER = 0.6, // m from the deck's carriageway to the outside of its parapet
  BELOW = [11.5, 12, 13.6];

const flat = (p) => p.map(([x, , z]) => [x, z]);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const BEND = (18 * Math.PI) / 180; // over 20 m, the sharpest a deck may turn
const TOW = 45; // m of a side street that shift when its junction does

/** The sharpest turn along a line whose points are about 7 m apart. */
function sharpest(p) {
  let most = 0;
  for (let k = 3; k < p.length - 3; k++) {
    const way = (i, j) => Math.atan2(p[j][1] - p[i][1], p[j][0] - p[i][0]),
      turn = way(k, k + 3) - way(k - 3, k);
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
  }
  return most;
}

/**
 * Tracing the streets leaves kinks where several came together. Ease them out
 * of a chain, and bring its junctions and the ends of the side streets along.
 */
function straighten(below, roads, nodes) {
  let line = [];
  const ends = []; // place on the line of the far end of each street
  for (const { r, way } of below) {
    const p = flat(way > 0 ? r.p : r.p.slice().reverse());
    line.push(...(line.length ? p.slice(1) : p));
    ends.push(line.length - 1);
  }
  const old = line;
  for (let pass = 0; pass < 120 && sharpest(line) > BEND; pass++)
    line = line.map((q, k) =>
      k === 0 || k === line.length - 1
        ? q
        : [0, 1].map((i) => (line[k - 1][i] + 2 * q[i] + line[k + 1][i]) / 4),
    );
  if (line === old) return;
  let from = 0;
  below.forEach(({ r, way }, k) => {
    const p = line.slice(from, ends[k] + 1).map(([x, z]) => [x, 0, z]);
    r.p = way > 0 ? p : p.reverse();
    const node = way > 0 ? r.b : r.a,
      dx = line[ends[k]][0] - nodes[node][0],
      dz = line[ends[k]][1] - nodes[node][2];
    from = ends[k];
    if (k === below.length - 1) return;
    const [x, , z] = nodes[node];
    for (const q of roads) {
      if (below.some((l) => l.r === q)) continue;
      for (const end of [q.a, q.b]) {
        if (end !== node) continue;
        q.p = q.p.map(([u, y, v], i) => {
          const tip = i === (end === q.a ? 0 : q.p.length - 1),
            w = tip ? 1 : Math.max(0, 1 - Math.hypot(u - x, v - z) / TOW);
          return [u + dx * w, y, v + dz * w];
        });
        if (q.a === q.b) break;
      }
    }
    nodes[node][0] += dx;
    nodes[node][2] += dz;
  });
}

/** Where on the streets a point is: { r, k }, vertex k of street r. */
function locate(roads, [x, z]) {
  let best = null,
    least = Infinity;
  for (const r of roads)
    r.p.forEach((q, k) => {
      const d = Math.hypot(q[0] - x, q[2] - z);
      if (d < least) [least, best] = [d, { r, k }];
    });
  return { ...best, off: least };
}

/** Shortest chain of streets between two places: [{ r, way }]. */
function chain(roads, from, to) {
  const at = new Map();
  for (const r of roads)
    for (const n of [r.a, r.b]) at.set(n, [...(at.get(n) ?? []), r]);
  const size = new Map(roads.map((r) => [r, length(flat(r.p))]));
  const part = ({ r, k }) => length(flat(r.p.slice(0, k + 1)));
  if (from.r === to.r) return [{ r: from.r, way: from.k < to.k ? 1 : -1 }];
  const cost = new Map(),
    via = new Map(),
    done = new Set();
  cost.set(from.r.a, part(from));
  cost.set(from.r.b, size.get(from.r) - part(from));
  for (;;) {
    let n = null;
    for (const [k, v] of cost)
      if (!done.has(k) && (n === null || v < cost.get(n))) n = k;
    if (n === null) return null;
    done.add(n);
    if (n === to.r.a || n === to.r.b) {
      const out = [{ r: to.r, way: n === to.r.a ? 1 : -1 }];
      let m = n;
      while (via.has(m)) {
        const r = via.get(m);
        out.unshift({ r, way: r.b === m ? 1 : -1 });
        m = r.b === m ? r.a : r.b;
      }
      out.unshift({ r: from.r, way: m === from.r.b ? 1 : -1 });
      return out;
    }
    for (const r of at.get(n)) {
      if (r === from.r || r === to.r) continue;
      const m = r.a === n ? r.b : r.a,
        c = cost.get(n) + size.get(r);
      if (!(c >= cost.get(m))) {
        cost.set(m, c);
        via.set(m, r);
      }
    }
  }
}

/** Carry a chain on, as straight as it goes, for at least `reach` metres. */
function extend(roads, links, reach) {
  for (const last of [false, true]) {
    let left = reach;
    while (left > 0) {
      const { r, way } = last ? links.at(-1) : links[0],
        out = last ? way : -way, // the way the street is left
        node = out > 0 ? r.b : r.a,
        p = out > 0 ? r.p : r.p.slice().reverse(),
        [x, , z] = p.at(-1),
        [bx, , bz] = p.at(-Math.min(4, p.length));
      let best = null,
        most = 0.8;
      for (const q of roads) {
        if (links.some((l) => l.r === q) || q.a === q.b || q.span) continue;
        if (q.core || (q.a !== node && q.b !== node)) continue;
        const o = q.a === node ? q.p : q.p.slice().reverse(),
          [cx, , cz] = o[Math.min(3, o.length - 1)],
          dot =
            ((x - bx) * (cx - x) + (z - bz) * (cz - z)) /
            (Math.hypot(x - bx, z - bz) * Math.hypot(cx - x, cz - z) || 1);
        if (dot > most) [most, best] = [dot, q];
      }
      if (!best) break;
      const go = best.a === node ? 1 : -1;
      if (last) links.push({ r: best, way: go });
      else links.unshift({ r: best, way: -go });
      left -= length(flat(best.p));
    }
  }
}

/**
 * Lay one flyover. Cuts and widens the streets below, and returns the deck,
 * whose heights come later, from deckLevels().
 * @param cut (x, z, among) => { joint }, which makes a junction of a point
 */
export function layFlyover(plan, roads, nodes, cut) {
  const ground = roads.filter((r) => !r.fly),
    from = locate(ground, plan.from),
    to = locate(ground, plan.to);
  const fail = (why) => {
    throw Error(`${plan.name}: ${why}`);
  };
  if (Math.max(from.off, to.off) > 30) fail("no street below");
  const links = chain(ground, from, to);
  if (!links) fail("no way between its ends");
  extend(ground, links, EXTRA + 60);
  // One line along the whole chain, with the junctions on it.
  const line = [],
    joints = []; // m along
  let walked = 0;
  for (const { r, way } of links) {
    const p = flat(way > 0 ? r.p : r.p.slice().reverse());
    if (line.length) {
      joints.push(walked);
      p.shift();
    }
    for (const q of p) {
      if (line.length) walked += gap(line.at(-1), q);
      line.push([...q, walked, r]);
    }
  }
  // Junctions that only carry the chain on do not count.
  const along = ([x, z]) =>
    line.reduce((m, q) =>
      Math.hypot(q[0] - x, q[1] - z) < Math.hypot(m[0] - x, m[1] - z) ? q : m,
    )[2];
  const real = [along(plan.from), along(plan.to)];
  if (real[1] - real[0] < 60) fail("its ends are the wrong way round");
  const taken = (s) => line.find((q) => q[2] >= s)[3].core;
  let best = null,
    least = Infinity;
  for (let a = Math.max(0, real[0] - EXTRA); a <= real[0] + 45; a += 3)
    for (
      let b = Math.max(a + LEAST, real[1] - 45);
      b <= Math.min(walked, real[1] + EXTRA);
      b += 3
    ) {
      let cost = (Math.abs(a - real[0]) + Math.abs(b - real[1])) * 0.006;
      for (const s of joints) {
        const d = Math.min(s - a, b - s);
        if (d > 6 && d < LOW) cost += 3;
        else if (Math.abs(d) <= 6) cost += 0.6;
        else if (d < 0 && d > -20) cost += 0.8;
      }
      if (taken(a) || taken(b)) cost += 100;
      if (cost < least) [least, best] = [cost, [a, b]];
    }
  if (!best || least >= 100) fail(`no room (${walked | 0} m)`);
  const spot = (s) => line.find((q) => q[2] >= s);
  const [p, q] = best.map(spot);
  // Cut the streets at both ends, then pick up the chain again between them.
  const inChain = ground.filter((r) => links.some((l) => l.r === r));
  const a = cut(p[0], p[1], inChain).joint,
    b = cut(q[0], q[1], inChain).joint;
  if (a === b) fail("both ends at one junction");
  const at = (n) => inChain.find((r) => r.a === n || r.b === n);
  const below = [];
  {
    // The chain is a simple path, so walk it from one end until the other.
    const seen = new Set();
    const walk = (n) => {
      if (n === b) return true;
      for (const r of inChain) {
        if (seen.has(r) || (r.a !== n && r.b !== n)) continue;
        seen.add(r);
        const way = r.a === n ? 1 : -1;
        below.push({ r, way });
        if (walk(way > 0 ? r.b : r.a)) return true;
        below.pop();
      }
      return false;
    };
    if (!at(a) || !walk(a)) fail("lost its street");
  }
  straighten(below, roads, nodes);
  const c = Math.max(...below.map(({ r }) => r.c)),
    path = [];
  for (const { r, way } of below) {
    const s = flat(way > 0 ? r.p : r.p.slice().reverse());
    path.push(...(path.length ? s.slice(1) : s));
    r.c = c;
    r.half = BELOW[c];
    r.core = DECK[c] + SHOULDER;
    r.under = plan.under;
  }
  const tight = joints.filter((s) => {
    const d = Math.min(s - best[0], best[1] - s);
    return d > 6 && d < LOW;
  }).length;
  // As far as the side streets that pass beneath leave room for it.
  const run = best[1] - best[0],
    spare = Math.max(0, run - 2 * RAMP - 24),
    lead = [a, b].map((end, i) => {
      const from = (s) => (i ? best[1] - s : s - best[0]);
      const first = Math.min(
        ...joints.map(from).filter((d) => d > 6 && d < run - 6),
      );
      // Where a side street joins at the foot, it matters more up here.
      const joined = roads.filter((r) => r.a === end || r.b === end).length > 2,
        need = joined ? Math.min(LEAD - 6, first - LOW + 4) : 0;
      return Math.max(0, need, Math.min(LEAD, spare / 2, first - CLEAR));
    });
  return {
    a,
    b,
    c,
    lead,
    tight,
    half: DECK[c],
    fly: true,
    name: plan.name,
    below: below.map(({ r }) => r),
    // Finer than a street: the ramps bend.
    p: smooth(path, STEP, 0).map(([x, z]) => [x, 0, z]),
  };
}

/**
 * Heights along a deck. `ground(x, z)` is the highest street under a point.
 * Returns the least headroom left over the part that traffic passes beneath.
 */
export function deckLevels(deck, ground) {
  const { p, lead } = deck,
    n = p.length,
    s = [0];
  for (let k = 1; k < n; k++)
    s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]));
  const L = s[n - 1],
    base = p.map(([x, , z]) => ground(x, z));
  // Straight up from the street, rounded off at the top.
  const climb = (d) => {
    let sum = 0;
    const w = Math.min(10, d);
    for (let k = -4; k <= 4; k++)
      sum += Math.min(RISE, (d + (w * k) / 4) * GRADE);
    return sum / 9;
  };
  // Over the swell of the street below, not up and down with it.
  const calm = base.map((_, k) => {
    let sum = 0,
      count = 0;
    for (let j = Math.max(0, k - 5); j <= Math.min(n - 1, k + 5); j++) {
      if (Math.min(k, n - 1 - k) < Math.abs(j - k)) continue;
      sum += base[j];
      count++;
    }
    return sum / count;
  });
  const up = (k) => Math.max(0, Math.min(s[k] - lead[0], L - s[k] - lead[1]));
  const y = calm.map((g, k) => g + climb(up(k)));
  // Nothing steeper than a street may be.
  const MOST = 0.088;
  for (let pass = 0; pass < 60; pass++) {
    for (let k = 1; k < n; k++)
      y[k] = Math.min(y[k], y[k - 1] + MOST * (s[k] - s[k - 1]));
    for (let k = n - 2; k >= 0; k--)
      y[k] = Math.min(y[k], y[k + 1] + MOST * (s[k + 1] - s[k]));
  }
  let room = Infinity;
  for (let k = 0; k < n; k++) {
    y[k] = Math.max(y[k], base[k] + 0.03);
    if (up(k) > RAMP) room = Math.min(room, y[k] - base[k]);
    p[k][1] = y[k];
  }
  p[0][1] = base[0] + 0.03;
  p[n - 1][1] = base[n - 1] + 0.03;
  return room;
}
