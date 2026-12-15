import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { ragdoll, standingJoints, segment } from "../physics/ragdoll.js";

const ramp = MathUtils.smoothstep;

// Joints of another baked pose: carry each rest joint along with the skin
// around it. The frames share their vertices.
export function bakedJoints({ frames, height }, pose) {
  const from = frames[0].attributes.position,
    to = frames[pose].attributes.position;
  const joints = standingJoints(height),
    reach = 2 * (0.03 * height) ** 2;
  const p = new Vector3(),
    q = new Vector3(),
    moved = new Vector3();
  for (const joint of Object.values(joints)) {
    let total = 0;
    moved.set(0, 0, 0);
    for (let i = 0; i < from.count; i++) {
      const d = p.fromBufferAttribute(from, i).distanceToSquared(joint);
      if (d > 5 * reach) continue;
      const w = Math.exp(-d / reach);
      total += w;
      moved.addScaledVector(q.fromBufferAttribute(to, i).sub(p), w);
    }
    joint.addScaledVector(moved, 1 / total);
  }
  return joints;
}

// Rotate a rigid hand prop about the palm when its end meets the floor.
// The height-based limb weights below would bend it around the knee.
function handTransform(prop, forearm) {
  const { centre, axis, bottom, top, radius } = prop;
  const palm = centre.clone().applyMatrix4(forearm);
  palm.y = Math.max(radius, palm.y);
  const from = axis.clone().transformDirection(forearm);
  const y = MathUtils.clamp(
    from.y,
    (radius - palm.y) / top,
    (radius - palm.y) / bottom,
  );
  const to = new Vector3(from.x, 0, from.z);
  if (to.lengthSq() < 1e-12) to.x = 1;
  to.setLength(Math.sqrt(Math.max(0, 1 - y * y)));
  to.y = y;
  const rot = new Quaternion().setFromUnitVectors(from, to);
  const m = forearm.clone().setPosition(0, 0, 0);
  m.premultiply(forearm.clone().makeRotationFromQuaternion(rot));
  return m.setPosition(palm.sub(centre.clone().applyMatrix4(m)));
}
// The baked scans have no skeleton at runtime. Only a fallen resident
// leaves the shared batch. Bind its scan and clothing to the same links.
// shot (optional): { point, dx, dz, power } in the resident's own frame
// (scan units, +z the way they face): see physics/ragdoll.js.
// pose (optional): { start, lift, dx, dz } when they were not standing.
export function createFall(model, speed, makeBatch, shot = null, pose = {}) {
  const { height } = model,
    rest = standingJoints(height);
  const doll = shot
    ? ragdoll(rest, shot.dx, shot.dz, speed, shot, pose)
    : ragdoll(rest, pose.dx ?? 0, pose.dz ?? -1, speed, null, pose);
  const body = model.frames[0],
    garment = model.garments[0];
  const batch = makeBatch(body.clone(), garment.clone());
  const p = new Vector3(),
    q = new Vector3(),
    r = new Vector3();
  function deform(src, dst, torso, head, limbs) {
    const pos = src.attributes.position,
      zone = src.attributes.zone;
    const out = dst.attributes.position;
    const prop = src.userData.handProp;
    const carry = prop && handTransform(prop, limbs[0][1]);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (carry && i >= prop.start) {
        p.applyMatrix4(carry);
        out.setXYZ(i, p.x, p.y, p.z);
        continue;
      }
      const h = p.y / height,
        x = Math.abs(p.x) / height;
      const [arm, fore, thigh, shin] = limbs[+(p.x > 0)];
      q.copy(p).applyMatrix4(torso);
      if (h > 0.8) q.lerp(r.copy(p).applyMatrix4(head), ramp(h, 0.81, 0.88));
      else {
        const hand = zone
          ? ramp(x, 0.082, 0.112) *
            ramp(h, 0.37, 0.44) *
            (1 - ramp(h, 0.71, 0.81))
          : 0;
        const leg =
          (zone ? zone.getZ(i) + zone.getW(i) : 1) * (1 - ramp(h, 0.47, 0.56));
        if (leg > 0 || hand > 0) {
          const upper = hand > leg ? arm : thigh,
            lower = hand > leg ? fore : shin;
          const mix = hand > leg ? ramp(h, 0.6, 0.69) : ramp(h, 0.23, 0.34);
          r.copy(p).applyMatrix4(upper);
          p.applyMatrix4(lower).lerp(r, mix);
          q.lerp(p, Math.min(1, Math.max(hand, leg)));
        }
      }
      out.setXYZ(i, q.x, Math.max(0, q.y), q.z);
    }
    out.needsUpdate = true;
    dst.computeVertexNormals();
  }
  let time = 0;
  const skull = new Matrix4();
  return {
    batch,
    /** Moves anything worn on the standing head along with the drawn one. */
    skull,
    /** Simulated joint positions in the resident's frame (scan units). */
    points: doll.points,
    /** Jump to where the fall ends (a body found already lying there). */
    settle() {
      for (; time < 2.55; time += 1 / 60) doll.step(1 / 60);
    },
    update(dt, remaining) {
      if (time > 2.6 && remaining > 0.85) return;
      time += dt;
      doll.step(dt);
      const weight = ramp(remaining, 0, 0.85);
      const matrix = (a, b) => segment(doll, a, b, weight);
      const torso = matrix("hips", "neck"),
        head = matrix("neck", "head");
      skull.copy(head);
      const limbs = ["R", "L"].map((s) => [
        matrix(s + "Shoulder", s + "Elbow"),
        matrix(s + "Elbow", s + "Wrist"),
        matrix(s + "Hip", s + "Knee"),
        matrix(s + "Knee", s + "Ankle"),
      ]);
      deform(body, batch.mesh.geometry, torso, head, limbs);
      deform(garment, batch.cloth.geometry, torso, head, limbs);
    },
  };
}
