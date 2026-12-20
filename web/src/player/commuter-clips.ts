// The gait of everyone on the commuter's skeleton: pedestrians, constables,
// commandos and soldiers.
import * as T from "three";

// Convert the source skeleton's local rotations through both world-space rest poses.
function retarget(
  clip: T.AnimationClip,
  source: T.Object3D,
  target: T.Object3D,
) {
  const tracks: T.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    const [name, type] = track.name.split("."),
      a = source.getObjectByName(name),
      b = target.getObjectByName(name.replace("mixamorig", ""));
    if (!a || !b) continue;
    const t = track.clone();
    t.name = b.name + "." + type;
    if (type === "quaternion") {
      const rot = (o: T.Object3D) => o.getWorldQuaternion(new T.Quaternion());
      // The new skin binds in an A pose. Align upper arms with the motion rig's T pose.
      const bind = (bone: T.Object3D) => {
        const q = rot(bone);
        if (/(Left|Right)(Arm|ForeArm|Hand)/.test(bone.name))
          q.premultiply(
            new T.Quaternion().setFromAxisAngle(
              new T.Vector3(0, 0, 1),
              bone.name.startsWith("Left") ? 1.04 : -1.04,
            ),
          );
        if (
          clip.name === "idle" &&
          /(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(bone.name)
        )
          q.premultiply(
            new T.Quaternion().setFromAxisAngle(
              new T.Vector3(0, 0, 1),
              bone.name.startsWith("Left") ? -0.13 : 0.13,
            ),
          );
        return q;
      };
      const left = bind(b.parent!).invert().multiply(rot(a.parent!)),
        right = rot(a).invert().multiply(bind(b));
      for (let i = 0; i < t.values.length; i += 4)
        new T.Quaternion()
          .fromArray(t.values, i)
          .premultiply(left)
          .multiply(right)
          .normalize()
          .toArray(t.values, i);
    } else if (type === "position" && name.endsWith("Hips")) {
      for (let i = 0; i < t.values.length; i += 3) {
        const v = new T.Vector3(t.values[i], t.values[i + 1], a.position.z)
          .sub(a.position)
          .applyQuaternion(a.parent!.getWorldQuaternion(new T.Quaternion()))
          .applyQuaternion(
            b.parent!.getWorldQuaternion(new T.Quaternion()).invert(),
          );
        v.multiplyScalar(b.position.length() / a.position.length())
          .add(b.position)
          .toArray(t.values, i);
      }
    } else continue;
    tracks.push(t);
  }
  return new T.AnimationClip(clip.name, clip.duration, tracks);
}

/**
 * How fast to play the walk or the run of `duration` s at `pace` m/s, so that
 * the planted foot stays where it is. Only a sprint outgrows the run's stride.
 */
export function cadence(running: boolean, pace: number, duration: number) {
  const { lerp, smoothstep } = T.MathUtils;
  const stride = running ? lerp(2.62, 3.2, smoothstep(pace, 3.5, 5.5)) : 1.44;
  // Nobody runs in slow motion.
  return Math.max(running ? 0.8 : 0, (pace * duration) / stride);
}

/** Idle, walk and run, for an A-posed commuter at rest. */
export function commuterClips(
  commuter: T.Object3D,
  motions: { scene: T.Object3D; animations: T.AnimationClip[] },
) {
  return ["idle", "walk", "run"].map((name) =>
    retarget(
      T.AnimationClip.findByName(motions.animations, name)!,
      motions.scene,
      commuter,
    ),
  );
}
