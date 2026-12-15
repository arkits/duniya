import * as T from "three";
import { BODY_FIT, bodyBuild, bodyRadius, pickBodyType } from "./body-types.js";
import { ridingHelmet } from "../player/helmet.js";
import { shadeFabric } from "../player/fabric.js";
import {
  createCrowdDetail,
  distant,
  distantFrames,
  sharedPanels,
} from "./detail.js";
import { createFall } from "./fall.js";
import {
  chooseFace,
  commuterFace,
  hairGrey,
  loadFaces,
  FACE_VERTEX,
  FACE_FRAGMENT,
} from "./faces.js";
import { fitArms, fitCap, UNIFORM, CAP_COLOUR } from "./police.js";
import { LATHI_COLOUR, patrolGear } from "./lathi.js";
import { tailorGarments, fitPhone, tailorSleeves } from "./tailoring.js";
import {
  distinguish,
  styleResident,
  dress,
  stature,
  idlePose,
  PIECES,
} from "./crowd-outfits.js";
import { createSim, POSE, ACTIVE } from "./crowd-ai.js";
import { CARTS, GATE } from "../districts/gateway.js";

// Frame layout written by scripts/crowd.mjs (see POSE in crowd-ai.js): three
// conversation poses, sitting cross-legged, eight stride keys, riding,
// photographing, reading a phone, leaning back on the hands, three cart
// counter keys, two keys holding a seller's pole, three photo poses, a flinch.
export { POSE };
// Frames drawn as their own batch; the rest are morph targets of these.
const SHOWN = [
  0,
  1,
  2,
  POSE.sit,
  POSE.walk,
  POSE.photo,
  POSE.phone,
  POSE.lounge,
  POSE.vend,
  POSE.pole,
  21,
  22,
  23,
  POSE.flinch,
];
// Right hand on a seller's pole, scan metres (matches scripts/crowd.mjs).
const POLE_HAND = [-0.22, 0.24];
// Roles that may turn out to be children.
const KID_ROLES = new Set([
  null,
  "poser",
  "picnic",
  "beach",
  "promenade",
  "surf",
  "customer",
]);
// Mean linear value of each scan's skin, used to keep its shading while retinting.
const SKIN_REF = { a46bc9: 0.3, acf520: 0.25 };

function weldNormals(frames) {
  // Seams in the scan split vertices; average normals over shared positions so
  // the UV islands do not show as creases.
  const p = frames[0].attributes.position,
    key = new Map(),
    group = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k =
      Math.round(p.getX(i) * 2000) +
      "," +
      Math.round(p.getY(i) * 2000) +
      "," +
      Math.round(p.getZ(i) * 2000);
    if (!key.has(k)) key.set(k, i);
    group[i] = key.get(k);
  }
  for (const g of frames) {
    g.computeVertexNormals();
    const nrm = g.attributes.normal.array,
      sum = new Float32Array(nrm.length);
    for (let i = 0; i < p.count; i++)
      for (let c = 0; c < 3; c++) sum[group[i] * 3 + c] += nrm[i * 3 + c];
    for (let i = 0; i < p.count; i++) {
      const j = group[i] * 3,
        l = Math.hypot(sum[j], sum[j + 1], sum[j + 2]) || 1;
      for (let c = 0; c < 3; c++) nrm[i * 3 + c] = sum[j + c] / l;
    }
  }
}

function morphs(frames) {
  const keyed = (base, list) => {
    for (const a of ["position", "normal"])
      frames[base].morphAttributes[a] = list.map(
        (i) => frames[i].attributes[a],
      );
  };
  keyed(POSE.walk, [5, 6, 7, 8, 9, 10, 11]);
  // The three idle bakes share joint weights and vertex order. Blend a
  // small amount of the other two gestures while people talk.
  for (let i = 0; i < 3; i++) keyed(i, [(i + 1) % 3, (i + 2) % 3]);
  // Cart work: stir forward, pull back and lift a plate.
  keyed(POSE.vend, [POSE.vend + 1, POSE.vend + 2]);
  // A seller beckoning with the free hand.
  keyed(POSE.pole, [POSE.pole + 1]);
}

