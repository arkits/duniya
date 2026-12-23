// The scanned constables of the Gateway as skinned figures, for when they
// have to run, fight and make arrests. crowd.ts draws them as instances of
// baked poses; here the same scan, uniform, cap and lathi are bound to the
// commuter's skeleton, so the gait, ragdolls and arm rig all work on them.
//
//   const model = constableModel(policeScan, commuter.scene)
//   const root = cloneFigure(model.scene)
//   dressConstable(root, policeScan)
//   matchResident(root, agent)               the same person as in the crowd
//   root.userData.lathi      { axis, grip } in the right hand's space
import * as T from "three";
import { patchShader, type Edit } from "../render/patch-shader.ts";
import { cloneFigure } from "../player/clone-figure.ts";
import { bodyRadius } from "./body-types.ts";
import { dress, stature, styleResident } from "./crowd-outfits.ts";
import { chooseFace } from "./faces.ts";
import { rotate } from "../player/limb.ts";
import type { Agent, CrowdModel } from "../types/crowd.ts";
import type { Model } from "../types/people.ts";

const { smoothstep } = T.MathUtils;
const V = T.Vector3;
/** Pieces of the garment mesh (crowd.ts): the cap and the lathi. */
const CAP = 3,
  LATHI = 6;

// Joints of the standing scan, metres, for the character's right (-x) and
// left arm. The right one is bent to carry the lathi (lathi.ts). The trunk and
// the legs stand where the commuter's do.
const ARMS = {
  Right: [
    [-0.172, 1.472, -0.004],
    [-0.205, 1.2, 0.01],
    [-0.241, 1.02, 0.216],
  ],
  Left: [
    [0.172, 1.472, -0.004],
    [0.205, 1.2, 0.012],
    [0.233, 0.965, 0.128],
  ],
} as const;

const bone = (root: T.Object3D, name: string) => root.getObjectByName(name)!;

/** Turns and moves the arms of a skeleton at rest to where the scan's are. */
function bindArms(root: T.Object3D) {
  const rest = new Map<T.Object3D, T.Quaternion>();
  for (const [side, joints] of Object.entries(ARMS)) {
    const chain = ["Arm", "ForeArm", "Hand"].map((n) => bone(root, side + n)),
      points = joints.map((p) => new V(...p));
    for (const b of chain) rest.set(b, b.quaternion.clone());
    // Bones lie along their own +y.
    for (const [i, b] of chain.entries()) {
      b.position.copy(b.parent!.worldToLocal(points[i].clone()));
      b.updateMatrixWorld(true);
      const along = new V(0, 1, 0).applyQuaternion(
          b.getWorldQuaternion(new T.Quaternion()),
        ),
        // The scan's hands carry on the line of the forearm.
        want = points[i < 2 ? i + 1 : 2]
          .clone()
          .sub(points[i < 2 ? i : 1])
          .normalize();
      rotate(b, new T.Quaternion().setFromUnitVectors(along, want));
      b.updateMatrixWorld(true);
    }
  }
  root.updateMatrixWorld(true);
  return () => {
    for (const [b, q] of rest) b.quaternion.copy(q);
    root.updateMatrixWorld(true);
  };
}

