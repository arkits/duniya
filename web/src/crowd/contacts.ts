import * as T from "three";
import { isStriding } from "./crowd-ai.ts";

// Measure the bottom of each shoe in the rest scan, then follow the
// same vertices through the walk and the run. Each scan has different shoe lengths.
export function shoeContacts(frames: T.BufferGeometry[]) {
  const { patternPoint, zone } = frames[0].attributes;
  const soles: number[][] = [[], []];
  for (let i = 0; i < patternPoint.count; i++)
    if (patternPoint.getY(i) < 0.035 && zone.getW(i) > 0.5)
      soles[+(patternPoint.getX(i) > 0)].push(i);
  const point = new T.Vector3();
  const contacts = frames.map(({ attributes: { position } }) =>
    soles.map((indices) => {
      const bounds = new T.Box3();
      for (const index of indices)
        bounds.expandByPoint(point.fromBufferAttribute(position, index));
      const centre = bounds.getCenter(new T.Vector3());
      // A rolling foot still touches down on the toe or the heel.
      centre.y = bounds.min.y;
      return centre;
    }),
  );
  return (out: T.Vector3, pose: number, side: number, weights: number[]) => {
    const base = contacts[pose][side];
    out.copy(base);
    if (isStriding(pose))
      for (let i = 0; i < 7; i++) {
        const w = weights[i];
        if (w)
          out
            .addScaledVector(contacts[pose + i + 1][side], w)
            .addScaledVector(base, -w);
      }
    return out;
  };
}
