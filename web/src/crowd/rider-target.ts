// Where a bullet meets somebody on a motorcycle. Traffic riders are drawn from
// a shared batch (crowd.ts), so the bike under them has no body to hit.
import { Vector3 } from "three";
import type { Matrix4, Ray } from "three";
import type { Joints } from "../physics/ragdoll.ts";

// The joints at the two ends, and the radius in metres.
const PARTS: [string, string, number][] = [
  ["neck", "head", 0.14], // in a helmet
  ["hips", "neck", 0.17],
];
for (const s of ["L", "R"])
  PARTS.push(
    [s + "Shoulder", s + "Elbow", 0.06],
    [s + "Elbow", s + "Wrist", 0.05],
    [s + "Hip", s + "Knee", 0.085],
    [s + "Knee", s + "Ankle", 0.065],
  );

const a = new Vector3(),
  b = new Vector3(),
  near = new Vector3();

/**
 * Distance along `ray` to a body with these joints, placed by `frame`, or
 * Infinity if it misses or the body is further than `reach`.
 */
export function riderDistance(
  ray: Ray,
  reach: number,
  joints: Joints,
  frame: Matrix4,
) {
  let best = Infinity;
  for (const [from, to, radius] of PARTS) {
    a.copy(joints[from]).applyMatrix4(frame);
    b.copy(joints[to]).applyMatrix4(frame);
    const gap = ray.distanceSqToSegment(a, b, near);
    if (gap > radius * radius) continue;
    const t = near.distanceTo(ray.origin) - Math.sqrt(radius * radius - gap);
    best = Math.min(best, Math.max(0, t));
  }
  return best <= reach ? best : Infinity;
}
