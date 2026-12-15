// The player's glowing sword for the mill fight, attached to the right-hand
// bone of whichever character is active, plus an additive swing pose layered
// on top of the walk / idle animation (applied after the mixer each frame).
import * as T from "three";
import { patchShader } from "../../render/patch-shader.ts";
import type { Human } from "../../types/people.ts";

export function buildSword() {
  const g = new T.Group();
  g.name = "mill-sword";
  // blade: tapered, slightly curved, with a hot cutting edge
  const len = 1.0,
    shape = new T.Shape();
  shape.moveTo(-0.028, 0);
  shape.lineTo(0.028, 0);
  shape.quadraticCurveTo(0.034, len * 0.6, 0.012, len);
  shape.lineTo(0.0, len + 0.05);
  shape.quadraticCurveTo(-0.022, len * 0.55, -0.028, 0);
  const blade = new T.Mesh(
    new T.ExtrudeGeometry(shape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
      curveSegments: 8,
    }),
    new T.MeshStandardMaterial({
      color: 0xd9d2c6,
      metalness: 1,
      roughness: 0.22,
      emissive: new T.Color(1, 0.42, 0.12),
      emissiveIntensity: 1.6,
    }),
  );
  blade.geometry.translate(0, 0, -0.004);
  // the glow climbs from the guard toward the tip
  blade.material.onBeforeCompile = (s) => {
    s.uniforms.charge = blade.userData.charge;
    s.vertexShader = patchShader(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec2 vBlade;"],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBlade = position.xy;",
      ],
    );
    s.fragmentShader = patchShader(
      s.fragmentShader,
      [
        "#include <common>",
        "#include <common>\nvarying vec2 vBlade; uniform float charge;",
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float edge = smoothstep(.009,.026,abs(vBlade.x));
float heat = smoothstep(.28,1.,vBlade.y);
totalEmissiveRadiance *= (.036 + edge * .57 + heat * heat * .89) * (1. + 2.5 * charge);`,
      ],
    );
  };
  blade.userData.charge = { value: 0 };
  blade.position.y = 0.11;
  g.add(blade);
  const gold = new T.MeshStandardMaterial({
    color: 0xc89a52,
    metalness: 1,
    roughness: 0.35,
  });
  const guard = new T.Mesh(new T.BoxGeometry(0.2, 0.03, 0.045), gold);
  guard.position.y = 0.105;
  g.add(guard);
  const grip = new T.Mesh(
    new T.CylinderGeometry(0.017, 0.019, 0.17, 10),
    new T.MeshStandardMaterial({ color: 0x3a2516, roughness: 0.8 }),
  );
  grip.position.y = 0.02;
  g.add(grip);
  const pommel = new T.Mesh(new T.SphereGeometry(0.026, 12, 8), gold);
  pommel.position.y = -0.07;
  g.add(pommel);
  const light = new T.PointLight(0xff8a40, 1.4, 3.5, 2);
  light.position.y = 0.6;
  g.add(light);
  g.traverse((o) => (o.castShadow = !!o.isMesh));
  g.userData.blade = blade;
  g.userData.light = light;
  return g;
}

const BONES = [
  "RightHand",
  "RightArm",
  "RightForeArm",
  "Spine1",
  "Spine2",
  "Spine",
];

/** Find the rig bones on a player root, tolerating mixamo-style prefixes. */
function findBones(root: T.Object3D) {
  const out: Record<string, T.Object3D> = {};
  root.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name.replace(/^mixamorig:?/, "");
    if (BONES.includes(n) && !out[n]) out[n] = o;
  });
  return out;
}

export function createWielder(sword: T.Group) {
  let owner: T.Group | null = null,
    bones: Record<string, T.Object3D> = {};
  const q = new T.Quaternion(),
    e = new T.Euler();

  function attach(player: Human) {
    if (owner === player.root) return;
    detach();
    bones = findBones(player.root);
    if (!bones.RightHand) return;
    owner = player.root;
    // Hand bone: +Y runs to the fingers, +X out of the thumb side of the
    // fist. The sword's own +Y is its blade, so turn it onto +X.
    sword.position.set(0.0, 0.08, 0.0);
    sword.quaternion.setFromEuler(new T.Euler(0, 0, -Math.PI / 2 + 0.45));
    sword.scale.setScalar(1 / worldScale(bones.RightHand));
    bones.RightHand.add(sword);
  }
  function worldScale(o: T.Object3D) {
    const s = new T.Vector3();
    o.updateWorldMatrix(true, false);
    o.matrixWorld.decompose(new T.Vector3(), new T.Quaternion(), s);
    return s.x || 1;
  }
  function detach() {
    sword.removeFromParent();
    owner = null;
    bones = {};
  }
  const qw = new T.Quaternion(),
    qr = new T.Quaternion(),
    qd = new T.Quaternion();
  function twist(bone: T.Object3D, angle: number) {
    if (!bone) return;
    bone.quaternion.multiply(q.setFromEuler(e.set(0, angle, 0)));
  }
  /** Rotate a bone about axes of the character (x left, y up, z forward). */
  function rot(bone: T.Object3D, x: number, y: number, z: number) {
    if (!bone) return;
    bone.getWorldQuaternion(qw);
    owner!.getWorldQuaternion(qr);
    q.setFromEuler(e.set(x, y, z, "YXZ"));
    // delta in bone space = qw^-1 * qr * R * qr^-1 * qw
    qd.copy(qw)
      .invert()
      .multiply(qr)
      .multiply(q)
      .multiply(qr.invert())
      .multiply(qw);
    bone.quaternion.multiply(qd);
  }

  /**
   * Layer the swing on top of the current animation (call after the mixer).
   * phase 0..1 through the swing, or < 0 for the resting guard.
   */
  function pose(phase: number, evading: boolean) {
    if (!owner) return;
    owner.updateMatrixWorld(true);
    if (phase >= 0) {
      // raise the blade over the right shoulder, then cut down across the body
      const wind = Math.min(1, phase / 0.28),
        cut = Math.max(0, Math.min(1, (phase - 0.28) / 0.3)),
        back = Math.max(0, Math.min(1, (phase - 0.62) / 0.38));
      const ease = (t: number) => t * t * (3 - 2 * t);
      const w = ease(wind) * (1 - ease(cut)),
        c = ease(cut) * (1 - ease(back));
      rot(bones.RightArm, 0.5 * w - 1.25 * c, 0, -2.6 * w - 0.25 * c);
      rot(bones.RightForeArm, -0.9 * w - 0.2 * c, 0, 0);
      twist(bones.RightHand, 1.0 * (1 - w));
      rot(bones.Spine1 ?? bones.Spine, 0.15 * c, -0.45 * w + 0.6 * c, 0);
    } else {
      // relaxed guard: wrist turned so the blade points forward, out and down
      twist(bones.RightHand, 1.0);
    }
    if (evading) rot(bones.Spine, 0.45, 0, 0);
  }

  return {
    attach,
    detach,
    pose,
    get attached() {
      return !!owner;
    },
  };
}
