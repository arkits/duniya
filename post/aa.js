// Post anti-aliasing on the display-referred image: FXAA (three's port of
// Lottes' algorithm) with gentler sub-pixel blending so textures stay crisp.
// Geometry edges are already multisampled in the HDR pass; this pass removes
// the remaining shader / alpha-test / thin-wire crawl. UE equivalent:
// r.AntiAliasingMethod (FXAA) on top of MSAA.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";

export function createAA(renderer, { quality = "high" } = {}) {
  const material = new T.ShaderMaterial({
    uniforms: T.UniformsUtils.clone(FXAAShader.uniforms),
    vertexShader: FXAAShader.vertexShader,
    fragmentShader: FXAAShader.fragmentShader
      .replace(
        "_SubpixelBlending = 1.0",
        `_SubpixelBlending = ${quality === "high" ? "0.55" : "0.75"}`,
      )
      .replace("_ContrastThreshold = 0.0312", "_ContrastThreshold = 0.0278"),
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
