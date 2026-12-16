import { MathUtils, type Object3D } from "three";

// One foot lands each quarter cycle. Use distance, including the extra
// distance on the outside of a turn, so the planted foot stays on the road.
const stride = 1.04;
const stance = 0.6;

export function animateBullocks(root: Object3D) {
  const team = root.children
    .filter((o) => o.userData.bullock)
    .map((animal, index) => {
      const id = animal.name.slice(-1);
      const legs = ["HindL", "FrontL", "HindR", "FrontR"].map((key, i) => {
        const upper = animal.getObjectByName(key + id)!;
        const lower = animal.getObjectByName("Shin" + key + id)!;
        const hoof = animal.getObjectByName("Hoof" + key + id)!;
        const a = -lower.position.y,
          b = -hoof.position.y;
        return {
          upper,
          lower,
          hoof,
          a,
          b,
          offset: i / 4,
          bend: key.startsWith("Front") ? -1 : 1,
        };
      });
      return {
        animal,
        legs,
        head: animal.getObjectByName("Head" + id)!,
        tail: animal.getObjectByName("Tail" + id)!,
        phase: index * 0.37,
      };
    });
  let elapsed = 0,
    motion = 0;
  return (dt: number, distance: number, turn: number, steer: number) => {
    elapsed += dt;
    motion = MathUtils.damp(
      motion,
      Math.min(1, Math.abs(distance) / Math.max(0.001, dt * 0.28)),
      14,
      dt,
    );
    for (const bull of team) {
      const { animal, legs, head, tail } = bull;
      bull.phase += (distance + animal.position.x * Math.sin(turn)) / stride;
      const step = bull.phase * 2 * Math.PI;
      const idle = elapsed + animal.position.x * 4;
      head.rotation.x =
        0.047 * Math.sin(idle * 1.7) +
        motion * (0.065 * Math.cos(2 * step) - 0.052);
      head.rotation.y = steer * 0.32 + 0.067 * Math.sin(idle * 0.94);
      tail.rotation.z =
        0.24 * Math.sin(idle * 2.1) + 0.118 * Math.sin(step) * motion;
      tail.rotation.x = -0.095 * (1 + Math.sin(idle * 2.8));
      animal.position.y = motion * (-0.06 + 0.006 * Math.cos(2 * step));
      for (const { upper, lower, hoof, a, b, offset, bend } of legs) {
        const p = bull.phase - offset;
        const t = p - Math.floor(p);
        const swing = Math.max(0, (t - stance) / (1 - stance));
        const travel =
          t < stance
            ? t - stance / 2
            : stance * (0.5 - MathUtils.smoothstep(swing, 0, 1));
        const lift = 0.132 * Math.sin(Math.PI * swing) ** 2;
        // Solve in the vertical plane. The front knees and rear hocks
        // flex in opposite directions on the recovery stroke.
        const z = motion * stride * travel;
        const y = a + b + animal.position.y - motion * lift;
        const angle =
          bend *
          Math.acos(
            MathUtils.clamp(
              (y * y + z * z - a * a - b * b) / (2 * a * b),
              -1,
              1,
            ),
          );
        upper.rotation.x =
          -Math.atan2(z, y) -
          Math.atan2(b * Math.sin(angle), a + b * Math.cos(angle));
        lower.rotation.x = angle;
        hoof.rotation.x = -upper.rotation.x - angle;
      }
    }
  };
}
