import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import RAPIER, { GROUND, VEHICLE, groups } from "./rapier.ts";
import { RISE, getUp, trunk } from "./get-up.ts";
import type { Object3D } from "three";
import type {
  ColliderDesc,
  RevoluteImpulseJoint,
  RigidBody,
  Vector,
  World,
} from "@dimforge/rapier3d-compat";
import type { ShotHit } from "../types/crowd.ts";

/** Where each joint is: hips, neck, head and LShoulder to RAnkle. */
export type Joints = Record<string, Vector3>;
/** One body of the doll: where it started and what it was drawn from. */
interface Part {
  body: RigidBody;
  origin: Vector3;
}
export interface Doll {
  rest: Joints;
  points: Joints;
  rotations: Record<string, Quaternion>;
  /** Apply a change in the world sweep to all the linked bodies. */
  carry(delta: Vector3): void;
  /** Centre of mass. */
  center: Vector3;
  /** How fast the centre of mass is moving, m/s. */
  velocity(): Vector3;
  dispose(): void;
  step(dt: number): void;
  /** Null once it has come to rest. */
  world: World | null;
}

// Metres in the character's frame. The centre of mass drives the horizontal
// sweep. The city contact solver checks that sweep against walls.
const V = Vector3;
export function standingJoints(height: number) {
  const joints: Joints = {
    hips: new V(0, 0.53, 0),
    neck: new V(0, 0.83, 0),
    head: new V(0, 0.925, 0.015),
  };
  for (const [side, s] of [
    ["L", 1],
    ["R", -1],
  ] as const) {
    joints[side + "Shoulder"] = new V(s * 0.106, 0.81, 0);
    joints[side + "Elbow"] = new V(s * 0.137, 0.65, -0.02);
    joints[side + "Wrist"] = new V(s * 0.144, 0.5, 0.018);
    joints[side + "Hip"] = new V(s * 0.055, 0.53, 0);
    joints[side + "Knee"] = new V(s * 0.065, 0.288, 0.018);
    joints[side + "Ankle"] = new V(s * 0.075, 0.052, 0);
  }
  for (const p of Object.values(joints)) p.multiplyScalar(height);
  return joints;
}

// Where a bullet struck, in the doll's own frame (the rest skeleton's
// space, +z the way the person faces). A leg shot sweeps that leg out from
// under the body, so the trunk topples back against the shot; anything
// higher drives the struck part away and drops the body after it.
//   { point: Vector3, dx, dz: unit direction of travel, power: m/s }
export function shotPlan(
  rest: Joints,
  hit: ShotHit,
  start: Joints | null = null,
) {
  let leg = hit.point.y < rest.hips.y * 0.93;
  if (start) {
    // Not standing, so height says nothing: go by the nearest joint.
    const [near] = Object.entries(start).reduce((a, b) =>
      a[1].distanceToSquared(hit.point) < b[1].distanceToSquared(hit.point)
        ? a
        : b,
    );
    leg = /Knee|Ankle/.test(near);
  }
  const side = hit.point.x >= 0 ? "L" : "R";
  return { ...hit, leg, side, sigma: rest.hips.y * 0.21 };
}

// A doll has a trunk, a head, two arms and two legs: capsules on
// Rapier joints, in a little world of its own with a flat floor. Elbows and
// knees are hinges that stop before they bend backwards. Necks, shoulders and
// hips turn inside a cone, kept by a rope from the limb's end to a point out
// along the cone's axis.
const FALL_TIME = 2.5; // s until the pose is final
const MAX_DOLLS = 32; // worlds kept at once; the oldest fall freezes
const falling = new Set<Doll>();
const FLOOR = groups(GROUND, VEHICLE),
  BODY = groups(VEHICLE, VEHICLE | GROUND);
const TORSO = ["hips", "neck", "LShoulder", "RShoulder", "LHip", "RHip"];
const DOWN = new V(0, -1, 0);

// part, its parent, the joints at its two ends, radius, share of body mass
const LIMBS: [string, string, string, string, number, number][] = [
  ["head", "torso", "neck", "head", 0.11, 0.08],
];
for (const s of ["L", "R"])
  LIMBS.push(
    [s + "Arm", "torso", s + "Shoulder", s + "Elbow", 0.05, 0.03],
    [s + "Fore", s + "Arm", s + "Elbow", s + "Wrist", 0.055, 0.025],
    [s + "Thigh", "torso", s + "Hip", s + "Knee", 0.075, 0.11],
    [s + "Shin", s + "Thigh", s + "Knee", s + "Ankle", 0.06, 0.06],
  );
