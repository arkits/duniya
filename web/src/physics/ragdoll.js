import { Vector3, MathUtils, Quaternion, Matrix4 } from "three";

// Metres relative to the sliding contact body. Its XZ sweep and wall tests
// stay in the contact solver. Gravity, rotation and limb contacts are local.
const V = Vector3;
export function standingJoints(height) {
  const joints = {
    hips: new V(0, 0.53, 0),
    neck: new V(0, 0.83, 0),
    head: new V(0, 0.925, 0.015),
  };
  for (const [side, s] of [
    ["L", 1],
    ["R", -1],
  ]) {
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
export function shotPlan(rest, hit, start = null) {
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

// start (optional): the pose the body falls from, joint positions as in rest
// (a rider still bent over the bars, someone already lying down); lift is an
// upward speed for the whole body, m/s.
export function ragdoll(
  rest,
  dx,
  dz,
  speed,
  hit = null,
  { start = null, lift = 0 } = {},
) {
  const points = {},
    nodes = [],
    links = [];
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
      } else if (/Knee/.test(name)) {
        // Shot dead or dropped: the knees give way and the body folds
        // instead of falling stiff like a plank.
        v.z += 1.15;
        v.y -= 0.35;
      }
      if (/head|neck/.test(name) && !plan.leg) v.y += 0.2 * w * plan.power;
    }
    const radius = /hips|neck|head/.test(name) ? 0.125 : tip ? 0.07 : 0.086;
    points[name] = p.clone();
    nodes.push({ p: points[name], v, old: p.clone(), radius });
  }
  function link(a, b, minimum = 1, maximum = 1) {
    const d = rest[a].distanceTo(rest[b]);
    links.push({
      a: points[a],
      b: points[b],
      min: d * minimum,
      max: d * maximum,
    });
  }
  // Triangulate the torso so shoulders and hips cannot fold through one
  // another. Limit elbow, neck and knee flexion with end-to-end tethers.
  const torso = ["hips", "neck", "LShoulder", "RShoulder", "LHip", "RHip"];
  torso.forEach((a, i) => torso.slice(i + 1).forEach((b) => link(a, b)));
  link("neck", "head");
  link("hips", "head", 0.94, 1.01);
  for (const side of ["L", "R"]) {
    const chain = (a, b, c, limit) => {
      link(side + a, side + b);
      link(side + b, side + c);
      link(side + a, side + c, limit, 1.01);
    };
    chain("Hip", "Knee", "Ankle", 0.59);
    chain("Shoulder", "Elbow", "Wrist", 0.36);
    link(side + "Shoulder", "head", 0.84, 1.2);
    link(side + "Knee", "neck", 0.75, 1.05);
    link(side + "Elbow", "hips", 0.68, 1.7);
    link(side + "Wrist", "hips", 0.69, 3.6);
  }
  link("LKnee", "RKnee", 0.64, 2.2);
  link("LAnkle", "RAnkle", 0.58, 3);
  const d = new V();
  let elapsed = 0;
  function step(dt) {
    const n = Math.ceil(Math.min(0.1, dt) * 120),
      h = Math.min(0.1, dt) / n;
    if (!(h > 0) || elapsed > 2.5) return;
    elapsed += dt;
    for (let i = 0; i < n; i++) {
      for (const { p, v, old } of nodes) {
        old.copy(p);
        v.y -= 9.81 * h;
        p.addScaledVector(v, h);
      }
      for (let pass = 0; pass < 8; pass++) {
        for (const { a, b, min, max } of links) {
          d.subVectors(b, a);
          const len = d.length() || 1e-6;
          d.multiplyScalar(
            (0.5 * (len - MathUtils.clamp(len, min, max))) / len,
          );
          a.add(d);
          b.sub(d);
        }
        for (const { p, radius } of nodes) p.y = Math.max(p.y, radius);
      }
      for (const { p, v, old, radius } of nodes) {
        v.subVectors(p, old).multiplyScalar(Math.exp(-1.3 * h) / h);
        if (p.y <= radius) {
          v.x *= 0.78;
          v.z *= 0.78;
          v.y = Math.max(0, v.y);
        }
      }
    }
  }
  return { rest, points, step };
}

// Transform one rigid segment from the rest skeleton to the simulated one.
// The shortest rotation preserves twist, including during the get-up blend.
export function segment(doll, a, b, weight = 1) {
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
export function fallRig(root, dx, dz, speed, hit = null) {
  const bones = { hips: "Hips", neck: "Neck", head: "Head" };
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
  const rest = {},
    rig = {};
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
  const local = (x, z) => [c * x - s * z, s * x + c * z];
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
  const poses = links.map(([a]) => [rig[a], rig[a].quaternion.clone()]);
  const origin = rig.hips.position.clone();
  function restore() {
    for (const [bone, q] of poses) bone.quaternion.copy(q);
    rig.hips.position.copy(origin);
  }
  return {
    restore,
    update(dt, weight) {
      restore();
      doll.step(dt);
      root.updateWorldMatrix(true, true);
      const goal = rest.hips.clone().lerp(doll.points.hips, weight);
      rig.hips.position.copy(
        rig.hips.parent.worldToLocal(root.localToWorld(goal)),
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
        const parent = bone.parent.getWorldQuaternion(new Quaternion());
        q.premultiply(parent.clone().invert()).multiply(parent);
        bone.quaternion.premultiply(new Quaternion().slerp(q, weight));
      }
    },
  };
}
