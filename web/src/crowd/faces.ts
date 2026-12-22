import * as T from "three";

// One-based atlas IDs. Zero keeps the face native to each body scan.
// Mumbai portraits occupy the last four rows. Keep visitors in the mix
// without letting a large visitor pool dominate a small group.
const men = [9, 10, 11, 12, 17, 18];
const women = [13, 14, 15, 16, 19, 20];
const visitors = [
  [0, 1, 2, 3, 4, 5],
  [0, 6, 7, 8],
];
const children = [
  [21, 22],
  [23, 24],
];
const localShare = 0.86;
export const FACE_COUNT = 24;
export function hairGrey(id: number | undefined, grey: number) {
  if (id === 12 || id === 16) return 0.82;
  if (id === 10 || id === 14) return Math.max(0.18, grey * 0.6);
  return id! >= 9 ? 0 : grey;
}

export function chooseFace(
  female: boolean,
  child: boolean,
  seed: number,
  distances = new Map(),
) {
  const local = female ? women : men;
  const guest = visitors[+female];
  const preferLocal = seed < localShare;
  const first = child ? children[+female] : preferLocal ? local : guest;
  const fallback = child ? children[+!female] : preferLocal ? guest : local;
  const roll = child
    ? seed
    : preferLocal
      ? seed / localShare
      : (seed - localShare) / (1 - localShare);
  // Try every face in the preferred group before switching. If both
  // groups are exhausted, reuse the face furthest away from this spot.
  let best,
    clearance = -1;
  for (const pool of [first, fallback]) {
    const start = Math.floor(roll * pool.length);
    for (let i = 0; i < pool.length; i++) {
      const id = pool[(start + i) % pool.length];
      const d = distances.get(id || (female ? -1 : 0));
      if (d === undefined) return id;
      if (d > clearance) {
        best = id;
        clearance = d;
      }
    }
  }
  return best;
}

// Each pavement gets a complete cycle even though the two sides of the
// street are interleaved in the spawn list.
export function commuterFace(id: number) {
  const slot = (id >> 1) + 3 * (id % 2);
  return slot % 7 === 6
    ? visitors[0][Math.floor(slot / 7) % visitors[0].length]
    : men[slot % 7];
}

let loading;
export function loadFaces() {
  return (loading ??= new T.TextureLoader()
    .loadAsync("/crowd/faces.webp")
    .then((map) => {
      map.flipY = false;
      map.anisotropy = 4;
      return map;
    }));
}

// Position relative to the midpoint between the pupils, in metres. Use
// rest positions so the material stays attached during morphs and skinning.
const coords = `
uniform sampler2D faceAtlas;
varying vec3 vPortrait;
flat varying float vFaceId;
vec2 portraitUV(vec2 p,float id){
 vec2 tile=vec2(mod(id-1.,4.),floor((id-1.)*.25));
 vec2 uv=vec2(.5,.066/.18)+p*vec2(1.,-1.)/.18;
 return (tile+clamp(uv,.012,.988))*vec2(.25,1./6.);
}
float portraitMask(vec3 p,float id){
 float top=.033;
 float bottom=id==5.?.078:id==4.||id==11.?.101:.087;
 float w=1.-smoothstep(top,top+.018,p.y);
 w*=1.-smoothstep(bottom,bottom+.014,-p.y);
 float temple=id>=9.?.012*smoothstep(.009,.037,p.y):0.;
 w*=1.-smoothstep(.049,.071,abs(p.x)+.17*max(0.,-p.y-.032)+temple);
 return w*smoothstep(-.046,-.017,p.z);
}
`;