const MASS = 70;
const TONE = 2; // how slowly a knee folds
// Somebody shoved is still trying to stay up: their legs hold for a moment, so
// that they topple over their feet before anything gives way.
const BRACED = { time: 0.42, stiffness: 420, damping: 26 };

// How far a limb may swing on the trunk: the cone's axis in the doll's frame
// (x toward its own left, +z ahead) and half angle (rad).
const CONES: Record<string, { axis: Vec3; half: number }> = {
  head: { axis: [0, 1, 0.25], half: 0.75 },
  Arm: { axis: [0.75, -0.6, 0.55], half: 1.7 },
  Thigh: { axis: [0.1, -1, 0.75], half: 1.1 },
};

// start (optional): the pose the body falls from, joint positions as in rest
// (a rider still bent over the bars, someone already lying down); lift is an
// upward speed for the whole body, m/s; shove is the speed (m/s) the body as a
// whole leaves with, the feet dragging behind.
export function ragdoll(
  rest: Joints,
  dx: number,
  dz: number,
  speed: number,
  hit: ShotHit | null = null,
  {
    start = null,
    lift = 0,
    rider = false,
    shove = 0,
  }: {
    start?: Joints | null;
    lift?: number;
    rider?: boolean;
    shove?: number;
  } = {},
) {
  const points: Joints = {},
    speeds: Joints = {};
  const plan = hit && shotPlan(rest, hit, start);
  const along = new V(dx, 0, dz);
  // A leg shot topples the trunk back towards the shooter.
  if (plan?.leg) {
    dx = -plan.dx;
    dz = -plan.dz;
  }
  const power = Math.min(9, speed);
  const from = start ?? rest;
  // Nobody braces themselves on a seat or the ground.
  const upright = from.hips.y > 0.8 * rest.hips.y;
  const crown = Math.max(from.head.y, 0.01);
  // Over the handlebars, one shoulder leads. Carry the bike's horizontal
  // momentum into the contacts so a planted limb can turn the trunk.
  const lean = rider ? from.LShoulder.y - from.RShoulder.y : 0;
  const sideHit = Math.sign(lean + 0.25 * dx) || 1;
  const turn = MathUtils.smoothstep(speed, 5, 12);
  const roll = new V(dz, 0, -dx).multiplyScalar(1.5 + turn * 2.4);
  roll.z = roll.z * 0.72 + sideHit * turn * Math.abs(dz) * 1.18;
  roll.y = sideHit * (0.4 + turn * 1.4);
  for (const name of Object.keys(rest)) {
    const p = from[name];
    const tip = /Wrist|Ankle/.test(name);
    const arm = /Elbow|Wrist/.test(name);
    const side = name[0] === "L" ? 1 : -1;
    // Shoved, the soles stick to the road and the chest runs ahead of them.
    const drag = MathUtils.lerp(0.82, 1.1, MathUtils.clamp(p.y / crown, 0, 1));
    // The soles rubbing on the road do the rest.
    const topple = shove ? 0.3 : 1;
    const push =
      power * topple * ((p.y - from.hips.y) * 0.39 + (arm ? 0.32 : 0));
    const spread = power * side * (arm ? 0.23 : tip ? 0.09 : 0.012);
    const v = new V(
      dx * push - dz * spread,
      lift + (arm ? 0.14 * power : 0),
      dz * push + dx * spread,
    ).addScaledVector(along, shove * drag);
    if (rider) {
      const radius = p.clone().sub(from.hips);
      v.set(dx * speed, lift, dz * speed).add(roll.clone().cross(radius));
      // A hand releases before the other one. Keep the elbows yielding,
      // and let the trailing boot catch up as the knees fold.
      if (arm) {
        v.x += side * (tip ? 0.86 : 0.6);
        v.y += side * sideHit * 0.9;
        v.z += (tip ? 1.8 : 0.6) - side * sideHit * 0.65;
      } else if (tip) {
        v.y -= side * sideHit * turn;
        v.z -= side * sideHit * 1.1;
      }
    }
    if (plan) {
      // The bullet's momentum lands on the joints around the wound.
      const w = Math.exp(
        -p.distanceToSquared(plan.point) / (2 * plan.sigma ** 2),
      );
      v.x += plan.dx * plan.power * w;
      v.z += plan.dz * plan.power * w;
      // The struck leg is kicked out along the shot; the other knee folds.
      if (plan.leg && /Knee|Ankle/.test(name)) {
        const struck = name[0] === plan.side;
        const k = struck ? (name.endsWith("Ankle") ? 1.25 : 0.8) : 0.25;
        v.x += plan.dx * plan.power * k;
        v.z += plan.dz * plan.power * k;
        if (!struck && name.endsWith("Knee")) v.z += 0.9;
      } else if (plan.leg) {
        // The rest of the body stays behind as the leg goes.
        v.x -= plan.dx * plan.power * 0.2;
        v.z -= plan.dz * plan.power * 0.2;
      } else if (/Knee/.test(name)) {
        // Shot dead or dropped: the knees give way and the body folds
        // instead of falling stiff like a plank.
        v.z += 1.15;
        v.y -= 0.35;
      }
      if (/head|neck/.test(name) && !plan.leg) v.y += 0.2 * w * plan.power;
    }
    points[name] = p.clone();
    speeds[name] = v;
  }

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const parts: Record<string, Part> = {};
  const braced: RevoluteImpulseJoint[] = [];
  const rotations: Record<string, Quaternion> = {};
  const center = new V();
  const doll: Doll = {
    center,
    velocity,
    carry,
    rest,
    points,
    rotations,
    step,
    world,
    dispose: () => finish(doll),
  };
  // A crowd pile-up must never evict the player in midair. The rider is
  // released by knockdown on recovery or reset, even before FALL_TIME.
  if (!rider) falling.add(doll);
  if (falling.size > MAX_DOLLS) finish(falling.values().next().value!);
  build();
  readCenter();

  function carry(delta: Vector3) {
    if (!doll.world || !delta.lengthSq()) return;
    for (const { body } of Object.values(parts)) {
      const v = body.linvel();
      body.setLinvel({ x: v.x + delta.x, y: v.y, z: v.z + delta.z }, true);
    }
  }
  function readCenter() {
    averaged(center, (body) => body.worldCom());
  }
  function velocity() {
    const v = new V();
    return doll.world ? averaged(v, (body) => body.linvel()) : v;
  }
  function averaged(out: Vector3, of: (body: RigidBody) => Vector) {
    out.set(0, 0, 0);
    let mass = 0;
    for (const { body } of Object.values(parts)) {
      const m = body.mass();
      out.addScaledVector(of(body), m);
      mass += m;
    }
    return out.divideScalar(mass);
  }

  // Every body keeps the doll's own axes: a point of it lies at its rest
  // position relative to the part's origin there.
  function build() {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(50, 1, 50)
        .setTranslation(0, -1, 0)
        .setFriction(1)
        .setCollisionGroups(FLOOR),
    );
    const add = (
      name: string,
      origin: Vector3,
      at: Vector3,
      q: Quaternion,
      vel: Vector3,
      spin: Vector3,
      shape: ColliderDesc,
      mass: number,
    ) => {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(at.x, at.y, at.z)
          .setRotation(q)
          .setLinvel(vel.x, vel.y, vel.z)
          .setAngvel(spin)
          .setLinearDamping(rider ? 0.18 : 0.4)
          .setAngularDamping(rider ? 1.12 : 1.6)
          .setAdditionalSolverIterations(4),
      );
      world.createCollider(
        shape
          .setMass(mass)
          .setFriction(0.4)
          .setRestitution(0)
          .setCollisionGroups(BODY),
        body,
      );
      parts[name] = { body, origin };
      if (rider) rotations[name] = q.clone();
    };
    // The trunk, turned the way its spine and shoulders point.
    const up = rest.neck.clone().sub(rest.hips),
      spine = up.length();
    const turn = trunk(from).multiply(trunk(rest).invert());
    const middle = rest.hips.clone().addScaledVector(up, 0.5),
      at = from.hips.clone().lerp(from.neck, 0.5);
    const across = rest.LShoulder.distanceTo(rest.RShoulder);
    const [vel, spin] = motion("hips", "neck");
    if (rider) {
      // Split at Spine1. Both centres rotate around the same waist pin,
      // with a damped hinge for the fold over the bars and the recoil.
      const waist = rest.waist;
      const axis = new V(1, 0, 0);
      const pin = (p: Vector3) =>
        p.clone().sub(middle).applyQuaternion(turn).add(at);
      for (const [name, low, high, width, mass] of [
        ["pelvis", rest.hips, waist, 0.104, 0.2],
        ["torso", waist, rest.neck, across / 2 - 0.05, 0.27],
      ] as const) {
        const origin = low.clone().lerp(high, 0.5);
        const offset = pin(origin).sub(at);
        add(
          name,
          origin,
          pin(origin),
          turn,
          vel.clone().add(roll.clone().cross(offset)),
          roll,
          RAPIER.ColliderDesc.roundCuboid(
            width,
            (high.y - low.y) / 2 - 0.046,
            0.082,
            0.06,
          ),
          mass * MASS,
        );
      }
      const joint = RAPIER.JointData.revolute(
        waist.clone().sub(parts.pelvis.origin),
        waist.clone().sub(parts.torso.origin),
        axis,
      );
      const hinge = world.createImpulseJoint(
        joint,
        parts.pelvis.body,
        parts.torso.body,
        true,
      ) as RevoluteImpulseJoint;
      hinge.setContactsEnabled(false);
      hinge.setLimits(-0.25, 0.52);
      hinge.configureMotorPosition(0.08, 65, 9);
    } else {
      add(
        "torso",
        middle,
        at,
        turn,
        vel,
        spin,
        RAPIER.ColliderDesc.roundCuboid(
          Math.max(0.02, across / 2 - 0.05),
          spine / 2 - 0.02,
          0.04,
          0.06,
        ),
        0.47 * MASS,
      );
    }
    for (const [name, trunk, a, b, radius, share] of LIMBS) {
      const parent = rider && name.endsWith("Thigh") ? "pelvis" : trunk;
      const bone = rest[b].clone().sub(rest[a]),
        length = bone.length();
      const q = facing(a, b, name);
      // Hang it on its parent, wherever that has put the joint.
      const pin = place(parent, rest[a], new V());
      const [v, w] = motion(a, b);
      const along = new Quaternion().setFromUnitVectors(
        DOWN,
        bone.clone().normalize(),
      );
      const half = Math.max(0.01, length / 2);
      add(
        name,
        rest[a],
        pin,
        q,
        v,
        w,
        RAPIER.ColliderDesc.capsule(half, radius)
          .setTranslation(bone.x / 2, bone.y / 2, bone.z / 2)
          .setRotation(along),
        share * MASS,
      );
      // Boot and palm contacts keep the skinned extremities out of the road.
      if (rider && /Fore|Shin/.test(name)) {
        const boot = name.endsWith("Shin");
        world.createCollider(
          RAPIER.ColliderDesc.ball(boot ? 0.064 : 0.045)
            .setTranslation(
              bone.x,
              bone.y - (boot ? 0.02 : 0.105),
              bone.z + (boot ? 0.12 : 0),
            )
            .setMass(boot ? 0.8 : 0.35)
            .setCollisionGroups(BODY),
          parts[name].body,
        );
      }
      joint(name, parent, a, b, bone, length);
    }
    if (rider) {
      // Adductors limit the distance between the knees on a lateral hit.
      const knees = RAPIER.JointData.rope(
        0.69,
        rest.LKnee.clone().sub(rest.LHip),
        rest.RKnee.clone().sub(rest.RHip),
      );
      world.createImpulseJoint(
        knees,
        parts.LThigh.body,
        parts.RThigh.body,
        true,
      );
    }
  }
  // How a limb is turned. Two points say nothing about its twist, but a bent
  // knee or elbow does: the hinge lies square to both bones.
  function facing(a: string, b: string, name: string) {
    const dir = (p: Joints, m: string, n: string) =>
      p[n].clone().sub(p[m]).normalize();
    const now = dir(from, a, b),
      q = new Quaternion().setFromUnitVectors(dir(rest, a, b), now);
    if (name === "head") return q;
    const side = name[0],
      [top, mid, tip] = /Arm|Fore/.test(name)
        ? ["Shoulder", "Elbow", "Wrist"]
        : ["Hip", "Knee", "Ankle"];
    const bend = dir(from, side + top, side + mid).cross(
      dir(from, side + mid, side + tip),
    );
    const known = MathUtils.smoothstep(bend.length(), 0.15, 0.4);
    if (!known) return q;
    bend.normalize().multiplyScalar(top === "Hip" ? 1 : -1);
    const basis = (y: Vector3, x: Vector3) => {
      const z = x.clone().cross(y).normalize();
      return new Quaternion().setFromRotationMatrix(
        new Matrix4().makeBasis(y.clone().cross(z), y, z),
      );
    };
    const bent = basis(now, bend).multiply(
      basis(dir(rest, a, b), new V(1, 0, 0)).invert(),
    );
    return q.slerp(bent, known);
  }
  // Rigid motion of a bone from the speeds of its ends.
  function motion(a: string, b: string) {
    const r = from[b].clone().sub(from[a]);
    const w = r
      .clone()
      .cross(speeds[b].clone().sub(speeds[a]))
      .divideScalar(r.lengthSq() || 1);
    return [speeds[a].clone().lerp(speeds[b], 0.5), w];
  }
  function place(name: string, point: Vector3, out: Vector3) {
    const { body, origin } = parts[name];
    out.copy(point).sub(origin).applyQuaternion(body.rotation());
    return out.add(body.translation());
  }
  function joint(
    name: string,
    parent: string,
    a: string,
    b: string,
    bone: Vector3,
    length: number,
  ) {
    const p = parts[parent],
      c = parts[name];
    const pin = rest[a].clone().sub(p.origin),
      zero = { x: 0, y: 0, z: 0 };
    if (/Fore|Shin/.test(name)) {
      // Bending forwards for an elbow, backwards for a knee, about the
      // body's left-to-right axis.
      const j = RAPIER.JointData.revolute(pin, zero, { x: 1, y: 0, z: 0 });
      j.limitsEnabled = true;
      j.limits = name.endsWith("Fore") ? [-2.4, 0.05] : [-0.05, 2.3];
      const hinge = world.createImpulseJoint(
        j,
        p.body,
        c.body,
        true,
      ) as RevoluteImpulseJoint;
      hinge.setContactsEnabled(false);
      // Muscles give way slowly.
      hinge.configureMotorVelocity(0, name.endsWith("Fore") ? 1 : TONE);
      if (shove && upright && !plan && name.endsWith("Shin")) {
        hinge.configureMotorPosition(0.12, BRACED.stiffness, BRACED.damping);
        braced.push(hinge);
      }
      return;
    }
    world
      .createImpulseJoint(
        RAPIER.JointData.spherical(pin, zero),
        p.body,
        c.body,
        true,
      )
      .setContactsEnabled(false);
    // The rider has a separate waist. Limit hip flexion relative to the
    // pelvis so folding at both joints cannot drive boots through the face.
    const cone =
        parent === "pelvis"
          ? { axis: [0.12, -1, 0.54] as Vec3, half: 0.96 }
          : (CONES[name] ?? CONES[name.slice(1)]),
      side = name[0] === "R" ? -1 : 1,
      reach = 0.6 * length;
    const axis = new V(...cone.axis).normalize();
    if (name !== "head") axis.x *= side;
    const limit = Math.sqrt(
      length ** 2 + reach ** 2 - 2 * length * reach * Math.cos(cone.half),
    );
    // Someone found in a tighter pose than this is not yanked out of it.
    const peg = rest[a].clone().addScaledVector(axis, reach);
    const now = place(parent, peg, new V()).distanceTo(
      place(name, rest[b], new V()),
    );
    world
      .createImpulseJoint(
        RAPIER.JointData.rope(Math.max(limit, now), peg.sub(p.origin), bone),
        p.body,
        c.body,
        true,
      )
      .setContactsEnabled(false);
  }
  function read() {
    readCenter();
    for (const name in rotations)
      rotations[name].copy(parts[name].body.rotation());
    for (const name of TORSO)
      place(
        rider && (name === "hips" || name.endsWith("Hip")) ? "pelvis" : "torso",
        rest[name],
        points[name],
      );
    if (rider) place("pelvis", rest.waist, points.waist);
    for (const [name, , , b] of LIMBS) place(name, rest[b], points[b]);
  }

  let elapsed = 0;
  function step(dt: number) {
    if (!(dt > 0) || !doll.world) return;
    const span = Math.min(0.1, dt),
      n = Math.ceil(span * 120 - 1e-6);
    elapsed += dt;
    if (elapsed > BRACED.time)
      for (const knee of braced.splice(0)) knee.configureMotorVelocity(0, TONE);
    world.timestep = span / n;
    for (let i = 0; i < n; i++) world.step();
    read();
    if (elapsed > (rider ? 3.2 : FALL_TIME)) finish(doll);
  }
  return doll;
}
// The points stay as they are; the simulation is given back.
function finish(doll: Doll) {
  if (!doll.world) return;
  falling.delete(doll);
  doll.world.free();
  doll.world = null;
}

