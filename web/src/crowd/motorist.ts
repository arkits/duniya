// The people at the controls in traffic, posed from the scan that rides the
// motorcycles. In anything with a cabin the trunk leans back into the seat, the
// hands close on a steering wheel and the feet go forward to the pedals. An
// auto's driver hunches under the hood with both hands on the bars.
//
// Cabins differ mostly in how far the wheel sits below the eyes, so there is
// a key for each end of that range and a third for the auto. Each comes again
// at full lock either way, with the hands carried round by what they hold.
// Everyone is drawn in one batch with a blend between the keys. takeSeat()
// gives the blend and the place of the scan in the vehicle.
//
// The motorcyclists have their own batch, with the bars straight ahead and at
// full lock: ridingFrames() and takeSaddle().
import * as T from "three";
import { sharedPanels } from "./detail.ts";
import { bakedJoints } from "./fall.ts";
import { POSE } from "./crowd-ai.ts";
import { segment } from "../physics/ragdoll.ts";
import { steeringWheel } from "../vehicles/cabin-layout.ts";
import { AUTO_BARS, BIKE_STEERING } from "../vehicles/vehicle-visuals.ts";
import type { Joints } from "../physics/ragdoll.ts";
import type { CrowdModel } from "../types/crowd.ts";
import type { CabinLayout } from "../vehicles/cabin-layout.ts";

const V = T.Vector3;
const ramp = T.MathUtils.smoothstep;
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Z = new V(0, 0, 1);
const LOCK = 0.55; // rad of front wheel at the outer keys, as in animateVehicle
const LOCKS = [0, LOCK, -LOCK] as const; // left is positive

/** How someone sits at the controls, metres from the point between the eyes. */
interface Posture {
  tall: number; // standing up
  lean: number; // rad, trunk, on top of the lean over a motorcycle's bars
  nod: number; // rad, head, likewise
  ankle: Vec3;
  /** Middle of what the hand on this side holds. */
  grip: (side: number) => T.Vector3;
  /** Direction along it, from the little finger to the thumb. */
  along: (side: number) => T.Vector3;
  turn: number; // share of the turn to line up with it made at the wrist
}

const RADIUS = 0.168,
  TILT = 0.45,
  HOLD = 0.3; // rad above the spokes, about ten to two
const REACH = 0.43; // m from the eyes ahead to the wheel
const DROPS = [0.17, 0.39] as const; // m from the eyes down to it
// Far less than the gearing of a real one, so that both hands stay on the rim.
// The wheels of the exterior models are fixed and don't give it away.
const TURN = 1.6;
const atWheel = (drop: number, steer = 0): Posture => ({
  tall: 1.72,
  lean: -0.36,
  nod: -0.2,
  ankle: [0.13, -0.73, 0.66],
  grip: (side) =>
    new V(side * Math.cos(HOLD), Math.sin(HOLD), 0)
      .multiplyScalar(RADIUS)
      .applyAxisAngle(Z, -steer * TURN) // seen from behind the wheel
      .applyAxisAngle(X, TILT)
      .add(new V(0, -drop, REACH)),
  along: (side) =>
    new V(-side * Math.sin(HOLD), Math.cos(HOLD), 0)
      .applyAxisAngle(Z, -steer * TURN)
      .applyAxisAngle(X, TILT),
  turn: 0.55, // any more bends the wrist double
});
// The bars are autoHandlebar() in vehicles/coachwork.ts and the eyes are in
// the auto's own space. The hood lining is at 1.668 m, the seat at 0.885 m.
const AUTO_EYES = [0, 1.5, -0.42] as const;
const AUTO_COLUMN = new V(0, 0, 0.72 + AUTO_EYES[2]);
const inAuto = (steer = 0): Posture => ({
  tall: 1.62,
  lean: 0.2,
  nod: -0.24,
  ankle: [0.19, -0.77, 0.2],
  grip: (side) =>
    new V(side * 0.285, 1.1705 - AUTO_EYES[1], 0.666 + AUTO_EYES[2])
      .sub(AUTO_COLUMN)
      .applyAxisAngle(Y, steer * AUTO_BARS)
      .add(AUTO_COLUMN),
  along: (side) =>
    new V(-side * 0.13, 0.009, 0.027)
      .normalize()
      .applyAxisAngle(Y, steer * AUTO_BARS),
  turn: 1,
});
// Between the eyes of the standing scan, as a share of its height.
const EYES = new V(0, 0.926, 0.06);
const GRASP = 0.029, // m from the middle of a grip to that of the fingers
  CLENCH = 2.7; // rad that the fingers go round it

