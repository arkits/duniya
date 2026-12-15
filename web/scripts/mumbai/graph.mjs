// Turn a raster of roads into a clean street graph. Mumbai's arterials are
// mapped as separate carriageways, ramps and slip roads; at a third of their
// spacing those overlap. Drawing them into a grid, thinning the result to a
// single line and tracing it leaves one road per corridor.

const AROUND = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];

/** Zhang-Suen thinning, in place. */
export function thin(grid, nx, nz) {
  let live = [];
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++)
      if (grid[j * nx + i]) live.push(j * nx + i);
  const step = AROUND.map(([dx, dz]) => dz * nx + dx);
  for (let changed = true; changed;) {
    changed = false;
    for (const pass of [0, 1]) {
      const gone = [];
      for (const at of live) {
        const p = step.map((s) => grid[at + s]);
        const count = p.reduce((a, b) => a + b, 0);
        if (count < 2 || count > 6) continue;
        let turns = 0;
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) turns++;
        if (turns !== 1) continue;
        const [n, , e, , s, , w] = p;
        if (
          pass === 0
            ? (n && e && s) || (e && s && w)
            : (n && e && w) || (n && s && w)
        )
          continue;
        gone.push(at);
      }
      for (const at of gone) grid[at] = 0;
      if (gone.length) {
        changed = true;
        live = live.filter((at) => grid[at]);
      }
    }
  }
}

const length = (p) => {
  let l = 0;
  for (let i = 1; i < p.length; i++)
    l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return l;
};

/** Trace a thinned grid: { nodes: Map id -> [x, z], edges: [{ a, b, p }] } in cells. */
export function trace(grid, nx) {
  const step = AROUND.map(([dx, dz]) => dz * nx + dx);
  const cell = (at) => [at % nx, Math.floor(at / nx)];
  const pixels = [];
  for (let i = 0; i < grid.length; i++) if (grid[i]) pixels.push(i);
  const near = (at) => step.map((s) => at + s).filter((q) => grid[q]);
  const junction = new Map(); // pixel -> node id
  const nodes = new Map();
  for (const at of pixels) {
    if (junction.has(at) || near(at).length === 2) continue;
    const group = [at],
      id = nodes.size;
    junction.set(at, id);
    for (let k = 0; k < group.length; k++)
      for (const q of near(group[k]))
        if (!junction.has(q) && near(q).length !== 2) {
          junction.set(q, id);
          group.push(q);
        }
    const c = group.map(cell);
    nodes.set(id, [
      c.reduce((a, p) => a + p[0], 0) / c.length,
      c.reduce((a, p) => a + p[1], 0) / c.length,
    ]);
  }
  const edges = [],
    used = new Set();
  for (const [at, id] of junction)
    for (const first of near(at)) {
      if (junction.has(first) || used.has(first)) continue;
      const p = [nodes.get(id)];
      let last = at,
        now = first;
      while (!junction.has(now)) {
        used.add(now);
        p.push(cell(now));
        const next =
          near(now).find(
            (q) => q !== last && !used.has(q) && junction.has(q),
          ) ?? near(now).find((q) => q !== last && !used.has(q));
        if (next === undefined) break;
        last = now;
        now = next;
      }
      const b = junction.get(now);
      if (b === undefined) continue;
      p.push(nodes.get(b));
      if (b !== id || length(p) > 12) edges.push({ a: id, b, p });
    }
  return { nodes, edges };
}

/** Drop stubs, join roads that only bend, and merge junctions that touch. */
export function tidy(graph, { stub, merge }) {
  let { edges } = graph;
  const { nodes } = graph;
  const degree = () => {
    const d = new Map();
    for (const e of edges)
      for (const n of [e.a, e.b]) d.set(n, (d.get(n) ?? 0) + 1);
    return d;
  };
  const join = () => {
    const at = new Map();
    for (const e of edges)
      for (const n of [e.a, e.b]) at.set(n, [...(at.get(n) ?? []), e]);
    for (const [n, pair] of at) {
      if (pair.length !== 2) continue;
      const [e, f] = pair;
      if (e === f || e.gone || f.gone) continue;
      const head = e.b === n ? e.p : e.p.slice().reverse(),
        tail = f.a === n ? f.p : f.p.slice().reverse();
      const g = {
        a: e.b === n ? e.a : e.b,
        b: f.a === n ? f.b : f.a,
        p: head.concat(tail.slice(1)),
      };
      e.gone = f.gone = true;
      for (const m of [g.a, g.b])
        at.set(
          m,
          at.get(m).filter((q) => q !== e && q !== f),
        );
      at.get(g.a).push(g);
      at.get(g.b).push(g);
      edges.push(g);
    }
    edges = edges.filter((e) => !e.gone);
  };
  for (let pass = 0; pass < 3; pass++) {
    const d = degree();
    edges = edges.filter(
      (e) => length(e.p) >= stub || (d.get(e.a) > 1 && d.get(e.b) > 1),
    );
    join();
    // Pull the two ends of a very short link together.
    for (const e of edges) {
      if (e.a === e.b || length(e.p) >= merge) continue;
      const a = nodes.get(e.a),
        b = nodes.get(e.b),
        mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        from = e.b,
        to = e.a;
      nodes.set(to, mid);
      e.gone = true;
      for (const f of edges) {
        if (f.a === from) f.a = to;
        if (f.b === from) f.b = to;
        if (f.a === to) f.p[0] = mid;
        if (f.b === to) f.p[f.p.length - 1] = mid;
      }
    }
    edges = edges.filter((e) => !e.gone && !(e.a === e.b && length(e.p) < 25));
    // Two links between the same junctions, side by side: keep the shorter.
    const seen = new Map();
    for (const e of edges) {
      const k = Math.min(e.a, e.b) + "_" + Math.max(e.a, e.b),
        l = length(e.p),
        other = seen.get(k);
      if (other && Math.abs(length(other.p) - l) < 8 && l < 30) e.gone = true;
      else seen.set(k, e);
    }
    edges = edges.filter((e) => !e.gone);
    join();
  }
  return { nodes, edges };
}

/** Smooth out the grid steps and resample at an even spacing. */
export function smooth(p, spacing, passes = 6) {
  let q = p.map((a) => a.slice());
  for (let k = 0; k < passes; k++)
    q = q.map((a, i) =>
      i === 0 || i === q.length - 1
        ? a
        : [
            (q[i - 1][0] + 2 * a[0] + q[i + 1][0]) / 4,
            (q[i - 1][1] + 2 * a[1] + q[i + 1][1]) / 4,
          ],
    );
  const total = length(q),
    n = Math.max(1, Math.round(total / spacing)),
    out = [q[0]];
  let i = 1,
    walked = 0;
  for (let k = 1; k < n; k++) {
    const want = (k * total) / n;
    for (;;) {
      const l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
      if (walked + l >= want) {
        const t = (want - walked) / l;
        out.push([
          q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t,
          q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t,
        ]);
        break;
      }
      walked += l;
      i++;
    }
  }
  out.push(q[q.length - 1]);
  return out;
}

export { length };
