// The camera looks along the path, which can be oblique to the building.
// Props, vendors and foot traffic all use the path's centre line.
import { LANDMARKS } from "./landmarks.ts";

export const approaches = new Map(
  LANDMARKS.map((site) => {
    const {
      x,
      z,
      id,
      sight: { yaw },
    } = site;
    return [id, { id, x, z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw) }];
  }),
);
export function onApproach(id: string, u: number, v: number) {
  const { x, z, yaw, cos, sin } = approaches.get(id)!;
  return { x: x + u * cos + v * sin, z: z - u * sin + v * cos, yaw };
}

export const stalls = [
  { id: "basilica", u: -4.3, v: 59 },
  { id: "basilica", u: 4.4, v: 55 },
  { id: "basilica", u: 4.2, v: 35 },
  { id: "bandraStation", u: -4.6, v: 33 },
  { id: "bandraStation", u: 4.8, v: 27 },
  { id: "bandraStation", u: -5.3, v: 16 },
];
export const flowerSeats = [
  { side: -1, v: 51 },
  { side: 1, v: 49 },
  { side: -1, v: 36 },
  { side: 1, v: 27 },
  { side: 1, v: 73 },
  { side: -1, v: 95 },
];
export const gardenSeats = [-1, 1].flatMap((side) =>
  [43, 65, 82].map((v) => ({ side, v })),
);