/** Middle joint of a two-link limb reaching for `end`, bent toward `pole`. */
function bend(a: T.Vector3, l: number, r: number, end: T.Vector3, pole: Vec3) {
  const axis = end.clone().sub(a);
  const d = Math.min(axis.length(), l + r - 1e-3);
  axis.normalize();
  end.copy(a).addScaledVector(axis, d);
  const along = (l * l + d * d - r * r) / (2 * d);
  return new V(...pole)
    .projectOnPlane(axis)
    .setLength(Math.sqrt(Math.max(0, l * l - along * along)))
    .addScaledVector(axis, along)
    .add(a);
}

// How much of a vertex goes with the arm, by its place on the standing scan in
// shares of the height and how far it belongs to the lower body.
const armWeight = (h: number, x: number, lower: number) =>
  (1 - lower) * ramp(Math.abs(x), 0.082, 0.112) * (1 - ramp(h, 0.71, 0.81));

/**
 * The three keys, then the same at full lock to the left and to the right, in
 * scan units about the point between the eyes.
 */
export function drivingFrames(
  model: Pick<CrowdModel, "frames" | "height">,
): T.BufferGeometry[] {
  const { frames, height } = model;
  const standing = frames[0].attributes.position,
    { zone } = frames[0].attributes,
    ride = frames[POSE.ride].attributes.position;
  const rest = bakedJoints(model, POSE.ride);
  const p = new V(),
    q = new V(),
    r = new V(),
    v = new V();

  // The flat hands of the scan: where the fingers start, the way they point
  // and the line of the knuckles, which has to lie along the rim.
  const hands = [-1, 1].map((side) => {
    const middle = (low: number, high: number) => {
      const sum = new V();
      let n = 0;
      for (let i = 0; i < standing.count; i++) {
        const h = standing.getY(i) / height;
        if (standing.getX(i) * side < 0.1 * height || h < low || h > high)
          continue;
        sum.add(p.fromBufferAttribute(ride, i));
        n++;
      }
      return sum.divideScalar(n);
    };
    const knuckles = middle(0.472, 0.487);
    const fingers = middle(0.43, 0.45).sub(knuckles).normalize();
    const across = new V(0, 1, 0).projectOnPlane(fingers).normalize();
    return { knuckles, fingers, across };
  });

  const postures = LOCKS.flatMap((steer) => [
    ...DROPS.map((drop) => atWheel(drop, steer)),
    inAuto(steer),
  ]);
  return postures.map((posture) => {
    const { lean, nod } = posture,
      unit = height / posture.tall;
    // Lean back about the hips, then bring the head level on the neck.
    const trunk = new T.Matrix4().makeRotationX(lean);
    trunk.setPosition(
      rest.hips.clone().sub(p.copy(rest.hips).applyMatrix4(trunk)),
    );
    const neck = rest.neck.clone().applyMatrix4(trunk);
    const head = new T.Matrix4().makeRotationX(nod);
    head.setPosition(neck.clone().sub(p.copy(rest.neck).applyMatrix4(head)));
    // The head only tips with the spine on the bike, about the neck.
    const eyes = EYES.clone()
      .multiplyScalar(height)
      .sub(new V(0, 0.83 * height, 0))
      .applyAxisAngle(X, -nod)
      .add(rest.neck)
      .applyMatrix4(head);

    const points: Joints = { ...rest, neck };
    const limbs = [-1, 1].map((side) => {
      const s = side < 0 ? "R" : "L";
      const length = (a: string, b: string) =>
        rest[s + a].distanceTo(rest[s + b]);
      for (const joint of ["Shoulder", "Hip"])
        points[s + joint] = rest[s + joint].clone().applyMatrix4(trunk);
      const along = posture.along(side);
      const rim = posture.grip(side).multiplyScalar(unit).add(eyes);
      const wrist = rim.clone();
      const part = (a: string, b: string) =>
        segment({ rest, points }, s + a, s + b);
      const { knuckles, fingers, across } = hands[+(side > 0)];
      const hand = new T.Matrix4(),
        ahead = new V(),
        back = new V();
      // Where the fingers end up depends on the arm, so settle it.
      for (let i = 0; i < 8; i++) {
        points[s + "Wrist"] = wrist;
        points[s + "Elbow"] = bend(
          points[s + "Shoulder"],
          length("Shoulder", "Elbow"),
          length("Elbow", "Wrist"),
          wrist,
          [side * 0.5, -1, -0.25],
        );
        // Turn the hand at the wrist to lay the knuckles along the grip.
        const fore = part("Elbow", "Wrist");
        const turn = new T.Quaternion().slerp(
          new T.Quaternion().setFromUnitVectors(
            p.copy(across).transformDirection(fore),
            along,
          ),
          posture.turn,
        );
        hand
          .makeRotationFromQuaternion(turn)
          .setPosition(wrist.clone().sub(p.copy(wrist).applyQuaternion(turn)))
          .multiply(fore);
        ahead.copy(fingers).transformDirection(hand);
        back.crossVectors(ahead, along).multiplyScalar(-side).normalize();
        p.copy(knuckles).applyMatrix4(hand);
        wrist
          .add(rim)
          .addScaledVector(back, GRASP * unit)
          .sub(p);
      }
      // Bend what lies beyond the knuckles round the rim, but not the thumb.
      const clench = (v: T.Vector3) => {
        v.sub(rim);
        const a = v.dot(along),
          u = v.dot(ahead) / unit,
          w = v.dot(back) / unit;
        if (u > 0 && w > 0) {
          const angle = Math.min(u / GRASP, CLENCH) * ramp(w, 0, 0.014),
            over = u - angle * GRASP,
            c = Math.cos(angle),
            n = Math.sin(angle);
          v.copy(along)
            .multiplyScalar(a)
            .addScaledVector(back, (w * c - over * n) * unit)
            .addScaledVector(ahead, (w * n + over * c) * unit);
        }
        return v.add(rim);
      };
      const ankle = new V(side * posture.ankle[0], ...posture.ankle.slice(1))
        .multiplyScalar(unit)
        .add(eyes);
      points[s + "Ankle"] = ankle;
      points[s + "Knee"] = bend(
        points[s + "Hip"],
        length("Hip", "Knee"),
        length("Knee", "Ankle"),
        ankle,
        [side * 0.22, 1, 0],
      );
      return {
        arm: part("Shoulder", "Elbow"),
        fore: part("Elbow", "Wrist"),
        thigh: part("Hip", "Knee"),
        shin: part("Knee", "Ankle"),
        hand,
        clench,
      };
    });
    // The weights go by the standing scan, as in fall.ts.
    const out = new T.BufferAttribute(new Float32Array(3 * ride.count), 3);
    for (let i = 0; i < ride.count; i++) {
      p.fromBufferAttribute(ride, i);
      const h = standing.getY(i) / height,
        x = standing.getX(i) / height;
      const { arm, fore, thigh, shin, hand, clench } = limbs[+(x > 0)];
      q.copy(p).applyMatrix4(trunk);
      if (h > 0.8) q.lerp(r.copy(p).applyMatrix4(head), ramp(h, 0.81, 0.88));
      else {
        const lower = zone.getZ(i) + zone.getW(i);
        const upperLimb = armWeight(h, x, lower);
        const leg = lower * (1 - ramp(h, 0.47, 0.56));
        if (upperLimb > leg) {
          r.copy(p).applyMatrix4(fore);
          if (h < 0.54)
            r.lerp(
              clench(v.copy(p).applyMatrix4(hand)),
              1 - ramp(h, 0.5, 0.54),
            );
          r.lerp(p.applyMatrix4(arm), ramp(h, 0.6, 0.69));
          q.lerp(r, upperLimb);
        } else if (leg > 0) {
          r.copy(p).applyMatrix4(shin);
          r.lerp(p.applyMatrix4(thigh), ramp(h, 0.23, 0.34));
          q.lerp(r, leg);
        }
      }
      q.sub(eyes);
      out.setXYZ(i, q.x, q.y, q.z);
    }
    const frame = sharedPanels(frames[POSE.ride]);
    frame.morphAttributes = {};
    frame.setAttribute("position", out);
    frame.deleteAttribute("normal");
    return frame;
  });
}

