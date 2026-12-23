// The scans hold their fingers straight and spread, and the bake carries them
// through every pose like that. Here the fingers get joints, found from the
// shape of the hand, and bend at them: loosely at rest, tighter in a run and
// round what is held. Poses with a grip of their own start from the open hand.
import * as T from "three";
import { POSE } from "./crowd-ai.ts";

const V = T.Vector3,
  smooth = T.MathUtils.smoothstep;

interface Finger {
  /** From the thumb, which is 0, to the little finger. */
  at: number;
  /** Knuckle, middle joint and last joint. */
  joints: T.Vector3[];
  tip: T.Vector3;
  /** The way it points, and the axis it bends about, towards the palm. */
  along: T.Vector3;
  hinge: T.Vector3;
  /** rad it is spread from the middle of the hand. */
  spread: number;
  own: Set<number>;
}
export interface Hand {
  side: number;
  /** From the thumb to the little finger. */
  fingers: Finger[];
  /** Out of the palm. */
  palm: T.Vector3;
  /** One vertex for each place on the hand, and all that share it. */
  same: Map<number, number[]>;
  /** Vertices no finger moves, for where a pose takes the hand. */
  still: number[][];
  /** By grip. */
  steps: Map<number, ReturnType<typeof stepsOf>>;
}
/** How far each joint bends, rad, for a grip of 1. */
type Bend = [knuckle: number, middle: number, last: number];
const BENDS: Bend[] = [
  [0.16, 0, 0.3],
  [0.27, 0.37, 0.2],
  [0.34, 0.45, 0.24],
  [0.4, 0.5, 0.26],
  [0.47, 0.48, 0.26],
];
/** From the knuckle to the tip, of those of an average finger. */
const LENGTHS = [0.66, 0.95, 1.05, 0.98, 0.77];
/** How much of the spread closes, and how far the thumb comes in, rad. */
const CLOSED = 0.65,
  THUMB = 0.3;
// How far they close in each pose, on the right and on the left. The others
// hold something or lean on the hand.
const GRIPS: Record<number, [right: number, left: number]> = {
  0: [1, 0.9],
  1: [0.9, 0.7],
  2: [0.65, 0.8],
  [POSE.sit]: [0.7, 0.7],
  [POSE.vend]: [0.6, 0.6],
  [POSE.vend + 1]: [0.7, 0.6],
  [POSE.vend + 2]: [0.7, 0.8],
  [POSE.pole]: [2.7, 0.9],
  [POSE.pole + 1]: [2.7, 0.6],
  [POSE.phone]: [0, 0.9],
  [POSE.pose]: [1, 0.9],
  [POSE.pose + 1]: [1, 1],
  [POSE.pose + 2]: [0.9, 0.7],
  [POSE.flinch]: [0.45, 0.45],
};
for (let k = 0; k < 8; k++) GRIPS[POSE.walk + k] = [1.15, 1.05];
GRIPS[POSE.run] = [2.1, 2.1];

