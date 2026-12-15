import * as T from "three";
import { patchShader } from "./patch-shader.ts";

// One travelling gust field for all passes, including the shadow cameras.
// Long waves cross a whole crown while individual tips flutter out of phase.
export const windTime = { value: 0 };
export const WIND = `
uniform float windTime;
float gust(vec3 p){
  float wave=windTime*1.45-dot(p.xz,vec2(.37,.18));
  return .46+.34*sin(wave)+.20*sin(wave*.56+p.y*.7-windTime*.24);
}
`;

export function windMaterial<M extends T.Material>(material: M) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-breeze";
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.windTime = windTime;
    shader.vertexShader =
      WIND +
      "attribute float flex;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        mat4 base=modelMatrix;
        #ifdef USE_INSTANCING
          base*=instanceMatrix;
        #endif
        vec3 wp=(base*vec4(position,1.)).xyz;
        float push=gust(wp);
        float flutter=sin(dot(wp,vec3(1.7,2.8,.87))-windTime*4.1);
        vec3 drift=vec3(push,.42*push+(.12+.18*push)*flutter,.32*push+.16*flutter);
        // Convert metres back to the rotated and non-uniformly scaled blade.
        mat3 axes=mat3(base);
        transformed+=flex*(drift*axes)/vec3(dot(axes[0],axes[0]),
          dot(axes[1],axes[1]),dot(axes[2],axes[2]));`,
      ]);
  };
  return material;
}

// Three copies the colour material's alpha cutout onto this pass.
export const windDepth = windMaterial(
  new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }),
);
