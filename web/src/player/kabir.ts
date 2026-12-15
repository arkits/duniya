import { MathUtils } from "three";
import type { Object3D } from "three";
const ramp = MathUtils.smoothstep;

// As in the Unreal pawn, a quick close and a slower release, with a double
// blink. Morph weights belong to each mesh, even when geometry is shared.
export function createBlink(body: Object3D) {
  const lids: [number[], number][] = [];
  body.traverse((mesh) => {
    const index = mesh.morphTargetDictionary?.blink;
    if (index != null) lids.push([mesh.morphTargetInfluences!, index]);
  });
  const starts = [2.16, 6.24, 6.58, 10.43, 13.89];
  return (seconds: number, squint = 0) => {
    let blink = 0;
    for (const t of starts) {
      const phase = (seconds % 15.3) - t;
      blink += ramp(phase, 0, 0.074) * (1 - ramp(phase, 0.101, 0.227));
    }
    const closure = blink + (1 - blink) * squint;
    for (const [weights, index] of lids) weights[index] = closure;
    return closure;
  };
}
