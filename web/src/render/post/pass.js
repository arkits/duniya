// Shared helpers for the full-screen post passes.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const VERTEX =
  "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}";

/** A full-screen triangle pair running `fragmentShader` (gets varying v). */
export function fullscreen(uniforms, fragmentShader, options = {}) {
  return new FullScreenQuad(
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: "varying vec2 v;\n" + fragmentShader,
      ...options,
    }),
  );
}

export function target(options = {}) {
  return new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    ...options,
  });
}

/** Resolve "low" | "high" from an option or ?quality= in the page URL. */
export function resolveQuality(q) {
  if (q === "low" || q === "high") return q;
  try {
    const p = new URLSearchParams(globalThis.location?.search ?? "");
    if (p.get("quality") === "low") return "low";
  } catch {
    // not in a browser
  }
  return "high";
}

// View-space position from the hardware depth buffer. Uses the inverse
// projection so off-centre (setViewOffset) frusta reconstruct correctly.
export const VIEW_POS_GLSL = `
uniform mat4 projInv;
vec3 viewPosAt(vec2 uv,float d){
  vec4 p=projInv*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
