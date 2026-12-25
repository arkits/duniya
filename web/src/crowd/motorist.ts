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
// Those on two wheels have their own batch, with a key for each kind of machine
// (MOUNTS) with the bars straight ahead and at full lock: ridingFrames() and
// takeSaddle().
import * as T from "three";
import { sharedPanels } from "./detail.ts";
import { bakedJoints } from "./fall.ts";
import { POSE } from "./crowd-ai.ts";
import { openRest } from "./hands.ts";
import { segment } from "../physics/ragdoll.ts";
import { steeringWheel } from "../vehicles/cabin-layout.ts";
import { AUTO_BARS, BIKE_STEERING } from "../vehicles/vehicle-visuals.ts";
import type { Joints } from "../physics/ragdoll.ts";
import type { CrowdModel } from "../types/crowd.ts";
import type { CabinLayout } from "../vehicles/cabin-layout.ts";
import type { VehicleData } from "../types/vehicles.ts";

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
// shares of the height and how far it belongs to the lower body. The sleeve
// hangs against the side there, so below the armpit it goes by how far the
// riding pose brings the vertex forward, where the arm leads the trunk.
function armWeight(h: number, x: number, lower: number, forward: number) {
  const led = 0.04 + 0.19 * (0.74 - h);
  const sleeve =
    ramp(Math.abs(x), 0.072, 0.084) * ramp(forward, led - 0.008, led + 0.008);
  const shoulder = ramp(Math.abs(x), 0.082, 0.112);
  return (
    (1 - lower) *
    T.MathUtils.lerp(sleeve, shoulder, ramp(h, 0.72, 0.77)) *
    (1 - ramp(h, 0.71, 0.81))
  );
}

/** What a hand is closed on, in scan units. */
interface Hold {
  grip: T.Vector3; // the middle of it
  along: T.Vector3; // its direction, from the little finger to the thumb
  turn: number; // share of the turn to line up with it made at the wrist
  lift?: number; // rad the wrist bends back
}

// The flat hands of the riding scan: where the fingers start, the way they
// point and the line of the knuckles, which has to lie along the grip.
function flatHands({ frames, height }: Pick<CrowdModel, "frames" | "height">) {
  const standing = openRest(frames[0]),
    ride = frames[POSE.ride].attributes.position;
  const p = new V();
  return [-1, 1].map((side) => {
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
}

/**
 * Reaches from the shoulder in `points` and closes the hand on a grip. Returns
 * a function that moves a vertex of that arm, given how high it is on the
 * standing scan. `unit` is a metre in scan units; the elbow goes toward `pole`.
 */
function takeHold(
  { rest, points }: { rest: Joints; points: Joints },
  side: number,
  { knuckles, fingers, across }: ReturnType<typeof flatHands>[number],
  { grip, along, turn, lift = 0 }: Hold,
  unit: number,
  pole: Vec3,
) {
  const s = side < 0 ? "R" : "L";
  const length = (a: string, b: string) => rest[s + a].distanceTo(rest[s + b]);
  const part = (a: string, b: string) =>
    segment({ rest, points }, s + a, s + b);
  const p = new V(),
    v = new V();
  const wrist = grip.clone(),
    hand = new T.Matrix4(),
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
      pole,
    );
    // Turn the hand at the wrist to lay the knuckles along the grip.
    const fore = part("Elbow", "Wrist");
    const twist = new T.Quaternion().slerp(
      new T.Quaternion().setFromUnitVectors(
        p.copy(across).transformDirection(fore),
        along,
      ),
      turn,
    );
    twist.premultiply(new T.Quaternion().setFromAxisAngle(along, side * lift));
    hand
      .makeRotationFromQuaternion(twist)
      .setPosition(wrist.clone().sub(p.copy(wrist).applyQuaternion(twist)))
      .multiply(fore);
    ahead.copy(fingers).transformDirection(hand);
    back.crossVectors(ahead, along).multiplyScalar(-side).normalize();
    p.copy(knuckles).applyMatrix4(hand);
    wrist
      .add(grip)
      .addScaledVector(back, GRASP * unit)
      .sub(p);
  }
  // Bend what lies beyond the knuckles round the grip, but not the thumb.
  const clench = (v: T.Vector3) => {
    v.sub(grip);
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
    return v.add(grip);
  };
  const arm = part("Shoulder", "Elbow"),
    fore = part("Elbow", "Wrist");
  return (out: T.Vector3, h: number) => {
    p.copy(out);
    out.applyMatrix4(fore);
    if (h < 0.54)
      out.lerp(clench(v.copy(p).applyMatrix4(hand)), 1 - ramp(h, 0.5, 0.54));
    return out.lerp(p.applyMatrix4(arm), ramp(h, 0.6, 0.69));
  };
}

