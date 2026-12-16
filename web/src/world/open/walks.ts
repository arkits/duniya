// Dedicated walking routes and station footpaths. Pedestrians double back short of
// the end of the pier, parapets or last stall. Use local metres along and
// across the path so a pair can share a route and still walk abreast.
import { districts } from "./district-layout.ts";
import { pier } from "./pier-layout.ts";

function path(id: string, u: number, start: number, end: number, spread = 1) {
  const { x, z, yaw } =
    id === pier.id ? pier : districts.find((s) => s.id === id)!;
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  return { id, x: x + u * cos, z: z - u * sin, sin, cos, start, end, spread };
}
export const walks = [
  // The station steps narrow the walkway on both sides of the highway.
  path("borivali", -12.35, -18, 22, 0.58),
  path("borivali", 13.3, -18, 22, 0.87),
  path("dharavi", 0, -22, 22),
  path("juhu", -7, -40, 34),
  path("juhu", 1, -39, 36),
  path("powai", 0, -29, -2),
  // Along the lake bank, across the landing of the pier.
  { ...path("powai", 0, -55, 10), z: pier.z - 4.4, sin: 1, cos: 0 },
  { ...path("powai", 0, -55, 10), z: pier.z - 3.4, sin: 1, cos: 0 },
  // The aisle of the Borivali market, and the front of the shops.
  path("borivali", -22.6, -34, 43),
  path("borivali", -22.1, -8, 43),
  path("borivali", -34.6, -36, 40),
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
  return {
    x: w.x + w.sin * s + w.cos * (off - 1.5) * w.spread,
    z: w.z + w.cos * s - w.sin * (off - 1.5) * w.spread,
  };
}
export function followWalk(r: Route) {
  const { start, end } = r.walk;
  if (r.s <= start + 1) r.dir = 1;
  if (r.s >= end - 1) r.dir = -1;
  r.s = Math.min(end, Math.max(start, r.s + r.dir * 7));
  return walkPoint(r);
}
