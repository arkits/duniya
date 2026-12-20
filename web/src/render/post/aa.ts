// Anti-aliasing on the display-referred image. High quality uses temporal AA
// (post/taa.ts) on top of the multisampled HDR pass, which "taau" also scales
// up to the full resolution (post/taau.ts); low quality, or
// ?aa=fxaa, uses FXAA: three's port of Lottes' algorithm with gentler
// sub-pixel blending so textures stay crisp. UE: r.AntiAliasingMethod.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { patchShader } from "../patch-shader.ts";
import type { GraphicsOptions } from "../graphics.ts";

export const AA_MODES = ["taa", "taau", "fxaa", "off"];
/** Pure: whether a mode puts several frames together. */
export const isTemporal = (mode: string) => mode === "taa" || mode === "taau";

/**
 * "taa" | "taau" | "fxaa" | "off" from an option, else ?aa= in the page URL, else the
 * quality default (taa on high, fxaa on low).
 */
export function resolveAAMode(
  mode?: string,
  quality = "high",
  search?: string,
): GraphicsOptions["aa"] {
  if (AA_MODES.includes(mode!)) return mode as GraphicsOptions["aa"];
  const q = search ?? globalThis.location?.search ?? "";
  const m = /[?&]aa=(\w+)/.exec(q)?.[1];
  if (AA_MODES.includes(m!)) return m as GraphicsOptions["aa"];
  return quality === "high" ? "taa" : "fxaa";
}

/**
 * Samples per pixel for the scene pass. TAA adds its own over time, so two do
 * there; with one, overhead wires and the Sea Link's cables twinkle.
 */
export function sceneSamples(mode: string, quality = "high") {
  if (quality !== "high") return 0;
  return isTemporal(mode) ? 2 : 4;
}

export function createAA(renderer: T.WebGLRenderer, { quality = "high" } = {}) {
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
    render(input: T.Texture, width: number, height: number) {
      material.uniforms.tDiffuse.value = input;
      material.uniforms.resolution.value.set(1 / width, 1 / height);
      quad.render(renderer);
    },
  };
}