const BODY_VERTEX =
  FACE_VERTEX +
  `
attribute vec4 zone;attribute vec3 patternPoint;
attribute vec4 oBottom;attribute vec4 oDrape;attribute vec4 oStyle;attribute vec4 oExtra;
varying vec4 vZone;varying vec3 garment;varying vec4 vBottom;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;
uniform float stand;
`;
const BODY_FRAGMENT =
  FACE_FRAGMENT +
  `
varying vec4 vZone;varying vec3 garment;varying vec4 vBottom;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;
uniform float stand;uniform float skinRef;
float bit(float m,float b){return mod(floor(m/b),2.);}
vec3 skinTone(float t){return mix(vec3(.437,.252,.17),vec3(.117,.054,.035),t);}
vec3 weave(vec3 c,float kind,vec3 g,float seed){
 vec2 q=vec2(g.x+g.z*.6,g.y);
 if(kind>4.5){
  vec2 d=abs(fract(q*vec2(18.,17.)+seed)-.5);
  float r=d.x+d.y;
  return mix(c,vec3(.86,.57,.21),.64*(1.-smoothstep(.026,.066,abs(r-.27))));
 }
 if(kind>3.5){
  float band=abs(fract(q.y*7.+seed)-.5);
  return mix(c,vec3(.82,.72,.55),.84*(1.-smoothstep(.034,.055,abs(band-.21))));
 }
 if(kind>2.5){
  vec2 cell=fract(q*vec2(26.,30.)+seed*7.)-.5;
  float dotm=1.-smoothstep(.12,.2,length(cell));
  return mix(c,mix(vec3(.85,.62,.2),c*.35,step(.5,fract(seed*13.))),dotm*.6);
 }
 if(kind>1.5)return c*(1.-.28*smoothstep(.35,.6,abs(sin(q.x*70.+seed*9.))));
 if(kind>.5){vec2 t=smoothstep(vec2(.55),vec2(.9),cos(q*vec2(80.,80.)));return c*(1.04-.3*t.x-.27*t.y);}
 return c;
}
`;
// Recolour the scan in place: garments get the outfit colour with the scan's
// own folds (texture over its blurred mip), skin and hair take the person's tone.
// Shared stable coverage for the body and its clothes. Fade only next to
// the lens and at the outer streaming boundary, never along the sight line.
const coverage = `
 if(vDrape.w>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<vDrape.w)discard;
`;
const BODY_COLOR =
  coverage +
  `
 vec3 tex=diffuseColor.rgb;
 float val=dot(tex,vec3(.3,.59,.11));
 float blurV=dot(texture2D(map,vMapUv,5.).rgb,vec3(.3,.59,.11));
 float fold=clamp((val+.015)/(blurV+.015),.6,1.35);
 float H=stand;
 float bare=clamp(1.-vZone.x-vZone.y-vZone.z-vZone.w,0.,1.);
 float topW=smoothstep(.3,.7,vZone.x),legW=smoothstep(.3,.7,vZone.z),footW=smoothstep(.3,.7,vZone.w);
 float mask=floor(vStyle.x+.5),kind=floor(vStyle.y+.5),sleeve=vStyle.z;
 vec3 skin=skinTone(vBottom.w)*clamp(val/skinRef,.45,1.5);
 // Hair and brows: dark texels on the head.
 float headPart=step(.8*H,garment.y)*bare;
 float hairM=headPart*(1.-smoothstep(.06,.16,val));
 float scalp=smoothstep(-.012,.02,vPortrait.y)+1.-smoothstep(-.075,-.036,vPortrait.z);
 vec3 hair=mix(vec3(.012,.01,.009),vec3(.32,.3,.28),vExtra.y*min(1.,scalp))*(.6+val*4.);
 float chroma=(tex.r-tex.b)/(tex.r+.03);
 float skinM=bare*smoothstep(.15,.4,chroma)*(1.-hairM);
 bool police=bit(mask,128.)>.5;
 vec3 top=weave(vColor.rgb,police?0.:kind,garment,vExtra.z)*mix(1.,clamp(fold,.8,1.2),.6)*.95;
 vec3 bottom=vBottom.rgb*fold*.95;
 vec3 shoe=mix(vec3(.035,.025,.02),vec3(.25,.15,.08),vStyle.w)*fold;
 vec3 c=mix(tex*vec3(.9,.82,.76),skin,skinM);
 c=mix(c,hair,hairM);
 // Collars and cuffs of the scanned shirt take the outfit: shirt colour at
 // the neck, skin or sleeve at the wrists.
 float cloth=bare*(1.-skinM)*(1.-hairM)*(1.-step(.86*H,garment.y));
 c=mix(c,step(.7*H,garment.y)>.5?top:mix(skin,top,sleeve),cloth);
 // Shape the neck opening and separate sleeve cuffs from bare hands.
 float y=garment.y/H;
 if(!police){
  float x=abs(garment.x);
  if(bit(mask,131072.)>.5){
   top=weave(vColor.rgb,kind,garment,vExtra.z);
   top*=1.-.32*(1.-smoothstep(.003,.008,abs(y-.697)))*step(.152,x);
  }
  if(bit(mask,32768.)>.5 && x<.17){
   float opening=abs(garment.x)-max(0.,(y-.68)*.76);
   float jacket=smoothstep(-.004,.002,opening)*smoothstep(.56,.58,y);
   vec3 coat=vDrape.rgb*fold;
   if(opening<.012)coat*=.55;
   if(x<.006 && y<.695 && abs(fract(y*24.)-.5)<.105)coat=vec3(.48,.36,.18);
   top=mix(top,coat,jacket);
  }
 }
 // Short sleeves bare the forearms; long ones wear the shirt colour.
 c=mix(c,top,topW);
 vec3 handTone=skinTone(vBottom.w)*(.91+.14*clamp(fold,.7,1.2));
 if(vZone.y>.001 && vZone.x>.001 && vZone.z<.1)c=top;
 c=mix(c,mix(handTone,top,sleeve),smoothstep(.445,.555,vZone.y));
 // Cut short sleeves at a straight line above the elbow, with a woven cuff.
 if(!police && sleeve<.5 && y<.74 && vZone.y>.015){
  float seam=H>1.8?1.228:1.17;
  float hem=smoothstep(seam-.002,seam+.002,garment.y);
  c=mix(handTone,top*mix(.72,1.,smoothstep(seam+.011,seam+.014,garment.y)),hem);
 }
 if(y<.74 && legW<.1){
  float hand=bare*(1.-smoothstep(.01,.32,vZone.x));
  c=mix(c,handTone*clamp(.8+.25*fold,.76,1.13),hand);
 }
 // A separate clean jaw material removes the adult scan's baked stubble
 // while preserving the lips, eyes, hairline and normal-based shading.
 if(H>1.8 && y>.84 && (vFaceId>.5 || (!police && (vExtra.x>.5 || bit(mask,${PIECES.clean}.)>.5)))){
  float chin=H-garment.y;
  float lips=(1.-smoothstep(.009,.018,abs(chin-(H>1.8?.205:.18))))*smoothstep(.105,.129,garment.z);
  float jaw=smoothstep(.155,.185,chin)*smoothstep(-.023,.032,garment.z)*(1.-lips)*bare;
  if(vExtra.x>.5)jaw=max(jaw,smoothstep(.155,.184,chin)*smoothstep(.01,.048,garment.z)*(1.-.68*lips)*bare);
  jaw*=1.-smoothstep(.234,.253,chin);
  c=mix(c,skinTone(vBottom.w)*(.71+.41*clamp(val/skinRef,.08,1.)),jaw);
 }
 // Replace the colour gradient at the neck with a bound edge. Use the
 // jaw height of each rig so the binding stays below the chin.
 if(!police && y>.76 && y<.875 && abs(garment.x)<.137) {
   bool tee=bit(mask,131072.)>.5;
   float h=garment.y-(H>1.8?1.594:1.484);
   float edge=length(vec2(garment.x,min(h,0.)))-.073;
   if(!tee && H>1.8)edge=.67*abs(garment.x)-h-.022;
   vec3 binding=top*.57;
   if(!tee && H<1.8)binding=mix(top,vec3(.66,.41,.12),.65);
   vec3 fabric=mix(binding,top,smoothstep(.006,.009,edge));
   vec3 neck=skinTone(vBottom.w)*(.93-.15*smoothstep(-.06,.02,h));
   float area=(1.-smoothstep(.116,.137,abs(garment.x)))*(1.-smoothstep(.013,.031,h));
   area*=smoothstep(-.128,-.094,h);
   c=mix(c,mix(neck,fabric,smoothstep(-.001,.001,edge)),area);
 }
 if(H<1.8 && bit(mask,1024.)>.5 && sleeve<.5 && vZone.y>.5){
  float wrist=garment.y-.932;
  if(abs(wrist)<.016)c=abs(wrist)<.005?vDrape.rgb:vec3(.79,.465,.106);
 }
 // Under a kameez or sari the hips wear the drape colour.
 float hips=smoothstep(.49*H,.51*H,garment.y)*legW;
 if(bit(mask,2.)>.5)bottom=mix(bottom,vColor.rgb*mix(1.,fold,.3),hips);
 if(bit(mask,1.)>.5)bottom=mix(bottom,vDrape.rgb*mix(1.,fold,.3),hips);
 c=mix(c,bottom,smoothstep(.42,.58,vZone.z));
 c=mix(c,shoe,footW);
 if(bit(mask,64.)>.5){
  // Wrapped waistband underneath the fitted pallu, over the trouser bow.
  float waist=(1.-smoothstep(1.087,1.114,garment.y))*max(legW,topW);
  c=mix(c,vDrape.rgb*(.86+.14*fold),waist);
 }
 if(!police && bit(mask,32.)>.5){
  float belt=smoothstep(.555*H,.56*H,garment.y)*(1.-smoothstep(.585*H,.59*H,garment.y));
  c=mix(c,vec3(.04,.025,.015)*fold,belt*max(topW,legW));
 }
 if(police)c=uniformColour(c,garment,kind,fold,vColor.rgb);
 diffuseColor.rgb=portrait(c,skinTone(vBottom.w));`;

const GARMENT_VERTEX = `
attribute vec3 capRest; uniform float stand;
attribute vec4 gAttr;attribute vec4 oBottom;attribute vec4 oDrape;attribute vec4 oStyle;attribute vec4 oExtra;
varying vec4 vG;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;varying vec3 vTop;
float bit(float m,float b){return mod(floor(m/b),2.);}
`;
const GARMENT_HIDE = `
 {
  float piece=gAttr.x,mask=oStyle.x;
  float on=piece<.5?bit(mask,1.):piece<1.5?bit(mask,2.):piece<2.5?bit(mask,4.):piece<3.5?bit(mask,8.):piece<4.5?bit(mask,16.):1.;
  if(piece==7.)on=gAttr.y==${PIECES.glasses | PIECES.shades}.?max(bit(mask,256.),bit(mask,512.)):bit(mask,gAttr.y);
  if(on<.5)transformed=vec3(0.,-50.,0.);
  else {
   bool head=piece==3.||(piece==7.&&gAttr.w>.5);
   vec3 rest=piece==4.?vec3(-.234,.9,.16):capRest;
   // Move the pouch, flap and clasp as a single rigid object at the waist.
   if(piece==7. && gAttr.y==${PIECES.sling}. && rest.y<1.10 && rest.z>.14)
     rest=vec3(-.083,1.065,.196);
   transformed=shape(transformed,rest,head?1.:0.,piece==4.?1.:0.);
  }
 }`;
