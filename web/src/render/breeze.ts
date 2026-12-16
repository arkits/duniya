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

// Fronds give way outwards and down, the more so towards their tips.
const PART = `
        vec2 away=wp.xz-wader.xz;
        float reach=length(away),tall=wp.y-wader.y;
        float give=(1.-smoothstep(wader.w*.6,wader.w*1.9,reach))
          *smoothstep(0.,.03,flex)
          *smoothstep(-1.,-.4,tall)*(1.-smoothstep(1.3,2.1,tall));
        drift.xz+=away/max(reach,.05)*wader.w*give;
        drift.y-=max(0.,tall-.06)*.8*give;`;
/** Who is wading through the undergrowth: the feet, and how wide a berth. */
export const wader = { value: new T.Vector4(0, -1e4, 0, 0.6) };

/** With `parts`, low leaves also bend away from the player. */
export function windMaterial<M extends T.Material>(material: M, parts = false) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () =>
    key + (parts ? "-breeze-parts" : "-breeze");
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.windTime = windTime;
    if (parts) shader.uniforms.wader = wader;
    shader.vertexShader =
      WIND +
      "attribute float flex;\n" +
      (parts ? "uniform vec4 wader;\n" : "") +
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
        drift*=flex;
        ${parts ? PART : ""}
        // Convert metres back to the rotated and non-uniformly scaled blade.
        mat3 axes=mat3(base);
        transformed+=(drift*axes)/vec3(dot(axes[0],axes[0]),
          dot(axes[1],axes[1]),dot(axes[2],axes[2]));`,
      ]);
  };
  return material;
}

// Three copies the colour material's alpha cutout onto this pass.
export const windDepth = windMaterial(
  new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }),
);
