import { patchShader } from "../render/patch-shader.ts";
import type { WebGLProgramParametersWithUniforms } from "three";
// The skin and corneas share one material, including the eyelid morphs.
// The 144 px iris tile has the same UVs on both heads (kabir/anatomy.py).
export function skin(shader: WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = patchShader(
    shader.fragmentShader,
    [
      "#include <lights_physical_pars_fragment>",
      `
      #include <lights_physical_pars_fragment>
      float tissue;
      float eyelid;
      float ear;
      float cornea;
      // Distances in the shared unscaled facial atlas (before the 0.78/0.67 fit).
      float zone(vec2 uv, vec2 centre, vec2 radius) {
        vec2 delta = (uv-centre) / radius;
        return exp(-dot(delta,delta));
      }
      void lightSkin(IncidentLight light, vec3 p, vec3 n, vec3 v, vec3 coat,
          PhysicalMaterial surface, inout ReflectedLight result) {
        RE_Direct_Physical(light, p, n, v, coat, surface, result);
        // Wrap red light farther across the terminator than blue light.
        // Use the shadowed irradiance, preserving occlusion under the jaw.
        float cosine = dot(n, light.direction);
        vec3 width = vec3(.31,.16,.09);
        vec3 wrapped = max(vec3(0.), cosine + width) / ((1. + width) * (1. + width));
        result.directDiffuse += (wrapped - saturate(cosine)) * tissue *
          light.color * BRDF_Lambert(surface.diffuseColor);
        // Light passes through the thin outer ear when the sun is behind it.
        result.directDiffuse += light.color * vec3(.13,.024,.008) * ear *
          saturate(-cosine) * saturate(-dot(light.direction,v));
      }
      #undef RE_Direct
      #define RE_Direct lightSkin
    `,
    ],
    [
      "#include <map_fragment>",
      `
      #include <map_fragment>
      vec2 atlas = vMapUv * vec2(2048.,1536.);
      vec2 eye = atlas - vec2(1404.,830.);
      cornea = 1. - step(72.,max(abs(eye.x),abs(eye.y)));
      vec2 face = (atlas - vec2(1244.,12.)) / vec2(.78,.67);
      face.x = abs(face.x - 512.);
      float bridge = zone(face,vec2(0.,378.),vec2(44.,100.));
      float forehead = zone(face,vec2(0.,228.),vec2(135.,56.));
      float lips = zone(face,vec2(0.,502.),vec2(55.,16.));
      float cheeks = zone(face,vec2(127.,395.),vec2(74.,61.));
      eyelid = zone(face,vec2(96.,339.),vec2(41.,5.));
      // Soften high-frequency pigment in the diffuse channel while retaining
      // pore-scale variation in the specular lobe. Avoid mips across UV islands.
      float detail = 1. - smoothstep(.6,2.,length(fwidth(atlas)));
      vec3 filtered = textureLod(map, vMapUv, 1.35).rgb * diffuse.rgb;
      float grain = clamp((diffuseColor.g-filtered.g)*1.2,-.075,.075)*detail;
      float skinArea = max(cheeks,max(forehead,bridge));
      diffuseColor.rgb = mix(diffuseColor.rgb,filtered,.52*detail*skinArea);
      float pigment = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      tissue = (1. - cornea) * smoothstep(.02,.095,pigment);
      ear = tissue * zone(face,vec2(303.,380.),vec2(37.,94.));
      vec3 complexion = mix(diffuseColor.rgb, vec3(pigment), .24);
      diffuseColor.rgb = mix(diffuseColor.rgb * .90,
        complexion * vec3(.82,.83,.91), 1. - cornea);
      diffuseColor.rgb *= 1. + tissue * (vec3(.068,-.016,-.025)*cheeks +
        vec3(.09,-.04,-.035)*lips);
      // The brow occludes the upper sclera and iris. The lower rim still
      // catches the sky as the character turns.
      diffuseColor.rgb *= 1. - cornea * .37 * (1. - smoothstep(-7.,6.,eye.y));
    `,
    ],
    [
      "#include <roughnessmap_fragment>",
      `
      #include <roughnessmap_fragment>
      float moisture = .08*bridge+.05*forehead+.10*lips+.19*eyelid;
      roughnessFactor = mix(.78 - tissue*(.20+moisture+grain), .205, cornea);
    `,
    ],
    [
      "#include <lights_physical_fragment>",
      `
      #include <lights_physical_fragment>
      material.specularColor *= mix(.53 + .15*eyelid, .51, cornea);
    `,
    ],
    [
      "#include <lights_fragment_end>",
      `
      #include <lights_fragment_end>
      // The lids shade the clear cornea. Limit glints from the sun so
      // their footprint never washes out the painted pupil.
      vec3 glint = reflectedLight.directSpecular;
      reflectedLight.directSpecular = glint / (1. + cornea * glint * 1.28);
      // Broad sky reflection above the horizon follows the clear cap. Scale
      // with the local indirect light so it fades indoors and at night.
      vec3 reflected = inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
      float sky = smoothstep(.06,.48,reflected.y);
      vec3 ambient = saturate(irradiance + iblIrradiance);
      float lid = 1.-smoothstep(9.,19.,abs(eye.y));
      reflectedLight.indirectSpecular += vec3(.026,.034,.045) * cornea *
        sky * ambient * lid;
      #if NUM_DIR_LIGHTS > 0
        // The brow can hide the sun entirely. Approximate a smaller bright
        // opening in the sky towards the key, attenuated by ambient light.
        vec3 key = directionalLights[0].direction;
        vec3 opening = normalize(key + 1.52*geometryViewDir);
        vec3 ray = reflect(-geometryViewDir,normal);
        float lobe = dot(ray-opening,ray-opening);
        float spread = .011 + .28*dot(fwidth(ray),fwidth(ray));
        float catchlight = (.011/spread) * exp(-lobe/spread);
        reflectedLight.indirectSpecular += cornea * ambient * lid * catchlight *
          saturate(dot(normal,key)*2.) * .68;
      #endif
    `,
    ],
  );
}
