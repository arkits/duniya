// How far two vehicles stand in each other, for the traffic tests.
import { footprint } from "../../src/vehicles/fleet.ts";

/** The rectangle of road under a vehicle. */
export function box(root) {
  const { x, y, z } = root.position,
    yaw = root.rotation.y;
  return {
    x,
    y,
    z,
    sin: Math.sin(yaw),
    cos: Math.cos(yaw),
    ...footprint(root),
  };
}

/** m that two of them overlap by, 0 or less if they do not touch. */
export function overlap(a, b) {
  if (Math.abs(a.y - b.y) > 2) return 0;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  let least = Infinity;
  for (const { sin, cos } of [a, b])
    for (const [ux, uz] of [
      [cos, -sin],
      [sin, cos],
    ]) {
      const reach = (q) =>
        Math.abs(q.cos * ux - q.sin * uz) * q.wide +
        Math.abs(q.sin * ux + q.cos * uz) * q.long;
      least = Math.min(
        least,
        reach(a) + reach(b) - Math.abs(dx * ux + dz * uz),
      );
    }
  return least;
}