// Where the scan sits on a motorcycle, and its size there.
const SADDLE = new V(0, 0.296, 0.114);
const AXLE = [0, 0.318, -0.68] as const; // front, in motorbike.py
const saddleScale = (height: number) => (0.985 * 1.859) / height;
/** The motorcyclist with the bars straight, at full left and full right lock. */
export function ridingFrames(
  model: Pick<CrowdModel, "frames" | "height">,
): T.BufferGeometry[] {
  const { frames, height } = model;
  const standing = frames[0].attributes.position,
    { zone } = frames[0].attributes,
    ride = frames[POSE.ride].attributes.position;
  const rest = bakedJoints(model, POSE.ride);
  const p = new V(),
    q = new V(),
    r = new V();
  // The fork turns about a raked line through the front axle.
  const axis = new V(...BIKE_STEERING).normalize();
  const axle = new V(...AXLE).sub(SADDLE);
  for (const v of [axis, axle]) v.applyAxisAngle(Y, Math.PI);
  axle.divideScalar(saddleScale(height));

  return LOCKS.map((steer) => {
    const frame = sharedPanels(frames[POSE.ride]);
    frame.morphAttributes = {};
    if (!steer) return frame;
    const turn = new T.Quaternion().setFromAxisAngle(axis, steer);
    const hand = new T.Matrix4()
      .makeRotationFromQuaternion(turn)
      .setPosition(axle.clone().sub(p.copy(axle).applyQuaternion(turn)));
    const points: Joints = { ...rest };
    const arms = ["R", "L"].map((s) => {
      const shoulder = rest[s + "Shoulder"],
        elbow = rest[s + "Elbow"],
        wrist = rest[s + "Wrist"];
      points[s + "Wrist"] = wrist.clone().applyMatrix4(hand);
      points[s + "Elbow"] = bend(
        shoulder,
        shoulder.distanceTo(elbow),
        elbow.distanceTo(wrist),
        points[s + "Wrist"],
        p.copy(shoulder).add(wrist).multiplyScalar(-0.5).add(elbow).toArray(),
      );
      const part = (a: string, b: string) =>
        segment({ rest, points }, s + a, s + b);
      return { arm: part("Shoulder", "Elbow"), fore: part("Elbow", "Wrist") };
    });
    const out = new T.BufferAttribute(new Float32Array(ride.array), 3);
    for (let i = 0; i < ride.count; i++) {
      const h = standing.getY(i) / height,
        x = standing.getX(i) / height;
      const weight = armWeight(h, x, zone.getZ(i) + zone.getW(i));
      if (!weight) continue;
      const { arm, fore } = arms[+(x > 0)];
      p.fromBufferAttribute(ride, i);
      r.copy(p).applyMatrix4(fore);
      r.lerp(q.copy(p).applyMatrix4(hand), 1 - ramp(h, 0.5, 0.54));
      r.lerp(q.copy(p).applyMatrix4(arm), ramp(h, 0.6, 0.69));
      p.lerp(r, weight);
      out.setXYZ(i, p.x, p.y, p.z);
    }
    frame.setAttribute("position", out);
    frame.deleteAttribute("normal");
    return frame;
  });
}