/** Finds the fingers of a standing scan. */
export function handsOf(
  rest: Float32Array,
  index: ArrayLike<number>,
  zone: T.BufferAttribute,
  female: boolean,
): Hand[] {
  const at = (i: number) => new V().fromArray(rest, 3 * i),
    wrist = female ? 0.91 : 0.965,
    // Officers have theirs fitted (police.ts).
    cuff = wrist - 0.03;
  return [-1, 1].map((side) => {
    // The scans have seams, so go by place.
    const places = new Map<string, number>(),
      same = new Map<number, number[]>(),
      of = new Map<number, number>();
    for (let i = 0; i < zone.count; i++) {
      if (rest[3 * i] * side < 0.165 || rest[3 * i + 1] > wrist) continue;
      if (zone.getZ(i) + zone.getW(i) > 0.5) continue;
      const key = at(i).toArray().join();
      if (!places.has(key)) places.set(key, i);
      const first = places.get(key)!;
      of.set(i, first);
      if (!same.has(first)) same.set(first, []);
      same.get(first)!.push(i);
    }
    const near = new Map([...same.keys()].map((i) => [i, new Set<number>()]));
    for (let t = 0; t < index.length; t += 3)
      for (let c = 0; c < 3; c++) {
        const a = of.get(index[t + c]),
          b = of.get(index[t + ((c + 1) % 3)]);
        if (a == null || b == null || a === b) continue;
        near.get(a)!.add(b);
        near.get(b)!.add(a);
      }
    // From the fingertips up, each finger is an island until its web.
    const reach = new V(0, -0.92, 0.39),
      far = new Map([...near.keys()].map((i) => [i, at(i).dot(reach)]));
    type Island = { tip: number; members: number[]; into?: Island };
    const islands = new Map<number, Island>(),
      fingers: { own: number[]; tip: number; web: number }[] = [],
      kept = new Set<Island>();
    const root = (i: number) => {
      let island = islands.get(i)!;
      while (island.into) island = island.into;
      return island;
    };
    const keep = (island: Island, web: number) => {
      if (kept.has(island) || far.get(island.tip)! - web < 0.019) return;
      kept.add(island);
      fingers.push({ own: [...island.members], tip: island.tip, web });
    };
    for (const i of [...near.keys()].sort(
      (a, b) => far.get(b)! - far.get(a)!,
    )) {
      const touching = new Set(
        [...near.get(i)!].filter((j) => islands.has(j)).map(root),
      );
      const [first, ...rest] = [...touching].sort(
        (a, b) => far.get(b.tip)! - far.get(a.tip)!,
      );
      if (!first) {
        islands.set(i, { tip: i, members: [i] });
        continue;
      }
      for (const island of rest) {
        const web = far.get(i)!;
        // A bump on a finger is not the end of it.
        if (far.get(island.tip)! - web >= 0.019) keep(first, web);
        keep(island, web);
        first.members.push(...island.members);
        island.into = first;
      }
      first.members.push(i);
      islands.set(i, first);
    }
    if (fingers.length !== 5)
      throw new Error(`crowd: found ${fingers.length} fingers on a hand`);
    const middle = (list: number[]) =>
      list
        .reduce((sum, i) => sum.add(at(i)), new V())
        .divideScalar(list.length);
    // The thumb ends first, and the others lie behind each other.
    fingers.sort((a, b) => far.get(a.tip)! - far.get(b.tip)!);
    const [thumb, ...others] = fingers;
    others.sort((a, b) => middle(b.own).z - middle(a.own).z);
    fingers.splice(0, 5, thumb, ...others);
    const lines = fingers.map(({ own, tip, web }) => {
      const base = middle(own.filter((i) => far.get(i)! < web + 0.012)),
        end = middle(own.filter((i) => far.get(i)! > far.get(tip)! - 0.01));
      return { base, end, along: end.clone().sub(base).normalize() };
    });
    const ahead = lines
      .slice(1)
      .reduce((sum, l) => sum.add(l.along), new V())
      .normalize();
    // Across the knuckles, away from the thumb.
    const across = lines[4].base
      .clone()
      .sub(lines[1].base)
      .projectOnPlane(ahead);
    const palm = across.normalize().clone().cross(ahead).normalize();
    if (palm.x * side > 0) palm.negate();
    const list = lines.map(({ end, along }, k): Finger => {
      // The web lies some way down the finger from the knuckle.
      const whole = LENGTHS[k] * (female ? 0.087 : 0.098),
        joint = (part: number) =>
          end.clone().addScaledVector(along, whole * (part - 1));
      return {
        at: k,
        joints: k
          ? [joint(0), joint(0.47), joint(0.74)]
          : [joint(0), joint(0.5), joint(0.5)],
        tip: end,
        along,
        hinge: along.clone().cross(palm).normalize(),
        spread: Math.asin(
          T.MathUtils.clamp(ahead.clone().cross(along).dot(palm), -1, 1),
        ),
        own: new Set(fingers[k].own),
      };
    });
    const hand: Hand = {
      side,
      fingers: list,
      palm,
      same,
      still: [],
      steps: new Map(),
    };
    // What stays put: the back of the hand and its heel, up to the cuff.
    const calm = [...same.keys()].filter(
      (i) =>
        rest[3 * i + 1] < cuff &&
        bent(hand, i, at(i), 1).distanceTo(at(i)) < 1e-5,
    );
    const c = middle(calm);
    const corners: [T.Vector3, number][] = [
      [ahead, 1],
      [ahead, -1],
      [across, 1],
      [across, -1],
    ];
    hand.still = corners.map(([axis, sign]) => {
      const out = (i: number) => sign * at(i).sub(c).dot(axis);
      return calm.sort((a, b) => out(b) - out(a)).slice(0, 14);
    });
    return hand;
  });
}

const turned = new T.Quaternion();
const spin = (p: T.Vector3, joint: T.Vector3, axis: T.Vector3, angle: number) =>
  p.sub(joint).applyQuaternion(turned.setFromAxisAngle(axis, angle)).add(joint);

