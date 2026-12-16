// A commando's or soldier's rifle in both hands, drawn on the arm rig
// (arm-rig.ts) over the gait.
//
//   const rifle = holdRifle(root, model)         a copy for this figure
//   poseRifle(rig, root, rifle, way, raised)     way: unit vector to the target
//                                                raised: 0 carried, 1 aimed
//   dropRifle(rifle)                             beside whoever was shot
//
// The model (public/models/rifles.glb) has its origin at the pistol grip and
// its barrel along +z, with empties called Support and Muzzle.
import * as T from "three";
import type { RifleInHand } from "../types/people.ts";
import type { createArmRig } from "./arm-rig.ts";

const { lerp, smoothstep } = T.MathUtils;
const up = new T.Vector3(0, 1, 0),
  back = new T.Quaternion().setFromAxisAngle(up, Math.PI),
  under = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 0, 1),
    -Math.PI / 2,
  ),
  frame = new T.Matrix4(),
  side = new T.Vector3(),
  top = new T.Vector3(),
  turn = new T.Quaternion();

export function holdRifle(root: T.Object3D, model: T.Object3D): RifleInHand {
  const rifle = model.clone();
  const named = (name: string) =>
    rifle.children.find((o) => (o.userData.name ?? o.name) === name)!;
  rifle.position.set(0, 0, 0);
  rifle.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.userData.always = true;
  });
  root.add(rifle);
  return {
    root: rifle,
    support: named("Support").position.clone(),
    muzzle: named("Muzzle"),
    kick: 0,
  };
}

const grip = new T.Object3D(),
  way = new T.Vector3(),
  hold = new T.Vector3();
export function poseRifle(
  rig: ReturnType<typeof createArmRig>,
  root: T.Object3D,
  rifle: RifleInHand,
  target: T.Vector3,
  raised: number,
) {
  rig.begin();
  const k = smoothstep(raised, 0, 1);
  // Bladed to the target, weight on the front foot.
  rig.stance(rig.local(0, -0.045 * k, 0.03 * k), -0.28 * k, k);
  rig.twist(-0.16 * k);
  rig.lean(0.06 * k);
  rig.balance(0, -0.44 * k, 0);
  const shoulder = rig.shoulder("Right"),
    reach = rig.length("Right");
  // Carried, the muzzle points at the ground off to the left.
  way
    .copy(rig.local(-0.66, -0.56, 0.5))
    .normalize()
    .lerp(target, k)
    .normalize();
  hold
    .copy(
      rig.local(
        lerp(-0.12, -0.19, k),
        lerp(-0.56, -0.09, k),
        lerp(0.52, 0.46, k),
      ),
    )
    .multiplyScalar(reach)
    .add(shoulder)
    .addScaledVector(way, -0.05 * rifle.kick);
  side.crossVectors(up, way).normalize();
  top.crossVectors(way, side);
  turn.setFromRotationMatrix(frame.makeBasis(side, top, way));
  // Right hand on the pistol grip. The rifle goes where the palm got to.
  grip.quaternion.copy(turn).multiply(back);
  rig.reach(
    "Right",
    hold.clone().addScaledVector(way, -0.075),
    rig.local(0.75, -1, -0.15),
    { grip },
  );
  hold.copy(grip.position).addScaledVector(top, 0.012);
  // The left one cradles the fore-end from below.
  grip.quaternion.copy(turn).multiply(back).multiply(under);
  const support = rifle.support
    .clone()
    .multiplyScalar(root.scale.y)
    .applyQuaternion(turn)
    .add(hold);
  rig.reach(
    "Left",
    support.addScaledVector(top, -0.055).addScaledVector(way, -0.07),
    rig.local(-0.5, -1, -0.1),
    { grip },
  );
  rig.end(1);
  place(root, rifle, hold, turn);
}
function place(
  root: T.Object3D,
  rifle: RifleInHand,
  at: T.Vector3,
  q: T.Quaternion,
) {
  // A child of the figure, which only ever turns about y.
  root.updateWorldMatrix(true, false);
  rifle.root.position.copy(root.worldToLocal(at.clone()));
  rifle.root.quaternion.copy(root.quaternion).invert().multiply(q);
  rifle.root.updateMatrixWorld(true);
}
/** Out of their hands, flat on the ground beside them. */
export function dropRifle(rifle: RifleInHand) {
  rifle.root.position.set(-0.75, 0.045, 0.2);
  rifle.root.rotation.set(0, 0.7, Math.PI / 2);
}
