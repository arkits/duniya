// Player jump: vertical physics, ground following and a procedural jump pose
// layered on top of whatever the AnimationMixer produced this frame.
//
//   const jump = createJump(player.root);
//   // every on-foot frame, AFTER player.update(dt, ...) (i.e. after mixer.update):
//   jump.update(dt, groundY);
//   // on Space (on foot only):
//   jump.request();
//   // when entering/leaving a vehicle or teleporting:
//   jump.reset();
//
// update() owns root.position.y. Bone edits are written fresh every frame from
// the animated (or rest) pose, so nothing accumulates between frames.
import { Matrix4, Quaternion, Vector3 } from "three";

export const GRAVITY = 24; // m/s²
export const JUMP_HEIGHT = 0.95; // metres at the apex
export const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
const BUFFER = 0.12; // a press this long before touchdown still jumps on landing
const COYOTE = 0.1; // walking off a kerb: still allowed to jump briefly
const STEP_DOWN = 0.06; // ground drops smaller than this are snapped, not fallen
const LAND_TIME = 0.26; // length of the landing squash
const MAX_DT = 0.05;

const X = new Vector3(1, 0, 0),
  Z = new Vector3(0, 0, 1);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Pose parameters (radians, character space: +Z forward, +Y up, left = +X).
const KEYS = [
  "thighL",
  "thighR",
  "kneeL",
  "kneeR",
  "toes",
  "spine",
  "armUp",
  "armFwd",
  "elbow",
  "legs", // 0..1: how much the legs follow the jump pose instead of the clip
  "drop", // 0..1: whether to lower the body to keep bent legs on the ground
];
const zeroPose = () => Object.fromEntries(KEYS.map((k) => [k, 0]));

function airPose(s) {
  // s = vy / JUMP_SPEED: 1 at take-off, 0 at the apex, negative falling.
  const p = zeroPose();
  p.legs = 1;
  if (s >= 0) {
    // Push-off with straight legs and pointed toes, tucking toward the apex.
    const u = 1 - s;
    p.thighL = lerp(0.12, 1.05, u);
    p.thighR = lerp(-0.08, 0.6, u);
    p.kneeL = lerp(0.1, 1.55, u);
    p.kneeR = lerp(0.05, 1.05, u);
    p.toes = lerp(0.45, 0.15, u);
    p.spine = lerp(-0.04, 0.12, u);
    p.armUp = lerp(0.25, 0.55, u);
    p.armFwd = lerp(0.9, 0.45, u);
    p.elbow = lerp(0.35, 0.6, u);
  } else {
    // Falling: legs unfold and reach for the ground, arms out for balance.
    const f = clamp(-s, 0, 1);
    p.thighL = lerp(1.05, 0.4, f);
    p.thighR = lerp(0.6, 0.25, f);
    p.kneeL = lerp(1.55, 0.45, f);
    p.kneeR = lerp(1.05, 0.35, f);
    p.toes = lerp(0.15, 0.2, f);
    p.spine = lerp(0.12, 0.06, f);
    p.armUp = lerp(0.55, 0.7, f);
    p.armFwd = lerp(0.45, 0.3, f);
    p.elbow = lerp(0.6, 0.4, f);
  }
  return p;
}

function landPose(t, impact) {
  // Quick compression, slower recovery.
  const c =
    t < 0.07
      ? t / 0.07
      : Math.max(0, 1 - (t - 0.07) / (LAND_TIME - 0.07)) ** 1.5;
  const k = c * impact,
    p = zeroPose();
  p.legs = 1;
  p.drop = 1;
  p.thighL = p.thighR = 0.95 * k;
  p.kneeL = p.kneeR = 1.7 * k;
  p.spine = 0.38 * k;
  p.armUp = 0.3 * k;
  p.armFwd = 0.55 * k;
  p.elbow = 0.5 * k;
  return p;
}

// Rest (bind) local quaternions, from the skeleton when the mesh is skinned so
// the result does not depend on whether the mixer has already run.
function restPose(bones, root) {
  const rest = new Map();
  for (const b of bones) rest.set(b, b.quaternion.clone());
  let skeleton;
  root.traverse((o) => {
    if (!skeleton && o.isSkinnedMesh && o.skeleton) skeleton = o.skeleton;
  });
  if (!skeleton) return rest;
  const world = new Map();
  skeleton.bones.forEach((b, i) =>
    world.set(b, new Matrix4().copy(skeleton.boneInverses[i]).invert()),
  );
  const pos = new Vector3(),
    scl = new Vector3();
  for (const b of bones) {
    const own = world.get(b),
      parent = world.get(b.parent);
    if (!own || !parent) continue;
    const q = new Quaternion();
    new Matrix4().copy(parent).invert().multiply(own).decompose(pos, q, scl);
    rest.set(b, q);
  }
  return rest;
}