// Weights of the straight, left and right keys. A parabola through all three
// keeps the hands on the rim in between, where a straight blend would cut in.
function lockWeights(steer: number) {
  const s = T.MathUtils.clamp(steer / LOCK, -1, 1);
  return [1 - s * s, (s * s + s) / 2, (s * s - s) / 2];
}

/**
 * Puts the scan's place in the vehicle into `seat`, for a scan of this height,
 * and how far to blend from the first key to the others into `weights`.
 * `layout` is null in an auto, and `steer` is how far the front wheels are
 * turned to the left.
 */
export function takeSeat(
  layout: CabinLayout | null,
  height: number,
  seat: T.Matrix4,
  weights: number[],
  steer = 0,
) {
  // Scans face +z, vehicles -z.
  seat.makeRotationY(Math.PI);
  if (!layout) {
    blend(weights, [0, 0, 1], steer);
    seat
      .scale(size.setScalar(inAuto().tall / height))
      .setPosition(...AUTO_EYES);
    return;
  }
  const [x, y] = layout.eye;
  const { centre } = steeringWheel(layout);
  const low = T.MathUtils.clamp(
    (y - centre[1] - DROPS[0]) / (DROPS[1] - DROPS[0]),
    0,
    1,
  );
  blend(weights, [1 - low, low, 0], steer);
  // The seat slides to suit the wheel.
  seat
    .scale(size.setScalar(atWheel(0).tall / height))
    .setPosition(x, y, centre[2] + REACH);
}
const size = new V();
// The first key is the one the others are blended into, so it has no weight.
function blend(weights: number[], shares: number[], steer: number) {
  let i = -1;
  for (const lock of lockWeights(steer))
    for (const share of shares) {
      if (i >= 0) weights[i] = lock * share;
      i++;
    }
}

/** The same on a motorcycle. Returns the size of the scan there. */
export function takeSaddle(
  height: number,
  seat: T.Matrix4,
  weights: number[],
  steer = 0,
) {
  [, weights[0], weights[1]] = lockWeights(steer);
  const scale = saddleScale(height);
  seat.makeRotationY(Math.PI).scale(size.setScalar(scale)).setPosition(SADDLE);
  return scale;
}