// Transform one rigid segment from the rest skeleton to the simulated one.
// The shortest rotation preserves twist, including during the get-up blend.
export function segment(
  doll: Pick<Doll, "rest" | "points">,
  a: string,
  b: string,
  weight = 1,
) {
  const { rest, points } = doll;
  const from = rest[b].clone().sub(rest[a]).normalize();
  const to = points[b].clone().sub(points[a]).normalize();
  const q = new Quaternion().slerp(
    new Quaternion().setFromUnitVectors(from, to),
    weight,
  );
  const offset = rest[a]
    .clone()
    .lerp(points[a], weight)
    .sub(rest[a].clone().applyQuaternion(q));
  return new Matrix4().makeRotationFromQuaternion(q).setPosition(offset);
}

/** The rigid pieces a figure is drawn from, and the one each hangs on. */
const PIECES: [string, string, string, string][] = [
  ["head", "trunk", "neck", "head"],
  ...["R", "L"].flatMap((s): [string, string, string, string][] => [
    [s + "Arm", "trunk", s + "Shoulder", s + "Elbow"],
    [s + "Fore", s + "Arm", s + "Elbow", s + "Wrist"],
    [s + "Thigh", "trunk", s + "Hip", s + "Knee"],
    [s + "Shin", s + "Thigh", s + "Knee", s + "Ankle"],
  ]),
];

