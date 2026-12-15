// Shared helpers for the full-screen post passes.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { isHandheld } from "../device.ts";
import { loadGraphics } from "../graphics.ts";
import type { Uniforms } from "../../types/shaders.ts";

type Quality = "low" | "high";

const VERTEX =
  "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}";

/** A full-screen triangle pair running `fragmentShader` (gets varying v). */
export function fullscreen(
  uniforms: Uniforms,
  fragmentShader: string,
  options: T.ShaderMaterialParameters = {},
) {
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

export function target(options: T.RenderTargetOptions = {}) {
  return new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    ...options,
  });
}

/** What this device gets unless the player or the URL says otherwise. */
export const deviceQuality = (): Quality => (isHandheld() ? "low" : "high");

// Read once: a choice made in the menu applies from the next page load, and
// everything built before then has to agree.
let chosen: Quality | undefined;

/**
 * Resolve "low" | "high" from an option, ?quality= in the page URL or the
 * settings menu. Phones and tablets default to low.
 */
export function resolveQuality(q?: string): Quality {
  if (q === "low" || q === "high") return q;
  try {
    const p = new URLSearchParams(globalThis.location?.search ?? "");
    const asked = p.get("quality");
    if (asked === "low" || asked === "high") return asked;
    chosen ??= loadGraphics().detail ?? deviceQuality();
    return chosen;
  } catch {
    // not in a browser
  }
  return "high";
}

/** Shader defines for passes that read the scene depth texture. */
export function depthDefines(renderer: T.WebGLRenderer) {
  return renderer.capabilities.reversedDepthBuffer
    ? { REVERSED_DEPTH: "" }
    : {};
}

// View-space position from the hardware depth buffer. Uses the inverse
// projection so off-centre (setViewOffset) frusta reconstruct correctly.
// With a reversed buffer (REVERSED_DEPTH) depth runs 1 at the near plane to 0
// at the far plane and is already NDC z. nearness() gives the reversed value
// either way (0 = far plane / sky) and fromNearness() inverts it.
export const VIEW_POS_GLSL = `
uniform mat4 projInv;
#ifdef REVERSED_DEPTH
vec3 viewPosAt(vec2 uv,float d){
  vec4 p=projInv*vec4(uv*2.-1.,d,1.);
  return p.xyz/p.w;
}
float nearness(float d){return d;}
float fromNearness(float g){return g;}
#else
vec3 viewPosAt(vec2 uv,float d){
  vec4 p=projInv*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
float nearness(float d){return 1.-d;}
float fromNearness(float g){return 1.-g;}
#endif
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
