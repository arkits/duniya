import * as T from "three";
import { reach } from "./feeding.ts";
import { sharedPanels } from "./detail.ts";
import { openRest } from "./hands.ts";

const V = T.Vector3,
  smooth = T.MathUtils.smoothstep;

// Where each fist goes, for the right hand and then the left, on the taller
// scan: both up by the chin, then one thrown while the other stays there.
const GUARD = [new V(-0.1, 1.54, 0.27), new V(0.09, 1.51, 0.33)];
const PUNCH = [new V(-0.04, 1.57, 0.65), new V(0.04, 1.57, 0.65)];
const STANCES = [GUARD, [PUNCH[0], GUARD[1]], [GUARD[0], PUNCH[1]]];
// The resting hand, metres: where the fingers start, the palm side of it and
// the radius they curl round.
const KNUCKLES = 0.892,
  PALM = 0.232,
  CURL = 0.021;

/** The lathi: raised in the guard, then brought down on the player. */
const LATHI = [new V(-0.25, 1, -0.25), new V(0.1, 0.35, 1), new V(-0.2, 1, 0)];

/** Move the two closed hands of a standing scan to successive pairs of targets. */
export function gripFrames(
  rest: T.BufferGeometry,
  female: boolean,
  targets: T.Vector3[][],
) {
  const { position, zone } = rest.attributes,
    open = openRest(rest);
  // reach() is measured on the taller scan.
  const ratio = female ? 1.73 / 1.8595 : 1;
  const v = new V(),
    moved = new V();
  return targets.map((fists) => {
    const frame = sharedPanels(rest);
    frame.morphAttributes = {};
    const arms = fists.map((fist, i) => reach(i ? 1 : -1, fist)),
      p = position.clone();
    for (let i = 0; i < p.count; i++) {
      // Officers carry theirs bent: start from the arm hanging down.
      moved.fromBufferAttribute(open, i).divideScalar(ratio);
      const { x, y } = moved;
      const weight =
        (1 - zone.getZ(i) - zone.getW(i)) *
        smooth(Math.abs(x), 0.142, 0.19) *
        (1 - smooth(y, 1.44, 1.56));
      if (weight < 0.001) continue;
      // Roll the fingers into a fist round the palm, which faces inwards.
      if (y < KNUCKLES) {
        const angle = Math.min(3.1, (KNUCKLES - y) / CURL),
          side = Math.sign(x),
          out = side * x - PALM + CURL;
        moved.x = side * (PALM - CURL + out * Math.cos(angle));
        moved.y = KNUCKLES - Math.max(0.006, out) * Math.sin(angle);
        // They slant forwards at rest.
        moved.z -= 0.45 * (KNUCKLES - y);
      }
      arms[+(x > 0)](moved, 1 - smooth(y, 1.115, 1.25)).multiplyScalar(ratio);
      v.fromBufferAttribute(position, i).lerp(moved, weight);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    frame.setAttribute("position", p);
    frame.deleteAttribute("normal");
    return frame;
  });
}

/**
 * Standing, then guard, right punch and left punch to blend towards. An
 * officer's clothes come in the same frames, as their lathi goes with the hand.
 */
export function fightFrames(
  rest: T.BufferGeometry,
  garment: T.BufferGeometry,
  female = false,
) {
  const bodies = gripFrames(rest, female, STANCES);
  const v = new V();
  const still = sharedPanels(rest);
  still.morphAttributes = {};
  still.deleteAttribute("normal");

  const prop = garment.userData.handProp as
    | { start: number; centre: T.Vector3; axis: T.Vector3 }
    | undefined;
  const turn = new T.Quaternion();
  const clothes =
    prop &&
    STANCES.map((fists, k) => {
      const frame = sharedPanels(garment),
        p = garment.attributes.position.clone();
      turn.setFromUnitVectors(prop.axis, LATHI[k].clone().normalize().negate());
      for (let i = prop.start; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
          .sub(prop.centre)
          .applyQuaternion(turn)
          .add(fists[0]);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      frame.setAttribute("position", p);
      return frame;
    });
  return {
    bodies: [still, ...bodies],
    clothes: clothes && [garment, ...clothes],
  };
}
