// Anti-aliasing on the display-referred image. High quality uses temporal AA
// (post/taa.js) on top of the multisampled HDR pass; low quality, or
// ?aa=fxaa, uses FXAA: three's port of Lottes' algorithm with gentler
// sub-pixel blending so textures stay crisp. UE: r.AntiAliasingMethod.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { patchShader } from "../patch-shader.ts";

export const AA_MODES = ["taa", "fxaa", "off"];

/**
 * "taa" | "fxaa" | "off" from an option, else ?aa= in the page URL, else the
 * quality default (taa on high, fxaa on low).
 */
export function resolveAAMode(mode, quality = "high", search) {
  if (AA_MODES.includes(mode)) return mode;
  const q = search ?? globalThis.location?.search ?? "";
  const m = /[?&]aa=(\w+)/.exec(q)?.[1];
  if (AA_MODES.includes(m)) return m;
  return quality === "high" ? "taa" : "fxaa";
}

export function createAA(renderer, { quality = "high" } = {}) {
  const material = new T.ShaderMaterial({
    uniforms: T.UniformsUtils.clone(FXAAShader.uniforms),
    vertexShader: FXAAShader.vertexShader,
    fragmentShader: patchShader(
      FXAAShader.fragmentShader,
      [
        "_SubpixelBlending = 1.0",
        `_SubpixelBlending = ${quality === "high" ? "0.55" : "0.75"}`,
      ],
      ["_ContrastThreshold = 0.0312", "_ContrastThreshold = 0.0278"],
    ),
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new FullScreenQuad(material);
  return {
    render(input, width, height) {
      material.uniforms.tDiffuse.value = input;
      material.uniforms.resolution.value.set(1 / width, 1 / height);
      quad.render(renderer);
    },
  };
}
