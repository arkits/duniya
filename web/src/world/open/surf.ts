import { approaches } from "./approaches.ts";
import { CAUSEWAY } from "./landmarks.ts";
import { juhu, shores } from "./district-layout.ts";

// Metres across and along the graded beach. The same advancing fronts
// drive the offshore breakers and the thin film flowing up the sand.
export const JUHU_SURF = `
vec2 beachFrame(vec2 world){
  vec2 p=world-vec2(${juhu.x.toFixed(2)},${juhu.z.toFixed(2)});
  vec2 axis=vec2(${juhu.cos.toFixed(6)},-${juhu.sin.toFixed(6)});
  return vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
}
float breakerPhase(vec2 beach,float clock){
  return (beach.x+20.8)*.91-1.12*clock+.44*sin(.32*beach.y+.21*clock)+.31*sin(.74*beach.y);
}
`;

// Positive X measures distance out to sea from the coping. In the
// road shader use the same frame to confine the wet stretch to Worli.
function seaFaceFrame(shore: (typeof shores)[number]) {
  return `
  vec2 ${shore.id}Frame(vec2 world){
    vec2 p=world-vec2(${shore.x.toFixed(3)},${shore.z.toFixed(3)});
    vec2 axis=vec2(${shore.cos.toFixed(7)},${(-shore.sin).toFixed(7)});
    return vec2(-dot(p,axis)-${(shore.edge + 6.68).toFixed(2)},dot(p,vec2(-axis.y,axis.x)));
  }`;
}

const worli = shores.find((s) => s.id === "worli")!;
// The Worli road fronts roughly line up on the inland side of the kerb.
// Project the eye ray into that row to break up the reflected sky in
// puddles. Heights and gaps are in metres along the baked road frontage.
export const WORLI_ROAD = `
${seaFaceFrame(worli)}
float wetRoad;
vec3 roadReflection;
vec3 wetFronts(vec3 at,vec2 shore,float grain){
  vec3 view=normalize(at-cameraPosition);
  vec2 ray=worliFrame(at.xz+view.xz*8.)-shore;
  ray.x+=(grain-.5)*.31;
  float glancing=pow(1.-clamp(-view.y,0.,1.),3.);
  float mirror=glancing*(1.-smoothstep(36.,95.,length(at-cameraPosition)));
  vec3 light=vec3(.27,.238,.198);
  if(ray.x<-.05){
    float t=(-29.68-shore.x)/ray.x;
    float z=shore.y+ray.y*t;
    float h=max(0.,-view.y*8.*t);
    vec2 face=vec2(z,h)+.23*(grain-.5);
    vec2 gap=abs(fract(face*vec2(.34,.30))-.5);
    float panes=(1.-smoothstep(.27,.38,gap.x))*(1.-smoothstep(.28,.4,gap.y));
    float wall=max(max(1.-smoothstep(11.,13.,abs(z+19.)),1.-smoothstep(12.,14.,abs(z-15.))),
      max(1.-smoothstep(11.,13.,abs(z-50.)),1.-smoothstep(9.,11.,abs(z-76.))));
    float roof=z<0.?73.:z<35.?94.:z<62.?29.:66.;
    vec3 facade=mix(vec3(.084,.067,.053),vec3(.022,.034,.041),panes);
    light=mix(light,facade,wall*(1.-smoothstep(roof-1.,roof+1.,h)));
  }
  return mirror*light;
}`;
const shrine = approaches.get("hajiAli")!;
const creek = approaches.get("creek")!;
export const SEA_FACE_SURF =
  `
  {
    vec2 tidal=p-vec2(${creek.x.toFixed(2)},${creek.z.toFixed(2)});
    if(dot(tidal,tidal)<6400.){
      float blend=1.-smoothstep(37.,80.,length(tidal));
      vec3 mud=mix(vec3(.117,.109,.076),vec3(.357,.339,.286),F);
      float streaks=noise(tidal*vec2(1.1,8.5)-time*vec2(.18,.7));
      col=mix(col,mud*(.76+.44*streaks+.16*ripple),blend*.77);
    }
  }` +
  [...shores, shrine]
    .map(
      (shore) => `
  {
    vec2 shore=${shore.id}Frame(p);
    if(shore.x>0. && shore.x<54. && abs(shore.y)<65.){
      float reach=(1.-smoothstep(38.,65.,abs(shore.y)))*(1.-smoothstep(14.,54.,shore.x));
      float chop=noise(shore*vec2(.38,.61)+time*vec2(.39,-.24));
      float phase=shore.x*.92+time*1.45+1.28*chop+.67*sin(shore.y*.44+time*.32);
      float crest=smoothstep(.72,.99,cos(phase)+.13*(ripple-.5));
      float wash=1.-smoothstep(3.,10.,shore.x+2.*chop+1.1*sin(phase));
      float bubbles=noise(shore*vec2(2.5,3.8)+time*vec2(1.1,.21));
      float froth=max(crest*(.19+.58*chop),wash*(.5+.4*chop))*(.26+.8*bubbles);
      col=mix(col,vec3(.055,.123,.127),reach*.35*(1.-evening));
      col=mix(col,vec3(.89,.87,.77)*(1.-evening*.78),reach*froth);
    }
  }`,
    )
    .join("");
export const SEA_FACE_FRAMES =
  shores.map(seaFaceFrame).join("\n") +
  `
vec2 hajiAliFrame(vec2 world){
  vec2 p=world-vec2(${shrine.x.toFixed(3)},${shrine.z.toFixed(3)});
  vec2 axis=vec2(${shrine.cos.toFixed(7)},${(-shrine.sin).toFixed(7)});
  float across=dot(p,axis);
  float along=dot(p,vec2(-axis.y,axis.x));
  return vec2(abs(across)-${(CAUSEWAY.width / 2 + 2).toFixed(2)},sign(across)*(along-${((CAUSEWAY.start + CAUSEWAY.end) / 2).toFixed(2)}));
}`;
