import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { getUp } from "../physics/get-up.ts";
import { pieces, ragdoll, standingJoints, sweep } from "../physics/ragdoll.ts";
import { restFor } from "./hands.ts";
import { bend, bind } from "./skin.ts";
import type { BufferGeometry } from "three";
import type {
  CrowdModel,
  PoseBatch,
  ShotHit,
  ThrownPose,
} from "../types/crowd.ts";

// Joints of another baked pose: carry each rest joint along with the skin
// around it. The frames share their vertices.
export function bakedJoints(
  { frames, height }: { frames: BufferGeometry[]; height: number },
  pose: number,
) {
  const from = restFor(frames, pose),
    to = frames[pose].attributes.position;
  const joints = standingJoints(height),
    reach = 2 * (0.03 * height) ** 2;
  // Worked out as somebody first falls in that pose, in the thick of it:
  // thousands of vertices for each joint, so read them once.
  const count = from.count,
    at = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    at[i * 3] = from.getX(i);
    at[i * 3 + 1] = from.getY(i);
    at[i * 3 + 2] = from.getZ(i);
  }
  const moved = new Vector3(),
    by = new Vector3();
  for (const joint of Object.values(joints)) {
    const { x, y, z } = joint;
    let total = 0;
    moved.set(0, 0, 0);
    for (let i = 0; i < count; i++) {
      const dx = at[i * 3] - x,
        dy = at[i * 3 + 1] - y,
        dz = at[i * 3 + 2] - z,
        d = dx * dx + dy * dy + dz * dz;
      if (d > 5 * reach) continue;
      const w = Math.exp(-d / reach);
      total += w;
      by.set(
        to.getX(i) - at[i * 3],
        to.getY(i) - at[i * 3 + 1],
        to.getZ(i) - at[i * 3 + 2],
      );
      moved.addScaledVector(by, w);
    }
    joint.addScaledVector(moved, 1 / total);
  }
  return joints;
}

/** A rigid thing in the hand: its grip, and its ends along the axis. */
interface HandProp {
  centre: Vector3;
  axis: Vector3;
  bottom: number;
  top: number;
  radius: number;
  start: number; // first vertex
}

// Rotate a rigid hand prop about the palm when its end meets the floor.
// The height-based limb weights below would bend it around the knee.
function handTransform(prop: HandProp, forearm: Matrix4) {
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
// Only a fallen resident leaves the shared batch, for one of their own.
// shot (optional): { point, dx, dz, power } in the resident's own frame
// (scan units, +z the way they face): see physics/ragdoll.ts.
// pose (optional): the joints to fall from and which way, { start, lift, dx,
// dz, shove }, when it is not straight back from standing.
export function createFall(
  model: CrowdModel,
  speed: number,
  makeBatch: (body: BufferGeometry, garment: BufferGeometry) => PoseBatch,
  shot: ShotHit | null | undefined = null,
  pose: ThrownPose = {},
) {
  const { height } = model,
    rest = standingJoints(height);
  const doll = shot
    ? ragdoll(rest, shot.dx, shot.dz, speed, shot, pose)
    : ragdoll(rest, pose.dx ?? 0, pose.dz ?? -1, speed, null, pose);
  const body = model.frames[0],
    garment = model.garments[0];
  const batch = makeBatch(body.clone(), garment.clone());
  const limp = sweep(doll);
  const prop: HandProp | undefined = garment.userData.handProp;
  const p = new Vector3(),
    n = new Vector3();
  function carry(prop: HandProp, forearm: Matrix4) {
    const { position, normal } = batch.cloth.geometry.attributes;
    const m = handTransform(prop, forearm);
    for (let i = prop.start; i < position.count; i++) {
      p.fromBufferAttribute(garment.attributes.position, i).applyMatrix4(m);
      n.fromBufferAttribute(garment.attributes.normal, i).transformDirection(m);
      position.setXYZ(i, p.x, p.y, p.z);
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }
  let time = 0,
    stale = true, // moved since it was last drawn
    bent = false, // at least once
    rising: ReturnType<typeof getUp> | null = null,
    points = limp.points;
  const skull = new Matrix4();
  return {
    batch,
    /** Moves anything worn on the standing head along with the drawn one. */
    skull,
    /** Joint positions in the resident's frame (scan units). */
    get points() {
      return points;
    },
    /** Whether the simulation says where the body goes. */
    get loose() {
      return !!doll.world;
    },
    /** Jump to where the fall ends (a body found already lying there). */
    settle() {
      const v = doll.velocity();
      for (; time < 2.55; time += 1 / 60) limp.step(1 / 60, v);
    },
    dispose: doll.dispose,
    /**
     * Fall on for dt. `velocity` (the resident's frame, scan units) is what the
     * world has left them with; it comes back as what the fall makes of it.
     */
    fall(dt: number, velocity: Vector3) {
      if (!doll.world || rising) return;
      time += dt;
      limp.step(dt, velocity);
      stale = true;
    },
    /**
     * Get up, t from 0 to 1. Returns how far to turn the resident before the
     * first of these is drawn.
     */
    rise(t: number) {
      let turn = 0;
      if (!rising) {
        doll.dispose();
        rising = getUp(rest, points);
        turn = rising.yaw;
      }
      points = rising.pose(t);
      stale = true;
      return turn;
    },
    /**
     * Bends the meshes to where the fall has got to, if they will be seen.
     * @param later leave them for now, unless they never were
     */
    pose(later = false) {
      if (!stale || (later && bent)) return;
      stale = false;
      bent = true;
      const now = pieces(rest, points);
      skull.copy(now.head);
      bend(body, batch.mesh.geometry, bind(body, height), now);
      const cloth = batch.cloth.geometry;
      bend(garment, cloth, bind(garment, height), now, prop?.start);
      if (prop) carry(prop, now.RFore);
    },
  };
}