/** Skin weights for the standing scan, from the joints around each vertex. */
function weigh(body: T.BufferGeometry, bones: T.Bone[]) {
  const { position: p, patternPoint, zone } = body.attributes;
  const index = (name: string) => bones.findIndex((b) => b.name === name);
  const joints = new Uint16Array(p.count * 4),
    weights = new Float32Array(p.count * 4);
  const q = new V(),
    rest = new V();
  const arms = Object.entries(ARMS).map(([side, j]) => {
    const [shoulder, elbow, wrist] = j.map((v) => new V(...v)),
      upper = elbow.clone().sub(shoulder).normalize(),
      fore = wrist.clone().sub(elbow).normalize();
    return { side, elbow, wrist, fore, fold: upper.add(fore).normalize() };
  });
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    rest.fromBufferAttribute(patternPoint, i);
    const w = new Map<string, number>();
    const put = (name: string, k: number) =>
      k > 1e-4 && w.set(name, (w.get(name) ?? 0) + k);
    const out = Math.abs(rest.x),
      right = rest.x < 0,
      side = right ? "Right" : "Left";
    // Below the armpit the sleeves and hands are known; above it they run
    // into the shoulder.
    const bare =
      1 - (zone.getX(i) % 2) - zone.getY(i) - zone.getZ(i) - zone.getW(i) > 0.5;
    const sleeve =
      rest.y < 1.39 &&
      (zone.getY(i) > 0.5 || (bare && rest.y < 1.02 && out > 0.17));
    const shoulder =
      smoothstep(out, 0.112, 0.196) * smoothstep(rest.y, 1.26, 1.4);
    const arm = sleeve
      ? T.MathUtils.lerp(1, shoulder, smoothstep(rest.y, 1.25, 1.39))
      : shoulder;
    if (arm > 0) {
      const a = arms[+!right];
      const fore = smoothstep(q.clone().sub(a.elbow).dot(a.fold), -0.05, 0.05),
        hand = smoothstep(q.clone().sub(a.wrist).dot(a.fore), -0.035, 0.012);
      put(side + "Arm", arm * (1 - fore));
      put(side + "ForeArm", arm * fore * (1 - hand));
      put(side + "Hand", arm * fore * hand);
    }
    const trunk = 1 - arm;
    // Legs up to the hip, then one spine joint after another. The chin hangs
    // below the joint of the head it belongs to.
    const thigh = 1 - smoothstep(rest.y, 0.87, 1.03),
      y = rest.y + 0.45 * Math.max(0, rest.z - 0.045) * +(rest.y > 1.56);
    if (thigh > 0) {
      const leg = 1 - smoothstep(rest.y, 0.51, 0.625),
        foot = 1 - smoothstep(rest.y, 0.09, 0.165),
        toe = foot * smoothstep(rest.z, 0.065, 0.12),
        across = rest.y > 0.8 ? smoothstep(rest.x, -0.025, 0.025) : +!right;
      for (const [name, share] of [
        ["Right", 1 - across],
        ["Left", across],
      ] as const) {
        const k = trunk * thigh * share;
        put(name + "UpLeg", k * (1 - leg));
        put(name + "Leg", k * leg * (1 - foot));
        put(name + "Foot", k * leg * (foot - toe));
        put(name + "ToeBase", k * leg * toe);
      }
    }
    const spine = [
      ["Hips", 0],
      ["Spine", smoothstep(y, 1.03, 1.13)],
      ["Spine1", smoothstep(y, 1.16, 1.28)],
      ["Spine2", smoothstep(y, 1.29, 1.42)],
      ["Neck", smoothstep(y, 1.5, 1.575)],
      ["Head", smoothstep(y, 1.585, 1.645)],
    ] as const;
    for (const [k, [name, from]] of spine.entries()) {
      const share =
        trunk * (1 - thigh) * ((k ? from : 1) - (spine[k + 1]?.[1] ?? 0));
      const collar =
        name === "Spine2"
          ? 0.6 * smoothstep(out, 0.05, 0.14) * smoothstep(y, 1.38, 1.47)
          : 0;
      put(name, share * (1 - collar));
      put(side + "Shoulder", share * collar);
    }
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4),
      total = top.reduce((sum, [, k]) => sum + k, 0);
    for (const [k, [name, share]] of top.entries()) {
      joints[4 * i + k] = index(name);
      weights[4 * i + k] = share / total;
    }
  }
  return [
    new T.BufferAttribute(joints, 4),
    new T.BufferAttribute(weights, 4),
  ] as const;
}

/** One piece of the garment mesh on its own, fixed to one bone. */
function rigid(source: T.BufferGeometry, piece: number, joint: number) {
  const { gAttr } = source.attributes,
    from: number[] = [],
    to = new Map<number, number>(),
    index: number[] = [];
  for (const i of source.index!.array) {
    if (gAttr.getX(i) !== piece) continue;
    if (!to.has(i)) {
      to.set(i, from.length);
      from.push(i);
    }
    index.push(to.get(i)!);
  }
  const g = new T.BufferGeometry();
  for (const name of ["position", "normal", "gAttr", "capRest"]) {
    const a = source.attributes[name],
      copy = new T.BufferAttribute(
        new Float32Array(from.length * a.itemSize),
        a.itemSize,
      );
    for (const [k, i] of from.entries())
      for (let c = 0; c < a.itemSize; c++)
        copy.setComponent(k, c, a.getComponent(i, c));
    g.setAttribute(name, copy);
  }
  const joints = new Uint16Array(from.length * 4),
    weights = new Float32Array(from.length * 4);
  for (let i = 0; i < from.length; i++) {
    joints[4 * i] = joint;
    weights[4 * i] = 1;
  }
  g.setAttribute("skinIndex", new T.BufferAttribute(joints, 4));
  g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
  g.setIndex(index);
  return g;
}

