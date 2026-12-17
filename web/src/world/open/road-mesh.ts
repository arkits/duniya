// The surface of the streamed map's streets. Every street is a ribbon that
// carries its own markings, kerbs and footpaths, and the ribbons overlap where
// streets meet. Each is cut here along the line where another street is nearer,
// so every bit of ground is drawn by one street, the same one that streets.ts
// says is there.
import { FOOTPATH, TILE } from "./geo.ts";
import { finish } from "./steps.ts";
import { kerbLeft } from "./rail-track.ts";
import { KERB, PARAPET, SIGHT } from "./streets.ts";
import type { Streets } from "../../types/open-world.ts";
import type { Street } from "../../types/streets.ts";

// Per vertex: position 3, normal 3, lane 4, crossings 2.
const STRIDE = 12;
// The pieces overlap by this much, to hide that their edges are not quite
// straight between vertices: near, then far, where there are fewer of them.
const LAPS = [0.09, 0.2];
// Where they do, each is a hair above the one before, or both would be drawn in
// the same plane and flicker. One that comes round to its own start sinks half
// of that on the way.
const LAYER = 0.004;
const COVERED = 0.04; // m of asphalt over the ground, at least

type Vertex = number[];
/** One value per cut: the vertex is kept where they are all positive. */
type Keep = number[];

interface Corner {
  v: Vertex;
  keep: Keep;
  at?: number; // its place in the mesh, once it has one
}

/** Collects triangles, trimmed by the values given at their corners. */
function cutter() {
  let data = new Float32Array(STRIDE * 4096),
    count = 0;
  const index: number[] = [];
  const place = (c: Corner) => {
    if (c.at === undefined) {
      c.at = count++;
      if (count * STRIDE > data.length) {
        const grown = new Float32Array(data.length * 2);
        grown.set(data);
        data = grown;
      }
      data.set(c.v, c.at * STRIDE);
    }
    return c.at;
  };
  const between = (a: Corner, b: Corner, t: number): Corner => ({
    v: a.v.map((n, i) => n + (b.v[i] - n) * t),
    keep: a.keep.map((n, i) => n + (b.keep[i] - n) * t),
  });
  return {
    index,
    /** One attribute of all vertices: `size` numbers from place `from`. */
    slice(from: number, size: number) {
      const list = new Float32Array(count * size);
      for (let i = 0, k = from; i < list.length; k += STRIDE)
        for (let j = 0; j < size; j++) list[i++] = data[k + j];
      return list;
    },
    tri(...corners: [Corner, Corner, Corner]) {
      let ring: Corner[] = corners;
      for (let k = 0; k < corners[0].keep.length; k++) {
        if (ring.every((c) => c.keep[k] >= 0)) continue;
        const next: Corner[] = [];
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length],
            p = a.keep[k],
            q = b.keep[k];
          if (p >= 0) next.push(a);
          if (p >= 0 !== q >= 0) next.push(between(a, b, p / (p - q)));
        });
        ring = next;
        if (ring.length < 3) return;
      }
      for (let i = 2; i < ring.length; i++)
        index.push(place(ring[0]), place(ring[i - 1]), place(ring[i]));
    },
  };
}

/** Unit direction across a street at point k, averaged over both segments. */
export function across(street: Street, k: number) {
  const a = Math.max(0, k - 1),
    b = Math.min(street.n - 1, k + 1),
    dx = street.x[b] - street.x[a],
    dz = street.z[b] - street.z[a],
    l = Math.hypot(dx, dz) || 1;
  return [-dz / l, dx / l];
}

/** Half the width, with the part taken by a flyover for the shader to split off. */
const withCore = ({ half, core }: Street) => half + 100 * Math.round(core * 10);

/** The asphalt between the parapets of a flyover. */
function paveDeck(
  out: ReturnType<typeof cutter>,
  street: Street,
  k: number,
  ox: number,
  oz: number,
) {
  const { half } = street,
    wide = half + PARAPET - 0.25;
  const row = (at: number) => {
    const [nx, nz] = across(street, at);
    return [-wide, -half, 0, half, wide].map((off): Corner => ({
      v: [
        street.x[at] + nx * off - ox,
        street.y[at],
        street.z[at] + nz * off - oz,
        0,
        1,
        0,
        // The gutter goes on up to the parapet.
        Math.max(-half, Math.min(half, off)),
        street.s[at],
        half,
        SIGHT,
        -100,
        street.length + 100,
      ],
      keep: [1],
    }));
  };
  const a = row(k),
    b = row(k + 1);
  for (let c = 0; c + 1 < a.length; c++) {
    out.tri(a[c], a[c + 1], b[c]);
    out.tri(a[c + 1], b[c + 1], b[c]);
  }
}