const GARMENT_FRAGMENT = `
uniform sampler2D policeAtlas;
varying vec4 vG;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;varying vec3 vTop;
`;
const GARMENT_COLOR =
  coverage +
  `
 float piece=vG.x,t=vG.y,u=vG.z,kind=vStyle.y,seed=vExtra.z;
 vec3 c=piece>.5&&piece<1.5?vTop:vDrape.rgb;
 vec3 gold=vec3(.62,.42,.12);
 if(piece<.5||(piece>1.5&&piece<2.5)){
  // Sari and pallu: zari border, soft pleats and a small woven print.
  float edge=piece<.5?1.-t:min(min(u,1.-u),1.-t);
  float border=1.-smoothstep(.045,.053,edge);
  border+=1.-smoothstep(.003,.008,abs(edge-.074));
  float phase=u*6.283;
  float foldAngle=phase*9.+t+.76*sin(phase*3.);
  float pleat=piece<.5?.92+.16*cos(foldAngle)*smoothstep(.04,.72,t):1.;
  vec2 q=vec2(u*(piece<.5?40.:6.),t*(piece<.5?22.:12.));
  float motif=1.-smoothstep(.13,.21,length(fract(q+seed*5.)-.5));
  if(kind>4.5){
   vec2 d=abs(fract(q*.72)-.5);
   motif=1.-smoothstep(.035,.086,abs(d.x+d.y-.31));
  }
  c=mix(c,mix(gold,c*.5,step(.6,fract(seed*7.))),motif*step(2.5,kind)*.7);
  if(edge<.042)c*=.73+.27*smoothstep(.25,.52,abs(sin((piece<.5?u*174.:t*119.)+edge*100.)));
  c=mix(c,mix(gold,c*.45+gold*.3,step(.5,fract(seed*11.))),border*.85);
  c*=pleat;
  if(piece<.5){
    // Deep pinches sit between broad folds. Woven gold threads follow the
    // drape rather than forming a flat band all the way round the ankles.
    float pinch=1.-smoothstep(.0,.19,.5+.5*cos(foldAngle));
    c*=1.-.32*pinch*smoothstep(.09,.56,t);
    float thread=1.-smoothstep(.0015,.004,abs(edge-.027-.009*cos(phase*36.)));
    c=mix(c,gold*1.22,thread*.69);
  }
 } else if(piece<1.5){
  // Kameez or kurta hem, with a print for some.
  vec2 q=vec2(u*36.,t*14.);
  float motif=1.-smoothstep(.12,.2,length(fract(q+seed*5.)-.5));
  c=mix(c,c*.55+vDrape.rgb*.3,motif*step(2.5,kind)*.5);
  c*=1.-.25*smoothstep(.93,.97,t)*step(.5,fract(seed*3.));
  c*=.90+.1*sin(u*6.283*9.+t)+.04*cos(u*6.283*17.);
  c*=1.-.33*smoothstep(.947,.958,t)*(1.-smoothstep(.968,.983,t));
 } else if(piece<3.5){
  if(mod(floor(vStyle.x/128.),2.)>.5){
   ${CAP_COLOUR}
  } else c*=vG.w>.5?.7:1.;
 } else if(piece>6.5){
  float dye=fract(seed*31.);
  vec3 canvas=dye<.25?vec3(.025,.096,.126):dye<.5?vec3(.32,.059,.041):dye<.75?vec3(.11,.164,.073):vec3(.046,.055,.098);
  c=u<1.5?gold:u<2.5?vec3(.018,.014,.013):u<3.5?canvas:
   u<4.5?vec3(.93,.835,.66):u<5.5?vec3(.153,.065,.024):u<6.5?vec3(.41,.45,.46):
   u<7.5?vec3(.017,.035,.05):u<8.5?mix(vec3(.012,.01,.009),vec3(.32,.3,.28),vExtra.y):
   mix(canvas,vec3(.88,.37,.046),.48);
 } else if(piece>5.5){
  ${LATHI_COLOUR}
 } else if(piece>4.5){
  c=mix(vec3(.51,.53,.54),vec3(.65,.107,.018),t);
 } else {
  // Phone: a lit camera preview towards the holder, a coloured case outside.
  if(t>.9){
   c=vec3(.02,.025,.03);
   vec3 sky=mix(vec3(.55,.62,.7),vec3(.3,.5,.8),vG.w);
   totalEmissiveRadiance+=mix(vec3(.75,.6,.42),sky,smoothstep(.35,.6,vG.w))*(1.1+.15*sin(u*9.));
  } else if(t>.4){
   c=mix(vec3(.62,.07,.09),vec3(.06,.26,.62),step(.5,fract(seed*7.)));
   c=mix(c,vec3(.8,.78,.74),step(.72,fract(seed*13.)));
   c=mix(c,vec3(.55,.42,.16),step(.86,fract(seed*5.)));
   vec2 lens=vec2((u-.88)*2.,vG.w-.23);
   float r=min(length(lens),length(lens+vec2(.16,0.)));
   c=mix(c,r<.048?vec3(.014,.023,.046):vec3(.13),1.-smoothstep(.067,.084,r));
  } else c=vec3(.1,.1,.11);
 }
 diffuseColor.rgb=c;`;

export async function loadCrowd(id) {
  const path = "/crowd/" + id;
  const [buffer, map, policeAtlas, twill, faceAtlas] = await Promise.all([
    fetch(
      path + ".bin" + (typeof window === "undefined" ? "" : "?v=25-picnic"),
    ).then((r) => r.arrayBuffer()),
    new T.TextureLoader().loadAsync(path + ".jpg"),
    id === "a46bc9"
      ? new T.TextureLoader().loadAsync("/crowd/police.webp")
      : null,
    id === "a46bc9"
      ? new T.TextureLoader().loadAsync("/crowd/police-twill.webp")
      : null,
    loadFaces(),
  ]);
  if (policeAtlas) {
    twill.colorSpace = T.SRGBColorSpace;
    twill.flipY = false;
    twill.wrapS = T.RepeatWrapping;
    twill.anisotropy = 4;
    policeAtlas.flipY = false;
    policeAtlas.colorSpace = T.SRGBColorSpace;
    policeAtlas.anisotropy = 4;
  }
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const [magic, n, m, F, na, ma] = new Uint32Array(buffer, 0, 6);
  if (magic !== 0x32575243 || F !== POSE.flinch + 1)
    throw new Error("crowd: rebuild with scripts/crowd.mjs");
  let at = 24;
  const take = (Type, count) => {
    const a = new Type(buffer, at, count);
    at += Math.ceil((count * Type.BYTES_PER_ELEMENT) / 4) * 4;
    return a;
  };
  const metres = (a) => Float32Array.from(a, (v) => v / 2000);
  const index = new T.BufferAttribute(take(Uint16Array, m), 1);
  const uv = new T.BufferAttribute(take(Float32Array, n * 2), 2);
  const zone = new T.BufferAttribute(take(Float32Array, n * 4), 4);
  const bodyPos = Array.from({ length: F }, () =>
    metres(take(Int16Array, n * 3)),
  );
  let gIndex = new T.BufferAttribute(take(Uint16Array, ma), 1);
  let gAttr = new T.BufferAttribute(take(Float32Array, na * 4), 4);
  let gPos = Array.from({ length: F }, () => metres(take(Int16Array, na * 3)));
  if (id === "a46bc9") gIndex = fitCap(gIndex, gAttr, gPos);
  const female = id === "acf520";
  tailorSleeves(bodyPos, zone, index.array, female);
  fitPhone(bodyPos, gPos, gAttr, zone, female);

  // Replace the hand across the face and straight-out arms with a relaxed
  // stance and a bent-arm gesture. Keep the frame IDs for the photo cycle.
  for (const frames of [bodyPos, gPos]) {
    frames[POSE.pose] = frames[0].slice();
    frames[POSE.pose + 2] = frames[1].slice();
    // Weight shifts onto the supporting leg. Counter-rotate the chest and
    // pelvis in the same coordinates for the scan and the cloth.
    for (let k = 0; k < 8; k++) {
      const p = frames[POSE.walk + k],
        phase = (k * Math.PI) / 4;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i],
          y = p[i + 1],
          z = p[i + 2];
        const support = T.MathUtils.smoothstep(y, 0.16, 0.91);
        const twist =
          (T.MathUtils.smoothstep(y, 0.92, 1.4) - 0.5) *
          support *
          0.18 *
          Math.sin(phase);
        p[i] += twist * z + 0.024 * support * Math.cos(phase);
        p[i + 1] +=
          0.012 * support * (1 + Math.cos(2 * phase)) -
          0.048 * x * support * Math.cos(phase);
        p[i + 2] -= twist * x;
      }
    }
  }
  const standing = new T.BufferAttribute(bodyPos[0], 3);
  let height = 0;
  for (let i = 1; i < bodyPos[0].length; i += 3)
    height = Math.max(height, bodyPos[0][i]);
  // Break up cylindrical hems with vertical folds and a little flare.
  for (const p of gPos)
    for (let i = 0; i < na; i++) {
      if (gAttr.getX(i) > 1) continue;
      const u = gAttr.getZ(i) * Math.PI * 2,
        t = gAttr.getY(i);
      const fold =
        (0.005 * Math.cos(9 * u + 1.3 * t) +
          0.004 * Math.sin(6 * u) +
          0.007 * t) *
        t;
      p[3 * i] += Math.cos(u) * fold;
      p[3 * i + 2] += Math.sin(u) * fold;
    }
  ({ gIndex, gAttr, gPos } = tailorGarments(
    bodyPos,
    gPos,
    gAttr,
    gIndex,
    female,
    zone,
  ));
  const capRest = new T.BufferAttribute(gPos[0], 3);
  const frames = bodyPos.map((p) => {
    const g = new T.BufferGeometry();
    g.setIndex(index);
    g.setAttribute("uv", uv);
    g.setAttribute("zone", zone);
    g.setAttribute("patternPoint", standing);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    return g;
  });
  weldNormals(frames);
  morphs(frames);
  const garments = gPos.map((p) => {
    const g = new T.BufferGeometry();
    g.setIndex(gIndex);
    g.setAttribute("gAttr", gAttr);
    g.setAttribute("capRest", capRest);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  });
  morphs(garments);

  const mat = new T.MeshStandardMaterial({ map, roughness: 0.82 });
  const uniforms = {
    faceAtlas: { value: faceAtlas },
    stand: { value: height },
    skinRef: { value: SKIN_REF[id] },
    policeAtlas: { value: policeAtlas ?? map },
    twill: { value: twill ?? map },
  };
  const faceTransform = `
    vec3 eye=stand>1.8?vec3(-.041,1.722,.116):vec3(-.023,1.61,.112);
    vec3 faceOffset=fitFace(patternPoint,eye,stand>1.8?.31:.245,oPose.x,objectNormal);`;
  const bodyTransform = `
    #include <morphtarget_vertex>
    transformed+=faceOffset;
    // Tuck the scanned jacket hem and waist tie under the wrap.
    float tuck=step(1.,mod(oStyle.x,4.))*smoothstep(.78,.95,patternPoint.y)*
      (1.-smoothstep(1.054,1.137,patternPoint.y))*max(zone.x,zone.z);
    transformed.xz*=1.-.15*tuck;
    transformed=shape(transformed,patternPoint,smoothstep(stand-.31,stand-.21,patternPoint.y),1.-zone.z-zone.w);`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader =
      BODY_VERTEX +
      SHAPE +
      s.vertexShader
        .replace(
          "#include <morphnormal_vertex>",
          "#include <morphnormal_vertex>\n" + faceTransform,
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vZone=zone;garment=patternPoint;vBottom=oBottom;vDrape=oDrape;vStyle=oStyle;vExtra=oExtra;",
        )
        .replace("#include <morphtarget_vertex>", bodyTransform);
    s.fragmentShader =
      BODY_FRAGMENT +
      UNIFORM +
      s.fragmentShader.replace("#include <color_fragment>", BODY_COLOR);
    shadeFabric(
      s,
      "vec2(garment.x + .62 * garment.z, garment.y) * 3. + vExtra.z",
      "max(max(topW,legW),sleeve * vZone.y)",
    );
  };
  mat.customProgramCacheKey = () => "crowd-body";
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  depth.onBeforeCompile = (s) => {
    s.uniforms.stand = uniforms.stand;
    s.uniforms.faceAtlas = uniforms.faceAtlas;
    s.vertexShader =
      BODY_VERTEX +
      SHAPE +
      s.vertexShader
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvec3 objectNormal=normal;" + faceTransform,
        )
        .replace("#include <morphtarget_vertex>", bodyTransform);
  };
  depth.customProgramCacheKey = () => "crowd-body-depth";
  const gMat = new T.MeshStandardMaterial({
    roughness: 0.78,
    side: T.DoubleSide,
  });
  gMat.onBeforeCompile = (s) => {
    s.uniforms.policeAtlas = uniforms.policeAtlas;
    s.uniforms.stand = uniforms.stand;
    s.vertexShader =
      GARMENT_VERTEX +
      SHAPE +
      s.vertexShader
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vG=gAttr;vDrape=oDrape;vStyle=oStyle;vExtra=oExtra;\n#ifdef USE_INSTANCING_COLOR\n vTop=instanceColor;\n#else\n vTop=vec3(1.);\n#endif",
        )
        .replace(
          "#include <morphtarget_vertex>",
          "#include <morphtarget_vertex>" + GARMENT_HIDE,
        );
    s.fragmentShader =
      GARMENT_FRAGMENT +
      s.fragmentShader.replace("#include <color_fragment>", GARMENT_COLOR);
    shadeFabric(s, "vec2(u * 3.,t * 2.) + seed", "1. - step(2.5,piece)");
  };
  gMat.customProgramCacheKey = () => "crowd-garment";
  const gDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  gDepth.onBeforeCompile = (s) => {
    s.uniforms.stand = uniforms.stand;
    s.vertexShader =
      GARMENT_VERTEX +
      SHAPE +
      s.vertexShader.replace(
        "#include <morphtarget_vertex>",
        "#include <morphtarget_vertex>" + GARMENT_HIDE,
      );
    s.vertexShader = s.vertexShader.replace(
      /varying vec4 vG;.*?vec3 vTop;/,
      "",
    );
  };
  gDepth.customProgramCacheKey = () => "crowd-garment-depth";
  return { frames, garments, mat, depth, gMat, gDepth, height };
}

