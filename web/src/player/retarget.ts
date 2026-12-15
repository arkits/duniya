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
  return new T.AnimationClip(clip!.name, clip!.duration, tracks);
}