/**
 * Transforms from the standing figure to `points` for the trunk, the head and
 * each limb (PIECES). Every piece takes the twist of the one it hangs on, so
 * that somebody lying on their back has their knees and their chest up.
 */
export function pieces(rest: Joints, points: Joints) {
  const out: Record<string, Matrix4> = {},
    turns: Record<string, Quaternion> = {};
  const put = (name: string, q: Quaternion, a: string) => {
    turns[name] = q;
    out[name] = new Matrix4()
      .makeRotationFromQuaternion(q)
      .setPosition(points[a].clone().sub(rest[a].clone().applyQuaternion(q)));
  };
  put("trunk", trunk(points).multiply(trunk(rest).invert()), "hips");
  for (const [name, parent, a, b] of PIECES) {
    const q = turns[parent].clone();
    const from = rest[b].clone().sub(rest[a]).normalize().applyQuaternion(q),
      to = points[b].clone().sub(points[a]).normalize();
    put(name, new Quaternion().setFromUnitVectors(from, to).multiply(q), a);
  }
  return out;
}

/**
 * Moves somebody along with their fall. The caller owns where they stand and
 * checks it against the walls; the doll says how fast they are going. `step`
 * takes the velocity they were left with (in the doll's frame) and returns the
 * new one, and `points` are the joints around where they stand.
 */
