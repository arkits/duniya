// On-foot pose layer: jump physics, ground contact and stationary greeting
// layered on top of whatever the AnimationMixer produced this frame.
//
//   const jump = createJump(player.root);
//   // every on-foot frame, AFTER player.update(dt, ...) (i.e. after mixer.update):
//   jump.update(dt, groundY, player.sole, distanceMoved, groundAt);
//   // on Space (on foot only):
//   jump.request();
//   // when entering/leaving a vehicle or teleporting:
//   jump.reset();
//   // a parkour vault planned by vault.ts (on foot, instead of request()):
//   jump.vault(plan);   // then update() also owns root x/z until it lands

//
// update() owns root.position.y. Bone edits are written fresh every frame from
// the animated (or rest) pose, so nothing accumulates between frames.
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { contact } from "./vault.ts";
import type { Object3D, Skeleton, Group } from "three";
import type { VaultPlan } from "./vault.ts";

/** One side of the body. */
interface Limbs {
  thigh: Object3D;
  shin: Object3D;
  foot: Object3D;
  toe: Object3D;
  arm: Object3D;
  fore: Object3D;
  hand: Object3D;
  knuckle?: Object3D;
  clavicle?: Object3D;
  /** The ground under the boot, smoothed; null in the air. */
  support: number | null;
  slope: number;
}
type Terrain = (x: number, z: number, r?: number) => number;

export const GRAVITY = 24; // m/s²
export const JUMP_HEIGHT = 0.95; // metres at the apex
export const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
const BUFFER = 0.12; // a press this long before touchdown still jumps on landing
const COYOTE = 0.1; // walking off a kerb: still allowed to jump briefly
const STEP_DOWN = 0.06; // ground drops smaller than this are snapped, not fallen
const STAIR = 0.75; // and so is a drop this steep, so nobody hops down a stair
const LAND_TIME = 0.26; // length of the landing squash
const MAX_DT = 0.05;

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Pose parameters (radians, character space: +Z forward, +Y up, left = +X).
const KEYS = [
  "thigh",
  "trailThigh",
  "knee",
  "trailKnee",
  "split",
  "toes",
  "spine",
  "armUp",
  "armFwd",
  "elbow",
  "legs", // 0..1: how much the legs follow the jump pose instead of the clip
  "drop", // 0..1: whether to lower the body to keep bent legs on the ground
  // Vaults: the pelvis pitches and turns as both knees swing to one side,
  // the chest turns back to stay square to the line of travel.
  "hipPitch",
  "hipYaw",
  "chestYaw",
  "abduct",
  "roll", // body rolled about the line of travel, + raises the left side
];
const neutral = Object.fromEntries(KEYS.map((k) => [k, 0]));

// The lifted knee leads the jump. Keep the trailing boot behind the
// body through the apex, then reach down with both feet to receive weight.
function airPose(s: number) {
  const p = { ...neutral };
  const tuck = 1 - MathUtils.smoothstep(Math.abs(s), 0.06, 0.96);
  const reach = MathUtils.smoothstep(-s, 0.3, 1);
  p.legs = 1;
  p.split = 1 - reach;
  p.thigh = 0.34 + 0.77 * tuck - 0.15 * reach;
  p.knee = 0.46 + 0.99 * tuck - 0.11 * reach;
  p.trailThigh = -0.14 + 0.24 * tuck + 0.33 * reach;
  p.trailKnee = 0.47 + 0.79 * tuck - 0.12 * reach;
  p.toes = 0.22 * (1 - reach);
  p.spine = 0.1 + 0.07 * tuck;
  p.armUp = 0.32 + 0.14 * tuck + 0.1 * reach;
  p.armFwd = 0.08 + 0.22 * reach;
  p.elbow = 0.36 + 0.12 * tuck;
  return p;
}

