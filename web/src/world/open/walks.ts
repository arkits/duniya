// Dedicated walking routes and station footpaths. Pedestrians double back short of
// the end of the pier, parapets or last stall. Use local metres along and
// across the path so a pair can share a route and still walk abreast.
import { csmt, islands } from "./csmt-layout.ts";
import { bandra } from "./footbridges.ts";
import { approaches } from "./approaches.ts";
import { districts } from "./district-layout.ts";
import { crossing, station } from "./station-layout.ts";
import { pier } from "./pier-layout.ts";

function path(id: string, u: number, start: number, end: number, spread = 1) {
  const { x, z, yaw } =
    approaches.get(id) ??
    (id === pier.id ? pier : districts.find((s) => s.id === id)!);
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  return { id, x: x + u * cos, z: z - u * sin, sin, cos, start, end, spread };
}
// Across the depot entrance from the shops to the footbridge steps.
export const depotWalk = {
  ...path("borivali", 0, -37, -13, 1.42),
  z: station.z + crossing.v,
  sin: 1,
  cos: 0,
};
export const walks = [
  // Leave both sides free for the flower sellers. A second stream
  // returns from the shrine, with room for friends to walk abreast.
  path("hajiAli", -0.61, 9, 129, 0.71),
  path("hajiAli", 0.61, 10, 128, 0.71),
  // Along the sheltered taxi rank, the forecourt and the two platforms.
  ...[23.4, 17, ...islands.map((v) => v + 2)].map((v) => ({
    id: "csmt",
    x: csmt.x - v,
    z: csmt.z,
    sin: 0,
    cos: 1,
    start: -122,
    end: v === 23.4 ? 24 : -39,
    spread: 1.4,
  })),
  path("planetarium", 0, 17, 43, 1.92),
  path("basilica", 0, 20, 69, 2.58),
  path("bandraStation", 0, 11, 44, 2.7),
  // Cross the entrance between the two footbridge stairs.
  {
    ...path("bandraStation", 0, -13, 13, 1.1),
    x: bandra.x + 12.8 * Math.sin(bandra.yaw),
    z: bandra.z + 12.8 * Math.cos(bandra.yaw),
    sin: Math.cos(bandra.yaw),
    cos: -Math.sin(bandra.yaw),
  },
  path("pagoda", -1.48, 26, 95, 1.64),
  path("pagoda", 1.48, 27, 95, 1.64),
  path("kanheri", 0, 15, 44, 1.65),
  path("gilbert", 0, 25, 73, 1.86),
  // The station steps narrow the walkway on both sides of the highway.
  path("borivali", -12.35, -18, 22, 0.58),
  path("borivali", 13.3, -18, 22, 0.87),
  path("dharavi", 0, -22, 22, 1.85),
  // The waterline, open sand and cart row have room to fan out.
  path("juhu", -13.25, -35, 32, 2.1),
  path("juhu", -7.5, -38, 34, 4.6),
  path("juhu", -0.5, -39, 36, 3.3),
  path("powai", 0, -29, -2),
  // Along the lake bank, across the landing of the pier.
  { ...path("powai", 0, -55, 10), z: pier.z - 4.4, sin: 1, cos: 0 },
  { ...path("powai", 0, -55, 10), z: pier.z - 3.4, sin: 1, cos: 0 },
  // The aisle of the Borivali market, and the front of the shops.
  path("borivali", -22.7, -34, 43, 1.65),
  path("borivali", -23.1, -8, 43, 2.24),
  // Shoppers turn back at the crossing. Keep both rows of counters busy.
  path("borivali", -24.7, 17.4, 43, 1.16),
  path("borivali", -20.52, 17.4, 43, 1.16),
  path("borivali", -34.3, -36, 40, 0.82),
  depotWalk,
  path("carter", -12.6, -36, 36),
  path("worli", -14.6, -36, 36),
];
type Route = {
  walk: (typeof walks)[number];
  s: number;
  off: number;
  dir: number;
};
export function walkPoint({ walk: w, s, off }: Route) {
  // Follow the curve of the wash. Both friends take the same bend.
  const bend = w.id === "juhu" ? 0.72 * Math.sin(s * 0.154 + w.spread) : 0;
  const across = (off - 1.5) * w.spread + bend;
  return {
    x: w.x + w.sin * s + w.cos * across,
    z: w.z + w.cos * s - w.sin * across,
  };
}
/** Within `margin` of where somebody on one of these routes may tread. */
export const onWalk = (x: number, z: number, margin: number) =>
  walks.some((w) => {
    const dx = x - w.x,
      dz = z - w.z,
      s = dx * w.sin + dz * w.cos,
      across = Math.abs(dx * w.cos - dz * w.sin);
    // Friends walk up to 1.5 of its spread to either side.
    return (
      s > w.start - margin &&
      s < w.end + margin &&
      across < 1.5 * w.spread + margin
    );
  });
export function followWalk(r: Route) {
  const { start, end } = r.walk;
  if (r.s <= start + 1) r.dir = 1;
  if (r.s >= end - 1) r.dir = -1;
  r.s = Math.min(end, Math.max(start, r.s + r.dir * 7));
  return walkPoint(r);
}
