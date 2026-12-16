import type { Box } from "../../types/open-world.ts";

/** Something to bump into, from `y` upwards; its width runs along `yaw`. */
export function solidBox(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
): Box {
  return {
    x,
    y,
    z,
    w,
    h,
    d,
    yaw,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
    landmark: true,
  };
}
