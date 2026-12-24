import { MathUtils, Matrix4, Vector3 as V, Quaternion as Q } from "three";
import { at, aim, rotate, limb } from "./limb.ts";
import type { Object3D, Group } from "three";
import type { Firearm } from "../types/shooting.ts";

/** How one weapon is held. Offsets are right, up and back, in metres. */
interface Hold {
  /** The grip from the middle of the shoulders, seen from behind. */
  chest: number[];
  /** The grip from the eye, in first person. */
  eye: number[];
  /** The grip from the eye with the sights on the eye line. */
  sights: number[];
  /** Where the left hand goes, from the grip. */
  left?: number[];
  /** That hand lies under the barrel, and does not close round a handle. */
  under?: boolean;
  /** The magazine it goes to while reloading. */
  magazine?: number[];
  /** How far the right shoulder is drawn back, rad. */
  bladed?: number;
}
const sidearm = { chest: [0.135, 0.012, -0.505], eye: [0.17, -0.186, -0.369] };
// The sights of the bought ones are the `_sight` empties in arsenal.glb.
const HOLDS: Record<Firearm, Hold> = {
  pistol: { ...sidearm, sights: [0, -0.111, -0.33] },
  katta: { ...sidearm, sights: [0, -0.084, -0.33] },
  revolver: { ...sidearm, sights: [0, -0.085, -0.33] },
  smg: {
    chest: [0.076, 0.012, -0.36],
    eye: [0.124, -0.208, -0.271],
    sights: [0, -0.14, -0.215],
    left: [-0.008, -0.014, -0.125],
  },
  ak: {
    chest: [0.1, -0.005, -0.34],
    eye: [0.125, -0.19, -0.23],
    sights: [0, -0.106, -0.17],
    left: [0, 0.042, -0.234],
    under: true,
    magazine: [0, -0.09, -0.125],
    bladed: 0.5,
  },
  m4: {
    chest: [0.1, -0.005, -0.33],
    eye: [0.125, -0.2, -0.23],
    sights: [0, -0.125, -0.27],
    left: [0, 0.048, -0.251],
    under: true,
    magazine: [0, -0.08, -0.1],
    bladed: 0.5,
  },
  rocket: {
    chest: [0.165, 0.045, -0.3],
    eye: [0.19, -0.19, -0.2],
    sights: [0.011, -0.174, -0.25],
    left: [0, 0.002, -0.255],
    magazine: [0, 0.03, -0.36],
    bladed: 0.42,
  },
};
// A palm turned up: the barrel runs across it from the little finger to the
// index, and the forearm comes from behind.
const PALM_UP = new Q()
  .setFromAxisAngle(new V(0, 1, 0), 0.75)
  .multiply(
    new Q().setFromRotationMatrix(
      new Matrix4().makeBasis(new V(0, 1, 0), new V(0, 0, -1), new V(-1, 0, 0)),
    ),
  );