/**
 * The streets of a tile, relative to (ox, oz). `bare(street, s)` is true where
 * a zebra must not be painted. The
 * road is laid over the ground() wherever that bulges through it.
 */
export function paveStreets(...args: Parameters<typeof paving>) {
  return finish(paving(...args));
}
/** The same in steps of a millisecond or so. */
export function* paving(
  streets: Streets,
  key: string,
  { ox, oz, tx, tz }: { ox: number; oz: number; tx: number; tz: number },
  fine: boolean,
  bare: (street: Street, s: number) => boolean,
  ground: (x: number, z: number) => number,
) {
  const out = cutter(),
    LAP = LAPS[fine ? 0 : 1],
    { survey } = streets;
  /**
   * How far a point is inside the part of a street that is drawn. Away from the
   * kerbs it runs on a little into its neighbours, where they look the same, to
   * leave no gap where three or more meet.
   */
  const reach = (meet: number, own: number) =>
    meet - own + LAP + (own < 0 ? -own / 8 : Math.min(0.12, own / 10));
  /** The distances along a street between which no zebra is painted. */
  const zebras = (street: Street) => {
    let start = -100,
      end = street.length + 100;
    for (const s of street.crossings) {
      if (bare(street, s)) continue;
      if (s < street.length / 2) start = s;
      else end = s;
    }
    return [start, end];
  };
  // Offsets from the kerb line to the outer edge: the skirt, the footpath and
  // the two edges of the kerb face. `mark` is how the shader tells them apart.
  const bank = [
    { off: FOOTPATH, lift: -0.5, mark: FOOTPATH + 0.01, skirt: true },
    { off: FOOTPATH, lift: KERB, mark: FOOTPATH },
    { off: FOOTPATH / 2, lift: KERB, mark: FOOTPATH / 2 },
    { off: 0, lift: KERB, mark: 0.05 },
    { off: 0, lift: 0, mark: 0.01 },
    { off: 0, lift: 0, mark: 0 },
  ];

  let previous: Street | null = null,
    range = [0, 0];
  for (const { street, k } of streets.decksIn(key))
    paveDeck(out, street, k, ox, oz);
  for (const { street, k } of streets.inTile(key)) {
    yield;
    if (street.span) continue;
    // Both ends of the range must be the same all along a street, to
    // interpolate across its segments.
    if (previous !== street) {
      previous = street;
      range = zebras(street);
    }
    const { half } = street,
      sink = street.a === street.b ? 0.5 / street.length : 0,
      n0 = across(street, k),
      n1 = across(street, k + 1),
      long = street.s[k + 1] - street.s[k];
    const point = (t: number) => ({
      x: street.x[k] + (street.x[k + 1] - street.x[k]) * t,
      y: street.y[k] + (street.y[k + 1] - street.y[k]) * t,
      z: street.z[k] + (street.z[k + 1] - street.z[k]) * t,
      nx: n0[0] + (n1[0] - n0[0]) * t,
      nz: n0[1] + (n1[1] - n0[1]) * t,
      s: street.s[k] + long * t,
    });
    // Look around first. Only segments near another street need the detail.
    let near = false;
    const looks = Math.ceil(long / 3);
    for (let r = 0; r <= looks && !near; r++) {
      const p = point(r / looks);
      for (const off of [-half - FOOTPATH, -half, 0, half, half + FOOTPATH]) {
        const own = Math.abs(off) - half,
          at = survey(p.x + p.nx * off, p.z + p.nz * off, street, own, p.y);
        if (
          Math.min(at.meet, at.cut) < SIGHT ||
          ground(p.x + p.nx * off, p.z + p.nz * off) > at.y - COVERED ||
          kerbLeft(p.x + p.nx * off, p.z + p.nz * off) < 1
        )
          near = true;
      }
    }
    const rows = near
      ? Math.max(1, Math.ceil(long / (fine ? 1.5 : 4)))
      : fine
        ? 3
        : 1;
    // The same columns all along a street, so its segments join.
    const lanes = Math.ceil(half / (fine ? 2 : 4));
    const columns: {
      off: number;
      lift: number;
      mark: number;
      skirt: number;
    }[] = bank.map((c) => ({
      off: -half - c.off,
      lift: c.lift,
      mark: -half - c.mark,
      skirt: c.skirt ? -1 : 0,
    }));
    for (let c = 1 - lanes; c < lanes; c++)
      columns.push({
        off: (c / lanes) * half,
        lift: 0,
        mark: (c / lanes) * half,
        skirt: 0,
      });
    for (const c of bank.toReversed())
      columns.push({
        off: half + c.off,
        lift: c.lift,
        mark: half + c.mark,
        skirt: c.skirt ? 1 : 0,
      });
    let before: Corner[] | null = null;
    for (let r = 0; r <= rows; r++) {
      if (r % 8 === 7) yield;
      const p = point(r / rows);
      let last = NaN,
        y = p.y,
        cut = SIGHT,
        keep = [1];
      const row = columns.map((c): Corner => {
        const x = p.x + p.nx * c.off,
          z = p.z + p.nz * c.off;
        if (near && c.off !== last) {
          last = c.off;
          const own = Math.abs(c.off) - half,
            at = survey(x, z, street, own, p.y);
          y = Math.max(at.y, ground(x, z) + COVERED);
          cut = at.cut;
          keep = [reach(at.meet, own)];
        }
        return {
          v: [
            x - ox,
            y +
              (street.layer - sink * p.s) * LAYER +
              (c.lift > 0 ? c.lift * kerbLeft(x, z) : c.lift),
            z - oz,
            p.nx * c.skirt,
            c.skirt ? 0.35 : 1,
            p.nz * c.skirt,
            c.mark,
            p.s,
            withCore(street),
            cut,
            range[0],
            range[1],
          ],
          keep,
        };
      });
      if (before)
        for (let c = 0; c + 1 < row.length; c++) {
          out.tri(before[c], before[c + 1], row[c]);
          out.tri(before[c + 1], row[c + 1], row[c]);
        }
      before = row;
    }
  }

  // Ribbons have square ends. Where they meet at an angle a rounded end closes
  // the wedge between them, with its own kerb and footpath.
  const AROUND = fine ? 40 : 20;
  for (const [node, [x, y, z]] of streets.nodes.entries()) {
    if (Math.floor(x / TILE) !== tx || Math.floor(z / TILE) !== tz) continue;
    const arms = streets.at(node);
    if (arms.length < 2) continue;
    yield;
    const half = Math.max(...arms.map((m) => m.half)),
      ways = arms
        .filter((m) => m.half === half && m.a !== m.b)
        .map((m) => streets.leaving(m, node)),
      rings = [
        { off: -half, lift: 0, mark: -half },
        { off: -half / 2, lift: 0, mark: -half / 2 },
        ...bank.toReversed(),
      ];
    let before: Corner[] | null = null;
    for (let q = 0; q <= AROUND; q++) {
      const angle = (q / AROUND) * Math.PI * 2,
        u = Math.cos(angle),
        w = Math.sin(angle);
      const row = rings.map((c): Corner => {
        const r = half + c.off,
          at = survey(x + u * r, z + w * r, null, c.off, y),
          skirt = "skirt" in c ? 1 : 0;
        return {
          v: [
            x + u * r - ox,
            Math.max(at.y, ground(x + u * r, z + w * r) + COVERED) +
              c.lift -
              0.006,
            z + w * r - oz,
            u * skirt,
            skirt ? 0.35 : 1,
            w * skirt,
            half + c.mark,
            angle * half,
            half,
            -1,
            -100,
            100 + half * 7,
          ],
          keep: [
            reach(at.meet, c.off) + Math.max(0, -c.off) / 8,
            ...ways.map((m) => LAP - r * (u * m.x + w * m.z)),
          ],
        };
      });
      if (before)
        for (let c = 0; c + 1 < row.length; c++) {
          out.tri(before[c], row[c], before[c + 1]);
          out.tri(before[c + 1], row[c], row[c + 1]);
        }
      before = row;
    }
  }
  const { index, slice } = out;
  if (!index.length) return null;
  yield;
  return {
    position: slice(0, 3),
    normal: slice(3, 3),
    lane: slice(6, 4),
    crossings: slice(10, 2),
    index,
  };
}
