// The Powai pin starts on the bank. Local -Z points out over the lake.
// The entire walk and deck are in one tile.

export const pier = {
  id: "powai",
  name: "Powai Lake",
  x: 2830,
  z: -6822,
  y: 15.72,
  yaw: 0,
  walk: 22,
  half: 2.2,
  tip: 32,
  wing: 7,
};

// A paved strip along the bank, crossed by the pier's landing. It is flush
// with both the deck and the grass, and railed only on the water.
export const lakeWalk = { west: -58, east: 12, depth: 8 };
export const lakeLamps = [-53, -42, -31, -20, 8.5];
export const lakeSeats = [-47.5, -36.5, -25.5, -15, 6.2];
// Towers of the far shore, about their own pin.
export const skyline = [
  { u: -31, v: -6, w: 17, h: 66 },
  { u: -9, v: -12, w: 15.5, h: 88 },
  { u: 10.5, v: -11, w: 15.5, h: 81 },
  { u: 31, v: -5, w: 17, h: 58 },
];

export function onLakeWalk(x: number, z: number, margin = 0) {
  const u = x - pier.x,
    v = pier.z - z;
  return (
    v >= Math.min(0, margin) &&
    v <= lakeWalk.depth - margin &&
    u >= lakeWalk.west + margin &&
    u <= lakeWalk.east - margin
  );
}

export function onPier(x: number, z: number, margin = 0) {
  if (onLakeWalk(x, z, margin)) return true;
  const v = pier.z - z;
  if (v < Math.min(0, margin) || v > pier.tip - margin) return false;
  const u = Math.abs(x - pier.x);
  return (
    u <= pier.half - margin ||
    (v >= pier.walk + margin && u <= pier.wing - margin)
  );
}

/** The way onto the pier from the road. */
export const onLanding = (x: number, z: number, margin = 0) =>
  Math.abs(x - pier.x) < pier.half + margin &&
  Math.abs(z - pier.z - 4) < 4 + margin;

export const posts = [-3.6, 3.6],
  rows = [-29.3, -24.7];
type Box = (
  x: number,
  z: number,
  width: number,
  depth: number,
  top: number,
) => void;
export function pierWalls(box: Box, ceiling: Box) {
  for (const x of posts) for (const z of rows) box(x, z, 0.25, 0.25, 3.6);
  for (const side of [-1, 1]) box(side * 3.52, -27, 0.76, 3.1, 1.12);
  for (const u of lakeLamps) box(u, -lakeWalk.depth + 0.85, 0.4, 0.4, 4.2);
  for (const u of lakeSeats) box(u, -1.15, 2, 0.75, 0.95);
  box(-9, -0.95, 0.5, 0.5, 0.9);
  ceiling(0, -27, 8.6, 5.6, 3.28);
}