export const FACE_VERTEX =
  coords +
  `
/** How far the lower lip and the chin drop at a point, in metres. */
float jawDrop(vec3 p,float open){
 float w=smoothstep(.062,.071,-p.y)*(1.-smoothstep(.1,.125,-p.y));
 return open*.0085*w*(1.-smoothstep(.034,.064,abs(p.x)))*smoothstep(-.05,-.005,p.z);
}
// Reconstruct the scan normal with a 5.6 mm stencil. Sampling a filtered
// mip avoids amplifying small depth errors in the scans around the lips.
float scanZ(vec2 p,float id){
 return textureLod(faceAtlas,portraitUV(p,id),1.5).a*.125-.075;
}
vec3 fitFace(vec3 point, vec3 eye, float angle, float id, inout vec3 n){
 vFaceId=id;
 vec3 p=point-eye;
 vec3 forward=vec3(-sin(angle),0.,cos(angle));
 vPortrait=vec3(dot(p,vec3(forward.z,0.,-forward.x)),p.y,dot(p,forward));
 if(id<.5 || abs(p.y)>.13 || abs(p.x)>.13)return vec3(0.);
 // Half-width at the cheek and jaw in mm, measured 27 mm behind
 // each scan's eye plane. Fade the change before the ears and neck.
 const vec2 widths[${FACE_COUNT}]=vec2[${FACE_COUNT}](vec2(70,52),vec2(61,54),vec2(65,58),vec2(69,66),
                                vec2(57,44),vec2(66,45),vec2(67,46),vec2(62,46),
   vec2(63,48),vec2(74,62),vec2(66,55),vec2(65,53),
   vec2(69,51),vec2(67,58),vec2(64,45),vec2(70,55),
   vec2(60,49),vec2(64,52),vec2(71,54),vec2(63,47),
   vec2(69,55),vec2(66,53),vec2(68,52),vec2(65,49));
 vec2 delta=widths[int(id)-1]-vec2(65.,51.);
 float jaw=mix(delta.x,delta.y,smoothstep(.025,.078,-p.y));
 float weight=smoothstep(-.125,-.085,p.y)*(1.-smoothstep(-.023,.006,p.y));
 weight*=smoothstep(-.083,-.024,vPortrait.z);
 vec3 outline=vec3(forward.z,0.,-forward.x)*vPortrait.x*jaw*.008*weight;
 float mask=portraitMask(vPortrait,id);
 // The two long-haired models have bangs across the top of the scan.
 if(id==6. || id==8.)mask*=1.-smoothstep(.006,.016,vPortrait.y);
 if(mask<=0.)return outline;
 vec2 xy=vPortrait.xy;
 float z=scanZ(xy,id);
 vec2 h=vec2(.0028,0.);
 float dx=scanZ(xy-h,id)-scanZ(xy+h,id);
 float dy=scanZ(xy-h.yx,id)-scanZ(xy+h.yx,id);
 vec3 surface=forward*.0056+vec3(forward.z*dx,dy,-forward.x*dx);
 n=normalize(mix(n,normalize(surface),mask*.68));
 return outline+forward*clamp(z-vPortrait.z,-.016,.016)*.72*mask;
}
`;

