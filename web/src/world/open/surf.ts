import { juhu } from "./district-layout.ts";

// Metres across and along the graded beach. The same advancing fronts
// drive the offshore breakers and the thin film flowing up the sand.
export const JUHU_SURF = `
vec2 beachFrame(vec2 world){
  vec2 p=world-vec2(${juhu.x.toFixed(2)},${juhu.z.toFixed(2)});
  vec2 axis=vec2(${juhu.cos.toFixed(6)},-${juhu.sin.toFixed(6)});
  return vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
}
float breakerPhase(vec2 beach,float clock){
  return (beach.x+20.8)*.91-1.12*clock+.44*sin(.32*beach.y+.21*clock)+.31*sin(.74*beach.y);
}
`;