/**
 * The three keys, then the same at full lock to the left and to the right, in
 * scan units about the point between the eyes.
 */
export function drivingFrames(
  model: Pick<CrowdModel, "frames" | "height">,
): T.BufferGeometry[] {
  const { frames, height } = model;
  const standing = openRest(frames[0]),
    { zone } = frames[0].attributes,
    ride = frames[POSE.ride].attributes.position;
  const rest = bakedJoints(model, POSE.ride);
  const p = new V(),
    q = new V(),
    r = new V();

  const hands = flatHands(model);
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
      const hold = takeHold(
        { rest, points },
        side,
        hands[+(side > 0)],
        {
          grip: posture.grip(side).multiplyScalar(unit).add(eyes),
          along: posture.along(side),
          turn: posture.turn,
        },
        unit,
        [side * 0.5, -1, -0.25],
      );
      const part = (a: string, b: string) =>
        segment({ rest, points }, s + a, s + b);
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
        hold,
        thigh: part("Hip", "Knee"),
        shin: part("Knee", "Ankle"),
      };
    });
    // The weights go by the standing scan, as in fall.ts.
    const out = new T.BufferAttribute(new Float32Array(3 * ride.count), 3);
    for (let i = 0; i < ride.count; i++) {
      p.fromBufferAttribute(ride, i);
      const h = standing.getY(i) / height,
        x = standing.getX(i) / height,
        forward = (ride.getZ(i) - standing.getZ(i)) / height;
      const { hold, thigh, shin } = limbs[+(x > 0)];
      q.copy(p).applyMatrix4(trunk);
      if (h > 0.8) q.lerp(r.copy(p).applyMatrix4(head), ramp(h, 0.81, 0.88));
      else {
        const lower = zone.getZ(i) + zone.getW(i);
        const upperLimb = armWeight(h, x, lower, forward);
        const leg = lower * (1 - ramp(h, 0.47, 0.56));
        if (upperLimb > leg) {
          hold(r.copy(p), h);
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

type At = readonly [number, number, number];
/** How someone sits on a kind of two-wheeler, in the vehicle's space. */
interface Mount {
  saddle: At; // where the scan goes
  /** Ends of the left grip, inner first. */
  grip: readonly [At, At];
  axle: At; // the front one
  axis: At; // that the fork turns about, through the axle
  back: number; // rad that they sit further back than over a motorcycle's bars
  /** Right ankle, if not on the pegs of a motorcycle, as the scan is baked. */
  ankle?: At;
}
const MOUNTS: Mount[] = [
  // motorbike.py, and the Bullet of scripts/fleet/bullet.mjs.
  {
    saddle: [0, 0.296, 0.114],
    grip: [
      [-0.24, 1.048, -0.372],
      [-0.363, 1.048, -0.35],
    ],
    axle: [0, 0.318, -0.68],
    axis: BIKE_STEERING,
    back: 0,
  },
  // world/scooter.ts: upright, with the feet together on the floorboard.
  {
    saddle: [0, 0.296, 0.103],
    grip: [
      [-0.232, 0.973, -0.316],
      [-0.353, 0.972, -0.283],
    ],
    axle: [0, 0.222, -0.58],
    axis: [0, 0.755, 0.203],
    back: 0.135,
    ankle: [0.126, 0.337, -0.036],
  },
  // scripts/fleet/cruiser.mjs: low, with the feet out on forward pegs.
  {
    saddle: [0, 0.242, 0.168],
    grip: [
      [-0.261, 1.073, -0.208],
      [-0.391, 1.049, -0.175],
    ],
    axle: [0, 0.297, -0.745],
    axis: [0, 1, 0.625],
    back: 0.235,
    ankle: [0.218, 0.361, -0.233],
  },
];
/** The mount of a two-wheeler, as an index into MOUNTS. */
export const mountOf = (u: VehicleData) =>
  u.scooter ? 1 : u.riderPose === "cruiser" ? 2 : 0;
const saddleScale = (height: number) => (0.985 * 1.859) / height;
/** Turns the trunk of the riding scan back about the hips. */
function sitBack(rest: Joints, back: number) {
  const trunk = new T.Matrix4().makeRotationX(-back);
  return trunk.setPosition(
    rest.hips.clone().sub(rest.hips.clone().applyMatrix4(trunk)),
  );
}
/** How far that takes the head on each mount, in scan units. */
export const headShifts = (rest: Joints) =>
  MOUNTS.map(({ back }) =>
    rest.neck.clone().applyMatrix4(sitBack(rest, back)).sub(rest.neck),
  );
// To reach the far grip the shoulders turn by as much as the bars, and the one
// on that side comes forward.
const SWIVEL = 1,
  STRETCH = 0.05; // m
/** For each mount, with the bars straight, at full left and full right lock. */
export function ridingFrames(
  model: Pick<CrowdModel, "frames" | "height">,
): T.BufferGeometry[] {
  const { frames, height } = model;
  const standing = openRest(frames[0]),
    { zone } = frames[0].attributes,
    ride = frames[POSE.ride].attributes.position;
  const rest = bakedJoints(model, POSE.ride);
  const hands = flatHands(model);
  const p = new V(),
    q = new V(),
    r = new V();
  const unit = 1 / saddleScale(height);
  return MOUNTS.flatMap((mount) => LOCKS.map((steer) => mounted(mount, steer)));

  function mounted(mount: Mount, steer: number) {
    const onScan = (at: At) =>
      new V(...at)
        .sub(new V(...mount.saddle))
        .applyAxisAngle(Y, Math.PI)
        .multiplyScalar(unit);
    // The fork turns about a raked line through the front axle.
    const axis = new V(...mount.axis).normalize().applyAxisAngle(Y, Math.PI);
    const axle = onScan(mount.axle);
    const [inner, outer] = mount.grip.map(onScan);
    const trunk = sitBack(rest, mount.back);
    const neck = rest.neck.clone().applyMatrix4(trunk);
    const spine = neck.clone().sub(rest.hips).normalize();
    // The head stays level, wherever the neck takes it.
    const nod = neck.clone().sub(rest.neck);
    // The trunk turns into the corner from the waist up, and the head, which
    // wears a helmet of its own, stays where it is.
    const swivel = (v: T.Vector3, h: number) =>
      v
        .sub(rest.hips)
        .applyAxisAngle(
          spine,
          SWIVEL * steer * ramp(h, 0.54, 0.76) * (1 - ramp(h, 0.81, 0.87)),
        )
        .add(rest.hips);
    const points: Joints = { ...rest, neck };
    for (const joint of ["LShoulder", "RShoulder"])
      points[joint] = swivel(rest[joint].clone().applyMatrix4(trunk), 0.79);
    const legs = mount.ankle && [-1, 1].map((side) => leg(side, mount.ankle!));
    function leg(side: number, ankle: At) {
      const s = side < 0 ? "R" : "L";
      const length = (a: string, b: string) =>
        rest[s + a].distanceTo(rest[s + b]);
      // The scan faces +z, so its left is the machine's left, -x.
      const end = onScan([-side * ankle[0], ankle[1], ankle[2]]);
      points[s + "Ankle"] = end;
      points[s + "Knee"] = bend(
        rest[s + "Hip"],
        length("Hip", "Knee"),
        length("Knee", "Ankle"),
        end,
        [side * 0.235, 0.4, 1],
      );
      return {
        thigh: segment({ rest, points }, s + "Hip", s + "Knee"),
        shin: segment({ rest, points }, s + "Knee", s + "Ankle"),
      };
    }
    const arms = [-1, 1].map((side) => {
      const [a, b] = [inner, outer].map((end) =>
        end
          .clone()
          .setX(side * end.x)
          .sub(axle)
          .applyAxisAngle(axis, steer)
          .add(axle),
      );
      const s = side < 0 ? "R" : "L";
      const grip = a.clone().lerp(b, 0.22);
      const shoulder = points[s + "Shoulder"];
      const far = Math.max(0, (-side * steer) / LOCK);
      shoulder.addScaledVector(
        grip.clone().sub(shoulder).normalize(),
        far * STRETCH * unit,
      );
      // The elbows stay out to the side they are baked on.
      const pole = rest[s + "Shoulder"]
        .clone()
        .add(rest[s + "Wrist"])
        .multiplyScalar(-0.5)
        .add(rest[s + "Elbow"]);
      return takeHold(
        { rest, points },
        side,
        hands[+(side > 0)],
        {
          grip,
          along: a.clone().sub(b).normalize(),
          turn: 1,
          lift: 0.6 - 0.5 * far, // a straight arm, a straight wrist
        },
        unit,
        pole.toArray(),
      );
    });
    const out = new T.BufferAttribute(new Float32Array(ride.array), 3);
    for (let i = 0; i < ride.count; i++) {
      const h = standing.getY(i) / height,
        x = standing.getX(i) / height,
        forward = (ride.getZ(i) - standing.getZ(i)) / height;
      const lower = zone.getZ(i) + zone.getW(i);
      p.fromBufferAttribute(ride, i);
      const arm = arms[+(x > 0)](r.copy(p), h);
      const reach = armWeight(h, x, lower, forward),
        thigh = lower * (1 - ramp(h, 0.47, 0.56));
      if (legs && thigh > reach) {
        const { thigh: over, shin } = legs[+(x > 0)];
        const foot = q.copy(p).applyMatrix4(shin);
        foot.lerp(r.copy(p).applyMatrix4(over), ramp(h, 0.23, 0.34));
        p.applyMatrix4(trunk).lerp(foot, thigh);
      } else {
        const level = ramp(h, 0.81, 0.88) * (1 - lower);
        q.copy(p).add(nod);
        p.applyMatrix4(trunk).lerp(q, level);
        swivel(p, h * (1 - lower)).lerp(arm, reach);
      }
      out.setXYZ(i, p.x, p.y, p.z);
    }
    const frame = sharedPanels(frames[POSE.ride]);
    frame.morphAttributes = {};
    frame.setAttribute("position", out);
    frame.deleteAttribute("normal");
    return frame;
  }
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

/** The same on two wheels. Returns the size of the scan there. */
export function takeSaddle(
  mount: number,
  height: number,
  seat: T.Matrix4,
  weights: number[],
  steer = 0,
) {
  const locks = lockWeights(steer);
  for (let i = 1; i < 3 * MOUNTS.length; i++)
    weights[i - 1] = Math.floor(i / 3) === mount ? locks[i % 3] : 0;
  const scale = saddleScale(height);
  seat
    .makeRotationY(Math.PI)
    .scale(size.setScalar(scale))
    .setPosition(...MOUNTS[mount].saddle);
  return scale;
}
