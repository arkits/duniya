// The lots of the generated city: which kind of building goes where, how large
// it is, and whether it fits. bake.mjs plants the whole city with them, and
// infill.mjs the ground that was left over.
import { CELL, CELLS, FORT, STYLE, toWorld } from "../../src/world/open/geo.ts";
import { corridors } from "../../src/world/open/transmission.ts";

const deci = (v) => Math.round(v * 10) / 10;
const pylons = corridors.flat();
const fortGap = (x, z) =>
  Math.hypot(
    Math.max(FORT.x0 - x, 0, x - FORT.x1),
    Math.max(FORT.z0 - z, 0, z - FORT.z1),
  );
/**
 * Nothing stands between Marine Drive, given as pairs of points, and the sea.
 * Malabar Hill, across the bay from it, is no part of that.
 */
export const seafront = (drive) => (x, z) =>
  z > -700 &&
  z < FORT.z0 - 20 &&
  drive.some(([a, b]) => {
    const edge = a[0] + ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2] || 1);
    return (a[2] - z) * (b[2] - z) <= 0 && x < edge && x > edge - 160;
  });

// [lat, lon, radius in km, { style: share }, low, high] in game metres.
const { heritage, flats, tower, shanty, shed, bungalow } = STYLE;
const DISTRICTS = [
  [18.915, 72.829, 2.1, { [heritage]: 6, [flats]: 2 }, 9, 21],
  [18.945, 72.841, 1.4, { [shed]: 4, [heritage]: 3 }, 8, 18],
  [18.957, 72.828, 1.5, { [heritage]: 9, [tower]: 0.5 }, 9, 22],
  [18.963, 72.807, 1.9, { [tower]: 5, [flats]: 3, [bungalow]: 2 }, 20, 88],
  // The wooded estates at the end of Malabar Hill.
  [18.947, 72.797, 0.9, { [bungalow]: 7, [flats]: 2, [heritage]: 1 }, 8, 18],
  [18.975, 72.838, 1.5, { [heritage]: 6, [flats]: 3, [tower]: 1 }, 9, 26],
  [19.0, 72.822, 2.4, { [tower]: 6, [flats]: 3, [shed]: 1 }, 24, 150],
  [18.995, 72.858, 1.6, { [shed]: 7, [shanty]: 2 }, 6, 13],
  [19.02, 72.843, 1.8, { [flats]: 7, [heritage]: 3, [tower]: 1 }, 10, 34],
  [19.042, 72.854, 0.95, { [shanty]: 14, [flats]: 1 }, 4, 9],
  [19.065, 72.866, 1.1, { [tower]: 9, [flats]: 1 }, 30, 74],
  [19.062, 72.828, 2.2, { [flats]: 6, [bungalow]: 3, [tower]: 0.6 }, 9, 30],
  [19.1, 72.828, 2.2, { [flats]: 7, [bungalow]: 3 }, 9, 27],
  [19.08, 72.885, 1.5, { [shanty]: 5, [flats]: 4, [shed]: 1 }, 5, 24],
  [19.06, 72.926, 1.5, { [shanty]: 10, [flats]: 1 }, 4, 9],
  [19.01, 72.895, 2.2, { [shed]: 8, [flats]: 1 }, 7, 18],
  [19.12, 72.872, 2, { [flats]: 5, [shed]: 3, [tower]: 1 }, 12, 42],
  [19.117, 72.912, 1.1, { [tower]: 8, [flats]: 1 }, 34, 84],
  [19.19, 72.817, 1.1, { [shanty]: 8, [flats]: 2 }, 4, 12],
  [19.18, 72.848, 4.4, { [flats]: 6, [tower]: 2.4, [bungalow]: 0.6 }, 14, 92],
  [19.2, 72.965, 4, { [flats]: 6, [tower]: 2.2, [shed]: 1 }, 12, 78],
  [19.23, 72.79, 4, { [bungalow]: 8, [flats]: 1 }, 4, 12],
].map(([lat, lon, r, mix, low, high]) => ({
  ...toWorld(lat, lon),
  r: (r * 1000) / 3,
  mix,
  low,
  high,
}));
const COMMON = {
  mix: { [flats]: 7, [heritage]: 1, [tower]: 0.8, [shanty]: 0.8 },
  low: 9,
  high: 34,
};
// Carry the shop rows through the exits into the streets outside.
const fortShops = { mix: { [heritage]: 4, [flats]: 1 }, low: 13, high: 31 };
export function districtAt(x, z) {
  if (fortGap(x, z) < 110) return fortShops;
  let best = COMMON,
    nearest = 1;
  for (const d of DISTRICTS) {
    const q = Math.hypot(x - d.x, z - d.z) / d.r;
    if (q < nearest) [nearest, best] = [q, d];
  }
  return best;
}
// [width, depth] ranges per style, and the share of the district's range.
const PLOT = {
  [heritage]: [13, 24, 12, 18],
  [flats]: [14, 26, 12, 20],
  [tower]: [20, 34, 20, 30],
  [shanty]: [6, 12, 6, 10],
  [shed]: [22, 48, 18, 34],
  [bungalow]: [9, 15, 9, 14],
};

