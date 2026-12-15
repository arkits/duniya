// Paths wholly outside the road network. Pedestrians double back short of
// the end of the pier, parapets or last stall. Use local metres along and
// across the path so a pair can share a route and still walk abreast.
import { districts } from "./district-layout.ts";
import { pier } from "./pier-layout.ts";

function path(id: string, u: number, start: number, end: number) {
  const { x, z, yaw } =
    id === pier.id ? pier : districts.find((s) => s.id === id)!;
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  return { id, x: x + u * cos, z: z - u * sin, sin, cos, start, end };
}
export const walks = [
  path("dharavi", 0, -22, 22),
  path("juhu", -7, -40, 34),
  path("juhu", 1, -39, 36),
  path("powai", 0, -29, -2),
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
    x: w.x + w.sin * s + w.cos * (off - 1.5),
    z: w.z + w.cos * s - w.sin * (off - 1.5),
  };
}
export function followWalk(r: Route) {
  const { start, end } = r.walk;
  if (r.s <= start + 1) r.dir = 1;
  if (r.s >= end - 1) r.dir = -1;
  r.s = Math.min(end, Math.max(start, r.s + r.dir * 7));
  return walkPoint(r);
}
