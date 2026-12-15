// The far shores seen across the water from Chowpatty at dusk: curving
// waterfronts of lit apartment towers with a "necklace" of sodium street
// lights along each sea wall. Pure data (no three import) so it can be tested
// in Node and exported to another engine; chowpatty-far-mesh.ts draws it.
//
// World frame matches chowpatty.ts: the beach runs along z (12..239) with the
// open sea at -x. One shore curves round the south-west beyond the Sea Link
// approach and the harbour, filling the horizon in the view down the beach;
// the other runs up the Bandra side to the west. Both are only drawn at dusk
// (chowpatty's night factor), so the daytime bridge and harbour views, which
// have their own skylines, are unaffected.

const freeze = (pts: readonly (readonly number[])[]) =>
  Object.freeze(pts.map((p) => Object.freeze(p)));

/**
 * Waterfront polylines [x, z], each ordered so that the inland normal
 * (-dz, dx) of its direction of travel points away from the water.
 */
export const SHORES = Object.freeze([
  // south-west across the bay, east -> west, land to the -z side
  freeze([
    [-60, -430],
    [-190, -470],
    [-340, -515],
    [-500, -560],
    [-680, -600],
    [-860, -630],
    [-1040, -640],
  ]),
  // Bandra side, south -> north, land to the -x side
  freeze([
    [-1060, -560],
    [-930, -420],
    [-870, -220],
    [-850, -60],
    [-845, 120],
    [-850, 320],
    [-870, 560],
  ]),
]);

/** The Sea Link's Bandra landing road (sealink.ts keeps it clear too). */
export const onLanding = (x: number, z: number, pad = 0) =>
  Math.abs(z) < 34 + pad && x > -1180;

const len = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Total length of a shore polyline (m). */
export const shoreLength = (pts: readonly (readonly number[])[]) =>
  pts.slice(1).reduce((s, p, i) => s + len(pts[i], p), 0);

/** Point, unit tangent and inland normal at arc length s (clamped). */
export function shoreAt(pts: readonly (readonly number[])[], s: number) {
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      l = len(a, b);
    if (s <= acc + l || i === pts.length - 2) {
      const t = Math.min(Math.max((s - acc) / l, 0), 1);
      const dx = (b[0] - a[0]) / l,
        dz = (b[1] - a[1]) / l;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        nx: -dz,
        nz: dx,
        tx: dx,
        tz: dz,
      };
    }
    acc += l;
  }
}

/** Spacing of the sea-wall street lamps (m). */
export const LAMP_STEP = 15;
/** Height of the far promenades above the still sea (m). */
export const QUAY = 1.2;

/**
 * Buildings: { x, z, w, d, h, yaw, tint: [r,g,b] linear facade, lit: 0..1
 * fraction of lit windows, warm: 0..1 share of warm vs cool light, seed }.
 * Lights: [x, y, z, size, r, g, b] (y above the quay) for street lamps and red
 * aviation beacons on the tallest roofs. Lamps: [x, z, nx, nz] sea-wall lamp
 * feet with the seaward normal, for their reflections. Trees: { x, z, r, h }.
 */
export function farShore(seed = 4417) {
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = ([a, b]: number[]) => a + (b - a) * rnd();
  const buildings = [],
    lights = [],
    lamps = [],
    trees = [];
  // Rows from the waterfront inland: low-rise blocks first, then a denser band
  // of mid-rise, then scattered towers on the ridge behind.
  const rows = [
    { off: 22, step: [14, 24], h: [12, 24], w: [14, 24], d: [12, 18] },
    { off: 48, step: [12, 22], h: [20, 40], w: [14, 26], d: [14, 22] },
    { off: 85, step: [18, 34], h: [30, 58], w: [16, 26], d: [16, 24] },
    { off: 130, step: [34, 70], h: [60, 105], w: [18, 28], d: [18, 28] },
  ];
  for (const pts of SHORES) {
    const L = shoreLength(pts);
    for (const [ri, row] of rows.entries()) {
      for (let s = rnd() * 10; s < L; s += pick(row.step)) {
        const p = shoreAt(pts, s)!,
          off = row.off + (rnd() - 0.5) * 14;
        // the ends taper to low-rise
        const taper = Math.min(1, s / 220, (L - s) / 120 + 0.3);
        const h =
          pick(row.h) * (0.55 + 0.45 * taper) * (rnd() < 0.08 ? 1.6 : 1);
        if (ri === 3 && rnd() < 0.35) continue;
        const g = 0.1 + rnd() * 0.09;
        const x = p.x + p.nx * off,
          z = p.z + p.nz * off;
        if (onLanding(x, z, 30)) continue;
        buildings.push({
          x,
          z,
          w: pick(row.w),
          d: pick(row.d),
          h,
          yaw: Math.atan2(p.tx, p.tz) + (rnd() - 0.5) * 0.25,
          tint: [g * (1.0 + rnd() * 0.15), g * 0.95, g * (0.95 + rnd() * 0.2)],
          lit: 0.1 + rnd() * 0.22,
          warm: 0.7 + rnd() * 0.3,
          seed: Math.floor(rnd() * 1e6),
        });
        if (h > 75 && rnd() < 0.8)
          lights.push([x, h + 1.5, z, 2.4, 1, 0.08, 0.04]);
      }
    }
    // Street lamps along the sea wall, two strings (promenade and road).
    for (let s = 0, k = 0; s < L; s += LAMP_STEP, k++) {
      const p = shoreAt(pts, s)!;
      lights.push([p.x + p.nx * 3, 8, p.z + p.nz * 3, 4.2, 1, 0.66, 0.3]);
      lamps.push([p.x + p.nx * 3, p.z + p.nz * 3, -p.nx, -p.nz]);
      if (k % 2 === 0)
        lights.push([p.x + p.nx * 7, 6.2, p.z + p.nz * 7, 2.4, 1, 0.8, 0.55]);
    }
    // Rain trees along the promenade, dark masses between the lamps.
    for (let s = 4; s < L; s += 7 + rnd() * 6) {
      const p = shoreAt(pts, s)!,
        off = 9 + rnd() * 5;
      trees.push({
        x: p.x + p.nx * off,
        z: p.z + p.nz * off,
        r: 3.5 + rnd() * 2.5,
        h: 6 + rnd() * 4,
      });
    }
  }
  return { buildings, lights, lamps, trees };
}
