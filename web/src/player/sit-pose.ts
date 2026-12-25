// Sitting on the bench of a train, on top of the animation: hips back and down
// onto the seat over feet that stay where they are, hands on the thighs.
import type { createArmRig } from "./arm-rig.ts";

/** m from the feet back to the seat. */
export const LAP = 0.4;
const HIPS = 0.13; // m from a seat up to the joints of the hips

export function sitPose(
  rig: ReturnType<typeof createArmRig>,
  /** m from the floor to the seat. */
  seat: number,
  /** m from the floor to the hips of whoever stands on it. */
  hip: number,
  /** s, for the breath and the sway of the coach. */
  time: number,
) {
  rig.begin();
  rig.stance(rig.local(0, seat + HIPS - hip, -LAP), 0, 1);
  rig.lean(0.04 + 0.012 * Math.sin(time * 1.7));
  for (const [side, out] of [
    ["Left", -1],
    ["Right", 1],
  ] as const) {
    const knee = rig.hip(side).add(rig.local(0.03 * out, 0.11, 0.3));
    rig.reach(side, knee, rig.local(out, -0.4, -0.6));
  }
  rig.end(1);
}