/**
 * @param rand the bake's random numbers
 * @param vacant(x, z) may a building cover this point?
 * @param level(x, z) the ground there
 * @param buildings gets each one that is placed
 */
export function createPlots({ rand, vacant, level, buildings }) {
  const plots = new Map(),
    P = 64; // wider than the largest plot diagonal, including the alley
  // Project both footprints onto each wall normal. Keep an alley between
  // distinct buildings even when they face different streets.
  function apart(a, b) {
    const dx = a.x - b.x,
      dz = a.z - b.z;
    const c = Math.abs(a.cos * b.cos + a.sin * b.sin),
      s = Math.abs(a.cos * b.sin - a.sin * b.cos);
    const clear = (p, q) =>
      Math.abs(dx * p.cos - dz * p.sin) > (p.w + q.w * c + q.d * s) / 2 + 1.2 ||
      Math.abs(dx * p.sin + dz * p.cos) > (p.d + q.w * s + q.d * c) / 2 + 1.2;
    return clear(a, b) || clear(b, a);
  }
  const claim = (b) => {
    const k = Math.floor(b.x / P) + "_" + Math.floor(b.z / P);
    if (!plots.has(k)) plots.set(k, []);
    plots.get(k).push(b);
    buildings.push(b);
  };
  const pick = (mix) => {
    let t = rand() * Object.values(mix).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(mix))
      if ((t -= w) < 0) return Number(k);
    return flats;
  };
  function plan(x, z) {
    const d = districtAt(x, z),
      style = pick(d.mix),
      [w0, w1, d0, d1] = PLOT[style];
    const t = rand() ** 1.7;
    const h =
      style === shanty
        ? 2.8 + rand() * 5
        : style === bungalow
          ? 4 + rand() * 5
          : style === shed
            ? 6 + rand() * 7
            : style === tower
              ? Math.max(30, d.low + (d.high - d.low) * (0.3 + 0.7 * t))
              : d.low + (Math.min(d.high, 34) - d.low) * t;
    return { style, w: w0 + rand() * (w1 - w0), d: d0 + rand() * (d1 - d0), h };
  }
  function place(b) {
    // Test the footprint that survives the tile encoding, especially on bends.
    b.x = deci(b.x);
    b.z = deci(b.z);
    b.w = Math.round(b.w * 2) / 2;
    b.d = Math.round(b.d * 2) / 2;
    b.yaw = (Math.round((b.yaw * 128) / Math.PI) * Math.PI) / 128;
    b.cos = Math.cos(b.yaw);
    b.sin = Math.sin(b.yaw);
    // A wall may not stand in the plane of a tile's edge.
    if (Math.abs(Math.sin(2 * b.yaw)) < 1e-6) {
      const turned = Math.abs(b.sin) > 0.5,
        seam = (at, size) =>
          [-1, 1].some(
            (s) => Math.abs((at + (s * size) / 2) % (CELL * CELLS)) < 0.02,
          );
      if (seam(b.x, turned ? b.d : b.w) || seam(b.z, turned ? b.w : b.d))
        return false;
    }
    const i = Math.floor(b.x / P),
      j = Math.floor(b.z / P);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++)
        for (const o of plots.get(i + di + "_" + (j + dj)) ?? [])
          if (!apart(b, o)) return false;
    for (const [x, , z] of pylons) {
      const dx = x - b.x,
        dz = z - b.z;
      if (
        Math.abs(dx * b.cos - dz * b.sin) < b.w / 2 + 6 &&
        Math.abs(dx * b.sin + dz * b.cos) < b.d / 2 + 6
      )
        return false;
    }
    // Sample across the lot as well as at its corners. A curved footpath
    // or a narrow rail corridor can otherwise disappear under a long wall.
    let low = Infinity,
      high = -Infinity;
    const cols = Math.ceil(b.w / 6),
      rows = Math.ceil(b.d / 6);
    for (let row = 0; row <= rows; row++)
      for (let col = 0; col <= cols; col++) {
        const u = (col / cols - 0.5) * b.w,
          v = (row / rows - 0.5) * b.d;
        const x = b.x + u * b.cos + v * b.sin,
          z = b.z - u * b.sin + v * b.cos;
        if (!vacant(x, z)) return false;
        const y = level(x, z);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    if (high - low > 5) return false;
    b.y = low;
    b.h += high - low;
    claim(b);
    return true;
  }
  return { claim, plan, place };
}
