// The shuttle loop is tangent to the head of the trail. Keep the bake,
// dropped kerbs and island furniture on the same centre in world metres.
export const loop = { x: 2903, z: -10152, radius: 14, half: 4.5 };
export const trailCrossing = loop.z + loop.radius;
export function trailKerb(x: number, z: number) {
  if (Math.abs(z - trailCrossing) > loop.half + 4) return 1;
  return Math.min(1, Math.max(0, (Math.abs(x - loop.x) - 2) / 1.6));
}