// Share textures with the scan, fitting the uniform and the carry pose
// before deriving normals and morph targets.
export function policeModel(scan) {
  const { frames, arms } = fitArms(scan.frames);
  const garments = patrolGear(frames, arms, scan.garments);
  weldNormals(frames);
  morphs(frames);
  morphs(garments);
  return { ...scan, frames, garments };
}

// The same deformation runs for the body, garments and their shadows.
// Pack the face index with pitch, torso twist and reading pose to stay
// within 16 attributes.
const SHAPE = `
${BODY_FIT}
attribute vec4 oBuild;
attribute vec4 oPose;
vec3 shape(vec3 p,vec3 rest,float head,float arm){
 float mass=oBuild.x;
 float held=mod(floor(oStyle.x/16.),2.)*smoothstep(.119,.229,p.z)*(1.-head)*smoothstep(.15,.186,abs(rest.x))*arm;
 float reading=oPose.w*step(rest.x,0.);
 held*=1.-oPose.w+reading;
 float walking=mod(floor(oStyle.x/${PIECES.walking}.),2.);
 float sari=mod(oStyle.x,2.);
 // Shorten the stride under ankle-length cloth. Keep the foot and the
 // hem on the same curve as their morph keys move past each other.
 p.z*=1.-walking*sari*.26*(1.-smoothstep(.26,.8,rest.y));
 // Leave the grip rigid regardless of the owner's build.
 // Deform in rest space so a raised arm doesn't get confused with a head,
 // and stride length and ground contacts stay independent of body weight.
 p.xz+=bodyDelta(rest,stand,oBuild)*(1.-head)*(1.-held);
 // Keep the case and the reading hand in front of the fitted cloth.
 p.z+=reading*arm*smoothstep(.15,.186,abs(rest.x))*(1.-smoothstep(.565,.77,rest.y/stand))*
    (.036*max(0.,mass)+.055*max(0.,oBuild.w));
 vec3 local=rest-vec3(0.,stand-.255,.03);
 float kid=oExtra.x;
 float jaw=1.-smoothstep(stand-.19,stand-.12,rest.y);
 local.x*=1.+head*(mass*.055+jaw*(.045*mass-.085*kid));
 float yaw=oExtra.w*head;
 float pitch=oPose.y*head;
 p.x+=rest.x*head*(mass*.055+jaw*(.045*mass-.085*kid));
 p.xz+=yaw*vec2(local.z,-local.x)-.5*yaw*yaw*local.xz;
 p.yz+=pitch*vec2(-local.z,local.y)-.5*pitch*pitch*local.yz;
 p+=local*head*kid*vec3(.29,.18,.24);
 // Shorter chin, fuller cheeks and a smaller projecting nose in children.
 p.y+=kid*head*.019*smoothstep(.15,.238,stand-rest.y);
 float cheek=1.-smoothstep(.016,.075,abs(rest.y-stand+.177));
 p.x+=local.x*kid*head*(.053+.026*cheek);
 p.z-=kid*head*.012*smoothstep(.097,.155,rest.z)*max(jaw,cheek);
 float profile=(fract(oExtra.z*83.)-.5)*head;
 p.x+=local.x*profile*.16;
 p.y+=local.y*profile*.095;
 // Lift the phone and both wrists together as the reader refocuses.
 float lift=held*oPose.y;
 p.yz+=lift*vec2(p.z-.1,1.2-p.y);
 float turn=oPose.z*mix(smoothstep(.52,.78,rest.y/stand),1.,held);
 float swing=arm*walking*oPose.z*(.5+oExtra.z)*smoothstep(.154,.221,abs(rest.x))*
    smoothstep(.68,.84,rest.y)*(1.-smoothstep(1.,1.39,rest.y));
 p.z-=sign(rest.x)*swing;
 p.xz+=turn*vec2(p.z,-p.x);
 return p;
}
`;

