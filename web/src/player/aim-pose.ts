import { MathUtils, Vector3 as V, Quaternion as Q } from "three";
import { at, aim, rotate, limb } from "./limb.ts";
import type { Object3D, Group } from "three";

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
    function reach(center: V, rotation: Q) {
      joints.forEach((joint, i) => rest[i].copy(joint!.quaternion));
      saved.push(() =>
        joints.forEach((joint, i) => joint!.quaternion.copy(rest[i])),
      );
      const axis = (x: number, y: number, z: number) =>
        new V(x, y, z).applyQuaternion(rotation);
      const wrist = axis(side * 0.031, -0.009, 0.059).add(center);
      limb(upper, lower, hand, wrist, axis(side * 0.68, -1, 0.25));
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
  return {
    restore() {
      while (saved.length) saved.pop()!();
    },
    apply(
      model: Group,
      slot: string,
      view: Q,
      kick: number,
      reload: number,
      focus: number,
      eye: V,
      blend: number,
    ) {
      const smg = slot === "smg";
      const center = at(left.upper).lerp(at(right.upper), 0.5);
      const local = (x: number, y: number, z: number) =>
        new V(x, y, z).applyQuaternion(view);
      model.position
        .copy(center)
        .add(
          local(
            smg ? 0.076 : 0.135,
            0.012 + 0.052 * focus,
            smg ? -0.36 : -0.505,
          ),
        );
      // Keep the silhouette in frame while the eye camera pitches and moves.
      // The arm solver still limits reach to the character's actual span.
      const first = local(
        (smg ? 0.124 : 0.17) * (1 - 0.91 * focus),
        (smg ? -0.208 : -0.186) + 0.072 * focus,
        smg ? -0.271 : -0.369,
      ).add(eye);
      // Wait until the chase camera has cleared the character's back.
      const near = MathUtils.smoothstep(blend, 0.94, 1);
      model.position.lerp(first, near);
      // Iron sights: hold the gun on the eye line so its rear and front sights
      // line up over the screen centre, where the shot goes.
      model.position.lerp(
        local(0, smg ? -0.14 : -0.111, smg ? -0.215 : -0.33).add(eye),
        focus * near,
      );
      model.position.add(
        local(0.037 * reload, -0.015 * reload, 0.045 * kick + 0.026 * reload),
      );
      model.quaternion.copy(view);
      model.rotateY(0.48 * reload);
      model.rotateX(kick * 0.16 + reload * 0.34);
      model.rotateZ(reload * 0.45);
      model.position.add(right.reach(model.position, model.quaternion));
      if (smg)
        left.reach(
          new V(-0.008, -0.014, -0.125)
            .applyQuaternion(model.quaternion)
            .add(model.position),
          model.quaternion,
        );
      return center;
    },
  };
}