function landPose(t: number, impact: number) {
  const recovery = 1 - MathUtils.smoothstep(t, 0.075, LAND_TIME);
  const k = MathUtils.smoothstep(t, 0, 0.075) * impact * recovery;
  const p = { ...neutral };
  p.legs = recovery;
  p.drop = 1;
  p.thigh = p.trailThigh = 0.18 * recovery + 0.56 * k;
  p.knee = p.trailKnee = 0.34 * recovery + 1.12 * k;
  p.spine = 0.08 * recovery + 0.25 * k;
  p.armUp = 0.3 * recovery;
  p.armFwd = 0.27 * recovery + 0.21 * k;
  p.elbow = 0.3 * recovery;
  return p;
}

// A speed vault, `a` seconds into the flight; side +1 swings the knees over
// on the character's left. The body rolls down towards the right hand, which
// plants on the top as the hips close on it, while both knees tuck up and
// over on the left; then the legs reach through and down for the landing
// and the arms lift for balance. jump.ts's IK places the hand and feet.
function vaultPose(
  a: number,
  flight: number,
  {
    touch,
    release,
    folded,
    unfold,
    plant,
  }: {
    touch: number;
    release: number;
    folded: number;
    unfold: number;
    plant: number;
  },
  side: number,
) {
  const p = { ...neutral };
  const gather = MathUtils.smoothstep(a, -0.05, folded);
  const out = MathUtils.smoothstep(a, unfold, flight * 0.95);
  const tuck = gather * (1 - out);
  const lean =
    MathUtils.smoothstep(a, 0, touch) *
    (1 - MathUtils.smoothstep(a, release, flight));
  const reach = MathUtils.smoothstep(a, release, flight);
  p.legs = 1;
  p.split = 0.35 * (1 - gather) + 0.12 * reach;
  p.thigh = 0.42 + 1.12 * tuck - 0.12 * reach;
  p.trailThigh = 0.3 + 1.22 * tuck + 0.08 * reach;
  p.knee = 0.6 + 1.42 * tuck - 0.2 * reach;
  p.trailKnee = 0.65 + 1.5 * tuck - 0.25 * reach;
  p.toes = 0.3 * tuck + 0.15;
  p.spine = 0.12 + 0.36 * lean;
  p.hipPitch = 0.34 * lean;
  p.hipYaw = side * 0.62 * tuck;
  p.chestYaw = -side * 0.5 * tuck;
  p.abduct = side * 0.22 * tuck;
  p.roll = side * 0.85 * Math.max(lean, 0.6 * tuck) * (0.3 + 0.7 * plant);
  // Arms swing forward to the plant, then lift for balance after the push.
  p.armUp = 0.28 + 0.34 * reach;
  p.armFwd = 0.3 * (1 - lean) + 0.55 * reach;
  p.elbow = 0.3 + 0.25 * reach;
  return p;
}

// Rest (bind) local quaternions, from the skeleton when the mesh is skinned so
// the result does not depend on whether the mixer has already run.
function restPose(bones: Object3D[], root: Group) {
  const rest: Map<Object3D, Quaternion> = new Map();
  for (const b of bones) rest.set(b, b.quaternion.clone());
  let skeleton: Skeleton | undefined;
  root.traverse((o) => {
    if (!skeleton && o.isSkinnedMesh && o.skeleton) skeleton = o.skeleton;
  });
  if (!skeleton) return rest;
  const world: Map<Object3D, Matrix4> = new Map();
  skeleton.bones.forEach((b, i) =>
    world.set(b, new Matrix4().copy(skeleton!.boneInverses[i]).invert()),
  );
  const pos = new Vector3(),
    scl = new Vector3();
  for (const b of bones) {
    const own = world.get(b),
      parent = world.get(b.parent!);
    if (!own || !parent) continue;
    const q = new Quaternion();
    new Matrix4().copy(parent).invert().multiply(own).decompose(pos, q, scl);
    rest.set(b, q);
  }
  return rest;
}