export async function populate(scene, sites, shadow, movers, commuters = []) {
  const models = await Promise.all(["a46bc9", "acf520"].map(loadCrowd));
  const officer = models.length;
  let seed = 7431;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const sim = createSim({ rnd });
  const agents = sim.agents;
  // Storefront shoppers use the skinned rig but share the portrait atlas.
  const shoppers = commuters.flatMap(({ dir, root }, i) => {
    const face = commuterFace(i);
    return dir || !face
      ? []
      : [{ x: root.position.x, z: root.position.z, face }];
  });
  const kits = [];
  const dummy = new T.Object3D();
  const linear = (hex) => new T.Color(hex);
  function outfit(o) {
    const top = linear(o.top),
      bottom = linear(o.bottom),
      drape = linear(o.drape);
    return {
      top,
      a: [bottom.r, bottom.g, bottom.b, o.skin],
      b: [drape.r, drape.g, drape.b, 0],
      c: [o.mask, o.pattern, o.sleeve, o.shoe],
    };
  }
  // Who someone is: scan, outfit and size. Roles without a fixed job may
  // turn out to be children.
  function person({ role = null, female, child, phone = false } = {}) {
    const model =
      role === "police" ? 0 : female != null ? +female : rnd() < 0.48 ? 1 : 0;
    child ??= KID_ROLES.has(role) && agents.length > 0 && rnd() < 0.09;
    const o = dress(rnd, { female: model === 1, role, child, kits });
    if (phone) o.mask |= PIECES.phone;
    const measured = stature(rnd, model === 1, child);
    // Both hands must clear the stall counter even on shorter characters.
    const height =
      role === "vendor"
        ? Math.max(measured, models[model].height * (model ? 0.925 : 0.945))
        : measured;
    return {
      model,
      child,
      o,
      height,
      scale: height / models[model].height,
      girth: (child ? 1.05 : 0.98) + rnd() * 0.04,
    };
  }
  // Place a person. Returns the agent, or null if the spot is taken.
  function spawn(site, x, z, yaw, pose, who, opts = {}) {
    const { free = false, gap = 0.77, mode, home, lift = 0 } = opts;
    if (
      !free &&
      site &&
      (!site.clear(x, z, 0.28) ||
        Math.hypot(x - site.spawn.x, z - site.spawn.z) < 4.3)
    )
      return null;
    if (agents.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < gap * gap))
      return null;
    who ??= person({ role: opts.role });
    const nearby = new Set();
    const faces = new Map();
    for (const shopper of shoppers) {
      const d = (x - shopper.x) ** 2 + (z - shopper.z) ** 2;
      if (d < 36)
        faces.set(
          shopper.face,
          Math.min(faces.get(shopper.face) ?? Infinity, d),
        );
    }
    for (const other of agents) {
      const d = (x - other.x) ** 2 + (z - other.z) ** 2;
      if (d >= 36) continue;
      if (other.model === who.model) nearby.add(other.clothColour);
      const id = other.portraitId || (other.model === 1 ? -1 : 0);
      faces.set(id, Math.min(faces.get(id) ?? Infinity, d));
    }
    distinguish(who.o, nearby);
    if (pose == null) pose = idlePose(rnd, opts.role);
    if (who.child && (pose === POSE.photo || pose === POSE.phone))
      pose = Math.floor(rnd() * 3);
    if (pose === POSE.photo || pose === POSE.phone) who.o.mask |= PIECES.phone;
    const walking = mode === "wander";
    const a = sim.add({
      x,
      z,
      yaw,
      site,
      ground: site ? undefined : () => 0.11,
      role: opts.role ?? (walking ? "walker" : "idle"),
      pose,
      mode,
      home,
      lift,
      scale: who.scale,
      strideScale: who.o.mask & PIECES.long ? 0.74 : 1,
      height: who.height,
      speed: (1.05 + rnd() * 0.3) * who.scale * (who.child ? 0.85 : 1),
      // A walker with a phone stops to read it.
      stand: who.o.mask & PIECES.phone ? POSE.phone : POSE.talk,
      canPhone: !who.child,
    });
    a.model = who.o.kind === "police" ? officer : who.model;
    a.girth = who.girth;
    const seed = rnd();
    a.portraitId = chooseFace(who.model === 1, who.child, seed, faces);
    a.build = styleResident(who.o, seed, {
      child: who.child,
      female: who.model === 1,
      role: a.role,
      seated: a.seated,
    });
    a.bodyType = who.o.bodyType;
    a.bodySeed = who.o.bodySeed;
    a.radius = bodyRadius(a.build, who.child);
    a.extra = [who.child ? 1 : 0, hairGrey(a.portraitId, who.o.hair), seed, 0];
    a.kind = who.o.kind;
    a.clothColour = a.kind === "sari" ? who.o.drape : who.o.top;
    a.look3 = outfit(who.o);
    return a;
  }
  const rot = (yaw, lx, lz) => [
    lx * Math.cos(yaw) + lz * Math.sin(yaw),
    -lx * Math.sin(yaw) + lz * Math.cos(yaw),
  ];
  // Somebody (1-3 friends) posing for a photographer, `d` metres ahead.
  function photoOp(site, x, z, yaw, d = 3.4) {
    const n = rnd() < 0.4 ? 1 : rnd() < 0.6 ? 2 : 3;
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    const spots = [];
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * 0.66 + (rnd() - 0.5) * 0.1;
      const [ox, oz] = rot(yaw, lx, d + (rnd() - 0.5) * 0.3);
      spots.push([x + ox, z + oz]);
    }
    if (
      !site.clear(x, z, 0.4) ||
      spots.some(([sx, sz]) => !site.clear(sx, sz, 0.35))
    )
      return null;
    const near = (px, pz) =>
      agents.some((o) => (px - o.x) ** 2 + (pz - o.z) ** 2 < 0.8);
    if (near(x, z) || spots.some(([sx, sz]) => near(sx, sz))) return null;
    const ph = spawn(
      site,
      x,
      z,
      yaw,
      POSE.photo,
      person({ role: "photographer", phone: true }),
      {
        role: "photographer",
      },
    );
    if (!ph) return null;
    const posers = spots
      .map(([sx, sz]) =>
        spawn(
          site,
          sx,
          sz,
          Math.atan2(-fx, -fz),
          POSE.pose,
          person({ role: "poser" }),
          {
            role: "poser",
            gap: 0.5,
          },
        ),
      )
      .filter(Boolean);
    if (posers.length) sim.photoGroup(ph, posers);
    return ph;
  }
  // Two to four friends, sometimes a family with a child, strolling together.
  function walkGroup(site, x, z, yaw, home) {
    const n = 2 + Math.floor(rnd() * rnd() * 3);
    const g = [];
    const fam = n > 2 && rnd() < 0.4;
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * 0.66;
      const [ox, oz] = rot(yaw, lx, 0);
      const who = person({ role: "group", child: fam && i === n - 1 });
      const a = spawn(site, x + ox, z + oz, yaw, POSE.walk, who, {
        role: "group",
        gap: 0.55,
      });
      if (a) g.push(a);
    }
    if (g.length > 1) sim.walkGroup(g, { home });
    else
      for (const a of g)
        ((a.mode = "wander"), (a.home = home), (a.anchor = null));
  }
  function talkCircle(site, x, z, n, r, seated, opts = {}) {
    const g = [];
    const turn = rnd() * 6.28;
    for (let j = 0; j < n; j++) {
      const ang = turn + (j * 2 * Math.PI) / n;
      const pose = seated ? (rnd() < 0.75 ? POSE.sit : POSE.lounge) : null;
      const a = spawn(
        site,
        x + Math.sin(ang) * r,
        z + Math.cos(ang) * r,
        ang + Math.PI,
        pose,
        null,
        { gap: 0.5, ...opts },
      );
      if (a) g.push(a);
    }
    if (g.length > 1) sim.talkGroup(g);
    return g;
  }

  const jetty = sites.gateway;
  // Visitors on the sand keep off the picnic mats; picnickers use the plain site.
  const sand = sites.chowpatty;
  const onMat = (x, z, r) =>
    (sand?.mats ?? []).some((m) => {
      const dx = x - m.x,
        dz = z - m.z;
      if (dx * dx + dz * dz > (m.w + m.d + r) ** 2) return false;
      const c = Math.cos(m.yaw),
        s = Math.sin(m.yaw);
      return (
        Math.abs(dx * c - dz * s) < m.w / 2 + r &&
        Math.abs(dx * s + dz * c) < m.d / 2 + r
      );
    });
  const beach = sand && {
    ...sand,
    clear: (x, z, r) => sand.clear(x, z, r) && !onMat(x, z, r ?? 0.3),
  };
  // People at work come first so visitors keep their distance.
  if (beach) {
    for (const q of beach.people)
      if (q.role === "vendor")
        // Behind the cart counter, close enough to cook on it.
        spawn(
          beach,
          -13.95,
          q.z,
          -Math.PI / 2,
          POSE.vend,
          person({ role: "vendor" }),
          {
            role: "vendor",
            free: true,
          },
        );
    for (const s of beach.sellers ?? []) {
      // Balloon and pinwheel sellers hold their pole in the right hand.
      const who = person({ role: "seller" });
      const yaw = Math.PI / 2 + (rnd() - 0.5) * 1.6;
      const [hx, hz] = rot(
        yaw,
        POLE_HAND[0] * who.scale,
        POLE_HAND[1] * who.scale,
      );
      spawn(beach, s.x - hx, s.z - hz, yaw, POSE.pole, who, {
        role: "seller",
        free: true,
        gap: 0.3,
      });
    }
  }
  if (jetty)
    for (const [x, z, yaw] of CARTS) {
      // Chai and snack carts: the vendor works along the long side.
      const [ox, oz] = rot(yaw, 0.1, -0.86);
      spawn(jetty, x + ox, z + oz, yaw, POSE.vend, person({ role: "vendor" }), {
        role: "vendor",
        free: true,
      });
    }
  // Photographs: at the Gateway with the arch behind, on the beach with the sea.
  if (jetty)
    for (let k = 0, made = 0; k < 60 && made < 6; k++) {
      const x = -90 + rnd() * 20,
        z = -137 + rnd() * 10;
      const yaw = Math.atan2(GATE.x - x, GATE.z - z) + (rnd() - 0.5) * 0.3;
      if (photoOp(jetty, x, z, yaw, 3.2 + rnd() * 1.2)) made++;
    }
  if (beach) {
    for (let k = 0, made = 0; k < 60 && made < 6; k++) {
      const x = -26 - rnd() * 10,
        z = 30 + rnd() * 185;
      if (photoOp(beach, x, z, -Math.PI / 2 + (rnd() - 0.5) * 0.5)) made++;
    }
    // Families on their mats.
    for (const m of beach.mats ?? []) {
      const c = Math.cos(m.yaw),
        s = Math.sin(m.yaw);
      // Seats along the long sides and one end, hips inside the mat.
      const seats = [
        [-0.08 * m.w, m.d / 2 - 0.18, Math.PI],
        [0.1 * m.w, -(m.d / 2 - 0.18), 0],
        [-(m.w / 2 - 0.2), 0, Math.PI / 2],
        [0.12 * m.w, m.d / 2 - 0.18, Math.PI],
      ];
      const n = 2 + Math.floor(rnd() * 3);
      const g = [];
      for (const [lx, lz, face] of seats.slice(0, n)) {
        const x = m.x + lx * c + lz * s,
          z = m.z - lx * s + lz * c;
        const a = spawn(
          sand,
          x,
          z,
          m.yaw + face + (rnd() - 0.5) * 0.3,
          rnd() < 0.7 ? POSE.sit : POSE.lounge,
          person({ role: "picnic" }),
          { role: "picnic", free: true, gap: 0.45, lift: 0.026 },
        );
        if (a) g.push(a);
      }
      if (g.length > 1) sim.talkGroup(g);
    }
  }
  for (const s of [beach, jetty])
    if (s)
      for (const q of s.people) {
        if (q.role === "vendor" || (q.role === "picnic" && s.mats)) continue;
        const walking = q.role === "promenade" || q.role === "surf";
        spawn(
          s,
          q.x,
          q.z,
          q.yaw + Math.PI,
          q.role === "picnic" ? POSE.sit : walking ? POSE.walk : null,
          null,
          {
            role:
              q.role === "police" || q.role === "photo"
                ? q.role === "photo"
                  ? "photographer"
                  : "police"
                : (q.role ?? null),
            mode: walking ? "wander" : undefined,
            home: walking
              ? {
                  x0: q.x - 2.5,
                  x1: q.x + 2.5,
                  z0: Math.max(18, q.z - 40),
                  z1: Math.min(232, q.z + 40),
                }
              : undefined,
          },
        );
      }
  if (beach) {
    for (let i = 0; i < 12; i++) {
      const x = -20 - rnd() * 12,
        z = 25 + rnd() * 190;
      walkGroup(beach, x, z, rnd() < 0.5 ? 0 : Math.PI, {
        x0: x - 4,
        x1: x + 4,
        z0: Math.max(18, z - 50),
        z1: Math.min(232, z + 50),
      });
    }
    for (let i = 0; i < 51; i++)
      talkCircle(beach, -29 - rnd() * 20, 35 + rnd() * 169, 3, 0.89, i % 3 > 0);
    for (let i = 0; i < 40; i++) {
      const x = -22.6 - rnd() * 6.4,
        z = 27 + rnd() * 191;
      spawn(beach, x, z, i % 2 ? Math.PI : 0, POSE.walk, null, {
        mode: "wander",
        home: {
          x0: x - 3,
          x1: x + 3,
          z0: Math.max(18, z - 35),
          z1: Math.min(232, z + 35),
        },
      });
    }
  }
  if (jetty) {
    const plaza = { r: 24, x: -66, z: -118 };
    for (let i = 0; i < 10; i++)
      walkGroup(
        jetty,
        -95 + rnd() * 68,
        -145 + rnd() * 62,
        rnd() * 6.28,
        plaza,
      );
    for (let i = 0; i < 90; i++) {
      const x = -95 + rnd() * 68,
        z = -145 + rnd() * 62;
      const angle = rnd() * Math.PI * 2;
      if (i % 3 === 0)
        spawn(jetty, x, z, angle, POSE.walk, null, {
          mode: "wander",
          home: { r: 14, x, z },
        });
      else {
        const pair = [spawn(jetty, x, z, angle, null)];
        pair.push(
          spawn(
            jetty,
            x + Math.sin(angle) * 1.1,
            z + Math.cos(angle) * 1.1,
            angle + Math.PI,
            null,
          ),
        );
        if (pair[0] && pair[1]) sim.talkGroup(pair);
      }
    }
  }
  for (const sign of [-1, 1])
    for (let i = 0; i < 60; i++) {
      const z = 15 + rnd() * 56;
      const x = 72 + sign * (9.87 + rnd() * 1.04);
      const walk = sites.fort && i % 3 === 0;
      spawn(
        sites.fort,
        x,
        z,
        -sign * Math.PI * 0.5 + rnd() * 2 - 1,
        walk ? POSE.walk : null,
        null,
        walk
          ? {
              mode: "wander",
              home: { x0: x - 0.65, x1: x + 0.65, z0: 14, z1: 71 },
            }
          : {},
      );
    }

  // One instanced body and one garment mesh per scan and pose, sized for
  // everyone; each frame fills them with whoever currently holds that pose.
  const instanced = (geometry, count) => {
    const attrs = {};
    for (const k of [
      "oBottom",
      "oDrape",
      "oStyle",
      "oExtra",
      "oBuild",
      "oPose",
    ]) {
      attrs[k] = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
      attrs[k].setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(k, attrs[k]);
    }
    return attrs;
  };
  const write = (attrs, mesh, i, p) => {
    mesh.setColorAt(i, p.look3.top);
    attrs.oBottom.array.set(p.look3.a, i * 4);
    attrs.oDrape.array.set(p.look3.b, i * 4);
    attrs.oStyle.array.set(p.look3.c, i * 4);
    attrs.oExtra.array.set(p.extra, i * 4);
    attrs.oBuild.array.set(p.build, i * 4);
    attrs.oPose.setXYZW(
      i,
      p.portraitId,
      p.pitch ?? 0,
      p.twist ?? 0,
      +(p.pose === POSE.phone),
    );
  };
  const flush = (attrs, n) => {
    for (const a of Object.values(attrs)) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  };
  const falls = new Map();
  function makeFall(a) {
    const model = models[a.model];
    const fall = createFall(
      model,
      a.fallSpeed,
      (body, garment) => {
        body.morphAttributes = {};
        garment.morphAttributes = {};
        const mesh = new T.InstancedMesh(body, model.mat, 1);
        const cloth = new T.InstancedMesh(garment, model.gMat, 1);
        mesh.name = "Fallen resident";
        cloth.name = "Fallen clothing";
        const attrs = instanced(body, 1);
        for (const [k, v] of Object.entries(attrs)) garment.setAttribute(k, v);
        mesh.setColorAt(0, a.look3.top);
        cloth.instanceColor = mesh.instanceColor;
        cloth.instanceMatrix = mesh.instanceMatrix;
        mesh.customDepthMaterial = model.depth;
        cloth.customDepthMaterial = model.gDepth;
        for (const m of [mesh, cloth]) {
          m.castShadow = m.receiveShadow = true;
          m.frustumCulled = false;
          scene.add(m);
        }
        return { mesh, cloth, attrs };
      },
      a.dead ? a.shot : null,
    );
    // The player walked away and came back: the body is where it fell.
    if (a.dead && a.settled) fall.settle();
    return fall;
  }
  const batches = [];
  if (agents.some((a) => a.model === officer))
    models.push(policeModel(models[0]));
  const updateDetail = await createCrowdDetail(commuters);
  const batchOf = models.map(() => []);
  for (const [
    model,
    { mat, gMat, gDepth, frames, garments },
  ] of models.entries()) {
    const count = agents.filter((p) => p.model === model).length;
    if (!count) continue;
    const farFrames = updateDetail && distantFrames(frames);
    const batch = (pose, body, garment) => {
      const mesh = new T.InstancedMesh(body, mat, count);
      // Allocate the morph texture before the first visibility pass reduces
      // mesh.count. A whole district can be offscreen on the first frame.
      const keys = body.morphAttributes.position?.length;
      if (keys)
        mesh.setMorphAt(0, { morphTargetInfluences: Array(keys).fill(0) });
      mesh.setColorAt(0, new T.Color());
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = "Residents";
      mesh.count = 0;
      mesh.visible = false;
      const attrs = instanced(body, count);
      // The garments share the body's per-instance data.
      const cloth = new T.InstancedMesh(garment, gMat, count);
      cloth.instanceMatrix = mesh.instanceMatrix;
      cloth.instanceColor = mesh.instanceColor;
      cloth.morphTexture = mesh.morphTexture;
      for (const [k, a] of Object.entries(attrs)) garment.setAttribute(k, a);
      mesh.customDepthMaterial = models[model].depth;
      cloth.customDepthMaterial = gDepth;
      cloth.frustumCulled = false;
      cloth.castShadow = cloth.receiveShadow = true;
      cloth.name = "Resident clothing";
      cloth.count = 0;
      cloth.visible = false;
      scene.add(mesh, cloth);
      const b = { mesh, cloth, pose, attrs, n: 0, keys: keys ?? 0 };
      batches.push(b);
      return b;
    };
    for (const pose of SHOWN) {
      const far =
        farFrames && batch(pose, farFrames[pose], sharedPanels(garments[pose]));
      const near = batch(pose, frames[pose], garments[pose]);
      batchOf[model][pose] = { near, far };
    }
  }
  // Share one rider mesh across all moving rickshaws, sedans and motorcycles.
  // Read each entry's root every frame: a carjacking gives the entry a new
  // body, which may be a different kind of vehicle.
  const seated = (o) =>
    (o.userData.half < 1 || o.userData.sedan) && !o.userData.tip;
  const drivers = movers;
  const riders = new T.InstancedMesh(
    models[0].frames[POSE.ride],
    models[0].mat,
    Math.max(1, drivers.length),
  );
  riders.setColorAt(0, new T.Color());
  const riderAttrs = instanced(
    models[0].frames[POSE.ride],
    Math.max(1, drivers.length),
  );
  const riderLooks = drivers
    .filter((t) => seated(t.root))
    .map((_, i) => ({
      portraitId: chooseFace(false, false, (i * 0.618034) % 1),
      look3: outfit(dress(rnd, { female: false })),
      extra: [0, 0, rnd(), 0],
    }));
  for (const [i, r] of riderLooks.entries()) {
    const type = pickBodyType((i * 0.754877 + 0.31) % 1);
    r.build = bodyBuild(type, r.extra[2]).map((value) => value * 0.62);
    r.look3.c[0] = 0;
    r.extra[1] = hairGrey(r.portraitId, 0);
  }
  riders.castShadow = riders.receiveShadow = true;
  riders.frustumCulled = false;
  scene.add(riders);
  const seat = new T.Matrix4(),
    ridePose = new T.Matrix4(),
    facing = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(0, 1, 0),
      Math.PI,
    );
  const [helmet, visor] = ridingHelmet().children.map(
    ({ geometry, material, name }) => {
      const mesh = new T.InstancedMesh(
        geometry,
        material,
        Math.max(1, drivers.length),
      );
      mesh.name = "Traffic " + name;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    },
  );
  // Both batches follow the same head transform, including on banked bikes.
  visor.instanceMatrix = helmet.instanceMatrix;
  // Centre on the baked commuter's skull, 12 mm off the bike centreline.
  const head = new T.Matrix4().makeTranslation(-0.012, 1.328, 0.115);
  const local = new T.Matrix4();
  // The rider bake is Eric's height; seat offsets below were tuned for it.
  const riderScale = 1.859 / models[0].height;
  function seatDrivers(pos) {
    let count = 0,
      h = 0;
    for (const [i, { root }] of drivers.entries()) {
      if (
        !seated(root) ||
        !root.visible ||
        root.position.distanceToSquared(pos) > 65 ** 2
      )
        continue;
      const bike = root.userData.bike;
      if (root.userData.sedan) {
        dummy.position.set(0.36, 0.211, 0.018);
        dummy.scale.setScalar(0.806 * riderScale);
      } else {
        dummy.position.set(0, bike ? 0.296 : 0.556, bike ? 0.114 : -0.18);
        dummy.scale.setScalar((bike ? 0.985 : 0.813) * riderScale);
      }
      seat.compose(dummy.position, facing, dummy.scale);
      root.updateMatrix();
      ridePose.multiplyMatrices(root.matrix, seat);
      riders.setMatrixAt(count, ridePose);
      write(riderAttrs, riders, count++, riderLooks[i % riderLooks.length]);
      if (bike) {
        helmet.setMatrixAt(h++, local.multiplyMatrices(ridePose, head));
      }
    }
    visor.count = helmet.count = h;
    if (h) helmet.instanceMatrix.needsUpdate = true;
    riders.count = count;
    if (count) {
      riders.instanceMatrix.needsUpdate = true;
      riders.instanceColor.needsUpdate = true;
      flush(riderAttrs, count);
    }
  }
  const disc = shadow(1, 1);
  const shade = new T.InstancedMesh(
    disc.geometry,
    disc.material,
    agents.length,
  );
  shade.frustumCulled = false;
  scene.add(shade);
  const weights = { morphTargetInfluences: Array(7).fill(0) };
  const pair = { morphTargetInfluences: [0, 0] };
  const one = { morphTargetInfluences: [0] };
  let elapsed = 0;
  function animate(b, i, a) {
    const pose = b.pose;
    if (pose === POSE.walk) {
      const f = a.phase % 8,
        k = Math.floor(f),
        t = f - k,
        w = weights.morphTargetInfluences;
      w.fill(0);
      // Periodic cubic interpolation preserves velocity at every stride key.
      for (let j = -1; j <= 2; j++) {
        const key = (k + j + 8) % 8;
        const x = Math.abs(t - j);
        if (key)
          w[key - 1] =
            x <= 1
              ? 1 - 2.5 * x * x + 1.5 * x ** 3
              : 0.5 * (2 - x) ** 2 * (1 - x);
      }
      b.mesh.setMorphAt(i, weights);
    } else if (pose < 3) {
      // Talking: a little of the other two gestures; whoever has the floor
      // in a chat gestures in bursts, phrase by phrase.
      const phase = a.gesture + elapsed * (0.98 + 0.09 * a.gesture);
      a.speak = T.MathUtils.damp(a.speak ?? 0, a.talking ?? 0, 3, a.dt ?? 0);
      const burst =
        a.speak *
        Math.max(0, Math.sin(elapsed * 1.3 + a.gesture * 2)) ** 2 *
        (0.7 + 0.3 * Math.sin(elapsed * 4.1 + a.gesture));
      pair.morphTargetInfluences[0] =
        0.04 +
        0.04 * Math.sin(phase) +
        burst * 0.32 * (0.5 + 0.5 * Math.sin(phase * 0.7));
      pair.morphTargetInfluences[1] =
        0.044 +
        0.044 * Math.sin(phase * 1.78 + 0.8) +
        burst * 0.26 * (0.5 + 0.5 * Math.cos(phase * 0.9));
      // Keep the three weights in the same frame order as the agent
      // changes batches. This eases into a new gesture instead of snapping.
      const w = pair.morphTargetInfluences;
      const mix = (a.talkMix ??= [0, 0, 0]);
      const alpha = a.wasTalking ? 1 - Math.exp(-7 * a.dt) : 1;
      const j = (pose + 1) % 3,
        k = (pose + 2) % 3;
      mix[j] += (w[0] - mix[j]) * alpha;
      mix[k] += (w[1] - mix[k]) * alpha;
      mix[pose] = 1 - mix[j] - mix[k];
      w[0] = mix[j];
      w[1] = mix[k];
      b.mesh.setMorphAt(i, pair);
    } else if (pose === POSE.vend) {
      // Stirring on the griddle; every few seconds a plate is handed over.
      const serve = Math.max(0, Math.sin(elapsed * 0.45 + a.gesture)) ** 6;
      const stir = 0.5 + 0.5 * Math.sin(elapsed * 3.1 + a.gesture * 3);
      pair.morphTargetInfluences[0] = stir * 0.85 * (1 - serve);
      pair.morphTargetInfluences[1] = serve;
      b.mesh.setMorphAt(i, pair);
    } else if (pose === POSE.pole) {
      // Beckoning passers-by now and then.
      one.morphTargetInfluences[0] =
        Math.max(0, Math.sin(elapsed * 0.8 + a.gesture)) ** 2 *
        (0.75 + 0.25 * Math.sin(elapsed * 6 + a.gesture));
      b.mesh.setMorphAt(i, one);
    }
  }
  const yawQ = new T.Quaternion(),
    tiltQ = new T.Quaternion(),
    tiltAxis = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  const frustum = new T.Frustum();
  const projectionView = new T.Matrix4();
  const bounds = new T.Sphere(new T.Vector3(), 4);
  // Only residents actively changing build need a per-frame update. A new
  // target mid-transition starts from the current shape, even off camera.
  const changing = new Map();
  function setBodyType(resident, type, duration = 0.6) {
    const a = resident.isObject3D ? resident.userData : resident;
    const to = bodyBuild(type, a.bodySeed, a.extra?.[0]);
    a.bodyType = type;
    if (duration > 0) {
      changing.set(a, { from: a.build.slice(), to, duration, elapsed: 0 });
    } else {
      changing.delete(a);
      // Keep the array referenced by the skinned rig's shader uniforms.
      for (let i = 0; i < 4; i++) a.build[i] = to[i];
      a.radius = bodyRadius(to, a.extra?.[0]);
    }
  }
  function updateCrowd(dt, pos, camera, view, driving) {
    elapsed += dt;
    updateDetail?.(camera);
    for (const [a, transition] of changing) {
      transition.elapsed += dt;
      const t = T.MathUtils.smoothstep(
        transition.elapsed,
        0,
        transition.duration,
      );
      for (let i = 0; i < 4; i++)
        a.build[i] = T.MathUtils.lerp(transition.from[i], transition.to[i], t);
      a.radius = bodyRadius(a.build, a.extra?.[0]);
      if (t === 1) changing.delete(a);
    }
    seatDrivers(pos);
    const active = sim.update(dt, pos, driving);
    for (const [a, fall] of falls) {
      if (
        a.mode !== "fallen" ||
        Math.abs(a.x - pos.x) >= ACTIVE ||
        Math.abs(a.z - pos.z) >= ACTIVE
      ) {
        for (const mesh of [fall.batch.mesh, fall.batch.cloth]) {
          mesh.removeFromParent();
          mesh.geometry.dispose();
          mesh.dispose();
        }
        falls.delete(a);
      } else fall.batch.mesh.visible = fall.batch.cloth.visible = false;
    }
    // Cull only the rendered instances. Walkers keep following their routes
    // behind the camera. Leave room for shadows and nearby reflections.
    if (view) {
      view.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        projectionView.multiplyMatrices(
          view.projectionMatrix,
          view.matrixWorldInverse,
        ),
      );
    }
    for (const b of batches) b.n = 0;
    let cnt = 0;
    for (const a of active) {
      const x = a.x,
        z = a.z;
      const d = (x - pos.x) ** 2 + (z - pos.z) ** 2;
      let fall = falls.get(a);
      if (a.mode === "fallen") {
        if (!fall) falls.set(a, (fall = makeFall(a)));
        fall.update(dt, a.timer);
        if (a.dead && !a.settled) a.settled = (a.downFor += dt) > 2.6;
      }
      if (d > 104 ** 2) continue;
      if (view && d > 12 ** 2) {
        bounds.center.set(x, a.y + 1, z);
        if (!frustum.intersectsSphere(bounds)) continue;
      }
      const lens = (camera.x - x) ** 2 + (camera.z - z) ** 2;
      a.look3.b[3] = Math.max(
        T.MathUtils.smoothstep(d, 78 ** 2, 104 ** 2),
        1 - T.MathUtils.smoothstep(lens, 0.14 ** 2, 0.63 ** 2),
      );
      const level = batchOf[a.model][a.pose];
      a.distant = distant(lens, a.distant);
      const b =
        fall?.batch ?? (a.distant && level?.far ? level.far : level?.near);
      if (!b) continue;
      const i = fall ? 0 : b.n++;
      a.dt = dt;
      dummy.position.set(x, a.y + 0.006, z);
      // Breathing and a slow shift of weight from foot to foot.
      const standing = !fall && !a.seated && a.pose !== POSE.walk;
      const breath = standing
        ? 1 + 0.004 * Math.sin(elapsed * 1.7 + a.gesture)
        : 1;
      dummy.scale.set(a.scale * a.girth, a.scale * breath, a.scale * a.girth);
      yawQ.setFromAxisAngle(up, a.yaw);
      let tx = fall ? 0 : a.tiltX,
        tz = fall ? 0 : a.tiltZ;
      if (standing) {
        const sway =
          0.012 * Math.sin(elapsed * 0.55 + a.gesture * 1.7) +
          0.006 * Math.sin(elapsed * 1.31 + a.gesture);
        // Sideways, across the way they face.
        tx += Math.cos(a.yaw) * sway;
        tz -= Math.sin(a.yaw) * sway;
      }
      const lean = Math.hypot(tx, tz);
      if (lean > 1e-5) {
        tiltAxis.set(tz / lean, 0, -tx / lean);
        tiltQ.setFromAxisAngle(tiltAxis, lean);
        dummy.quaternion.multiplyQuaternions(tiltQ, yawQ);
      } else dummy.quaternion.copy(yawQ);
      dummy.updateMatrix();
      b.mesh.setMatrixAt(i, dummy.matrix);
      if (fall) a.extra[3] = 0;
      else if (a.pose !== POSE.walk || a.glanceAt) {
        // Head turns towards whoever they are watching, else idles about.
        const phase = elapsed * (0.5 + 0.04 * a.gesture) + a.gesture;
        let target = a.seated
          ? Math.sin(phase) * 0.18 + Math.sin(phase * 2.7) * 0.065
          : 0.075 * Math.sin(elapsed * 0.9 + a.gesture) +
            0.046 * Math.sin(elapsed * 0.37 + 3 * a.gesture);
        const who =
          a.glanceAt?.who ??
          (a.seated && a.mode === "idle" && d < 49 ? pos : null);
        if (who) {
          const relative = Math.atan2(who.x - x, who.z - z) - a.yaw;
          if (Math.cos(relative) > 0.2) target = Math.sin(relative) * 0.38;
        }
        a.extra[3] = T.MathUtils.damp(a.extra[3], target, 4, dt);
      } else
        a.extra[3] =
          0.075 * Math.sin(elapsed * 1.7 + a.gesture) +
          0.046 * Math.sin(elapsed * 0.63 + 3 * a.gesture);
      // A listener dips their chin occasionally. A speaker marks phrases
      // with head and shoulder movement. Walkers counter-swing with the feet.
      const rhythm = elapsed * (1.27 + 0.13 * a.gesture) + a.gesture;
      const step = Math.sin((a.phase * Math.PI) / 4);
      const beat = Math.max(0, Math.sin(rhythm * 0.59)) ** 5;
      const focus = a.pose === POSE.phone || a.pose === POSE.photo;
      const nod = focus
        ? 0.047 * Math.sin(rhythm) + 0.035 * beat
        : a.pose === POSE.walk
          ? 0.019 * Math.cos((a.phase * Math.PI) / 2)
          : 0.022 * Math.sin(rhythm) +
            beat * (0.07 + 0.065 * (a.talking ?? 0)) * Math.sin(3.6 * rhythm);
      const turn =
        a.pose === POSE.walk
          ? step * (0.036 + 0.03 * a.extra[2])
          : a.pose < 3
            ? 0.045 * Math.sin(rhythm * 0.51) +
              0.075 * (a.speak ?? 0) * Math.sin(rhythm)
            : 0;
      a.pitch = fall ? 0 : T.MathUtils.damp(a.pitch ?? 0, nod, 12, dt);
      a.twist = fall ? 0 : T.MathUtils.damp(a.twist ?? 0, turn, 16, dt);
      if (focus) a.extra[3] *= Math.exp(-8 * dt);
      write(b.attrs, b.mesh, i, a);
      if (a.pose !== POSE.phone && a.pose !== POSE.photo)
        b.attrs.oStyle.array[4 * i] &= ~PIECES.phone;
      else b.attrs.oStyle.array[4 * i] |= PIECES.phone;
      if (a.pose === POSE.walk) b.attrs.oStyle.array[4 * i] |= PIECES.walking;
      if (fall) {
        b.mesh.visible = b.cloth.visible = true;
        b.mesh.instanceMatrix.needsUpdate =
          b.mesh.instanceColor.needsUpdate = true;
        flush(b.attrs, 1);
      } else animate(b, i, a);
      a.wasTalking = a.pose < 3;
      if (d < 52 ** 2) {
        const sat = a.seated,
          s = a.scale * 1.08;
        dummy.rotation.set(-Math.PI / 2, 0, a.yaw);
        dummy.position.y += 0.014;
        dummy.scale.set(
          (sat ? 1.35 : 0.83) * s,
          (a.pose === POSE.lounge ? 1.55 : sat ? 1.16 : 0.68) * s,
          1,
        );
        dummy.updateMatrix();
        shade.setMatrixAt(cnt++, dummy.matrix);
      }
    }
    for (const b of batches) {
      const { mesh, cloth, n } = b;
      mesh.count = cloth.count = n;
      mesh.visible = cloth.visible = n > 0;
      if (!n) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.clearUpdateRanges();
      mesh.instanceColor.addUpdateRange(0, n * 3);
      mesh.instanceColor.needsUpdate = true;
      flush(b.attrs, n);
      if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
    }
    shade.count = cnt;
    shade.instanceMatrix.needsUpdate = true;
  }
  // For physics and other systems: every resident as a live, world-space
  // agent ({ x, y, z, yaw, role, pose, radius, height, seated, mode, ... };
  // x and z are writable) and a way to shove one.
  updateCrowd.agents = agents;
  updateCrowd.setBodyType = setBodyType;
  updateCrowd.impact = sim.impact;
  /**
   * Shoot a resident: they go down for good, the ragdoll taking the bullet
   * at `point` (world) travelling along `dir` (world unit vector) with
   * `power` m/s. Returns false if they were already down.
   */
  updateCrowd.shoot = (a, point, dir, power) => {
    const c = Math.cos(a.yaw),
      s = Math.sin(a.yaw),
      w = a.scale * a.girth;
    const ox = point.x - a.x,
      oz = point.z - a.z;
    const shot = {
      point: new T.Vector3(
        (c * ox - s * oz) / w,
        (point.y - a.y) / a.scale,
        (s * ox + c * oz) / w,
      ),
      dx: c * dir.x - s * dir.z,
      dz: s * dir.x + c * dir.z,
      power,
    };
    const l = Math.hypot(shot.dx, shot.dz) || 1;
    shot.dx /= l;
    shot.dz /= l;
    if (!sim.shotDown(a, dir.x, dir.z, shot)) return false;
    a.downFor = 0;
    a.settled = false;
    // Rebuild the fall for a resident already knocked over by something else.
    const fall = falls.get(a);
    if (fall) {
      for (const mesh of [fall.batch.mesh, fall.batch.cloth]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
      falls.delete(a);
    }
    return true;
  };
  /** World position of a fallen resident's hips, or null. */
  updateCrowd.bodyOf = (a) => {
    const p = falls.get(a)?.points.hips;
    if (!p) return null;
    const c = Math.cos(a.yaw),
      s = Math.sin(a.yaw),
      w = a.scale * a.girth;
    return new T.Vector3(
      a.x + (c * p.x + s * p.z) * w,
      a.y + p.y * a.scale,
      a.z + (-s * p.x + c * p.z) * w,
    );
  };
  updateCrowd.sim = sim;
  return updateCrowd;
}
