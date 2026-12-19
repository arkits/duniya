// Getting up after a fall, for anyone with the joints of ragdoll.ts. Rather
// than playing the fall backwards, they brace on their palms from however they
// lie, bring one foot under them, then the other, and straighten up.
//
// The poses are joint positions with the bone lengths of the standing figure,
// so the crowd's scans (crowd/fall.ts) and the commuters' skeletons
// (ragdoll.ts) can both follow them.
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Joints } from "./ragdoll.ts";

const V = Vector3,
  Q = Quaternion;
const { smoothstep, lerp } = MathUtils;
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Z = new V(0, 0, 1);

/** Seconds from lying down to standing. */
export const RISE = 2.1;

const SIDES = [
  ["L", 1],
  ["R", -1],
] as const;
/** Upper and lower bones that bend at the joint between them. */
const CHAINS = SIDES.flatMap(([s]) => [
  [s + "Shoulder", s + "Elbow", s + "Wrist"],
  [s + "Hip", s + "Knee", s + "Ankle"],
]);

/** How a trunk is turned: up the spine, across the shoulders, ahead. */
export function trunk(p: Joints) {
  const y = p.neck.clone().sub(p.hips).normalize(),
    z = p.LShoulder.clone().sub(p.RShoulder).cross(y).normalize();
  return new Q().setFromRotationMatrix(
    new Matrix4().makeBasis(y.clone().cross(z), y, z),
  );
}

/** A pose as directions on the trunk, which can be blended without shrinking. */
interface Stance {
  hips: Vector3;
  turn: Quaternion;
  bones: Record<string, Vector3>; // unit vector to each joint from the one above
}
const ends: [string, string][] = [
  ["neck", "head"],
  ...CHAINS.flatMap(([a, b, c]): [string, string][] => [
    [a, b],
    [b, c],
  ]),
];
function stanceOf(p: Joints): Stance {
  const turn = trunk(p),
    back = turn.clone().invert();
  const bones: Stance["bones"] = {};
  for (const [a, b] of ends)
    bones[b] = p[b].clone().sub(p[a]).normalize().applyQuaternion(back);
  return { hips: p.hips.clone(), turn, bones };
}
function blend(a: Stance, b: Stance, t: number): Stance {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const bones: Stance["bones"] = {};
  for (const name in a.bones) {
    const arc = new Q().setFromUnitVectors(a.bones[name], b.bones[name]);
    bones[name] = a.bones[name].clone().applyQuaternion(new Q().slerp(arc, t));
  }
  return {
    hips: a.hips.clone().lerp(b.hips, t),
    turn: a.turn.clone().slerp(b.turn, t),
    bones,
  };
}

/**
 * Plan how the figure `rest` (standing, facing +z) gets up from `lying`. Both
 * share an origin on the ground. People come up facing their feet from their
 * back and past their head from their front: the figure has to be turned by
 * `yaw` first, and `pose(t)`, t from 0 to 1, is in that turned frame.
 */