// The atlas stores colour relative to each scan's cheek, and eye-relative
// depth in alpha. Keep the person's complexion across the jaw and neck.
export const FACE_FRAGMENT =
  coords +
  `
uniform float windTime;
// Everyone blinks every few seconds, now and then twice.
float blink(float seed){
 float beat=windTime*(.21+.12*fract(seed*7.3))+seed*61.;
 float n=floor(beat),at=fract(beat)*4.;
 float twice=step(.8,fract(sin(n*12.99+seed*78.2)*43758.5));
 at-=.34*twice*step(.27,at);
 return smoothstep(0.,.05,at)*(1.-smoothstep(.08,.2,at));
}
vec3 portrait(vec3 original,vec3 skin,float seed,float open){
 if(vFaceId<.5)return original;
 float w=portraitMask(vPortrait,vFaceId);
 // Carry the beard under the jaw instead of cutting it off at the chin.
 if(vFaceId==4. || vFaceId==5. || vFaceId==11.){
   float jaw=smoothstep(.056,.094,-vPortrait.y)*(1.-smoothstep(.103,.113,-vPortrait.y));
   jaw*=smoothstep(-.067,-.016,vPortrait.z)*(1.-smoothstep(.04,.064,abs(vPortrait.x)));
   original=mix(original,vec3(.024,.014,.011),jaw*(vFaceId==5.?.63:.92));
 }
 if(w<=0.)return original;
 vec3 a=texture2D(faceAtlas,portraitUV(vPortrait.xy,vFaceId)).rgb*(255./144.);
 float v=dot(a,vec3(.3,.59,.11));
 vec3 detail=mix(vec3(v),a,vFaceId>=9.?.81:.58);
 vec3 c=skin*detail*detail;
 // Keep the silver moustache and nose studs neutral under the skin tint.
 if(vFaceId==12.){
   float grey=smoothstep(.045,.053,-vPortrait.y)*(1.-smoothstep(.065,.075,-vPortrait.y));
   grey*=1.-smoothstep(.03,.041,abs(vPortrait.x));
   c=mix(c,vec3(.35,.33,.31)*v*v,grey*smoothstep(.87,1.17,v));
 }
 // A small gold highlight over the two nose studs in the source art.
 if(vFaceId==14. || vFaceId==19.){
   vec2 stud=vPortrait.xy-vec2(vFaceId==14.?.0164:.0149,-.027);
   float rim=1.-smoothstep(.001,.00185,length(stud));
   c=mix(c,vec3(.72,.42,.09),rim);
   c+=vec3(.52,.49,.37)*(1.-smoothstep(.0002,.0009,length(stud-vec2(.0004,.0006))));
 }
 // Eyes and teeth reflect neutral light even on darker complexions.
 float eye=1.-smoothstep(.005,.011,abs(vPortrait.y));
 eye*=1.-smoothstep(.012,.019,abs(abs(vPortrait.x)-.0315));
 if(vFaceId>=9.){
   vec2 iris=vec2(abs(vPortrait.x)-.0315,vPortrait.y);
   float socket=1.-smoothstep(.006,.018,length(iris*vec2(.66,1.)));
   c*=1.+socket*.26;
   // The captured eyelids still occlude the iris. Only catch light at
   // the cornea and leave the ambient occlusion under the brow.
   float glint=length(iris-vec2(sign(vPortrait.x)*.0016,.0015));
   c+=vec3(.19)*(1.-smoothstep(.00045,.00135,glint));
 }
 float teeth=vFaceId==6.?(1.-smoothstep(.002,.005,abs(vPortrait.y+.068)))*(1.-smoothstep(.012,.021,abs(vPortrait.x))):0.;
 c=mix(c,vec3(min(.46,v*v*.29)),max(eye,teeth)*smoothstep(.83,1.24,v));
 float shut=blink(seed);
 if(shut>0.){
   // The upper lid comes down to the lower one, lashes first.
   vec2 e=vec2(abs(vPortrait.x)-.0315,vPortrait.y);
   float bow=.0055-e.x*e.x*17.,lid=mix(bow,-.0042+e.x*e.x*6.,shut);
   float inside=(1.-smoothstep(.0125,.0155,abs(e.x)))*(1.-smoothstep(bow+.001,bow+.004,e.y));
   float shade=.83-.2*smoothstep(.004,.0,abs(e.y-bow));
   vec3 closed=mix(skin*shade,skin*.13,1.-smoothstep(.0004,.0016,abs(e.y-lid)));
   c=mix(c,closed,inside*smoothstep(lid-.0012,lid-.0004,e.y));
 }
 if(open>.01){
   vec2 m=vec2(vPortrait.x/.0215,(vPortrait.y+.0665)/(.0008+.0042*open));
   float gape=1.-smoothstep(.72,1.05,length(m));
   // The upper teeth just show.
   vec3 mouth=mix(vec3(.035,.008,.007),vec3(.33,.29,.24),smoothstep(.1,.5,m.y)*step(abs(m.x),.62)*.8);
   c=mix(c,mouth,gape*smoothstep(.0,.2,open));
 }
 return mix(original,c,w);
}
`;