export function createJump(root: Group) {
  const find = (n: string) => root.getObjectByName(n);
  const hips = find("Hips");
  // The skinned body is the root child holding the skeleton; the contact
  // shadow is the flat mesh child that does not.
  const body = hips
    ? root.children.find((c) => c === hips || c.getObjectById(hips.id))
    : null;
  const shadow = root.children.find((c) => c !== body && c.isMesh) ?? null;
  const shadowBase = shadow
    ? { y: shadow.position.y, s: shadow.scale.clone() }
    : null;
  const bodyBaseY = body ? body.position.y : 0;

  const side = (s: string) =>
    ({
      thigh: find(s + "UpLeg"),
      shin: find(s + "Leg"),
      foot: find(s + "Foot"),
      toe: find(s + "ToeBase"),
      support: null,
      slope: 0,
      arm: find(s + "Arm"),
      fore: find(s + "ForeArm"),
      hand: find(s + "Hand"),
    }) as Limbs;
  const L = side("Left"),
    R = side("Right"),
    spine = find("Spine1") ?? find("Spine"),
    chest = find("Spine2") ?? spine,
    head = find("Head"),
    fingers = ["Index", "Middle", "Ring", "Pinky"].map((name) =>
      [1, 2, 3].map((joint) => find("RightHand" + name + joint)),
    );
  L.knuckle = find("LeftHandMiddle1");
  R.knuckle = find("RightHandMiddle1");
  L.clavicle = find("LeftShoulder");
  R.clavicle = find("RightShoulder");
  const legBones = [
    L.thigh,
    L.shin,
    L.foot,
    L.toe,
    R.thigh,
    R.shin,
    R.foot,
    R.toe,
  ].filter(Boolean);
  const bones = [
    ...legBones,
    hips,
    spine,
    chest,
    head,
    L.clavicle,
    R.clavicle,
    L.arm,
    L.fore,
    L.hand,
    R.arm,
    R.fore,
    R.hand,
    ...fingers.flat(),
  ].filter((b, i, list) => b && list.indexOf(b) === i) as Object3D[];
  const rest: Map<Object3D, Quaternion> = restPose(bones, root);
  const len = (b: Object3D | undefined, fallback: number) =>
    b?.position.length() || fallback;
  const thighLen = len(L.shin, 0.45),
    shinLen = len(L.foot, 0.44);

  // Anti-drift bookkeeping: `base` is the pose before our edit this frame,
  // `written` what we left on the bone. If the bone still holds `written` at
  // the next update nobody (the mixer) touched it, so we start from `base`.
  const base = new Map(bones.map((b) => [b, b.quaternion.clone()]));
  const written = new Map();

  let grounded = true,
    vy = 0,
    buffer = 0,
    coyote = 0,
    jumped = false,
    lead = L,
    waveTime = Infinity,
    waveRelease = 1,
    landT = Infinity,
    impact = 0,
    ground = root.position.y,
    pose = { ...neutral },
    vaultPlan: VaultPlan | null = null,
    vaultT = 0,
    vaultTimes: {
      plant: number;
      touch: number;
      release: number;
      folded: number;
      unfold: number;
    } | null = null,
    lastVault: VaultPlan | null = null;

  const _q = new Quaternion(),
    _r = new Quaternion(),
    _c = new Quaternion();
  // Quaternion of `bone.parent` relative to the body (character space).
  function parentInBody(bone: Object3D) {
    _c.identity();
    for (let o = bone.parent; o && o !== body && o !== root; o = o.parent)
      _c.premultiply(o.quaternion);
    return _c;
  }
  // Rotate a bone by `angle` around a character-space axis.
  function turn(bone: Object3D | undefined, axis: Vector3, angle: number) {
    if (!bone || !angle) return;
    const pc = parentInBody(bone);
    _r.setFromAxisAngle(axis, angle);
    _q.copy(pc).invert().multiply(_r).multiply(pc);
    bone.quaternion.premultiply(_q).normalize();
  }

  function capture() {
    for (const b of bones) {
      const w = written.get(b);
      if (w && b.quaternion.equals(w)) b.quaternion.copy(base.get(b)!);
      else base.get(b)!.copy(b.quaternion);
    }
  }
  function commit() {
    for (const b of bones) {
      const w = written.get(b);
      if (w) w.copy(b.quaternion);
      else written.set(b, b.quaternion.clone());
    }
  }

  function inBody(bone: Object3D) {
    const v = new Vector3();
    for (let b = bone; b && b !== body && b !== root; b = b.parent!)
      v.applyQuaternion(b.quaternion).add(b.position);
    return v;
  }

  // Swing in character space. The two rigs have different wrist and
  // finger bind axes, so use the actual child direction to aim each link.
  function aim(
    bone: Object3D,
    child: Object3D,
    direction: Vector3,
    weight: number,
  ) {
    if (!bone || !child) return;
    const from = inBody(child).sub(inBody(bone)).normalize();
    const delta = new Quaternion().setFromUnitVectors(
      from,
      direction.normalize(),
    );
    const parent = parentInBody(bone);
    _r.identity().slerp(delta, weight);
    bone.quaternion.premultiply(
      _q.copy(parent).invert().multiply(_r).multiply(parent),
    );
  }

  function wave(t: number) {
    const w =
      waveRelease *
      MathUtils.smoothstep(t, 0, 0.52) *
      (1 - MathUtils.smoothstep(t, 1.68, 2.29));
    const sweep =
      Math.sin((t - 0.57) * 10.6) * MathUtils.smoothstep(t, 0.42, 0.74);
    turn(spine, Y, 0.15 * w);
    turn(head, Y, -0.22 * w);
    turn(head, X, 0.12 * Math.sin(3.5 * t) * w);
    aim(R.arm, R.fore, new Vector3(-0.79, -0.3, 0.58), w);
    aim(R.fore, R.hand, new Vector3(0.04 + 0.23 * sweep, 1, 0.34), w * w);
    const axis = new Vector3(0.38 * sweep, 1, 0.07);
    aim(R.hand, fingers[1][0]!, axis, w * w);
    if (fingers[0][0] && fingers[3][0]) {
      const width = inBody(fingers[0][0])
        .sub(inBody(fingers[3][0]))
        .projectOnPlane(axis);
      const right = X.clone().projectOnPlane(axis);
      const angle = Math.atan2(
        width.clone().cross(right).dot(axis),
        width.dot(right),
      );
      turn(R.hand, axis, angle * w * w);
    }
    fingers.forEach(([a, b, c], i) => {
      const fan = axis.clone().addScaledVector(X, 0.13 - i * 0.12);
      aim(a!, b!, fan, w);
      aim(b!, c!, fan.addScaledVector(Z, 0.12), w);
    });
  }

  function applyPose(p: typeof neutral) {
    // Include the animated toe joints. Otherwise the run clip can still
    // curl one boot through the other while the knees are in a jump.
    for (const b of legBones) b.quaternion.slerp(rest.get(b)!, p.legs);
    for (const [s, dir] of [
      [L, 1],
      [R, -1],
    ] as const) {
      const front = s === lead;
      const thigh = front ? p.thigh : p.trailThigh;
      const knee = front ? p.knee : p.trailKnee;
      turn(s.thigh, Z, dir * 0.05 * p.legs + p.abduct);
      turn(s.thigh, X, -thigh);
      turn(s.shin, X, knee);
      const point = p.toes + (front ? 0 : 0.34 * p.split);
      turn(s.foot, X, thigh - knee + point);
    }
    turn(spine, X, p.spine);
    turn(head, X, -0.6 * p.spine);
    for (const [s, dir] of [
      [L, 1],
      [R, -1],
    ] as const) {
      const swing = s === lead ? -0.57 : 0.65;
      turn(s.arm, Z, dir * p.armUp);
      turn(s.arm, X, -p.armFwd - swing * p.split);
      turn(s.fore, X, -p.elbow - (s === lead ? -0.17 : 0.24) * p.split);
    }
    // Last, so the legs and spine above turn with the pelvis as one piece.
    turn(chest, Y, p.chestYaw);
    turn(hips, Y, p.hipYaw);
    turn(hips, X, p.hipPitch);
    turn(hips, Z, p.roll);
    if (body) {
      const a = (p.thigh + p.trailThigh) / 2,
        k = (p.knee + p.trailKnee) / 2;
      const drop =
        thighLen * (1 - Math.cos(a)) + shinLen * (1 - Math.cos(a - k));
      body.position.y = bodyBaseY - drop * p.drop * p.legs;
    }
  }

  // Sample each boot after applying the gait. Keep the support in world
  // metres so crossing a curb with the root doesn't move the planted foot.
  const heel = new Vector3(),
    toe = new Vector3(),
    along = new Vector3();
  function support(s: Limbs, terrain: Terrain, dt: number) {
    heel.setFromMatrixPosition(s.foot.matrixWorld);
    toe.setFromMatrixPosition(s.toe.matrixWorld);
    along.subVectors(toe, heel).setY(0).normalize();
    const probe = (v: Vector3, offset: number) => {
      const y = terrain(v.x + along.x * offset, v.z + along.z * offset, 0);
      return Math.abs(y - ground) <= 0.3 ? y : ground;
    };
    const a = probe(heel, -0.05),
      b = probe(toe, 0.06);
    const floor = Math.abs(a - b) > 0.05 ? Math.max(a, b) : (a + b) / 2;
    const rise = probe(toe, 0.21) - probe(heel, -0.19);
    const slope = Math.abs(rise) < 0.08 ? -Math.atan2(rise, 0.5) : 0;
    s.support = MathUtils.damp(s.support ?? floor, floor, 28, dt);
    s.slope = MathUtils.damp(s.slope, slope, 18, dt);
    return clamp(s.support - ground, -0.28, 0.28);
  }

  // Two-bone solve in character space. Preserve the stride's knee plane
  // and boot orientation, then tilt the ankle only on continuous slopes.
  function plant(s: Limbs, lift: number) {
    if (Math.abs(lift) < 0.001 && Math.abs(s.slope) < 0.001) return;
    const hip = inBody(s.thigh),
      knee = inBody(s.shin),
      ankle = inBody(s.foot);
    const upper = knee.distanceTo(hip),
      lower = ankle.distanceTo(knee);
    const foot = parentInBody(s.foot).clone().multiply(s.foot.quaternion);
    const axis = ankle.clone().sub(hip).normalize();
    const pole = knee.sub(hip).projectOnPlane(axis);
    if (pole.lengthSq() < 0.0001 || pole.z < 0) pole.copy(Z);
    axis.subVectors(ankle, hip).y += lift;
    const d = clamp(
      axis.length(),
      Math.abs(upper - lower) + 0.0001,
      upper + lower - 0.0001,
    );
    axis.normalize();
    pole.projectOnPlane(axis).normalize();
    const run = (d * d + upper * upper - lower * lower) / (2 * d);
    const bend = Math.sqrt(Math.max(0, upper * upper - run * run));
    const target = axis.clone().multiplyScalar(run).addScaledVector(pole, bend);
    const shin = axis.multiplyScalar(d).sub(target);
    aim(s.thigh, s.shin, target, 1);
    aim(s.shin, s.foot, shin, 1);
    s.foot.quaternion.copy(parentInBody(s.foot)).invert().multiply(foot);
    turn(s.foot, X, s.slope * (1 - MathUtils.smoothstep(ankle.y, 0.1, 0.2)));
  }

  // Two-bone solve of a -> b -> c to a character-space target, bending
  // towards `pole`. Keeps c's own orientation in character space.
  function reach2(
    a: Object3D,
    b: Object3D,
    c: Object3D,
    target: Vector3,
    pole: Vector3,
    w: number,
  ) {
    const keep = parentInBody(c).clone().multiply(c.quaternion);
    const root0 = inBody(a),
      mid = inBody(b),
      end = inBody(c);
    const upper = mid.distanceTo(root0),
      lower = end.distanceTo(mid);
    const axis = target.clone().sub(root0);
    const d = clamp(
      axis.length(),
      Math.abs(upper - lower) + 0.001,
      upper + lower - 0.001,
    );
    axis.normalize();
    const bendTo = pole.clone().projectOnPlane(axis).normalize();
    const run = (d * d + upper * upper - lower * lower) / (2 * d);
    const bend = Math.sqrt(Math.max(0, upper * upper - run * run));
    aim(
      a,
      b,
      axis.clone().multiplyScalar(run).addScaledVector(bendTo, bend),
      w,
    );
    aim(b, c, target.clone().sub(inBody(b)), w);
    _q.copy(parentInBody(c)).invert().multiply(keep);
    c.quaternion.slerp(_q, w);
  }
  // A hand planted on a wall top: elbows out and back, palm flat with the
  // fingers along the run.
  const _t = new Vector3(),
    _p = new Vector3();
  function reachArm(s: Limbs, world: Vector3, w: number, out: number) {
    if (!body || !s.arm || !s.fore || !s.hand || w < 0.001) return;
    // Drop the shoulder towards the plant: the arm alone is too short.
    turn(s.clavicle, Z, -out * 0.3 * w);
    turn(s.clavicle, X, -0.12 * w);
    const target = body.worldToLocal(_t.copy(world));
    reach2(s.arm, s.fore, s.hand, target, new Vector3(out * 0.8, 0.1, -1), w);
    if (s.knuckle) aim(s.hand, s.knuckle, new Vector3(out * 0.3, -0.35, 1), w);
  }
  // A foot tucked to the side of the hips and above `floor` (world y).
  const _h = new Vector3();
  function tuckLeg(
    s: Limbs,
    w: number,
    side: number,
    lead: boolean,
    floor: number,
  ) {
    if (!body || !s.thigh || !s.shin || !s.foot || w < 0.001) return;
    const hip = inBody(s.thigh);
    hips!.getWorldPosition(_h);
    const hipLocal = body.worldToLocal(_h.clone());
    // Character space: +X left, +Z forward. Feet swing out to `side`.
    const target = new Vector3(
      hip.x * 0.4 + side * (lead ? 0.3 : 0.2),
      0,
      hip.z + (lead ? 0.16 : -0.02),
    );
    // The ankle sits ~0.1 m above the sole and the toes hang below it.
    _t.set(0, floor + (lead ? 0.22 : 0.19), 0);
    const floorLocal = body.worldToLocal(_t.add(_h.setY(0))).y;
    target.y = Math.max(hipLocal.y - (lead ? 0.36 : 0.42), floorLocal);
    reach2(
      s.thigh,
      s.shin,
      s.foot,
      target,
      new Vector3(side * 0.5, 0.25, 1),
      w,
    );
  }

  function placeShadow() {
    if (!shadow) return;
    const h = Math.max(0, root.position.y - ground);
    const sy = root.scale.y || 1;
    shadow.position.y = shadowBase!.y - h / sy;
    const shrink = 1 / (1 + 0.55 * h);
    shadow.scale.set(
      shadowBase!.s.x * shrink,
      shadowBase!.s.y * shrink,
      shadowBase!.s.z,
    );
  }

  return {
    wave() {
      if (grounded && waveTime >= 2.29 && landT >= LAND_TIME) {
        waveTime = 0;
        waveRelease = 1;
      }
    },
    request() {
      buffer = BUFFER;
    },
    vault(plan: VaultPlan) {
      vaultPlan = lastVault = plan;
      vaultT = 0;
      vaultTimes = { ...contact(plan), plant: plan.plant ?? 1 };
      buffer = coyote = 0;
      jumped = false;
      waveTime = Infinity;
      // The knees swing towards the side of whichever leg is leading.
      lead =
        L.shin && R.shin && inBody(R.shin).z > inBody(L.shin).z + 0.03 ? R : L;
    },
    /** Knocked off a vault: from here the body just falls. */
    cancel() {
      vaultPlan = null;
    },
    get vaulting() {
      return !!vaultPlan;
    },
    /** The plan of the vault in progress, or the last one once it lands. */
    get lastVault() {
      return lastVault;
    },
    get airborne() {
      return !grounded;
    },
    get velocity() {
      return vy;
    },
    reset() {
      for (const b of bones) {
        const w = written.get(b);
        if (w && b.quaternion.equals(w)) b.quaternion.copy(base.get(b)!);
      }
      written.clear();
      L.support = R.support = null;
      L.slope = R.slope = 0;
      vaultPlan = null;
      grounded = true;
      vy = buffer = coyote = 0;
      jumped = false;
      waveTime = landT = Infinity;
      pose = { ...neutral };
      if (body) body.position.y = bodyBaseY;
      ground = root.position.y;
      placeShadow();
    },
    update(
      dt: number,
      groundY = 0,
      sole?: (() => number) | null,
      distance = 0,
      terrain?: Terrain | null,
    ) {
      dt = Number.isFinite(dt) ? clamp(dt, 0, MAX_DT) : 0;
      if (!Number.isFinite(groundY)) groundY = ground;
      ground = groundY;
      capture();
      const pos = root.position;
      buffer = Math.max(0, buffer - dt);

      let vaultTarget = null;
      if (vaultPlan) {
        vaultT += dt;
        const v = vaultPlan.at(vaultT);
        pos.x = v.x;
        pos.z = v.z;
        // Square up to the line of travel during the run-up.
        const face = Math.atan2(vaultPlan.dx, vaultPlan.dz),
          turnBy = Math.atan2(
            Math.sin(face - root.rotation.y),
            Math.cos(face - root.rotation.y),
          );
        root.rotation.y += turnBy * (1 - Math.exp(-14 * dt));
        if (v.phase === "run") {
          pos.y = groundY;
          grounded = true;
          // Gather for the take-off over the last few strides.
          const k = MathUtils.smoothstep(
            vaultT,
            vaultPlan.tTake - 0.16,
            vaultPlan.tTake,
          );
          vaultTarget = {
            ...neutral,
            legs: 0.35 * k,
            thigh: 0.25 * k,
            trailThigh: 0.1 * k,
            knee: 0.55 * k,
            trailKnee: 0.45 * k,
            spine: 0.18 * k,
            drop: 1,
            armFwd: 0.3 * k,
          };
        } else if (v.phase === "air") {
          pos.y = v.y;
          grounded = false;
          vy = v.vy;
          vaultTarget = vaultPose(
            v.air,
            vaultPlan.flight,
            vaultTimes!,
            lead === L ? 1 : -1,
          );
        } else {
          // Touchdown: hand over to the landing squash and the run.
          pos.y = vaultPlan.yl;
          const landing = vaultPlan.vy - vaultPlan.g * vaultPlan.flight;
          impact = clamp(-landing / JUMP_SPEED, 0.3, 0.95);
          vaultPlan = null;
          grounded = true;
          vy = 0;
          landT = 0;
        }
      }

      if (vaultTarget) {
        // Skip the kerb and jump logic: the plan owns the body.
      } else if (grounded) {
        if (pos.y - groundY > STEP_DOWN + STAIR * distance) {
          // Stepped off a kerb: fall without a jump.
          grounded = false;
          vy = 0;
          coyote = COYOTE;
          jumped = false;
        } else pos.y = groundY;
      }
      const canJump = !vaultTarget && (grounded || (!jumped && coyote > 0));
      if (buffer > 0 && canJump) {
        grounded = false;
        jumped = true;
        lead =
          L.shin && R.shin && inBody(R.shin).z > inBody(L.shin).z + 0.03
            ? R
            : L;
        vy = JUMP_SPEED;
        buffer = coyote = 0;
        landT = Infinity;
      }
      if (!grounded && !vaultTarget) {
        coyote = Math.max(0, coyote - dt);
        pos.y += vy * dt - 0.5 * GRAVITY * dt * dt;
        vy -= GRAVITY * dt;
        if (pos.y <= groundY && vy <= 0) {
          pos.y = groundY;
          impact = clamp(-vy / JUMP_SPEED, 0.3, 1.1);
          grounded = true;
          jumped = false;
          vy = 0;
          landT = 0;
          // A buffered press fires on the next frame from solid ground.
        }
      } else landT += dt;

      // Target pose, eased so phase changes never pop.
      let target = neutral;
      if (vaultTarget) target = vaultTarget;
      else if (jumped) target = airPose(clamp(vy / JUMP_SPEED, -1.2, 1));
      else if (grounded && landT < LAND_TIME) target = landPose(landT, impact);
      const ease =
        1 -
        Math.exp(-(vaultTarget ? 30 : grounded ? 40 : vy < 0 ? 38 : 25) * dt);
      for (const k of KEYS) pose[k] = lerp(pose[k], target[k], ease);
      if (pose.legs < 1e-4 && grounded && landT >= LAND_TIME)
        Object.assign(pose, neutral);

      applyPose(pose);
      if (vaultPlan && vaultTarget && !grounded) {
        const a = vaultT - vaultPlan.tTake,
          { touch, release } = vaultTimes!;
        root.updateMatrixWorld(true);
        // Feet: tucked to the side and held above the top while the body
        // passes over it.
        const { folded, unfold } = vaultTimes!;
        const fold =
          MathUtils.smoothstep(a, -0.05, folded) *
          (1 - MathUtils.smoothstep(a, unfold, vaultPlan.flight * 0.95));
        const side = lead === L ? 1 : -1;
        tuckLeg(lead, fold, side, true, vaultPlan.top);
        tuckLeg(lead === L ? R : L, fold, side, false, vaultPlan.top);
        // The hand on the low side reaches for the top, stays planted while
        // the body passes over it, then pushes off.
        const w =
          vaultTimes!.plant *
          MathUtils.smoothstep(a, touch - 0.14, touch) *
          (1 - MathUtils.smoothstep(a, release, release + 0.1));
        const h = vaultPlan.hands.find((h) => h.s === -side)!;
        // Under the dropped shoulder: a little wider than the line.
        _p.set(
          h.x + vaultPlan.dz * h.s * 0.1,
          h.y + 0.035,
          h.z - vaultPlan.dx * h.s * 0.1,
        );
        root.updateMatrixWorld(true);
        reachArm(side > 0 ? R : L, _p, w, -side);
      }
      if (waveTime < 2.29) {
        waveTime += dt;
        if (waveRelease < 1 || !grounded || distance > 0.0001)
          waveRelease = Math.max(0, waveRelease - dt * 7);
        if (waveRelease > 0) wave(waveTime);
        else waveTime = Infinity;
      }
      // Use the final skinned boot, including hip motion and knee bends.
      // Only adjust the visual body. The next physics frame always starts
      // at the true floor height, never at the previous pose's correction.
      if (body && grounded && sole) {
        const pullDown = landT < LAND_TIME && distance < dt * 2 ? 0.08 : 0;
        body.position.y -= clamp(sole(), -0.16, pullDown);
        if (terrain && legBones.length === 8) {
          const left = support(L, terrain, dt),
            right = support(R, terrain, dt);
          const pelvis = clamp(Math.min(left, right), -0.22, 0.14);
          body.position.y += pelvis;
          plant(L, clamp(left - pelvis, -0.04, 0.27));
          plant(R, clamp(right - pelvis, -0.04, 0.27));
        }
      } else {
        L.support = R.support = null;
        L.slope = R.slope = 0;
      }
      commit();
      placeShadow();
    },
  };
}
