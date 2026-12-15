import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import RAPIER, { GROUND, VEHICLE, groups } from "./rapier.ts";
import type { Object3D } from "three";
import type {
  ColliderDesc,
  RevoluteImpulseJoint,
  RigidBody,
  World,
} from "@dimforge/rapier3d-compat";
import type { ShotHit } from "../types/crowd.ts";

/** Where each joint is: hips, neck, head and LShoulder to RAnkle. */
export type Joints = Record<string, Vector3>;
/** One body of the doll: where it started and what it was drawn from. */
interface Part {
  body: RigidBody;
  origin: Vector3;
  q: Quaternion;
  at: Vector3;
}
export interface Doll {
  rest: Joints;
  points: Joints;
  step(dt: number): void;
  /** Null once it has come to rest. */
  world: World | null;
}

// Metres relative to the sliding contact body. Its XZ sweep and wall tests
// stay in the contact solver. Gravity, rotation and limb contacts are local.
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

// A doll is a rigid trunk with a head, two arms and two legs: capsules on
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

// How far a limb may swing on the trunk: the cone's axis in the doll's frame
// (x toward its own left, +z ahead) and half angle (rad).
const CONES: Record<string, { axis: Vec3; half: number }> = {
  head: { axis: [0, 1, 0.25], half: 0.75 },
  Arm: { axis: [0.75, -0.6, 0.55], half: 1.7 },
  Thigh: { axis: [0.1, -1, 0.75], half: 1.1 },
};

// start (optional): the pose the body falls from, joint positions as in rest
// (a rider still bent over the bars, someone already lying down); lift is an
// upward speed for the whole body, m/s.
export function ragdoll(
  rest: Joints,
  dx: number,
  dz: number,
  speed: number,
  hit: ShotHit | null = null,
  { start = null, lift = 0 }: { start?: Joints | null; lift?: number } = {},
) {
  const points: Joints = {},
    speeds: Joints = {};
  const plan = hit && shotPlan(rest, hit, start);
  // A leg shot topples the trunk back towards the shooter.
  if (plan?.leg) {
    dx = -plan.dx;
    dz = -plan.dz;
  }
  const power = Math.min(9, speed);
  const from = start ?? rest;
  for (const name of Object.keys(rest)) {
    const p = from[name];
    const tip = /Wrist|Ankle/.test(name);
    const arm = /Elbow|Wrist/.test(name);
    const side = name[0] === "L" ? 1 : -1;
    const push = power * ((p.y - from.hips.y) * 0.39 + (arm ? 0.32 : 0));
    const spread = power * side * (arm ? 0.23 : tip ? 0.09 : 0.012);
    const v = new V(
      dx * push - dz * spread,
      lift + (arm ? 0.14 * power : 0),
      dz * push + dx * spread,
    );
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
  const doll: Doll = { rest, points, step, world };
  falling.add(doll);
  if (falling.size > MAX_DOLLS) finish(falling.values().next().value!);
  build();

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
          .setLinearDamping(0.4)
          .setAngularDamping(1.6)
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
      parts[name] = { body, origin, q, at };
    };
    // The trunk, turned the way its spine and shoulders point.
    const up = rest.neck.clone().sub(rest.hips),
      spine = up.length();
    const turn = frame(from).multiply(frame(rest).invert());
    const middle = rest.hips.clone().addScaledVector(up, 0.5),
      at = from.hips.clone().lerp(from.neck, 0.5);
    const across = rest.LShoulder.distanceTo(rest.RShoulder);
    const [vel, spin] = motion("hips", "neck");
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
    for (const [name, parent, a, b, radius, share] of LIMBS) {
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
      joint(name, parent, a, b, bone, length);
    }
  }
  // Axes of a trunk: up the spine, across the shoulders, ahead.
  function frame(p: Joints) {
    const y = p.neck.clone().sub(p.hips).normalize(),
      x = p.LShoulder.clone().sub(p.RShoulder);
    const z = x.cross(y).normalize();
    return new Quaternion().setFromRotationMatrix(
      new Matrix4().makeBasis(y.clone().cross(z), y, z),
    );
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
    const cone = CONES[name] ?? CONES[name.slice(1)],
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
    for (const name of TORSO) place("torso", rest[name], points[name]);
    for (const [name, , , b] of LIMBS) place(name, rest[b], points[b]);
  }

  let elapsed = 0;
  function step(dt: number) {
    if (!(dt > 0) || !falling.has(doll)) return;
    const span = Math.min(0.1, dt),
      n = Math.ceil(span * 120 - 1e-6);
    elapsed += dt;
    world.timestep = span / n;
    for (let i = 0; i < n; i++) world.step();
    read();
    if (elapsed > FALL_TIME) finish(doll);
  }
  return doll;
}
// The points stay as they are; the simulation is given back.
function finish(doll: Doll) {
  falling.delete(doll);
  doll.world!.free();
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

// The Fort commuters have individual Mixamo rigs. Capture their current pose
// on impact and drive the real bones, in hierarchy order, until locomotion resumes.
// hit (optional): { point: world Vector3, dx, dz: world unit direction,
// power: m/s } places the bullet's impulse on the skeleton.
export function fallRig(
  root: Object3D,
  dx: number,
  dz: number,
  speed: number,
  hit: ShotHit | null = null,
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
  const c = Math.cos(root.rotation.y),
    s = Math.sin(root.rotation.y);
  const local = (x: number, z: number): [number, number] => [
    c * x - s * z,
    s * x + c * z,
  ];
  const shot = hit && {
    point: hit.point.clone().applyMatrix4(inverse),
    dx: local(hit.dx, hit.dz)[0],
    dz: local(hit.dx, hit.dz)[1],
    power: hit.power,
  };
  const doll = ragdoll(rest, ...local(dx, dz), speed, shot);
  const links = [
    ["hips", "neck"],
    ["neck", "head"],
  ];
  for (const k of ["L", "R"])
    for (const [a, b] of [
      ["Shoulder", "Elbow"],
      ["Elbow", "Wrist"],
      ["Hip", "Knee"],
      ["Knee", "Ankle"],
    ])
      links.push([k + a, k + b]);
  const poses = links.map(([a]): [Object3D, Quaternion] => [
    rig[a],
    rig[a].quaternion.clone(),
  ]);
  const origin = rig.hips.position.clone();
  function restore() {
    for (const [bone, q] of poses) bone.quaternion.copy(q);
    rig.hips.position.copy(origin);
  }
  return {
    restore,
    update(dt: number, weight: number) {
      restore();
      doll.step(dt);
      root.updateWorldMatrix(true, true);
      const goal = rest.hips.clone().lerp(doll.points.hips, weight);
      rig.hips.position.copy(
        rig.hips.parent!.worldToLocal(root.localToWorld(goal)),
      );
      for (const [a, b] of links) {
        const bone = rig[a];
        const src = bone.getWorldPosition(new V());
        const from = rig[b].getWorldPosition(new V()).sub(src).normalize();
        const to = doll.points[b]
          .clone()
          .sub(doll.points[a])
          .transformDirection(root.matrixWorld);
        const q = new Quaternion().setFromUnitVectors(from, to);
        const parent = bone.parent!.getWorldQuaternion(new Quaternion());
        q.premultiply(parent.clone().invert()).multiply(parent);
        bone.quaternion.premultiply(new Quaternion().slerp(q, weight));
      }
    },
  };
}
