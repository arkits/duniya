// The rigs from scripts/strays.py face +Z. Below the back joint the axes
// are Blender's: Y points towards the tail, Z up.
import { MathUtils } from "three";
import type { Object3D } from "three";

const { sin, cos, PI, atan2, acos } = Math;
const { clamp, damp } = MathUtils;

// Solve in the sagittal plane. Elbows point back, stifles forward.
// Read lengths and rest angles straight off the exported skeleton.
function leg(upper: Object3D, front: boolean) {
  const shin = upper.children[0],
    paw = shin.children[0],
    a = shin.position,
    b = paw.position,
    l = a.length(),
    m = b.length(),
    hip = atan2(a.y, -a.z),
    ankle = atan2(b.y, -b.z);

  return (travel: number, lift: number) => {
    const y = a.y + b.y + travel,
      down = -a.z - b.z - lift,
      d = Math.hypot(y, down),
      bend =
        (front ? 1 : -1) *
        acos(clamp((d * d - l * l - m * m) / (2 * l * m), -1, 1)),
      angle = atan2(y, down) + atan2(m * sin(bend), l + m * cos(bend));
    upper.rotation.x = angle - hip;
    shin.rotation.x = hip - ankle - bend;
    paw.rotation.x = -upper.rotation.x - shin.rotation.x;
  };
}

export function strayPose(model: Object3D, cat: boolean) {
  const bone = (name: string) => model.getObjectByName(name)!,
    back = bone("back"),
    head = bone("head"),
    ears = [bone("ear1"), bone("ear-1")],
    tail = Array.from({ length: 6 }, (_, i) => bone("tail" + i)),
    legs = ["fore1", "fore-1", "hind1", "hind-1"].map((name, i) =>
      leg(bone(name), i < 2),
    ),
    rest = back.position.y,
    height = rest / 0.77;
  let phase = 0,
    effort = 0,
    trot = 0;
  return (
    dt: number,
    time: number,
    distance: number,
    fleeing: boolean,
    look: number | null,
  ) => {
    effort = damp(effort, distance > 0 ? 1 : 0, 16, dt);
    trot = damp(trot, fleeing ? 1 : 0, 7, dt);
    const stride = height * (1 + 0.53 * trot),
      stance = 0.57 - 0.15 * trot;
    phase = (phase + distance / stride) % 1;
    const dip =
      height * effort * (0.053 + 0.02 * trot + 0.018 * cos(4 * PI * phase));
    back.position.y = rest - dip;
    for (const [i, solve] of legs.entries()) {
      // A four-beat walk blends into diagonal pairs at a trot. Planted
      // feet go back exactly as far as the animal advances.
      const t = (phase + (i % 2) * 0.5 + (i >= 2 ? 0.26 + 0.24 * trot : 0)) % 1,
        swing = Math.max(0, (t - stance) / (1 - stance)),
        travel = t < stance ? t - stance / 2 : stance * 0.5 * cos(PI * swing);
      solve(
        stride * travel * effort,
        height * 0.15 * sin(PI * swing) * effort + dip,
      );
    }
    const sniff = (1 - effort) * Math.max(0, sin(time * 1.7));
    head.rotation.x = damp(
      head.rotation.x,
      look === null
        ? 0.52 * sniff + 0.055 * sin(phase * 4 * PI) * effort
        : -0.26,
      8,
      dt,
    );
    head.rotation.z = damp(
      head.rotation.z,
      look === null
        ? 0.33 * sin(time * 1.4) * (1 - effort)
        : clamp(look, -0.88, 0.88),
      7,
      dt,
    );
    for (const [i, ear] of ears.entries())
      ear.rotation.y =
        (i ? 1 : -1) *
        (0.34 * Math.max(0, sin(time * 3 + i)) ** 18 + 0.3 * trot);
    for (const [i, part] of tail.entries()) {
      const wave = sin(time * (cat ? 2.6 : 7) - i * 0.55);
      part.rotation.y = wave * (cat ? 0.12 : 0.085);
      part.rotation.z = wave * (cat ? 0.05 : 0.17);
      part.rotation.x = i === 0 ? -(cat ? 0.95 * trot : 0.36) : 0;
    }
  };
}
