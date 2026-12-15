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

export function onPier(x: number, z: number, margin = 0) {
  const v = pier.z - z;
  if (v < Math.min(0, margin) || v > pier.tip - margin) return false;
  const u = Math.abs(x - pier.x);
  return (
    u <= pier.half - margin ||
    (v >= pier.walk + margin && u <= pier.wing - margin)
  );
}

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
  ceiling(0, -27, 8.6, 5.6, 3.28);
}