// Layer the pose over this frame's gait, then put every joint back before
// the next mixer tick. Both characters use the same names but different spans.
export function aimPose(root: Object3D) {
  const saved: (() => void)[] = [];
  function arm(name: string, side: number) {
    const bone = (suffix: string) => root.getObjectByName(name + suffix);
    const upper = bone("Arm"),
      lower = bone("ForeArm"),
      hand = bone("Hand");
    const fingers = ["Index", "Middle", "Ring", "Pinky"].map((f) =>
      [1, 2, 3].map((n) => bone("Hand" + f + n)),
    );
    const thumb = [1, 2, 3].map((n) => bone("HandThumb" + n));
    const joints = [upper, lower, hand, ...fingers.flat(), ...thumb];
    const rest = joints.map((o) => o!.quaternion.clone());
    function reach(center: V, rotation: Q, bend?: V) {
      joints.forEach((joint, i) => rest[i].copy(joint!.quaternion));
      saved.push(() =>
        joints.forEach((joint, i) => joint!.quaternion.copy(rest[i])),
      );
      const axis = (x: number, y: number, z: number) =>
        new V(x, y, z).applyQuaternion(rotation);
      const wrist = axis(side * 0.031, -0.009, 0.059).add(center);
      limb(upper, lower, hand, wrist, bend ?? axis(side * 0.68, -1, 0.25));
      const forward = axis(-side * 0.074, 0.08, -1).normalize();
      aim(hand, fingers[1][0], at(hand).add(forward));
      const across = at(fingers[0][0])
        .sub(at(fingers[3][0]))
        .projectOnPlane(forward)
        .normalize();
      const up = axis(0, 1, 0).projectOnPlane(forward).normalize();
      rotate(
        hand,
        new Q().setFromAxisAngle(
          forward,
          Math.atan2(across.clone().cross(up).dot(forward), across.dot(up)),
        ),
      );
      for (const [base, mid, tip] of fingers) {
        aim(base, mid, at(base).add(axis(-side, 0.02, -0.44)));
        const curl = axis(-side * 0.63, 0.02, 1).normalize();
        aim(mid, tip, at(mid).add(curl));
        // The final joint has no child bone. Curl its skinned fingertip
        // back toward the palm instead of leaving it splayed out.
        rotate(
          tip,
          new Q().setFromUnitVectors(
            curl,
            axis(side * 0.22, 0.02, 1).normalize(),
          ),
        );
      }
      aim(thumb[0], thumb[1], at(thumb[0]).add(axis(-side, 0.35, -0.25)));
      aim(thumb[1], thumb[2], at(thumb[1]).add(axis(-side * 0.25, 0.1, -1)));
      return at(hand).sub(wrist);
    }
    return { upper, reach };
  }
  const left = arm("Left", -1),
    right = arm("Right", 1);
  const chest = root.getObjectByName("Spine1") ?? root.getObjectByName("Spine"),
    neck = root.getObjectByName("Neck");
  const up = new V(0, 1, 0);
  /** Draw the right shoulder back, with the face still to the front. */
  function blade(angle: number) {
    for (const [bone, turn] of [
      [chest, -angle],
      [neck, 0.85 * angle],
    ] as const) {
      if (!bone) continue;
      const rest = bone.quaternion.clone();
      saved.push(() => bone.quaternion.copy(rest));
      rotate(bone, new Q().setFromAxisAngle(up, turn));
    }
  }
  return {
    restore() {
      while (saved.length) saved.pop()!();
    },
    apply(
      model: Group,
      slot: Firearm,
      view: Q,
      kick: number,
      reload: number,
      focus: number,
      eye: V,
      blend: number,
    ) {
      const hold = HOLDS[slot];
      if (hold.bladed) blade(hold.bladed);
      const center = at(left.upper).lerp(at(right.upper), 0.5);
      const local = (x: number, y: number, z: number) =>
        new V(x, y, z).applyQuaternion(view);
      const [x, y, z] = hold.chest;
      model.position.copy(center).add(local(x, y + 0.052 * focus, z));
      // Keep the silhouette in frame while the eye camera pitches and moves.
      // The arm solver still limits reach to the character's actual span.
      const [ex, ey, ez] = hold.eye;
      const first = local(ex * (1 - 0.91 * focus), ey + 0.072 * focus, ez).add(
        eye,
      );
      // Wait until the chase camera has cleared the character's back.
      const near = MathUtils.smoothstep(blend, 0.94, 1);
      model.position.lerp(first, near);
      // Iron sights: hold the gun on the eye line so its rear and front sights
      // line up over the screen centre, where the shot goes.
      const [sx, sy, sz] = hold.sights;
      model.position.lerp(local(sx, sy, sz).add(eye), focus * near);
      model.position.add(
        local(0.037 * reload, -0.015 * reload, 0.045 * kick + 0.026 * reload),
      );
      model.quaternion.copy(view);
      model.rotateY(0.48 * reload);
      model.rotateX(kick * 0.16 + reload * 0.34);
      model.rotateZ(reload * 0.45);
      model.position.add(right.reach(model.position, model.quaternion));
      if (hold.left) {
        const palm = new V().fromArray(hold.left),
          turn = hold.under ? PALM_UP.clone() : new Q();
        if (hold.magazine) {
          // The hand leaves the barrel for the magazine and comes back.
          palm.lerp(new V().fromArray(hold.magazine), reload);
          turn.slerp(new Q(), reload);
        }
        left.reach(
          palm.applyQuaternion(model.quaternion).add(model.position),
          turn.premultiply(model.quaternion),
          hold.under ? local(-0.45, -1, 0.1) : undefined,
        );
      }
      return center;
    },
  };
}
