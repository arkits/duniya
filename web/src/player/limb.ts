import * as T from "three";
import type { Object3D } from "three";
const V = T.Vector3,
  Q = T.Quaternion;
export const at = (o?: T.Object3D) => o!.getWorldPosition(new V());
export function rotate(bone: T.Object3D | undefined, q: T.Quaternion) {
  const parent = bone!.parent!.getWorldQuaternion(new Q());
  bone!.quaternion.premultiply(
    parent.clone().invert().multiply(q).multiply(parent),
  );
}
export function aim(
  bone: T.Object3D | undefined,
  child: T.Object3D | undefined,
  goal: T.Vector3,
) {
  const src = at(bone);
  rotate(
    bone,
    new Q().setFromUnitVectors(
      at(child).sub(src).normalize(),
      goal.clone().sub(src).normalize(),
    ),
  );
}

// Solve each two-link chain in the plane defined by the target and the bend
// direction. The boot and wrist contacts stay fixed across the two body sizes.
export function limb(
  a: T.Object3D | undefined,
  b: T.Object3D | undefined,
  c: T.Object3D | undefined,
  target: T.Vector3,
  bend: T.Vector3,
) {
  const start = at(a);
  const l = at(b).distanceTo(start),
    r = at(c).distanceTo(at(b));
  const axis = target.clone().sub(start);
  const d = T.MathUtils.clamp(
    axis.length(),
    Math.abs(l - r) + 0.001,
    l + r - 0.001,
  );
  axis.normalize();
  const h = (l * l + d * d - r * r) / (2 * d);
  const mid = bend
    .addScaledVector(axis, -axis.dot(bend))
    .normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, l * l - h * h)))
    .addScaledVector(axis, h)
    .add(start);
  aim(a, b, mid);
  aim(b, c, target);
}

// Close one finger around the grip axis. Every joint lands on a circle about
// the axis, so the chain hugs a handle of any radius, turning towards `toward`
// from the knuckle and drifting `lift` along the axis at each joint.
export function curl(
  [a, b, c]: Object3D[],
  tip: T.Vector3,
  center: T.Vector3,
  along: T.Vector3,
  radius: number,
  toward: T.Vector3,
  lift: number,
) {
  const base = at(a);
  const hub = center
    .clone()
    .addScaledVector(along, base.clone().sub(center).dot(along));
  const out = base.clone().sub(hub);
  const d = out.length();
  out.normalize();
  const side = along.clone().cross(out);
  if (side.dot(toward) < 0) side.negate();
  const lengths = [at(b).distanceTo(base), at(c).distanceTo(at(b))];
  lengths.push(0.85 * lengths[1]);
  let angle = Math.acos(
    T.MathUtils.clamp(
      (d * d + radius * radius - lengths[0] ** 2) / (2 * d * radius),
      -1,
      1,
    ),
  );
  const point = (k: number) =>
    hub
      .clone()
      .addScaledVector(out, radius * Math.cos(angle))
      .addScaledVector(side, radius * Math.sin(angle))
      .addScaledVector(along, lift * k);
  const chord = (l: number) => 2 * Math.asin(Math.min(1, l / (2 * radius)));
  aim(a, b, point(1));
  angle += chord(lengths[1]);
  aim(b, c, point(2));
  angle += chord(lengths[2]);
  rotate(
    c,
    new Q().setFromUnitVectors(
      tip.clone().applyQuaternion(c.getWorldQuaternion(new Q())),
      point(3).sub(at(c)).normalize(),
    ),
  );
}
