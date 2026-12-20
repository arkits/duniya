// The scans were baked with a walk only. Their run is the player's: eight keys
// of it (run-keys.ts) turn the rigid pieces that a fall bends a resident by
// (skin.ts), with the pelvis, the chest and the feet turning on their own.
import * as T from "three";
import { standingJoints } from "../physics/ragdoll.ts";
import { RUN_KEYS, type RunKey } from "./run-keys.ts";
import { bind, NAMES, REACH } from "./skin.ts";

const ramp = T.MathUtils.smoothstep;
const V = T.Vector3;

/** Each piece, what it hangs from and the joint it turns about. */
const CHAIN: [string, string, string][] = [
  ["chest", "pelvis", "waist"],
  ["head", "chest", "neck"],
  ...["R", "L"].flatMap((s): [string, string, string][] => [
    [s + "Arm", "chest", s + "Shoulder"],
    [s + "Fore", s + "Arm", s + "Elbow"],
    [s + "Thigh", "pelvis", s + "Hip"],
    [s + "Shin", s + "Thigh", s + "Knee"],
    [s + "Foot", s + "Shin", s + "Ankle"],
  ]),
];

function piecesAt({ hips, turns }: RunKey, height: number, loaded: boolean) {
  const joints = standingJoints(height);
  joints.waist = new V(0, 0.59 * height, 0);
  const out: Record<string, T.Matrix4> = {};
  const put = (name: string, turn: string, joint: T.Vector3, to: T.Vector3) => {
    const q = new T.Quaternion().fromArray(turns[turn]).normalize();
    out[name] = new T.Matrix4()
      .makeRotationFromQuaternion(q)
      .setPosition(to.clone().sub(joint.clone().applyQuaternion(q)));
  };
  const { y } = joints.hips;
  put(
    "pelvis",
    "pelvis",
    joints.hips,
    new V(hips[0] * y, (1 + hips[1]) * y, 0),
  );
  for (const [name, parent, at] of CHAIN)
    put(
      name,
      // An arm that carries something stays bent as it was.
      loaded && name === "RFore" ? "RArm" : name,
      joints[at],
      joints[at].clone().applyMatrix4(out[parent]),
    );
  return out;
}

/**
 * A standing scan, or its clothes, in each key of the run. Vertices from
 * `held` on are in the right hand, which then keeps its grip.
 */
export function runningKeys(
  geometry: T.BufferGeometry,
  height: number,
  { loaded = false, held = Infinity } = {},
) {
  const { position, zone } = geometry.attributes;
  const { piece, weight } = bind(geometry, height);
  const p = new V(),
    part = new V(),
    sum = new V();
  return RUN_KEYS.map((key) => {
    const pieces = piecesAt(key, height, loaded);
    const out = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      const h = p.y / height;
      sum.set(0, 0, 0);
      const pull = (name: string, w: number) => {
        if (w) sum.addScaledVector(part.copy(p).applyMatrix4(pieces[name]), w);
      };
      if (i >= held) pull("RFore", 1);
      else
        for (let k = i * REACH; k < (i + 1) * REACH && weight[k]; k++) {
          const name = NAMES[piece[k]],
            w = weight[k];
          if (name === "trunk") {
            const chest = ramp(h, 0.53, 0.68);
            pull("chest", w * chest);
            pull("pelvis", w * (1 - chest));
          } else if (zone && name.endsWith("Shin")) {
            const foot = 1 - ramp(h, 0.042, 0.072);
            pull(name[0] + "Foot", w * foot);
            pull(name, w * (1 - foot));
          } else pull(name, w);
        }
      sum.toArray(out, 3 * i);
    }
    return out;
  });
}
