// Sunlight through thin leaves. Against the light a crown glows yellow-green
// along its edges instead of standing there as a silhouette.
import type { MeshStandardMaterial } from "three";
import { patchShader } from "./patch-shader.ts";

/**
 * @param open GLSL for how much light gets to the leaf, 0 deep in the crown.
 *   There is no telling whether something else shades it, so keep this subtle.
 */
export function shineThrough<M extends MeshStandardMaterial>(
  material: M,
  open = "1.",
) {
  const compile = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.fragmentShader = patchShader(shader.fragmentShader, [
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        // The one that casts shadows comes first: the sun, or the moon.
        vec3 toSun=directionalLights[0].direction;
        float against=pow(saturate(dot(-geometryViewDir,toSun)*.62+.38),3.);
        float thin=.2+.8*saturate(.35-dot(normal,toSun));
        reflectedLight.directDiffuse+=directionalLights[0].color*BRDF_Lambert(diffuseColor.rgb)*
          vec3(1.05,1.15,.42)*(.07+.7*against)*thin*saturate(${open});
      }
      #endif`,
    ]);
  };
  material.customProgramCacheKey = () => key + "-shine";
  return material;
}