export function sweep(doll: Doll) {
  const first = doll.center.clone(),
    last = first.clone(),
    drift = doll.velocity().setY(0);
  const points: Joints = {};
  for (const name in doll.points) points[name] = doll.points[name].clone();
  let settled = false;
  return {
    points,
    step(dt: number, v: Vector3) {
      // Stopped by a wall or struck again on the way.
      doll.carry(v.clone().setY(0).sub(drift));
      const { hips, neck } = doll.points;
      const y = hips.y + neck.y;
      doll.step(dt);
      const x = doll.center.x - first.x,
        z = doll.center.z - first.z;
      for (const name in points)
        points[name].copy(doll.points[name]).sub({ x, y: 0, z } as Vector3);
      drift.copy(doll.center).sub(last).setY(0).divideScalar(dt);
      last.copy(doll.center);
      settled =
        !doll.world ||
        (Math.max(hips.y, neck.y) < 0.45 &&
          Math.abs(hips.y + neck.y - y) < 0.55 * dt &&
          drift.lengthSq() < 0.04);
      return v.copy(drift);
    },
    /** Lying still. */
    get settled() {
      return settled;
    },
  };
}

// The Fort commuters have individual Mixamo rigs. Capture their current pose
// on impact and drive the real bones, in hierarchy order, until they are back
// on their feet (get-up.ts).
// hit (optional): { point: world Vector3, dx, dz: world unit direction,
// power: m/s } places the bullet's impulse on the skeleton. start (optional):
// the joints around root when they are not standing as the skeleton has them.
export function fallRig(
  root: Object3D,
  dx: number,
  dz: number,
  speed: number,
  hit: ShotHit | null = null,
  start: Joints | null = null,
) {
  const bones: Record<string, string> = {
    hips: "Hips",
    neck: "Neck",
    head: "Head",
  };
  for (const side of ["L", "R"]) {
    const prefix = side === "L" ? "Left" : "Right";
    for (const [joint, bone] of Object.entries({
      Shoulder: "Arm",
      Elbow: "ForeArm",
      Wrist: "Hand",
      Hip: "UpLeg",
      Knee: "Leg",
      Ankle: "Foot",
    }))
      bones[side + joint] = prefix + bone;
  }
  const rest: Joints = {},
    rig: Record<string, Object3D> = {};
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  for (const [joint, name] of Object.entries(bones)) {
    const bone = root.getObjectByName(name);
    if (!bone) return null;
    rig[joint] = bone;
    rest[joint] = new V()
      .setFromMatrixPosition(bone.matrixWorld)
      .applyMatrix4(inverse);
  }
  const facing = root.getWorldQuaternion(new Quaternion()),
    size = root.getWorldScale(new V()).y;
  const local = (x: number, z: number) =>
    new V(x, 0, z).applyQuaternion(facing.clone().invert());
  const way = local(dx, dz);
  const blow = hit && local(hit.dx, hit.dz);
  const doll = ragdoll(
    rest,
    way.x,
    way.z,
    hit ? 2.6 : speed,
    hit && {
      point: hit.point.clone().applyMatrix4(inverse),
      dx: blow!.x,
      dz: blow!.z,
      power: hit.power,
    },
    { start, shove: speed / size },
  );
  const body = sweep(doll);
  const own = trunk(rest).invert();
  const links = PIECES.map(([, , a, b]) => [a, b]);
  const poses = Object.values(rig).map((bone): [Object3D, Quaternion] => [
    bone,
    bone.quaternion.clone(),
  ]);
  const origin = rig.hips.position.clone();
  let rise: ReturnType<typeof getUp> | null = null,
    points = body.points;
  function restore() {
    for (const [bone, q] of poses) bone.quaternion.copy(q);
    rig.hips.position.copy(origin);
  }
  function turn(bone: Object3D, q: Quaternion) {
    const parent = bone.parent!.getWorldQuaternion(new Quaternion());
    bone.quaternion.premultiply(
      parent.clone().invert().multiply(q).multiply(parent),
    );
  }
  function follow(to: Joints) {
    restore();
    root.updateWorldMatrix(true, true);
    rig.hips.position.copy(
      rig.hips.parent!.worldToLocal(root.localToWorld(to.hips.clone())),
    );
    root.getWorldQuaternion(facing);
    turn(
      rig.hips,
      facing
        .clone()
        .multiply(trunk(to))
        .multiply(own)
        .multiply(facing.clone().invert()),
    );
    for (const [a, b] of links) {
      const src = rig[a].getWorldPosition(new V());
      const from = rig[b].getWorldPosition(new V()).sub(src).normalize();
      const way = to[b].clone().sub(to[a]).transformDirection(root.matrixWorld);
      turn(rig[a], new Quaternion().setFromUnitVectors(from, way));
    }
  }
  return {
    restore,
    dispose: doll.dispose,
    riseTime: RISE,
    /** Fall on, at the velocity the world has left them with. */
    travel(dt: number, motion: { vx: number; vz: number }) {
      if (rise) return;
      const v = local(motion.vx, motion.vz).divideScalar(size);
      body.step(dt, v).multiplyScalar(size).applyQuaternion(facing);
      motion.vx = v.x;
      motion.vz = v.z;
    },
    get settled() {
      return body.settled;
    },
    /** weight is 1 on the ground and falls to 0 as they get up. */
    update(_dt: number, weight: number) {
      if (weight < 1 && !rise) {
        doll.dispose();
        rise = getUp(rest, body.points);
        root.rotation.y += rise.yaw;
      }
      points = rise ? rise.pose(1 - weight) : body.points;
      follow(points);
    },
    /** The joints as they are now, around where root stands. */
    get points() {
      return points;
    },
  };
}
