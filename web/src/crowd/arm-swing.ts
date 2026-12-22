import * as T from "three";
import { POSE } from "./crowd-ai.ts";

const { smoothstep: smooth } = T.MathUtils;

/**
 * In the baked walk the forearms point ahead all the time. Let the arms hang
 * and swing past the hips, opposite to the legs, with the elbow straighter on
 * the way back.
 * @param poses metres, by pose. The walk is changed in place.
 */
export function swingArms(
  poses: Float32Array[],
  zone: T.BufferAttribute,
  female: boolean,
) {
  const rest = poses[0],
    shoulderAt = female ? 1.4 : 1.5,
    elbowAt = female ? 1.155 : 1.22;
  const arms: { i: number; side: number; upper: number; fore: number }[] = [];
  for (let i = 0; i < zone.count; i++) {
    const x = Math.abs(rest[3 * i]),
      y = rest[3 * i + 1];
    // Hips and legs stay out of it, however wide.
    const own =
      smooth(x, 0.142, 0.186) *
      (1 - zone.getZ(i)) *
      (1 - zone.getW(i)) *
      (1 - smooth(y, shoulderAt - 0.13, shoulderAt + 0.03));
    if (own < 0.001) continue;
    arms.push({
      i: 3 * i,
      side: Math.sign(rest[3 * i]),
      upper: own,
      fore: own * (1 - smooth(y, elbowAt - 0.06, elbowAt + 0.07)),
    });
  }
  // The joints are taken from the skin round them, so they move with the walk.
  const middle = (p: Float32Array, side: number, at: number) => {
    let y = 0,
      z = 0,
      n = 0;
    for (const a of arms) {
      if (a.side !== side || Math.abs(rest[a.i + 1] - at) > 0.035) continue;
      if (Math.abs(rest[a.i]) < 0.16) continue;
      y += p[a.i + 1];
      z += p[a.i + 2];
      n++;
    }
    return { y: y / n, z: z / n };
  };
  for (let k = 0; k < 8; k++) {
    const p = poses[POSE.walk + k],
      beat = Math.sin((k * Math.PI) / 4);
    for (const side of [-1, 1]) {
      const shoulder = middle(p, side, shoulderAt - 0.09),
        elbow = middle(p, side, elbowAt),
        back = side * beat;
      shoulder.y += 0.07;
      for (const a of arms) {
        if (a.side !== side) continue;
        // The forearm about the elbow first, then the whole arm.
        turn(p, a.i, elbow, a.fore * (0.21 + 0.07 * back));
        turn(p, a.i, shoulder, a.upper * (0.09 + 0.2 * back));
      }
    }
  }
}

/** Swings a point backwards about a joint, by an angle in the plane of the walk. */
function turn(
  p: Float32Array,
  i: number,
  joint: { y: number; z: number },
  angle: number,
) {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    y = p[i + 1] - joint.y,
    z = p[i + 2] - joint.z;
  p[i + 1] = joint.y + c * y + s * z;
  p[i + 2] = joint.z + c * z + s * y;
}
