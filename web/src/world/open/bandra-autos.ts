// The auto queue outside Bandra station: real vehicles, parked by
// street-parking.ts. Keep the aisle to the entrance open and break the line
// where people board beside the stalls.
import { onApproach } from "./approaches.ts";

/** Across and along the way in, and how far each is turned from it. */
const bays = [
  [6.92, 38.15, -0.54],
  [4.09, 32.8, -0.83],
  [6.97, 30.21, -0.18],
  [7.84, 26.45, -0.25],
  [8.43, 22.78, -0.41],
  [-4.32, 37.35, 2.52],
  [-8.08, 26.2, 2.64],
  [-10.34, 22.6, 2.9],
];
export const bandraRank = bays.map(([u, v, turn]) => {
  const { x, z, yaw } = onApproach("bandraStation", u, v);
  return { x, z, yaw: yaw + Math.PI + turn, green: true };
});