export function getUp(rest: Joints, lying: Joints) {
  const turn = trunk(lying);
  const up = Y.clone().applyQuaternion(turn);
  const onBack = Z.clone().applyQuaternion(turn).y > 0;
  if (onBack) up.negate();
  const yaw = Math.atan2(up.x, up.z);
  // The lower shoulder braces, leaving the other side free to step.
  const lead = lying.LShoulder.y > lying.RShoulder.y ? 1 : -1;
  const size = rest.hips.y / 0.96;

  const upright = stanceOf(rest),
    back = trunk(rest).invert();
  const length: Record<string, number> = {};
  for (const [a, b] of ends) length[b] = rest[a].distanceTo(rest[b]);
  const start: Joints = {};
  for (const name in rest)
    start[name] = lying[name].clone().applyAxisAngle(Y, -yaw);
  const from = stanceOf(start);

  // Where the trunk carries a joint of its own.
  const hang = (s: Stance, name: string) =>
    rest[name]
      .clone()
      .sub(rest.hips)
      .applyQuaternion(back)
      .applyQuaternion(s.turn)
      .add(s.hips);
  function joints(s: Stance) {
    const out: Joints = { hips: s.hips.clone(), neck: hang(s, "neck") };
    for (const [a] of CHAINS) out[a] = hang(s, a);
    for (const [a, b] of ends)
      out[b] = out[a]
        .clone()
        .addScaledVector(s.bones[b].clone().applyQuaternion(s.turn), length[b]);
    return out;
  }
  // Bend a chain so that it ends at `target`, the middle joint towards `bend`.
  function reach(
    s: Stance,
    [a, b, c]: string[],
    target: Vector3,
    bend: Vector3,
  ) {
    const top = hang(s, a),
      l = length[b],
      r = length[c];
    const axis = target.clone().sub(top);
    const d = MathUtils.clamp(
      axis.length(),
      Math.abs(l - r) + 0.001,
      l + r - 0.001,
    );
    axis.normalize();
    const h = (l * l + d * d - r * r) / (2 * d);
    const middle = bend
      .clone()
      .addScaledVector(axis, -axis.dot(bend))
      .normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, l * l - h * h)))
      .addScaledVector(axis, h);
    const inward = s.turn.clone().invert();
    s.bones[c] = axis
      .multiplyScalar(d)
      .sub(middle)
      .normalize()
      .applyQuaternion(inward);
    s.bones[b] = middle.normalize().applyQuaternion(inward);
  }

  // A hand or a knee that a blend would push into the road goes no further
  // than its surface; the bone swings up around the joint above instead.
  function support(p: Joints, a: string, b: string, clearance: number) {
    const floor = clearance * size;
    if (p[b].y >= floor) return new V();
    const was = p[b].clone();
    const dy = Math.min(length[b], Math.abs(floor - p[a].y));
    const out = p[b].clone().sub(p[a]).setY(0);
    if (out.lengthSq() < 1e-8) out.z = 1;
    out.setLength(Math.sqrt(length[b] ** 2 - dy ** 2));
    p[b].copy(p[a]).add(out).setY(floor);
    return p[b].clone().sub(was);
  }

  /** Where the joints are at t, in the turned frame. */
  function pose(t: number) {
    const gather = smoothstep(t, 0.17, 0.46);
    const push = smoothstep(t, 0.32, 0.58);
    const stand = smoothstep(t, 0.55, 0.93);
    // Off the ground over the supporting palm, then the pelvis over the front
    // foot. The chest and the head come up last.
    const balance = 1 - smoothstep(t, 0.29, 0.61);
    const across = lead * (-0.072 * balance + 0.092 * push * (1 - stand));
    const depth = lerp(lerp(onBack ? -0.26 : -0.04, -0.09, push), 0, stand);
    const height = lerp(lerp(onBack ? 0.15 : 0.26, 0.48, push), 0.955, stand);
    const lean = lerp(
      lerp(onBack ? -0.84 : 1.3, 0.8, gather),
      0.03,
      smoothstep(t, 0.6, 0.95),
    );
    const tilt = lead * (0.32 * balance - 0.1 * push * (1 - stand));
    const twist = lead * (onBack ? -0.46 : 0.28) * balance;
    const turn = new Q()
      .setFromAxisAngle(Z, tilt)
      .multiply(new Q().setFromAxisAngle(X, lean))
      .multiply(new Q().setFromAxisAngle(Y, twist));
    const s: Stance = {
      hips: new V(across, height, depth).multiplyScalar(size),
      turn,
      bones: {},
    };
    // Eyes ahead, whatever the back is doing.
    s.bones.head = Y.clone()
      .applyAxisAngle(X, lean * 0.45 + 0.1 * (1 - stand))
      .applyQuaternion(turn.clone().invert());
    for (const [side, sign] of SIDES) {
      const first = sign === lead;
      const at = (x: number, y: number, z: number) =>
        new V(sign * x, y, z).multiplyScalar(size);
      const step = first
        ? smoothstep(t, 0.17, 0.43)
        : smoothstep(t, onBack ? 0.26 : 0.43, onBack ? 0.48 : 0.67);
      const foot = lerp(onBack ? 0.43 : -0.78, first ? 0.13 : -0.15, step);
      const ankle =
        0.09 +
        (onBack ? 0 : 0.06 * (1 - step)) +
        (onBack ? 0.022 : 0.068) * Math.sin(Math.PI * step);
      // The folded leg swings out to the side to clear the chest.
      const outward = 0.14 + (onBack ? 0 : 0.54 * Math.sin(Math.PI * step));
      reach(
        s,
        [side + "Hip", side + "Knee", side + "Ankle"],
        at(
          lerp(0.19, 0.12, step) + 0.075 * Math.sin(Math.PI * step),
          ankle,
          foot,
        ),
        new V(sign * outward, foot - depth, height - ankle),
      );
      // Both palms on the ground, then one hand to the front knee while the
      // other finishes pushing off.
      const free = first
        ? smoothstep(t, 0.21, 0.44)
        : smoothstep(t, 0.35, 0.61);
      const swing = smoothstep(t, 0.6, 0.9);
      const hand = at(first ? 0.32 : 0.37, 0.052, onBack ? -0.42 : 0.42)
        .lerp(first ? at(0.15, 0.56, 0.28) : at(0.4, height, 0.26), free)
        .lerp(at(0.25, height - 0.04, first ? 0.14 : -0.04), swing);
      reach(
        s,
        [side + "Shoulder", side + "Elbow", side + "Wrist"],
        hand,
        new V(sign * 0.66, -0.28, -1),
      );
    }
    const p = joints(
      blend(
        blend(from, s, smoothstep(t, 0, 0.27)),
        upright,
        smoothstep(t, 0.78, 1),
      ),
    );
    if (t > 0 && t < 0.74)
      for (const [a, b, c] of CHAINS) {
        const leg = b.endsWith("Knee");
        p[c].add(support(p, a, b, 0.06));
        support(p, b, c, leg ? 0.07 : 0.05);
      }
    return p;
  }
  return { yaw, onBack, pose };
}