/** Shared by every constable: cloneFigure() it, then dressConstable(). */
export function constableModel(scan: CrowdModel, commuter: T.Object3D): Model {
  const figure = cloneFigure(commuter),
    drop: T.Object3D[] = [];
  let bones: T.Bone[] = [];
  figure.traverse((o) => {
    if (o.isSkinnedMesh) bones = o.skeleton.bones as T.Bone[];
    if (o.isMesh) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  figure.updateMatrixWorld(true);
  const standUp = bindArms(figure);

  const source = scan.frames[0],
    body = new T.BufferGeometry();
  body.setIndex(source.index);
  for (const name of ["position", "normal", "uv", "zone", "patternPoint"])
    body.setAttribute(name, source.attributes[name]);
  const [skinIndex, skinWeight] = weigh(source, bones);
  body.setAttribute("skinIndex", skinIndex);
  body.setAttribute("skinWeight", skinWeight);

  const garment = scan.garments[0],
    joint = (name: string) => bones.findIndex((b) => b.name === name),
    skeleton = new T.Skeleton(bones),
    scene = new T.Group();
  scene.add(figure);
  for (const [name, geometry, material] of [
    ["Constable", body, scan.mat],
    ["Constable cap", rigid(garment, CAP, joint("Head")), scan.gMat],
    ["Constable lathi", rigid(garment, LATHI, joint("RightHand")), scan.gMat],
  ] as const) {
    const mesh = new T.SkinnedMesh(geometry, material);
    mesh.name = name;
    figure.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton);
  }
  // Where the lathi sits in the hand that holds it.
  const { centre, axis } = garment.userData.handProp as {
    centre: T.Vector3;
    axis: T.Vector3;
  };
  const hand = bone(figure, "RightHand"),
    turn = hand.getWorldQuaternion(new T.Quaternion()).invert();
  scene.userData.lathi = {
    // Towards the long end.
    axis: axis.clone().negate().applyQuaternion(turn).toArray(),
    grip: hand.worldToLocal(centre.clone()).toArray(),
  };
  standUp();
  return { scene };
}

// crowd.ts keeps each person's look in per-instance attributes. Here they are
// uniforms of the person's own materials.
const LOOK = ["oBottom", "oDrape", "oStyle", "oExtra", "oBuild", "oPose"];
type Look = Record<string, T.Vector4 | T.Color>;
const asUniforms: Edit[] = [
  [new RegExp(`attribute vec4 (${LOOK.join("|")});`, "g"), "uniform vec4 $1;"],
];
function solo<M extends T.Material>(source: M, look: Look, edits: Edit[][]): M {
  const mat = source.clone() as M;
  mat.onBeforeCompile = (s, renderer) => {
    source.onBeforeCompile.call(source, s, renderer);
    for (const name of LOOK) s.uniforms[name] = { value: look[name] };
    s.uniforms.kitTop = { value: look.kitTop };
    s.vertexShader = patchShader(s.vertexShader, ...asUniforms, ...edits[0]);
    s.fragmentShader = patchShader(s.fragmentShader, ...edits[1]);
  };
  mat.customProgramCacheKey = () => source.customProgramCacheKey() + "-solo";
  return mat;
}
// The shirt's colour comes with the instance, as does the place whose wind
// moves a shawl.
const SHIRT: Edit[][] = [
  [],
  [
    ["#include <common>", "#include <common>\nuniform vec3 kitTop;"],
    [/vColor\.rgb/g, "kitTop"],
  ],
];
const PLACE: Edit[][] = [
  [[/instanceMatrix\[3\]\.xyz/g, "modelMatrix[3].xyz"]],
  [],
];
const PLAIN: Edit[][] = [[], []];

let drawn = 0;
/** Gives a copy of the model its own face, build and uniform. */
export function dressConstable(
  root: T.Object3D,
  scan: CrowdModel,
  rnd: () => number = Math.random,
) {
  const o = dress(rnd, { role: "police", kits: [drawn++ % 3] }),
    seed = rnd();
  const face = chooseFace(false, false, (drawn * 0.618034) % 1);
  // Fit enough to run somebody down.
  const build = styleResident(o, seed, {
    child: false,
    female: false,
    role: "police",
  }).map((k) => 0.5 * k);
  const four = (hex: number, w: number) => {
    const { r, g, b } = new T.Color(hex);
    return new T.Vector4(r, g, b, w);
  };
  const look = {
    kitTop: new T.Color(o.top),
    oBottom: four(o.bottom, o.skin),
    oDrape: four(o.drape, 0),
    oStyle: new T.Vector4(o.mask, o.pattern, o.sleeve, o.shoe),
    oExtra: new T.Vector4(0, 0, seed, 0),
    oBuild: new T.Vector4(...(build as [number, number, number, number])),
    // Face, pitch, twist, and -2 for a pose that is left alone.
    oPose: new T.Vector4(face, 0, 0, -2),
  };
  root.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    const worn = m.name !== "Constable";
    m.material = worn
      ? solo(scan.gMat, look, PLACE)
      : solo(scan.mat, look, SHIRT);
    m.customDepthMaterial = worn
      ? solo(scan.gDepth, look, PLACE)
      : solo(scan.depth, look, PLAIN);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.always = true;
  });
  // Not the shortest recruits.
  const height = Math.max(1.68, stature(rnd, false, false));
  root.scale.setScalar(height / scan.height);
  Object.assign(root.userData, {
    radius: bodyRadius(build, false),
    officer: true,
    look,
  });
}

/** Makes a dressed copy look like a constable who was part of the crowd. */
export function matchResident(root: T.Object3D, agent: Agent) {
  const { look } = root.userData,
    { top, a, b, c } = agent.look3;
  look.kitTop.copy(top);
  look.oBottom.fromArray(a);
  look.oDrape.fromArray(b);
  look.oStyle.fromArray(c);
  look.oExtra.set(0, agent.extra[1], agent.extra[2], 0);
  look.oBuild.fromArray(agent.build);
  look.oPose.x = agent.portraitId;
  root.scale.setScalar(agent.scale);
  root.userData.radius = agent.radius;
}
