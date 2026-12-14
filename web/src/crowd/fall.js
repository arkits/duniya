import { MathUtils, Vector3 } from "three";
import { ragdoll, standingJoints, segment } from "../physics/ragdoll.js";

const ramp = MathUtils.smoothstep;
// The baked scans have no skeleton at runtime. Only a fallen resident
// leaves the shared batch. Bind its scan and clothing to the same links.
export function createFall(model, speed, makeBatch) {
  const { height } = model,
    rest = standingJoints(height);
  const doll = ragdoll(rest, 0, -1, speed);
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
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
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
  return {
    batch,
    update(dt, remaining) {
      if (time > 2.6 && remaining > 0.85) return;
      time += dt;
      doll.step(dt);
      const weight = ramp(remaining, 0, 0.85);
      const matrix = (a, b) => segment(doll, a, b, weight);
      const torso = matrix("hips", "neck"),
        head = matrix("neck", "head");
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
