// What tells skin, hair, leather and cloth apart on people in the street once
// the colour is right: light that spreads through skin and reddens the edge of
// a shadow, locks of hair that shine unevenly, and polished shoes. The players
// have a fuller version of the same (player/skin.ts).
import type { WebGLProgramParametersWithUniforms } from "three";
import { patchShader } from "../render/patch-shader.ts";

/** For the end of the colour pass, with `skin`, `hair` and `shoes` from 0 to 1. */
export const COMPLEXION_GLSL = `
float cTissue=0.,cHair=0.,cShoe=0.;
float cHash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*23758.5453);}
float cNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(cHash(i),cHash(i+vec2(1.,0.)),f.x),mix(cHash(i+vec2(0.,1.)),cHash(i+1.),f.x),f.y);
}
/** rest: metres in the scan's own stance. top: the height of the crown. */
vec3 complexion(vec3 c,vec3 tone,vec3 rest,float top,float hair,float shoes,float cloth){
  // Whatever has the hue of their skin is skin, bar the clothes.
  float match_=dot(c,tone)/(length(c)*length(tone)+1.e-5);
  cTissue=smoothstep(.975,.992,match_)*(1.-cloth)*(1.-hair)*(1.-shoes);
  cShoe=shoes;
  cHair=hair;
  if(hair>.01){
    // Locks run down from the crown and part at the back.
    float round_=atan(abs(rest.x),rest.z-.01);
    vec2 lock_=vec2(round_*19.+rest.y*7.,(top-rest.y)*11.);
    float fine=1.-smoothstep(.25,.9,fwidth(lock_.x));
    float strand=.62*cNoise(lock_)+.38*cNoise(lock_*vec2(3.7,1.6)+5.);
    c*=mix(1.,.42+1.16*strand,hair*fine);
    cHair*=mix(.5,strand,fine);
  }
  if(cTissue>.01){
    // Uneven colour a few centimetres across, stronger on arms and hands.
    float blotch=cNoise(rest.xy*47.+rest.z*31.)-.5;
    c*=1.+cTissue*blotch*vec3(.09,.12,.13);
  }
  return c;
}
`;

export function lightComplexion(shader: WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = patchShader(
    shader.fragmentShader,
    [
      "#include <lights_physical_pars_fragment>",
      `#include <lights_physical_pars_fragment>
      void lightPerson(IncidentLight light,vec3 p,vec3 n,vec3 v,vec3 coat,
          PhysicalMaterial surface,inout ReflectedLight result){
        RE_Direct_Physical(light,p,n,v,coat,surface,result);
        if(cTissue>.01){
          // Red travels further through skin than blue. The light comes in
          // shadowed, so none of this appears under an awning.
          float cosine=dot(n,light.direction);
          vec3 width=vec3(.34,.15,.08);
          vec3 wrapped=max(vec3(0.),cosine+width)/((1.+width)*(1.+width));
          result.directDiffuse+=(wrapped-saturate(cosine))*cTissue*light.color*
            BRDF_Lambert(surface.diffuseColor);
        }
      }
      #undef RE_Direct
      #define RE_Direct lightPerson`,
    ],
    [
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.56,cTissue);
      roughnessFactor=mix(roughnessFactor,.44,step(.001,cHair)*smoothstep(.2,.7,cHair));
      roughnessFactor=mix(roughnessFactor,.46,cShoe);`,
    ],
  );
}
