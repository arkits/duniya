import * as T from "three";
/**
 * World-space retarget with a staggered idle stance. Both rigs must be in their bind/rest
 * pose when this runs. Source track names may carry a prefix (Xbot: "mixamorigHips"); target bones
 * use plain Mixamo names. For every quaternion track:
 *   out = inv(Wt(targetParent)) * Ws(sourceParent) * q * inv(Ws(source)) * Wt(target)
 * where W = world-space rest rotation. The Hips position track is re-expressed in the target
 * parent's space and scaled by the ratio of world-space hip heights.
 */
export function retargetClip(
  clip: T.AnimationClip | null,
  sourceRoot: T.Object3D,
  targetRoot: T.Group,
  prefix = "mixamorig",
) {
  sourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);
  const wq = (o: T.Object3D | null) =>
    o!.getWorldQuaternion(new T.Quaternion());
  const wp = (o: T.Object3D) => o.getWorldPosition(new T.Vector3());
  const tracks = [];
  for (const track of clip!.tracks) {
    const dot = track.name.lastIndexOf(".");
    const srcName = track.name.slice(0, dot),
      prop = track.name.slice(dot + 1);
    const a = sourceRoot.getObjectByName(srcName);
    const b = targetRoot.getObjectByName(
      srcName.replace(prefix, "").replace(/^:/, ""),
    );
    if (!a || !b || !b.isBone) continue;
    if (prop === "quaternion") {
      const left = wq(b.parent).invert().multiply(wq(a.parent));
      const right = wq(a).invert().multiply(wq(b));
      if (clip!.name === "idle" && /(UpLeg|Foot)$/.test(b.name)) {
        // Set the left boot a little ahead and turn the trailing toe out.
        // Undo the stride pitch at the ankle to keep both soles planted.
        const side = b.name.startsWith("Left") ? 1 : -1;
        const angle = b.name.endsWith("UpLeg")
          ? new T.Euler(-side * 0.058, 0, -side * 0.071)
          : new T.Euler(side * 0.058, side < 0 ? -0.17 : -0.06, 0);
        const parent = wq(b.parent);
        const adjustment = new T.Quaternion().setFromEuler(angle);
        left.premultiply(
          parent.clone().invert().multiply(adjustment).multiply(parent),
        );
      }
      const t = track.clone();
      t.name = b.name + ".quaternion";
      const q = new T.Quaternion();
      for (let i = 0; i < t.values.length; i += 4) {
        q.fromArray(t.values, i).premultiply(left).multiply(right);
        q.normalize().toArray(t.values, i);
      }
      tracks.push(t);
    } else if (prop === "position" && srcName.endsWith("Hips")) {
      const ratio = wp(b).y / wp(a).y;
      const sp = new T.Matrix3().setFromMatrix4(a.parent!.matrixWorld);
      const tp = new T.Matrix3().setFromMatrix4(b.parent!.matrixWorld).invert();
      const t = track.clone();
      t.name = b.name + ".position";
      const d = new T.Vector3();
      for (let i = 0; i < t.values.length; i += 3) {
        d.fromArray(t.values, i)
          .sub(a.position)
          .applyMatrix3(sp)
          .multiplyScalar(ratio)
          .applyMatrix3(tp);
        d.add(b.position).toArray(t.values, i);
      }
      // Both clips need the same centre as idle when fading into the
      // jump. Xbot's walk hips are 13 cm behind its running hips.
      if (clip!.name === "walk" || clip!.name === "run") {
        const centerZ = t.values[2] - b.position.z;
        for (let i = 2; i < t.values.length; i += 3) t.values[i] -= centerZ;
      }
      tracks.push(t);
    }
  }
  const result = new T.AnimationClip(clip!.name, clip!.duration, tracks);
  if (result.name === "walk" && targetRoot.getObjectByName("Kabir_Skin"))
    fitKabirWalk(result, targetRoot);
  return result;
}

// Bake the stance into Kabir's copy of Xbot's walk. The mixer can then
// blend it normally with idle and sprint, including in the character lab.
function fitKabirWalk(clip: T.AnimationClip, body: T.Group) {
  const tracks = new Map(clip.tracks.map((track) => [track.name, track]));
  const hips = tracks.get("Hips.position")!;
  const offset = (bone: string) => body.getObjectByName(bone)!.position.clone();
  const up = new T.Vector3(0, 1, 0);
  const forward = new T.Vector3(0, 0, 1);
  const turn = (axis: T.Vector3, angle: number) =>
    new T.Quaternion().setFromAxisAngle(axis, angle);

  // Xbot samples every joint on the same frames. Center the side-to-side
  // shift on the character and keep a little weight transfer over each boot.
  let center = 0;
  for (let i = 0; i < hips.values.length; i += 3) center += hips.values[i];
  center /= hips.times.length;
  for (const [frame, time] of hips.times.entries()) {
    const rotation = (name: string) =>
      new T.Quaternion().fromArray(
        tracks.get(name + ".quaternion")!.values,
        frame * 4,
      );
    const write = (name: string, q: T.Quaternion) =>
      q
        .normalize()
        .toArray(tracks.get(name + ".quaternion")!.values, frame * 4);
    const x = (hips.values[frame * 3] - center) * 0.67;
    hips.values[frame * 3] = x;
    const original = rotation("Hips");
    const angles = new T.Euler().setFromQuaternion(original, "YXZ");
    angles.z *= 0.42;
    const pelvis = new T.Quaternion().setFromEuler(angles);
    write("Hips", pelvis);
    const compensate = pelvis.clone().invert().multiply(original);
    write("Spine", compensate.clone().multiply(rotation("Spine")));

    // Drive the opposite shoulder forward with each step. Counter the
    // extra chest turn at the neck so his gaze stays down the street.
    const swing = 0.095 * Math.sin((2 * Math.PI * time) / clip.duration);
    const twist = turn(up, swing);
    write("Spine2", rotation("Spine2").multiply(twist));
    write("Neck", rotation("Neck").premultiply(twist.invert()));
    for (const side of ["Left", "Right"]) {
      const sign = side === "Left" ? 1 : -1;
      const thigh = side + "UpLeg",
        shin = side + "Leg",
        foot = side + "Foot";
      const upper = original.clone().multiply(rotation(thigh));
      const lower = upper.clone().multiply(rotation(shin));
      const leg = offset(shin)
        .applyQuaternion(upper)
        .add(offset(foot).applyQuaternion(lower));
      // Each ankle follows its own line, 19 cm apart. Rotate about the
      // travel axis to preserve the captured reach and heel strike timing.
      const dx = sign * 0.095 - x - offset(thigh).applyQuaternion(pelvis).x;
      const spread = turn(
        forward,
        Math.atan2(dx, -leg.y) - Math.atan2(leg.x, -leg.y),
      );
      write(thigh, pelvis.clone().invert().multiply(spread).multiply(upper));
      // Undo the spread at the ankle, preserving the sole's ground angle.
      write(
        foot,
        lower
          .clone()
          .invert()
          .multiply(spread.invert())
          .multiply(lower)
          .multiply(rotation(foot)),
      );
      const shoulder = side + "Shoulder";
      write(
        shoulder,
        rotation(shoulder).premultiply(turn(forward, sign * 0.047)),
      );
    }
  }
}
