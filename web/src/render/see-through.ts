// Street furniture between the camera and the player: lamp posts, traffic
// lights, tree trunks, parasols. The camera would have to swerve or jump to
// keep clear of every one of them, so the part in the line of sight is left
// out instead. Shadows still show the whole thing.
import type * as T from "three";
import { patchShader } from "./patch-shader.ts";

/** m from the camera to the player, who is straight ahead; 0 for no cut-out. */
const sight = { value: 0 };

/** Call each frame. First-person views and cutscenes pass 0. */
export const keepInSight = (distance: number) => {
  sight.value = distance;
};

/** Poles further away than this hide too little of the player to matter. */
export const POLE = 2.3;

/**
 * Makes `material` give way to the player.
 * @param reach m from the camera within which it does
 */
export function seeThrough<M extends T.Material>(
  material: M,
  reach = Infinity,
): M {
  const compile = material.onBeforeCompile,
    // Asked for now: by default it is the text of onBeforeCompile.
    key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}-see-through-${reach}`;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.sight = sight;
    shader.vertexShader =
      "varying vec3 vSeen;\n" +
      patchShader(shader.vertexShader, [
        "#include <project_vertex>",
        "#include <project_vertex>\nvSeen=mvPosition.xyz;",
      ]);
    const far = Number.isFinite(reach)
      ? `*(1.-smoothstep(${(reach * 0.75).toFixed(2)},${reach.toFixed(2)},-vSeen.z))`
      : "";
    shader.fragmentShader =
      "uniform float sight;varying vec3 vSeen;\n" +
      patchShader(shader.fragmentShader, [
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        if(-vSeen.z<sight-.5){
          // As wide and tall as a person by the time it gets to the player.
          float off=length(vSeen.xy/vec2(.62,1.12))*sight/max(-vSeen.z,.01);
          float gone=(1.-smoothstep(.8,1.3,off))${far};
          // Right in front of the lens it would fill the view around that.
          gone=max(gone,1.-smoothstep(1.1,1.8,-vSeen.z));
          gone*=smoothstep(.5,.9,sight+vSeen.z);
          if(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<gone)
            discard;
        }`,
      ]);
  };
  return material;
}