export function createJump(root) {
  const find = (n) => root.getObjectByName(n);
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

  const side = (s) => ({
    thigh: find(s + "UpLeg"),
    shin: find(s + "Leg"),
    foot: find(s + "Foot"),
    arm: find(s + "Arm"),
    fore: find(s + "ForeArm"),
  });
  const L = side("Left"),
    R = side("Right"),
    spine = find("Spine1") ?? find("Spine");
  const legBones = [L.thigh, L.shin, L.foot, R.thigh, R.shin, R.foot].filter(
    Boolean,
  );
  const bones = [...legBones, spine, L.arm, L.fore, R.arm, R.fore].filter(
    Boolean,
  );
  const rest = restPose(bones, root);
  const len = (b, fallback) => b?.position.length() || fallback;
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
    landT = Infinity,
    impact = 0,
    ground = root.position.y,
    pose = zeroPose();

  const _q = new Quaternion(),
    _r = new Quaternion(),
    _c = new Quaternion();
  // Quaternion of `bone.parent` relative to the body (character space).
  function parentInBody(bone) {
    _c.identity();
    for (let o = bone.parent; o && o !== body && o !== root; o = o.parent)
      _c.premultiply(o.quaternion);
    return _c;
  }
  // Rotate a bone by `angle` around a character-space axis.
  function turn(bone, axis, angle) {
    if (!bone || !angle) return;
    const pc = parentInBody(bone);
    _r.setFromAxisAngle(axis, angle);
    _q.copy(pc).invert().multiply(_r).multiply(pc);
    bone.quaternion.premultiply(_q).normalize();
  }

  function capture() {
    for (const b of bones) {
      const w = written.get(b);
      if (w && b.quaternion.equals(w)) b.quaternion.copy(base.get(b));
      else base.get(b).copy(b.quaternion);
    }
  }
  function commit() {
    for (const b of bones) {
      const w = written.get(b);
      if (w) w.copy(b.quaternion);
      else written.set(b, b.quaternion.clone());
    }
  }

  function applyPose(p) {
    // Legs blend from the clip toward the straight rest pose, then bend.
    for (const b of legBones) b.quaternion.slerp(rest.get(b), p.legs);
    for (const [s, thigh, knee] of [
      [L, p.thighL, p.kneeL],
      [R, p.thighR, p.kneeR],
    ]) {
      turn(s.thigh, X, -thigh); // negative about +X swings a hanging limb forward
      turn(s.shin, X, knee); // knee folds the shin back
      turn(s.foot, X, thigh - knee + p.toes); // keep the sole level, then point
    }
    turn(spine, X, p.spine);
    for (const [s, dir] of [
      [L, 1],
      [R, -1],
    ]) {
      turn(s.arm, Z, dir * p.armUp);
      turn(s.arm, X, -p.armFwd);
      turn(s.fore, X, -p.elbow);
    }
    if (body) {
      // Bent legs on the ground: lower the body so the feet stay planted.
      const avg = (a, b) => (a + b) / 2,
        a = avg(p.thighL, p.thighR),
        k = avg(p.kneeL, p.kneeR);
      const drop =
        thighLen * (1 - Math.cos(a)) + shinLen * (1 - Math.cos(a - k));
      body.position.y = bodyBaseY - drop * p.drop * p.legs;
    }
  }

  function placeShadow() {
    if (!shadow) return;
    const h = Math.max(0, root.position.y - ground);
    const sy = root.scale.y || 1;
    shadow.position.y = shadowBase.y - h / sy;
    const shrink = 1 / (1 + 0.55 * h);
    shadow.scale.set(
      shadowBase.s.x * shrink,
      shadowBase.s.y * shrink,
      shadowBase.s.z,
    );
  }

  return {
    request() {
      buffer = BUFFER;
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
        if (w && b.quaternion.equals(w)) b.quaternion.copy(base.get(b));
      }
      written.clear();
      grounded = true;
      vy = buffer = coyote = 0;
      jumped = false;
      landT = Infinity;
      pose = zeroPose();
      if (body) body.position.y = bodyBaseY;
      ground = root.position.y;
      placeShadow();
    },
    update(dt, groundY = 0) {
      dt = Number.isFinite(dt) ? clamp(dt, 0, MAX_DT) : 0;
      if (!Number.isFinite(groundY)) groundY = ground;
      ground = groundY;
      const pos = root.position;
      buffer = Math.max(0, buffer - dt);

      if (grounded) {
        if (pos.y - groundY > STEP_DOWN) {
          // Stepped off a kerb: fall without a jump.
          grounded = false;
          vy = 0;
          coyote = COYOTE;
          jumped = false;
        } else pos.y = groundY;
      }
      const canJump = grounded || (!jumped && coyote > 0);
      if (buffer > 0 && canJump) {
        grounded = false;
        jumped = true;
        vy = JUMP_SPEED;
        buffer = coyote = 0;
        landT = Infinity;
      }
      if (!grounded) {
        coyote = Math.max(0, coyote - dt);
        vy -= GRAVITY * dt;
        pos.y += vy * dt;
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
      const target = !grounded
        ? airPose(clamp(vy / JUMP_SPEED, -1.2, 1))
        : landT < LAND_TIME
          ? landPose(landT, impact)
          : zeroPose();
      const ease = 1 - Math.exp(-(grounded ? 30 : 16) * dt);
      for (const k of KEYS) pose[k] = lerp(pose[k], target[k], ease);
      if (Math.abs(pose.legs) < 1e-4 && grounded && landT >= LAND_TIME)
        pose = zeroPose();

      capture();
      applyPose(pose);
      commit();
      placeShadow();
    },
  };
}