/** Where a point of the open hand goes. */
function bent(hand: Hand, i: number, p: T.Vector3, grip: number) {
  const { fingers, palm } = hand,
    moved = new V(),
    sum = new V();
  let total = 0;
  const owner = fingers.find((f) => f.own.has(i));
  for (const f of fingers) {
    const from = p.clone().sub(f.joints[0]),
      s = from.dot(f.along),
      off = from.addScaledVector(f.along, -s).length(),
      whole = f.joints[0].distanceTo(f.tip);
    // Skin of the palm follows the fingers next to it.
    const pull = owner ? +(owner === f) : Math.exp(-((off / 0.011) ** 2));
    if (pull < 1e-4) continue;
    total += pull;
    const on = (k: number, soft: number) => {
      const x = f.joints[0].distanceTo(f.joints[k]);
      return smooth(s, x - soft, x + soft);
    };
    const [a, b, c] = BENDS[f.at],
      thumb = f.at === 0,
      tight = Math.min(1, grip);
    // The last joint first, so that each axis is still where it was.
    moved.copy(p);
    spin(moved, f.joints[2], f.hinge, c * grip * on(2, 0.07 * whole));
    spin(moved, f.joints[1], f.hinge, b * grip * on(1, 0.09 * whole));
    const root = on(0, thumb ? 0.017 : 0.012);
    spin(moved, f.joints[0], f.hinge, a * grip * root);
    const close = thumb ? Math.sign(f.spread) * -THUMB : -CLOSED * f.spread;
    spin(moved, f.joints[0], palm, close * tight * root);
    sum.addScaledVector(moved.sub(p), pull);
  }
  return sum.divideScalar(Math.max(1, total)).add(p);
}

/** How a pose carries the hand, from its corners. */
function frameOf(hand: Hand, p: Float32Array) {
  const [front, back, left, right] = hand.still.map((list) => {
    const c = new V(),
      v = new V();
    for (const i of list) c.add(v.fromArray(p, 3 * i));
    return c.divideScalar(list.length);
  });
  const y = front.sub(back).normalize(),
    x = left.sub(right).projectOnPlane(y).normalize();
  return new T.Matrix4().makeBasis(x, y, x.clone().cross(y));
}

/** By how much each place of an open hand moves; many poses share a grip. */
function stepsOf(hand: Hand, rest: Float32Array, grip: number) {
  const steps: { all: number[]; step: T.Vector3 }[] = [];
  for (const [first, all] of hand.same) {
    const p = new V().fromArray(rest, 3 * first),
      step = bent(hand, first, p, grip).sub(p);
    if (step.lengthSq() > 1e-12) steps.push({ all, step });
  }
  return steps;
}

/**
 * Bends the fingers of a pose, or straightens what this bent before.
 * @param rest the scan with open hands
 * @param grips of the right hand and the left; 1 hangs loosely
 */
export function bendHands(
  hands: Hand[],
  rest: Float32Array,
  p: Float32Array,
  grips: [right: number, left: number],
  back = false,
) {
  for (const [k, hand] of hands.entries()) {
    const grip = grips[k];
    if (!grip) continue;
    let steps = hand.steps.get(grip);
    if (!steps) hand.steps.set(grip, (steps = stepsOf(hand, rest, grip)));
    const turn = frameOf(hand, p).multiply(frameOf(hand, rest).transpose()),
      v = new V();
    for (const { all, step } of steps) {
      v.copy(step)
        .applyMatrix4(turn)
        .multiplyScalar(back ? -1 : 1);
      for (const i of all) {
        p[3 * i] += v.x;
        p[3 * i + 1] += v.y;
        p[3 * i + 2] += v.z;
      }
    }
  }
}

const openHands = new WeakMap<object, T.BufferAttribute>();
/** The standing scan with the open hands that every grip starts from. */
export const openRest = ({ attributes }: T.BufferGeometry) =>
  openHands.get(attributes.patternPoint) ??
  (attributes.patternPoint as T.BufferAttribute);

/** The standing scan with its hands as they are in a pose, or nearly. */
export const restFor = (frames: T.BufferGeometry[], pose: number) =>
  GRIPS[pose]
    ? (frames[0].attributes.position as T.BufferAttribute)
    : openRest(frames[0]);

/** Relaxes the hands in all the poses that hold nothing. */
export function relaxHands(
  poses: Float32Array[],
  index: ArrayLike<number>,
  zone: T.BufferAttribute,
  female: boolean,
) {
  const open = poses[0].slice(),
    hands = handsOf(open, index, zone, female);
  for (const [k, p] of poses.entries())
    if (GRIPS[k]) bendHands(hands, open, p, GRIPS[k]);
  const standing = new T.BufferAttribute(poses[0], 3);
  openHands.set(standing, new T.BufferAttribute(open, 3));
  /** For the run, which is made from a standing scan. */
  const running = open.slice();
  bendHands(hands, open, running, GRIPS[POSE.run]);
  return {
    standing,
    running: new T.BufferAttribute(running, 3),
    /** Straightens the fingers of a pose again, or bends only those of the left hand. */
    undo: (k: number, p: Float32Array) =>
      GRIPS[k] && bendHands(hands, open, p, GRIPS[k], true),
    left: (k: number, p: Float32Array) =>
      GRIPS[k] && bendHands(hands, open, p, [0, GRIPS[k][1]]),
  };
}
export type RelaxedHands = ReturnType<typeof relaxHands>;
