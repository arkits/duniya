import * as T from "three";
import { sharedPanels } from "./detail.ts";
import { reach } from "./feeding.ts";
import type { Resident } from "../types/crowd.ts";

const V = T.Vector3;
const smooth = T.MathUtils.smoothstep;
const forwardLean = 0.32,
  seatHeight = 0.87;
// Relative to the taller standing scan. Keep the actual shoe and knee
// positions from each lounge pose, and scale the upper-body reach.
const torsoScale = (female: boolean) => (female ? 1.73 / 1.8595 : 1);
const xAxis = new V(1, 0, 0);
export const shoeCentre = 0.605;
const minDrop = 0.24,
  maxDrop = 0.39;

// The legs come from the bent-knee lounge scan. Move the shoe down to
// the sand, keeping it flat. Solve the new knee on the intersection of
// the thigh and shin arcs in the sagittal plane.
function bend(drop: number, tuck: number, female: boolean) {
  const hipY = 0.1,
    hipZ = female ? -0.02 : -0.065,
    kneeY = 0.418,
    kneeZ = female ? 0.27 : 0.225,
    ankleY = 0.103,
    ankleZ = 0.523;
  const thigh = Math.hypot(kneeY - hipY, kneeZ - hipZ);
  const shin = Math.hypot(kneeY - ankleY, kneeZ - ankleZ);
  const dy = ankleY - drop - hipY,
    dz = ankleZ + 0.015 - tuck - hipZ;
  const d = Math.hypot(dy, dz);
  const angle =
    Math.atan2(dz, dy) -
    Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d));
  const y = hipY + thigh * Math.cos(angle),
    z = hipZ + thigh * Math.sin(angle);
  const upper = angle - Math.atan2(kneeZ - hipZ, kneeY - hipY);
  const lower =
    Math.atan2(z - ankleZ - 0.015 + tuck, y - ankleY + drop) -
    Math.atan2(kneeZ - ankleZ, kneeY - ankleY);
  const shoe = new V();
  return (p: T.Vector3, h: number) => {
    shoe.copy(p);
    shoe.y -= drop;
    shoe.z += 0.015 - tuck;
    const rot = T.MathUtils.lerp(lower, upper, smooth(h, 0.405, 0.565));
    const u = p.y - kneeY,
      v = p.z - kneeZ;
    p.y = y + u * Math.cos(rot) - v * Math.sin(rot);
    p.z = z + v * Math.cos(rot) + u * Math.sin(rot);
    return p.lerp(shoe, 1 - smooth(h, 0.13, 0.27));
  };
}

// Keep the cup and the drinking arm in their original coordinate system.
// The seated pelvis is the pivot for the forward lean of the torso.
export function kerbFrames(
  rest: T.BufferGeometry,
  lounge: T.BufferGeometry,
  tea: T.BufferGeometry,
  seat: "kerb" | "bench" | "benchFemale" = "kerb",
) {
  const { position, zone } = rest.attributes;
  const female = seat === "benchFemale",
    ratio = torsoScale(female);
  const p = new V(),
    leg = new V(),
    hand = new V();
  function key(drop: number, target: T.Vector3, tuck = 0) {
    const lower = bend(drop, tuck, female);
    const left = reach(1, target);
    const frame = sharedPanels(tea);
    frame.morphAttributes = {};
    const result = tea.attributes.position.clone();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) / ratio,
        h = position.getY(i) / ratio;
      const limb = zone.getZ(i) + zone.getW(i);
      p.fromBufferAttribute(result, i);
      const arm =
        (1 - limb) * smooth(x, 0.142, 0.19) * (1 - smooth(h, 1.44, 1.56));
      if (arm > 0.001) {
        hand.fromBufferAttribute(position, i).divideScalar(ratio);
        // The scan's sleeve mask also includes a wrist cuff. Only the
        // elbow should interpolate between the upper arm and forearm.
        p.lerp(
          left(hand, 1 - smooth(h, 1.115, 1.25)).multiplyScalar(ratio),
          arm,
        );
      }
      const weight =
        (1 - smooth(h, 0.93, 1.14)) *
        (1 - (1 - limb) * smooth(Math.abs(x), 0.14, 0.19));
      if (weight > 0.001) {
        leg.fromBufferAttribute(lounge.attributes.position, i);
        lower(leg, h);
        leg.applyAxisAngle(xAxis, -forwardLean);
        leg.y += seatHeight * ratio;
        p.lerp(leg, weight);
      }
      result.setXYZ(i, p.x, p.y, p.z);
    }
    frame.setAttribute("position", result);
    frame.deleteAttribute("normal");
    return frame;
  }
  const knee = new V(0.188, 1.225, 0.393);
  if (seat !== "kerb") {
    // A taller seat needs a deeper bend. The last key draws the ankles
    // back under the knees while the pelvis stays planted on the wall.
    return [
      key(lowSeat, knee, 0.075),
      key(highSeat, knee, 0.075),
      key(lowSeat, new V(0.32, 1.415, 0.475), 0.075),
      key(highSeat, knee, 0.215),
    ];
  }
  return [
    key(minDrop, knee),
    key(maxDrop, knee),
    key(minDrop, new V(0.32, 1.415, 0.475)),
  ];
}

export function sitOnKerb(
  dummy: T.Object3D,
  a: Pick<Resident, "scale">,
  female = false,
) {
  dummy.rotateX(forwardLean);
  dummy.translateY(-seatHeight * a.scale * torsoScale(female));
}

/** Where the sand lies between the lowest and highest seat poses, 0 to 1. */
export function seatDrop(a: Resident) {
  const x = a.x + shoeCentre * a.scale * a.girth * Math.sin(a.yaw),
    z = a.z + shoeCentre * a.scale * a.girth * Math.cos(a.yaw);
  const drop = (a.y + 0.006 - a.site.height(x, z)) / a.scale;
  return T.MathUtils.clamp((drop - minDrop) / (maxDrop - minDrop), 0, 1);
}

const lowSeat = 0.4,
  highSeat = 0.63;
export function benchDrop(lift: number, scale: number) {
  return T.MathUtils.clamp(
    ((lift + 0.006) / scale - lowSeat) / (highSeat - lowSeat),
    0,
    1,
  );
}
