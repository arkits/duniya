import * as T from "three";
import { POSE } from "./crowd-ai.js";

// How each baked pose moves the head, for things worn on it (a thrown
// rider's helmet). Measured from the scan: the frames share their vertices.
export function skullPoses({ frames, height }) {
  const rest = frames[0].attributes.position;
  const sides = { left: [], right: [], front: [], back: [] };
  for (let i = 0; i < rest.count; i++) {
    if (rest.getY(i) < 0.89 * height) continue;
    const x = rest.getX(i),
      z = rest.getZ(i);
    if (Math.abs(x) > 0.045) sides[x > 0 ? "left" : "right"].push(i);
    if (z > 0.09 || z < 0) sides[z > 0 ? "front" : "back"].push(i);
  }
  const p = new T.Vector3();
  const middle = (position, list) => {
    const sum = new T.Vector3();
    for (const i of list) sum.add(p.fromBufferAttribute(position, i));
    return sum.divideScalar(list.length);
  };
  function frame(position) {
    const [left, right, front, back] = Object.values(sides).map((list) =>
      middle(position, list),
    );
    const x = left.clone().sub(right).normalize();
    const y = front.clone().sub(back).cross(x).normalize();
    return new T.Matrix4()
      .makeBasis(x, y, x.clone().cross(y))
      .setPosition(left.add(right).multiplyScalar(0.5));
  }
  const upright = frame(rest).invert();
  const poses = new Map();
  const at = (pose) => {
    if (!poses.has(pose))
      poses.set(
        pose,
        frame(frames[pose].attributes.position).multiply(upright),
      );
    return poses.get(pose).elements;
  };
  /** Head transform for a pose and the morph weights it is drawn with. */
  return (out, pose, weights) => {
    const base = at(pose);
    out.fromArray(base);
    const key =
      pose === POSE.walk
        ? (i) => pose + i + 1
        : pose < 3 && ((i) => (pose + i + 1) % 3);
    if (key)
      for (const [i, w] of weights.entries()) {
        if (!w) continue;
        const to = at(key(i));
        for (let e = 0; e < 16; e++) out.elements[e] += w * (to[e] - base[e]);
      }
    return out;
  };
}
