import * as T from "three";
import {
  benchDrop,
  kerbFrames,
  seatDrop,
  shoeCentre,
  sitOnKerb,
} from "./kerb-seat.ts";
import { createCricket, cricketFrames } from "./cricket.ts";
import { beachFootball, footballFrames } from "./beach-football.ts";
import { feedingFrames, feedingProps } from "./feeding.ts";
import type { Feeder } from "./feeding.ts";
import { localStreet } from "../world/open/streets.ts";
import {
  handcarts,
  cartVisitors,
  juhu,
} from "../world/open/district-layout.ts";
import { TEA_HOUSE } from "../world/shop-layout.ts";
import { fruitCarts } from "../world/market.ts";
import { COMPLEXION_GLSL, lightComplexion } from "./complexion.ts";
import { lightHair, roundHair, thinHair } from "./hair.ts";
import { crowdBags, marketGrip } from "./shopping.ts";
import { shoeContacts } from "./contacts.ts";
import { padKeys, weighKeys } from "./pose-keys.ts";
import { seatBus, busQueue } from "./bus-passengers.ts";
import { createTrainPassengers, seatedFrame } from "./train-passengers.ts";
import { WIND, windTime } from "../render/breeze.ts";
import { reduceDetail, wasHidden } from "../render/culling.ts";
import { strained } from "../render/strain.ts";
import { whiten } from "../render/shared-shaders.ts";
import { nextTurn } from "../render/turns.ts";
import { BODY_FIT, bodyBuild, bodyRadius, pickBodyType } from "./body-types.ts";
import { ridingHelmet } from "../player/helmet.ts";
import {
  lightMarketVisitor,
  type marketLight,
} from "../render/market-light.ts";
import { shadeFabric } from "../player/fabric.ts";
import {
  CASTER,
  createCrowdDetail,
  distantFrames,
  FIGURINE,
  levelFor,
  sharedPanels,
} from "./detail.ts";
import { bakedJoints, createFall } from "./fall.ts";
import { bind } from "./skin.ts";
import { BLEND_RANGE, createPoseBlends } from "./pose-blend.ts";
import { RISE } from "../physics/get-up.ts";
import { segment, standingJoints } from "../physics/ragdoll.ts";
import { skullPoses } from "./skull.ts";
import {
  chooseFace,
  commuterFace,
  hairGrey,
  loadFaces,
  FACE_VERTEX,
  FACE_FRAGMENT,
} from "./faces.ts";
import { fitArms, fitCap, UNIFORM, CAP_COLOUR } from "./police.ts";
import { LATHI_COLOUR, patrolGear } from "./lathi.ts";
import {
  addCamera,
  addChai,
  tailorGarments,
  fitPhone,
  tailorSleeves,
} from "./tailoring.ts";
import {
  distinguish,
  styleResident,
  dress,
  stature,
  idlePose,
  PIECES,
} from "./crowd-outfits.ts";
import { createStreetCrowd } from "./street-crowd.ts";
import { createStare } from "./stare.ts";
import { onlooker } from "./commuters.ts";
import {
  beachFamilies,
  districtFolk,
  promenadeSeats,
} from "./district-folk.ts";
import {
  crossings,
  bridgeCircuit,
  deckClear,
  followBridge,
  onBridge,
} from "../world/open/footbridges.ts";
import {
  createSim,
  freshen,
  POSE,
  ACTIVE,
  isSeated,
  isStriding,
} from "./crowd-ai.ts";
import { runningKeys } from "./running.ts";
import { swingArms } from "./arm-swing.ts";
import { relaxHands } from "./hands.ts";
import {
  armWeights,
  CARRY,
  carriedPosture,
  GAIT,
  gaitOf,
  packArms,
  packGait,
} from "./gait.ts";
import { streetBrooms, sweepingFrames } from "./sweeping.ts";
import { alley } from "../world/litter.ts";
import { fightFrames } from "./fist-fight.ts";
import { calm, swingOf } from "./mood.ts";
import { extension } from "../player/fight-pose.ts";
import { CARTS, GATE } from "../districts/gateway.ts";
import { patchShader } from "../render/patch-shader.ts";
import type {
  CrowdModel,
  CrowdSite,
  CrowdSites,
  PoseBatch,
  Home,
  Agent,
  PersonLook,
} from "../types/crowd.ts";
import {
  drivingFrames,
  headShifts,
  mountOf,
  ridingFrames,
  takeSaddle,
  takeSeat,
} from "./motorist.ts";
import { riderDistance } from "./rider-target.ts";
import { cabinFor } from "../vehicles/cabin-layout.ts";
import type { TrafficEntry, Vehicle, XZ } from "../types/vehicles.ts";
import { toMapX, toMapZ, toSiteX, toSiteZ } from "../world/sites.ts";
import type { Commuter } from "../types/people.ts";
import type { Outfit } from "./crowd-outfits.ts";
import type { Joints } from "../physics/ragdoll.ts";
import type { Resident, Site } from "../types/crowd.ts";

/** How one of the shared riders looks. */
export interface RiderLook {
  pose: number;
  portraitId?: number;
  look3: { top: T.Color; a: number[]; b: number[]; c: number[] };
  extra: number[];
  build?: number[];
  bodyType?: string;
  bodySeed?: number;
  // Only residents have these.
  mode?: string;
  pitch?: number;
  twist?: number;
  handLift?: number;
}
/** The batches one pose is drawn with, from close up to far away. */
type Levels = Batch[];
/** A rider off their bike. */
interface Thrown {
  a: Agent;
  entry: TrafficEntry;
  root: Vehicle;
}
interface SpawnOptions {
  /** Stand there whatever is in the way. */
  free?: boolean;
  gap?: number; // m kept to everyone else
  role?: string;
  mode?: string;
  home?: Home | null;
  lift?: number;
}

// Frame layout written by scripts/crowd.mjs (see POSE in crowd-ai.ts): three
// conversation poses, sitting cross-legged, eight stride keys, riding,
// photographing, reading a phone, leaning back on the hands, three cart
// counter keys, two keys holding a seller's pole, three photo poses, a flinch.
export { POSE };
/** At the wheel for the CID and the army (police-force.ts). */
const PLAIN_UNIFORM: Record<string, Partial<Outfit>> = {
  cid: { top: 0x17181b, bottom: 0x17181b, drape: 0x17181b },
  army: { top: 0x5b5f40, bottom: 0x565a3d, drape: 0x4a4d35 },
};

// Packed in oPose.w so the two meshes and their shadows can share a pose
// without another vertex attribute. Riders and ragdolls use their own poses.
export function crowdPosture(pose: number, fallen = false, gesture = 0) {
  if (fallen || pose === POSE.ride) return -2;
  if (isSeated(pose)) return pose === POSE.sit ? -1 + gesture * 0.4 : -1;
  if (pose === POSE.photo) return 2 + gesture;
  return +(pose === POSE.phone);
}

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
  POSE.run,
];
// Where riders who are still on their bikes wait, outside every district.
const AWAY = 1e6;
// Mean height of the soles over a running stride, scan metres.
const RUN_LIFT = 0.135;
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

function weldNormals(frames: T.BufferGeometry[]) {
  // Seams in the scan split vertices; average normals over shared positions so
  // the UV islands do not show as creases.
  const p = frames[0].attributes.position,
    key = new Map<string, number>(),
    group = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k =
      Math.round(p.getX(i) * 2000) +
      "," +
      Math.round(p.getY(i) * 2000) +
      "," +
      Math.round(p.getZ(i) * 2000);
    if (!key.has(k)) key.set(k, i);
    group[i] = key.get(k)!;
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

function morphs(frames: T.BufferGeometry[]) {
  const keyed = (base: number, list: number[]) => {
    for (const a of ["position", "normal"] as const)
      frames[base].morphAttributes[a] = list.map(
        (i) => frames[i].attributes[a],
      );
  };
  for (const pose of [POSE.walk, POSE.run])
    keyed(
      pose,
      [1, 2, 3, 4, 5, 6, 7].map((k) => pose + k),
    );
  // The three idle bakes share joint weights and vertex order. Blend a
  // small amount of the other two gestures while people talk.
  for (let i = 0; i < 3; i++) keyed(i, [(i + 1) % 3, (i + 2) % 3]);
  // Cart work: stir forward, pull back and lift a plate.
  keyed(POSE.vend, [POSE.vend + 1, POSE.vend + 2]);
  // A seller beckoning with the free hand.
  keyed(POSE.pole, [POSE.pole + 1]);
}

// Store a signed hand lift in the seated posture range. The rest scan
// identifies the correct hand even when the fingers cross on the lap.
// Pivoting the normal along with the forearm keeps the cuff light attached.
const SEATED_ARM = `
vec3 seatedArm(vec3 value,float point){
  if(oPose.w<=-1.5 || oPose.w>=0. || oPose.w==-1.)return value;
  float side=sign(patternPoint.x);
  float lift=max(0.,side*(oPose.w+1.)*2.5);
  float elbow=stand>1.8?1.215:1.16;
  float weight=(1.-smoothstep(elbow-.09,elbow+.075,patternPoint.y))*
    smoothstep(.142,.185,abs(patternPoint.x))*(1.-zone.z-zone.w);
  float angle=lift*weight;
  if(angle<.001)return value;
  vec3 pivot=stand>1.8?vec3(.246*side,.398,.16):vec3(side>0.?.216:-.16,.372,.175);
  vec3 q=value-pivot*point;
  // Raise the hand first and open it outwards on the upstroke.
  float a=angle*.71;
  q.yz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.yz;
  float b=side*angle*.22;
  q.xz=mat2(cos(b),-sin(b),sin(b),cos(b))*q.xz;
  return q+pivot*point;
}
`;
const BODY_VERTEX =
  FACE_VERTEX +
  `
attribute vec4 zone;attribute vec3 patternPoint;
attribute vec4 oBottom;attribute vec4 oDrape;attribute vec4 oStyle;attribute vec4 oExtra;
varying vec4 vZone;varying vec3 garment;varying vec4 vBottom;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;flat varying float vMouth;
uniform float stand;
// See speech(): the open mouth is packed with the complexion.
float mouth(){return floor(oBottom.w*.5)/15.;}
`;
// Average the print once a repeat spans only a few pixels. Filtering
// before fract avoids gold flecks flashing on moving, distant residents.
const PRINT = `
float printDetail(vec2 repeats){
 vec2 span=fwidth(repeats);
 return 1.-smoothstep(.12,.58,max(span.x,span.y));
}
vec3 clothDye(vec3 color,float seed){
 float luma=dot(color,vec3(.25,.62,.13));
 // Sun and the washing stone take the edge off every dye, some more than others.
 return mix(color,vec3(luma)*vec3(1.03,1.,.95),.16+.16*fract(seed*7.7))*(.77+.17*fract(seed*19.));
}
`;
const BODY_FRAGMENT =
  PRINT +
  FACE_FRAGMENT +
  COMPLEXION_GLSL +
  `
varying vec4 vZone;varying vec3 garment;varying vec4 vBottom;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;flat varying float vMouth;
uniform float stand;uniform float skinRef;
float bit(float m,float b){return mod(floor(m/b),2.);}
vec3 skinTone(float t){return mix(vec3(.437,.252,.17),vec3(.117,.054,.035),t);}
vec3 weave(vec3 c,float kind,vec3 g,float seed){
 vec2 q=vec2(g.x+g.z*.6,g.y);
 c=clothDye(c,seed);
 if(kind>4.5){
  vec2 d=abs(fract(q*vec2(18.,17.)+seed)-.5);
  float r=d.x+d.y;
  float thread=1.-smoothstep(.026,.066,abs(r-.27));
  return mix(c,vec3(.69,.44,.17),.56*mix(.18,thread,printDetail(q*vec2(18.,17.))));
 }
 if(kind>3.5){
  float band=abs(fract(q.y*7.+seed)-.5);
  float stripe=1.-smoothstep(.034,.055,abs(band-.21));
  return mix(c,vec3(.73,.64,.5),.76*mix(.18,stripe,printDetail(vec2(q.y*7.))));
 }
 if(kind>2.5){
  vec2 cell=fract(q*vec2(26.,30.)+seed*7.)-.5;
  float dotm=1.-smoothstep(.12,.2,length(cell));
  return mix(c,mix(vec3(.85,.62,.2),c*.35,step(.5,fract(seed*13.))),mix(.08,dotm,printDetail(q*vec2(26.,30.)))*.52);
 }
 if(kind>1.5)return c*(1.-.28*mix(.68,smoothstep(.35,.6,abs(sin(q.x*70.+seed*9.))),printDetail(vec2(q.x*22.28))));
 if(kind>.5){vec2 t=smoothstep(vec2(.55),vec2(.9),cos(q*vec2(80.,80.)));return c*mix(.905,1.04-.3*t.x-.27*t.y,printDetail(q*12.73));}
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
 bool footballKit=vExtra.x>.5 && kind==6.;
 bool cricketKit=kind==7. || kind==8.,batting=kind==8.;
 bool sweeper=kind==9.;
 if(footballKit||cricketKit||sweeper)kind=0.;
 float shirtFold=bit(mask,131072.)>.5?1.:clamp(fold,.71,1.25);
 vec3 top=(police?vColor.rgb:weave(vColor.rgb,kind,garment,vExtra.z))*shirtFold*.95;
 vec3 bottom=mix(vBottom.rgb,vec3(dot(vBottom.rgb,vec3(.25,.62,.13))),.24)*fold*.95;
 vec3 shoe=mix(vec3(.035,.025,.02),vec3(.25,.15,.08),vStyle.w)*fold;
 vec3 c=mix(tex*vec3(.9,.82,.76),skin,skinM);
 c=mix(c,hair,hairM);
 // Collars and cuffs of the scanned shirt take the outfit: shirt colour at
 // the neck, skin or sleeve at the wrists.
 float cloth=bare*(1.-skinM)*(1.-hairM)*(1.-step(.86*H,garment.y));
 c=mix(c,step(.7*H,garment.y)>.5?top:mix(skin,top,sleeve),cloth);
 // The scan's white collar stands up behind the neck, above the shirt.
 if(H>1.8 && !police){
  float nape=smoothstep(.835,.845,garment.y/H)*(1.-smoothstep(.9,.91,garment.y/H))*(1.-smoothstep(-.01,.03,garment.z))*bare;
  c=mix(c,bit(mask,131072.)>.5?skinTone(vBottom.w)*.8:top*.9,nape*(1.-smoothstep(.12,.3,chroma)*(1.-smoothstep(.45,.6,val)))*(1.-hairM));
 }
 // Shape the neck opening and separate sleeve cuffs from bare hands.
 float y=garment.y/H;
 if(!police){
  float x=abs(garment.x);
  if(bit(mask,131072.)>.5){
   top*=1.-.32*(1.-smoothstep(.003,.008,abs(y-.697)))*step(.152,x);
  }
  // The button stand, stitched edges and recessed button holes are
  // confined to the shirt front. Fade the stitching before it aliases.
  if((H>1.8||sweeper) && bit(mask,131072.)<.5 && garment.z>.06 && y>.56 && y<.815){
    float detail=1.-smoothstep(.004,.019,fwidth(garment.x));
    float seam=1.-smoothstep(.001,.003,abs(x-.014));
    float button=length(vec2(x,fract((garment.y-.026)*11.)/11.-.04545));
    top*=1.-detail*(.38*seam+.07*step(x,.014)+.36*(1.-smoothstep(.006,.009,button)));
    top=mix(top,vec3(.52,.45,.34),detail*(1.-smoothstep(.004,.006,button)));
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
 if(bit(mask,1.)>.5)bottom=mix(bottom,(sweeper?vColor.rgb:vDrape.rgb)*mix(1.,fold,.3),hips);
 c=mix(c,bottom,smoothstep(.42,.58,vZone.z));
 if(footballKit && legW>.5){
   // Match the twin stripes on the shorts and the turnover of the socks.
   float hem=smoothstep(.537,.544,garment.y);
   float sock=1.-smoothstep(.24,.247,garment.y);
   vec3 stripe=vec3(.86,.78,.61);
   float band=abs(abs(garment.y-.578)-.017);
   vec3 fabric=mix(bottom,stripe,1.-smoothstep(.006,.011,band));
   vec3 shin=mix(handTone,mix(stripe,vColor.rgb,step(.207,garment.y)),sock);
   c=mix(shin,fabric,hem);
 }
 if(cricketKit){
   // Shirt yoke and side piping, white trainers, batting gloves and pads.
   vec3 white=vec3(.84,.846,.79)*fold;
   shoe=white;
   float stripe=abs(garment.y-1.38+.27*abs(garment.x));
   if(topW>.5 && (stripe<.013 || (abs(garment.z)<.024 && abs(garment.x)>.12)))c=white;
   if(batting){
     if(vZone.y>.4 && garment.y<.966)c=white;
     if(legW>.5 && garment.y>.12 && garment.y<.59 && garment.z>-.02)
       c=white*(.88+.12*cos(garment.x*188.));
   }
 }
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
 if(police){
  c=uniformColour(c,garment,kind,fold,vColor.rgb);
  // Khaki that has been to the laundry a hundred times.
  float cloth=max(topW,max(legW,vZone.y));
  c=mix(c,vec3(dot(c,vec3(.25,.62,.13)))*vec3(1.08,1.,.8),.42*cloth);
 }
 c=portrait(c,skinTone(vBottom.w),vExtra.z,vMouth);
 diffuseColor.rgb=complexion(c,skinTone(vBottom.w),garment,H,hairM*(1.-topW),footW,max(topW,legW));`;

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
  if(piece==7.)on=gAttr.y==${PIECES.glasses | PIECES.shades}.?max(bit(mask,256.),bit(mask,512.)):
    gAttr.y==${PIECES.part | PIECES.curls | PIECES.crop}.?max(max(bit(mask,${PIECES.part}.),bit(mask,${PIECES.curls}.)),bit(mask,${PIECES.crop}.)):bit(mask,gAttr.y);
  bool fruit=piece==5. && sellingFruit();
  if(fruit){
    on=gAttr.y;
    transformed.y+=gAttr.z*.061-.012;
    transformed.z-=.032;
  }
  // Build the pav from the same seven rings as the fruit. Widen the
  // shoulders of the roll and keep the bottom against the plate.
  if(piece==5. && servingPav() && gAttr.y>.5){
    float h=gAttr.z;
    float shoulder=smoothstep(.17,.43,abs(h-.5))*(1.-step(.49,abs(h-.5)));
    transformed.xz+=normal.xz/max(.001,length(normal.xz))*(.001+.019*shoulder)*step(.01,h)*step(h,.99);
    transformed.y+=.009+.051*h;
  }
  if(piece==9.)on=drinking()?1.:0.;
  if(piece==4.&&drinking())on=0.;
  bool device=piece==4.||piece==8.||piece==9.;
  if(device && oPose.w>=2.)on=(piece==8.)==hasCamera()?1.:0.;
  atRest=capRest;
  if(piece==4. && carried()){transformed=capRest;armPart=1.;}
  if(on<.5)transformed=vec3(0.,-50.,0.);
  else {
   if(piece==3. && oStyle.y>=7.){
     float crown=smoothstep(1.807,1.915,capRest.y);
     transformed.x-=capRest.x*crown*.31;
     transformed.y-=crown*.033;
     transformed.z-=(capRest.z-.025)*crown*.27;
   }
   bool head=piece==3.||(piece==7.&&gAttr.w>.5);
   vec3 rest=device?vec3(-.234,.9,.16):fruit?vec3(.234,.9,.16):capRest;
   // Move the pouch, flap and clasp as a single rigid object at the waist.
   if(piece==7. && gAttr.y==${PIECES.sling}. && rest.y<1.10 && rest.z>.14)
     rest=vec3(-.083,1.065,.196);
   transformed=shape(transformed,rest,head?1.:0.,device||fruit?1.:0.);
   if(piece<2.5 && upright()){
     // Pin the tuck and shoulder. The free end of the pallu trails
     // behind the back, with finer ripples across its width.
     float t=gAttr.y,u=gAttr.z;
     float push=gust(instanceMatrix[3].xyz);
     float phase=windTime*3.4+oExtra.z*31.-t*6.;
     if(piece>1.5){
       float loose=smoothstep(.68,1.04,t);
       float wave=sin(phase+u*4.);
       transformed.x+=loose*(.045*push+.022*wave);
       transformed.z-=loose*(.012+push*(.065+.022*wave));
       transformed.y+=loose*push*(.016+.011*wave);
     } else {
       // Keep the hem outside the stride. Both sides of the wrap's UV
       // seam sample the same wave.
       float wave=sin(phase+u*18.84956);
       float flare=t*t*(.005+.014*push)*(.62+.55*wave);
       transformed.xz+=flare*vec2(cos(u*6.283185),sin(u*6.283185));
       transformed.y+=flare*.42;
       // Each step throws the cloth to the other side, the hem last.
       float walking=mod(floor(oStyle.x/${PIECES.walking}.),2.);
       float throw_=walking*t*t*sin(windTime*5.4+oExtra.z*31.-t*1.7);
       transformed.x+=.017*throw_;
       transformed.z-=.012*walking*t*t;
     }
   }
  }
 }`;
const GARMENT_FRAGMENT =
  PRINT +
  `
uniform sampler2D policeAtlas;
varying vec4 vG;varying vec4 vDrape;flat varying vec4 vStyle;varying vec4 vExtra;varying vec3 vTop;
`;
const GARMENT_COLOR =
  coverage +
  `
 float piece=vG.x,t=vG.y,u=vG.z,kind=vStyle.y,seed=vExtra.z;
 vec3 c=piece>.5&&piece<1.5?vTop:vDrape.rgb;
 vec3 gold=vec3(.56,.34,.115);
 if(piece<2.5)c=clothDye(c,seed);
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
  motif=mix(kind>4.5?.24:.09,motif,printDetail(q));
  c=mix(c,mix(gold,c*.5,step(.6,fract(seed*7.))),motif*step(2.5,kind)*.56);
  if(edge<.042)c*=.73+.27*smoothstep(.25,.52,abs(sin((piece<.5?u*174.:t*119.)+edge*100.)));
  c=mix(c,mix(gold,c*.45+gold*.3,step(.5,fract(seed*11.))),border*.85);
  if(kind==9.){
    c=mix(vDrape.rgb,vec3(.043,.016,.009),motif*.83);
    c=mix(c,vec3(.008,.29,.31),clamp(border,0.,1.));
    // The work shirt hangs over the waistband.
    c=mix(vTop*.89,c,smoothstep(.19,.195,t));
  }
  c*=pleat;
  // Self-shading along the shoulder fold and where cloth gathers at the waist.
  if(piece>1.5)c*=.9+.13*cos(phase*4.+t*2.)-.14*smoothstep(.64,.82,t);
  else c*=.76+.24*smoothstep(.0,.27,t);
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
  motif=mix(.08,motif,printDetail(q));
  c=mix(c,c*.55+vDrape.rgb*.3,motif*step(2.5,kind)*.5);
  c*=1.-.25*smoothstep(.93,.97,t)*step(.5,fract(seed*3.));
  c*=.90+.1*sin(u*6.283*9.+t)+.04*cos(u*6.283*17.);
  c*=1.-.33*smoothstep(.947,.958,t)*(1.-smoothstep(.968,.983,t));
 } else if(piece<3.5){
  if(mod(floor(vStyle.x/128.),2.)>.5){
   ${CAP_COLOUR}
  } else c*=vG.w>.5?.7:1.;
 } else if(piece>8.5){
  c=u<.5?mix(vec3(.42,.108,.052),vec3(.72,.29,.125),seed):
    u<1.5?vec3(.92,.72,.48):vec3(.31,.121,.032);
 } else if(piece>7.5){
  c=u<.5?vec3(.011,.012,.014):u<1.5?vec3(.038,.043,.049):
    u<2.5?vec3(.54,.48,.38):u<3.5?vec3(.031,.094,.122):vec3(.004,.011,.026);
 } else if(piece>6.5){
  float dye=fract(seed*31.);
  if(u>9.5)c=hairStrands(u,vG.w,vExtra.y,step(abs(t-${PIECES.curls}.),.5),seed);
  else if(t==${PIECES.knit}.){
   // A cotton skullcap, white or cream, now and then black.
   c=mix(vec3(.74,.72,.66),vec3(.62,.52,.36),smoothstep(.55,.8,dye));
   if(dye>.86)c=vec3(.03,.029,.032);
  }else{
  vec3 canvas=dye<.25?vec3(.025,.096,.126):dye<.5?vec3(.32,.059,.041):dye<.75?vec3(.11,.164,.073):vec3(.046,.055,.098);
  c=u<1.5?gold:u<2.5?vec3(.018,.014,.013):u<3.5?canvas:
   u<4.5?vec3(.93,.835,.66):u<5.5?vec3(.153,.065,.024):u<6.5?vec3(.41,.45,.46):
   u<7.5?vec3(.017,.035,.05):u<8.5?mix(vec3(.012,.01,.009),vec3(.32,.3,.28),vExtra.y):
   mix(canvas,vec3(.88,.37,.046),.48);
  }
 } else if(piece>5.5){
  ${LATHI_COLOUR}
 } else if(piece>4.5){
  if(vG.w<-.5 && t>.5){
    // Ragged edges of the fried filling. Filter the crumbs at street distance.
    vec2 p=vec2(vG.w+2.,u);
    float grain=sin(53.*p.x+8.*sin(19.*u))*cos(81.*u+13.*p.x)*printDetail(p*9.);
    float h=u+.036*sin(16.*p.x)+.021*grain;
    vec3 crust=mix(vec3(.93,.47,.154),vec3(.34,.084,.014),smoothstep(.69,.98,u));
    vec3 fritter=mix(vec3(.26,.048,.006),vec3(.79,.245,.013),smoothstep(.29,.45,h));
    c=h<.25?crust:h<.55?fritter:h<.61?vec3(.072,.19,.012):h<.68?vec3(.44,.044,.008):crust;
    c*=.9+.22*grain-.32*(1.-smoothstep(.01,.08,abs(h-.68)));
  } else c=vG.w>.5?mix(vec3(.29,.145,.009),vec3(.92,.4,.026),u):
    mix(vec3(.51,.53,.54),vec3(.65,.107,.018),t);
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

export async function loadCrowd(
  id: string,
  { light }: { light?: ReturnType<typeof marketLight> } = {},
) {
  const path = "/crowd/" + id;
  const [buffer, map, policeAtlas, twill, faceAtlas] = await Promise.all([
    fetch(T.DefaultLoadingManager.resolveURL(path + ".bin")).then((r) =>
      r.arrayBuffer(),
    ),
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
    twill!.colorSpace = T.SRGBColorSpace;
    twill!.flipY = false;
    twill!.wrapS = T.RepeatWrapping;
    twill!.anisotropy = 4;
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
  const take = (
    Type:
      | Uint16ArrayConstructor
      | Float32ArrayConstructor
      | Int16ArrayConstructor,
    count: number,
  ) => {
    const a = new Type(buffer, at, count);
    at += Math.ceil((count * Type.BYTES_PER_ELEMENT) / 4) * 4;
    return a;
  };
  const metres = (a: Float32Array | Int16Array | Uint16Array) =>
    Float32Array.from(a, (v) => v / 2000);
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
  swingArms(bodyPos, zone, female);
  const hands = relaxHands(bodyPos, index.array, zone, female),
    { standing } = hands,
    arms = packArms(zone, armWeights(bodyPos[0], index.array, female));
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
  // The run, for the scan and for what hangs on it.
  const still = new T.BufferGeometry().setIndex(index);
  still.setAttribute("position", hands.running);
  still.setAttribute("zone", zone);
  bodyPos.push(...runningKeys(still, height));
  const worn = new T.BufferGeometry().setIndex(gIndex);
  worn.setAttribute("position", new T.BufferAttribute(gPos[0], 3));
  worn.setAttribute("gAttr", gAttr);
  gPos.push(...runningKeys(worn, height));
  const tailored = tailorGarments(bodyPos, gPos, gAttr, gIndex, female, zone);
  ({ gIndex, gAttr, gPos } = tailored);
  const capRest = new T.BufferAttribute(gPos[0], 3);
  const frames = bodyPos.map((p) => {
    const g = new T.BufferGeometry();
    g.setIndex(index);
    g.setAttribute("uv", uv);
    g.setAttribute("zone", arms);
    g.setAttribute("patternPoint", standing);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    return g;
  });
  weldNormals(frames);
  morphs(frames);
  const garments = gPos.map((p, pose) => {
    const g = new T.BufferGeometry();
    g.setIndex(gIndex);
    g.setAttribute("gAttr", gAttr);
    g.setAttribute("capRest", capRest);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.computeVertexNormals();
    roundHair(g, tailored.heads[pose], gAttr);
    return g;
  });
  addCamera(garments[POSE.photo], female);
  addChai(garments[POSE.phone], female);
  morphs(garments);

  const mat = new T.MeshStandardMaterial({ map, roughness: 0.82 });
  const uniforms = {
    windTime,
    faceAtlas: { value: faceAtlas },
    stand: { value: height },
    skinRef: { value: SKIN_REF[id as keyof typeof SKIN_REF] },
    policeAtlas: { value: policeAtlas ?? map },
    twill: { value: twill ?? map },
  };
  const faceTransform = `
    vec3 eye=stand>1.8?vec3(-.041,1.722,.116):vec3(-.023,1.61,.112);
    vec3 faceOffset=fitFace(patternPoint,eye,stand>1.8?.31:.245,oPose.x,objectNormal);`;
  const bodyTransform = `
    #include <morphtarget_vertex>
    transformed=seatedArm(transformed,1.)+faceOffset;
    atRest=patternPoint;armPart=armOf(zone);
    if(oBottom.w>=2.)transformed.y-=jawDrop(vPortrait,mouth());
    // Tuck the scanned jacket hem and waist tie under the wrap.
    float tuck=step(1.,mod(oStyle.x,4.))*smoothstep(.78,.95,patternPoint.y)*
      (1.-smoothstep(1.054,1.137,patternPoint.y))*max(mod(zone.x,2.),zone.z);
    transformed.xz*=1.-.15*tuck;
    transformed=shape(transformed,patternPoint,smoothstep(stand-.31,stand-.21,patternPoint.y),1.-zone.z-zone.w);`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader =
      BODY_VERTEX +
      SHAPE +
      SEATED_ARM +
      patchShader(
        s.vertexShader,
        [
          "#include <morphnormal_vertex>",
          "#include <morphnormal_vertex>\n" +
            faceTransform +
            "armPart=armOf(zone);if(carried())objectNormal=carriedNormal(objectNormal,patternPoint);objectNormal=turnedNormal(seatedArm(objectNormal,0.),patternPoint,smoothstep(stand-.31,stand-.21,patternPoint.y));",
        ],
        [
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vZone=unpackZone(zone);garment=patternPoint;vMouth=mouth();vBottom=vec4(oBottom.rgb,mod(oBottom.w,2.));vDrape=oDrape;vStyle=vec4(oStyle.xyz,fract(oStyle.w));vExtra=oExtra;",
        ],
        ["#include <morphtarget_vertex>", bodyTransform],
      );
    s.fragmentShader =
      BODY_FRAGMENT +
      UNIFORM +
      patchShader(s.fragmentShader, ["#include <color_fragment>", BODY_COLOR]);
    if (light) lightMarketVisitor(s, light);
    lightComplexion(s);
    shadeFabric(
      s,
      "vec2(garment.x + .62 * garment.z, garment.y) * 3. + vExtra.z",
      "max(max(topW,legW),sleeve * vZone.y)",
      1.5,
    );
  };
  mat.customProgramCacheKey = () => (light ? "crowd-body-lit" : "crowd-body");
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  depth.onBeforeCompile = (s) => {
    s.uniforms.windTime = windTime;
    s.uniforms.stand = uniforms.stand;
    s.uniforms.faceAtlas = uniforms.faceAtlas;
    s.vertexShader =
      BODY_VERTEX +
      SHAPE +
      SEATED_ARM +
      patchShader(
        s.vertexShader,
        [
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvec3 objectNormal=normal;" + faceTransform,
        ],
        ["#include <morphtarget_vertex>", bodyTransform],
      );
  };
  depth.customProgramCacheKey = () => "crowd-body-depth";
  const gMat = new T.MeshStandardMaterial({
    roughness: 0.78,
    side: T.DoubleSide,
  });
  gMat.onBeforeCompile = (s) => {
    s.uniforms.policeAtlas = uniforms.policeAtlas;
    s.uniforms.windTime = windTime;
    s.uniforms.stand = uniforms.stand;
    s.vertexShader =
      GARMENT_VERTEX +
      SHAPE +
      patchShader(
        s.vertexShader,
        [
          "#include <morphnormal_vertex>",
          `#include <morphnormal_vertex>
          objectNormal=turnedNormal(objectNormal,gAttr.x==4.?vec3(-.234,.9,.16):capRest,gAttr.x==3.||(gAttr.x==7.&&gAttr.w>.5)?1.:0.);`,
        ],
        [
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vG=gAttr;if(gAttr.x==5.)vG.w=servingPav()?-2.+normal.x+.25*normal.z:sellingFruit()?1.:0.;vDrape=oDrape;vStyle=vec4(oStyle.xyz,fract(oStyle.w));vExtra=oExtra;\n#ifdef USE_INSTANCING_COLOR\n vTop=instanceColor;\n#else\n vTop=vec3(1.);\n#endif",
        ],
        [
          "#include <morphtarget_vertex>",
          "#include <morphtarget_vertex>" + GARMENT_HIDE,
        ],
      );
    s.fragmentShader =
      GARMENT_FRAGMENT +
      patchShader(s.fragmentShader, [
        "#include <color_fragment>",
        GARMENT_COLOR,
      ]);
    if (light) lightMarketVisitor(s, light);
    lightHair(s);
    shadeFabric(s, "vec2(u * 3.,t * 2.) + seed", "1. - step(2.5,piece)", 1.5);
  };
  gMat.customProgramCacheKey = () =>
    light ? "crowd-garment-lit" : "crowd-garment";
  const gDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  gDepth.onBeforeCompile = (s) => {
    s.uniforms.windTime = windTime;
    s.uniforms.stand = uniforms.stand;
    s.vertexShader =
      GARMENT_VERTEX +
      SHAPE +
      patchShader(s.vertexShader, [
        "#include <morphtarget_vertex>",
        "#include <morphtarget_vertex>" + GARMENT_HIDE,
      ]);
    s.vertexShader = patchShader(s.vertexShader, [
      /varying vec4 vG;.*?vec3 vTop;/,
      "",
    ]);
  };
  gDepth.customProgramCacheKey = () => "crowd-garment-depth";
  return { frames, garments, mat, depth, gMat, gDepth, height, hands };
}

// Share textures with the scan, fitting the uniform and the carry pose
// before deriving normals and morph targets.
export function policeModel(scan: CrowdModel) {
  // The lathi takes an open hand to close on it.
  const open = scan.frames.map((frame, k) => {
    const g = sharedPanels(frame),
      p = frame.attributes.position.clone() as T.BufferAttribute;
    scan.hands.undo(k, p.array as Float32Array);
    return g.setAttribute("position", p);
  });
  const { frames, arms } = fitArms(open);
  const garments = patrolGear(frames, arms, scan.garments);
  const runner = sharedPanels(frames[0]).setAttribute(
    "position",
    frames[0].attributes.position.clone(),
  );
  scan.hands.left(POSE.run, runner.attributes.position.array as Float32Array);
  for (const [k, { attributes }] of frames.entries())
    scan.hands.left(k, attributes.position.array as Float32Array);
  // Their run starts from this stance, with the lathi in the bent arm.
  const keys = (of: T.BufferGeometry, held?: number) =>
    runningKeys(of, scan.height, { loaded: true, held });
  const { start } = garments[0].userData.handProp;
  for (const [k, p] of keys(runner).entries())
    frames[POSE.run + k].setAttribute("position", new T.BufferAttribute(p, 3));
  for (const [k, p] of keys(garments[0], start).entries()) {
    const g = sharedPanels(garments[0]);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.computeVertexNormals();
    garments[POSE.run + k] = g;
  }
  weldNormals(frames);
  morphs(frames);
  morphs(garments);
  return { ...scan, frames, garments };
}

// The same deformation runs for the body, garments and their shadows.
// oPose packs face, pitch, twist and posture into the last attribute.
// Posture is below -4 with the arms carried (gait.ts), near -3 for bags, -2 for rigid poses, -1.5 serving pav,
// -1 seated, 0 upright, .1 to .9 sipping, 1 reading, 1 to 2 reaching
// for fruit and 2 to 3 reviewing a photo.
const SHAPE = `
${WIND}
${BODY_FIT}
attribute vec4 oBuild;
attribute vec4 oPose;
${GAIT}
// 2 = composing, 3 = checking the result. The rear screen turns up as
// the arms lower. Both hands and their prop rotate through the same arc.
bool hasCamera(){return fract(oExtra.z*17.)<.55;}
float cameraArm(vec3 rest){
 return smoothstep(.14,.19,abs(rest.x))*smoothstep(.09,.26,position.z)*
    smoothstep(.59,.71,position.y/stand)*(1.-smoothstep(.65,.82,rest.y/stand));
}
bool servingPav(){return oPose.w== -1.5;}
// The right hand dips to the produce, the left displays the fruit.
bool sellingFruit(){return oPose.w>1. && oPose.w<2.;}
// The interval below the reading pose is a one-handed cup lift.
bool drinking(){return oPose.w>0. && oPose.w<1.;}
// A carrier packs the wrist displacement around -3, below the rigid poses.
bool carrying(){return oPose.w< -2.5 && !carried();}
bool upright(){return oPose.w>=0. || carrying() || servingPav() || carried();}
float sip(){return (oPose.w-.1)*1.25;}
float rightGrip(vec3 rest){
  float wrist=stand>1.8?.98:.91;
  return smoothstep(.15,.195,-rest.x)*(1.-smoothstep(wrist,wrist+.29,rest.y));
}
// Keep the inside of the elbow on the same arc as the outside.
float cupGrip(vec3 rest){
 if(stand<=1.8)return rightGrip(rest);
 return smoothstep(.128,.157,-rest.x)*(1.-smoothstep(.975,1.22,rest.y));
}
float cupTilt(){return -.71*smoothstep(.64,1.,sip());}
float sortingAngle(vec3 rest){
  return (oPose.w-1.)*smoothstep(.15,.195,-rest.x)*(1.-smoothstep(.63,.8,rest.y/stand));
}
vec2 tiltYZ(vec2 p,float angle){
 float c=cos(angle),s=sin(angle);
 return mat2(c,s,-s,c)*p;
}
// Chin down by pitch, then round to their left by yaw. A true rotation: people
// staring back at the player turn far enough for anything less to show.
vec3 nod(vec3 v,float yaw,float pitch){
 v.yz=tiltYZ(v.yz,pitch);
 v.xz=tiltYZ(v.xz,-yaw);
 return v;
}
vec3 turnedNormal(vec3 n,vec3 rest,float head){
 if(drinking())n.yz=tiltYZ(n.yz,cupTilt()*cupGrip(rest));
 if(sellingFruit())n.yz=tiltYZ(n.yz,sortingAngle(rest));
 if(oPose.w>=2.)n.yz=tiltYZ(n.yz,(oPose.w-2.)*.85*cameraArm(rest));
 return nod(n,oExtra.w*head+oPose.z*smoothstep(.52,.78,rest.y/stand),oPose.y*head);
}
vec3 shape(vec3 p,vec3 rest,float head,float arm){
 float mass=oBuild.x;
 float held=mod(floor(oStyle.x/16.),2.)*smoothstep(.119,.229,p.z)*(1.-head)*smoothstep(.15,.186,abs(rest.x))*arm;
 float reading=oPose.w==1.?step(rest.x,0.):0.;
 if(oPose.w==1.)held*=reading;
 if(drinking())held=cupGrip(rest)*arm;
 if(carried())held=0.;
 if(sellingFruit())held=arm*smoothstep(.14,.2,abs(rest.x))*smoothstep(.16,.36,p.z);
 float walking=mod(floor(oStyle.x/${PIECES.walking}.),2.);
 // Everyone has a stride of their own, a short one under ankle-length cloth.
 // Keep the foot and the hem on the same curve as their morph keys move past
 // each other. Who takes short steps hardly lifts the feet.
 if(walking>.5){
   float reach=stepLength(),low=1.-smoothstep(.26,.8,rest.y);
   p.z*=1.-(1.-reach)*low;
   if(oStyle.w>=1.){
     p.y-=max(0.,p.y-rest.y)*low*clamp(1.5*(.9-reach),0.,.3);
     p.x+=sign(rest.x)*low*mix(-.01,.02,fract(oExtra.z*23.1));
   }
 }
 // Leave the grip rigid regardless of the owner's build.
 // Deform in rest space so a raised arm doesn't get confused with a head,
 // and stride length and ground contacts stay independent of body weight.
 p.xz+=bodyDelta(rest,stand,oBuild)*(1.-head)*(1.-held);
 // Some swing their arms further than others. oPose.z has the beat.
 if(walking>.5 && oStyle.w>=1. && armPart>0. && !carrying()){
   vec2 shoulder=vec2(stand>1.8?1.49:1.39,0.);
   float far=mix(-2.6,3.,fract(oExtra.z*5.3))-2.*oExtra.y;
   p.yz=shoulder+tiltYZ(p.yz-shoulder,sign(rest.x)*armPart*far*oPose.z);
 }
 if(carried())p=carriedArm(p,rest,oBuild,walking);
 // Keep the case and the reading hand in front of the fitted cloth.
 p.z+=reading*arm*smoothstep(.15,.186,abs(rest.x))*(1.-smoothstep(.565,.77,rest.y/stand))*
    (.036*max(0.,mass)+.055*max(0.,oBuild.w));
 vec3 local=rest-vec3(0.,stand-.255,.03);
 float kid=oExtra.x;
 float jaw=1.-smoothstep(stand-.19,stand-.12,rest.y);
 local.x*=1.+head*(mass*.055+jaw*(.045*mass-.085*kid));
 p.x+=rest.x*head*(mass*.055+jaw*(.045*mass-.085*kid));
 p+=nod(local,oExtra.w*head,oPose.y*head)-local;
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
 float lift=oPose.w==1.?held*oPose.y:0.;
 p.yz+=lift*vec2(p.z-.1,1.2-p.y);
 if(drinking()){
   // Clear the chest first, then tip the near rim to the lips. Grip
   // and cup share a pivot while the elbow follows a shorter arc.
   vec2 centre=vec2(stand>1.8?1.291:1.2,.297);
   float t=sip();
   p.yz=centre+tiltYZ(p.yz-centre,cupTilt()*held);
   // In the taller scan the elbow touches the flank at rest.
   // The phone pose separates them, so use its upper arm silhouette.
   float sleeve=stand>1.8
       ?mix(smoothstep(.126,.159,-rest.x),smoothstep(.158,.205,-p.x),smoothstep(1.1,1.19,rest.y))
       :smoothstep(.158,.21,-rest.x);
   float elbow=(1.-held)*arm*sleeve*(1.-smoothstep(.65,.8,rest.y/stand));
   p.xyz+=elbow*t*(stand>1.8?vec3(-.015,.061,.113):vec3(-.035,.086,.105));
   p.yz+=held*vec2((stand>1.8?.315:.282)*t,.041*sin(3.14159*t)-(stand>1.8?.069:.084)*t);
 }
 if(sellingFruit()){
   vec2 elbow=vec2(1.28,.16);
   p.yz=elbow+tiltYZ(p.yz-elbow,arm*sortingAngle(rest));
 }
 if(oPose.w>=2.){
   float review=oPose.w-2.;
   float reach=cameraArm(rest)*arm;
   float aim=1.-review;
   vec2 shoulder=vec2(stand-.35,.012);
   p.yz=shoulder+tiltYZ(p.yz-shoulder,.85*review*reach);
   // Tuck the elbows, lean forward at the waist and brace for the shot.
   float brace=aim*(hasCamera()?1.:.37);
   p.z-=.19*reach*brace*(1.-smoothstep(.52,.72,rest.y/stand));
   float torso=max(held,smoothstep(.5,.8,rest.y/stand));
   p.z+=.096*brace*torso;
   p.y-=.04*brace*smoothstep(.06,.49,rest.y/stand);
 }
 float turn=oPose.z*mix(smoothstep(.52,.78,rest.y/stand),1.,held);
 float swing=arm*walking*oPose.z*(.5+oExtra.z)*smoothstep(.154,.221,abs(rest.x))*
    smoothstep(.68,.84,rest.y)*(1.-smoothstep(1.,1.39,rest.y));
 p.z-=sign(rest.x)*swing;
 p.xz+=turn*vec2(p.z,-p.x);
 if(walking<.5 && (oPose.w> -1.5 || upright())){
   // Shift through the pelvis and counterbalance at the shoulders.
   // Support points stay planted, including hands propping up a sitter.
   float seed=oExtra.z;
   float cycle=windTime*(.51+.19*seed)+seed*27.;
   float shift=sin(cycle)+.32*sin(cycle*2.63);
   float breath=sin(windTime*(1.39+.58*seed)+seed*44.);
   float chest=max(held,smoothstep(.48,.76,rest.y/stand));
   if(!upright()){
     float supportWeight=smoothstep(.14,.48,p.y)*chest;
     p.x+=.021*shift*supportWeight;
     p.z+=.024*sin(cycle*1.38)*supportWeight;
     p.y+=.006*breath*supportWeight;
   } else {
     float hip=smoothstep(.10,.54,rest.y/stand);
     p.x+=(.031*hip-.014*chest)*shift;
     p.y+=.006*breath*chest-.027*p.x*shift*(hip-chest);
     p.z+=.006*breath*chest;
   }
 }
 if(walking>.5){
   // No two people walk alike: some stoop, some lead with the chest. The
   // head stays over the leading foot, held level against the lean.
   float seed=oExtra.z;
   float up=rest.y/stand;
   float upper=max(held,smoothstep(.5,.8,up));
   float lean=mix(.012,.05,fract(seed*13.7))*(1.-kid);
   float stoop=(.03*smoothstep(.45,1.,fract(seed*41.3))+.05*oExtra.y*fract(seed*3.7))*(1.-kid);
   p.z+=lean*upper+stoop*smoothstep(.72,.94,up)*(1.-held);
   p.y-=(.35*lean+.3*stoop)*smoothstep(.74,.95,up)*(1.-held);
 }
 // Loaded hand. Form the grip in rest space and ease the
 // forearm back into the walking clip towards the shoulder.
 if(carrying()){
   float travel=oPose.w+3.;
   vec3 handle=stand>1.8?vec3(${marketGrip[0].toArray()}):vec3(${marketGrip[1].toArray()});
   vec3 palm=stand>1.8?vec3(-.246,.87,.18):vec3(-.22,.815,.19);
   vec3 grip=handle+vec3(0.,travel*travel,travel);
   // Straighten the unloaded wrist, then curl the fingers under the strap.
   vec3 hand=rest-palm;
   hand.yz=tiltYZ(hand.yz,.34*(1.-smoothstep(.04,.22,hand.y)));
   float curl=1.-smoothstep(-.071,.008,hand.y);
   hand.xy+=vec2(.029,.048)*curl*curl;
   p=mix(p,hand+grip,arm*rightGrip(rest));
 }
 return p;
}
`;

interface Batch extends PoseBatch {
  pose: number;
  body: T.BufferGeometry;
  garment: T.BufferGeometry;
  n: number; // bodies drawn this frame
  keys: number; // frames it blends between
  nearest: number; // m² from the camera to the closest of them
}

export async function populate(
  scene: T.Scene,
  sites: CrowdSites,
  shadow: (w: number, d: number) => T.Mesh<T.BufferGeometry, T.Material>,
  movers: TrafficEntry[],
  commuters: Commuter[] = [],
  /** The most vehicles there will ever be in `movers`. */
  fleet = movers.length,
) {
  const models = await Promise.all(
    ["a46bc9", "acf520"].map((id) =>
      loadCrowd(id, { light: sites.chowpatty?.crowdLight }),
    ),
  );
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
  const kits: number[] = [];
  const dummy = new T.Object3D();
  const linear = (hex: number) => new T.Color(hex);
  function outfit(o: Outfit) {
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
  function person({
    role = null,
    female,
    child,
    phone = false,
  }: {
    role?: string | null;
    female?: boolean;
    child?: boolean;
    phone?: boolean;
  } = {}) {
    const model =
      role === "sweeper"
        ? 1
        : role === "police"
          ? 0
          : female != null
            ? +female
            : rnd() < 0.48
              ? 1
              : 0;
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
  // The waterfront places are laid out on their own axes (world/sites.ts):
  // `site` then has its `frame`, and as `place` what it is to the map.
  const onto = (site: CrowdSite | null | undefined, x: number, z: number) =>
    site?.frame ? [toMapX(site.frame, x, z), toMapZ(site.frame, x, z)] : [x, z];
  const homeOn = (site: CrowdSite | null | undefined, home: Home): Home =>
    site?.frame ? { ...home, frame: site.frame } : home;
  // Place a person. Returns the agent, or null if the spot is taken.
  function spawn(
    site: CrowdSite | null | undefined,
    x: number,
    z: number,
    yaw: number,
    pose: number | null,
    who?: {
      model: number;
      child: boolean;
      o: Outfit;
      height: number;
      scale: number;
      girth: number;
    } | null,
    opts: SpawnOptions = {},
  ) {
    const { free = false, gap = 0.77, mode, lift = 0 } = opts;
    if (
      !free &&
      site &&
      (!site.clear(x, z, 0.28) ||
        Math.hypot(x - site.spawn!.x, z - site.spawn!.z) < 4.3)
    )
      return null;
    const home = opts.home && homeOn(site, opts.home);
    [x, z] = onto(site, x, z);
    yaw += site?.frame?.yaw ?? 0;
    site = site?.place ?? site;
    if (agents.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < gap * gap))
      return null;
    who ??= person({ role: opts.role });
    const nearby = new Set<number>();
    const faces = new Map<number, number>();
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
      girth: who.girth,
      strideScale: 1,
      height: who.height,
      speed: (1.05 + rnd() * 0.3) * who.scale * (who.child ? 0.85 : 1),
      // A walker with a phone stops to read it.
      stand: who.o.mask & PIECES.phone ? POSE.phone : POSE.talk,
      canPhone: !who.child,
    });
    a.model = who.o.kind === "police" ? officer : who.model;
    const seed = rnd();
    a.portraitId = chooseFace(who.model === 1, who.child, seed, faces);
    a.build = styleResident(who.o, seed, {
      child: who.child,
      female: who.model === 1,
      role: a.role === "cook" ? "vendor" : a.role,
      seated: a.seated,
    });
    a.bodyType = who.o.bodyType;
    a.bodySeed = who.o.bodySeed;
    a.radius = bodyRadius(a.build, who.child);
    a.mood.young = who.child;
    a.extra = [who.child ? 1 : 0, hairGrey(a.portraitId, who.o.hair), seed, 0];
    a.kind = who.o.kind;
    a.clothColour = a.kind === "sari" ? who.o.drape : who.o.top;
    a.look3 = outfit(who.o);
    // Constables keep to the walk their gear was fitted to.
    if (a.kind !== "police") {
      a.gait = gaitOf(seed, {
        mask: who.o.mask,
        grey: a.extra[1],
        mass: a.build[0],
        child: who.child,
        female: who.model === 1,
        walking,
      });
      a.strideScale = a.gait.reach;
      a.speed = a.gait.speed * who.scale;
      a.look3.c[3] += packGait(a.gait);
    }
    return a;
  }
  const rot = (yaw: number, lx: number, lz: number) => [
    lx * Math.cos(yaw) + lz * Math.sin(yaw),
    -lx * Math.sin(yaw) + lz * Math.cos(yaw),
  ];
  // Somebody (1-3 friends) posing for a photographer, `d` metres ahead.
  function photoOp(
    site: CrowdSite,
    x: number,
    z: number,
    yaw: number,
    d = 3.4,
  ) {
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
    const near = (px: number, pz: number) => {
      const [mx, mz] = onto(site, px, pz);
      return agents.some((o) => (mx - o.x) ** 2 + (mz - o.z) ** 2 < 0.8);
    };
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
    if (posers.length) sim.photoGroup(ph, posers as Agent[]);
    return ph;
  }
  // Two to four friends, sometimes a family with a child, strolling together.
  function walkGroup(
    site: CrowdSite,
    x: number,
    z: number,
    yaw: number,
    home: Home,
    marketPair = false,
  ) {
    home = homeOn(site, home);
    const n = marketPair ? 2 : 2 + Math.floor(rnd() * rnd() * 3);
    const g = [];
    const fam = n > 2 && rnd() < 0.4;
    for (let i = 0; i < n; i++) {
      // Start the bag carrier on the outside of the formation, with
      // negative local X at slot 1. No crossing paths on the first stride.
      const lx = marketPair ? (0.5 - i) * 0.66 : (i - (n - 1) / 2) * 0.66;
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
    return g;
  }
  function talkCircle(
    site: CrowdSite | null,
    x: number,
    z: number,
    n: number,
    r: number,
    seated: boolean,
    opts: SpawnOptions = {},
  ) {
    const g = [];
    const turn = rnd() * 6.28;
    for (let j = 0; j < n; j++) {
      const ang = turn + (j * 2 * Math.PI) / n;
      let pose = null;
      if (seated) pose = rnd() < 0.75 ? POSE.sit : POSE.lounge;
      else if (opts.role === "beach") pose = Math.floor(rnd() * 3);
      // The first person with a clear spot uses the one-handed grip.
      else if (opts.role === "chai")
        pose = g.length ? Math.floor(rnd() * 3) : POSE.phone;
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

  const laidOut = (site: CrowdSite | null | undefined) =>
    site && { ...(site.local ?? site), frame: site.frame, place: site };
  const jetty: CrowdSite | null | undefined = laidOut(sites.gateway);
  // Visitors on the sand keep off the picnic mats; picnickers use the plain site.
  const sand: CrowdSite | null | undefined = laidOut(sites.chowpatty);
  const onMat = (x: number, z: number, r: number) =>
    (sand?.mats ?? []).some((m: XZ & { w: number; d: number; yaw: number }) => {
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
  const offMats = (x: number, z: number, r: number) =>
    sand!.clear(x, z, r) && !onMat(x, z, r ?? 0.3);
  const beach: CrowdSite | null | undefined = sand && {
    ...sand,
    clear: offMats,
    place: {
      ...sand.place,
      clear: (x: number, z: number, r: number) =>
        sand.frame
          ? offMats(toSiteX(sand.frame, x, z), toSiteZ(sand.frame, x, z), r)
          : offMats(x, z, r),
    },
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
        if (pair[0] && pair[1]) sim.talkGroup(pair as Agent[]);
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

  // Constables on their beat, two by two. One chooses the way and the other
  // keeps alongside.
  function patrol(
    site: CrowdSite | null | undefined,
    x: number,
    z: number,
    home: Home,
  ) {
    const pair: Agent[] = [];
    for (let tries = 0; pair.length < 2 && tries < 24; tries++) {
      const a = spawn(
        site,
        x + (pair.length ? 0.8 : 0) + rnd() * 0.1 * tries,
        z + rnd() * 0.5 * tries,
        0,
        POSE.walk,
        null,
        { role: "police", mode: "wander", home, gap: 0.6 },
      );
      if (a) pair.push(a);
    }
    const [lead, mate] = pair;
    if (lead) lead.speed = 0.98;
    if (!mate) return;
    mate.speed = 1.04;
    mate.guide = () =>
      lead.target && !lead.onCall
        ? { x: lead.target.x + 0.75, z: lead.target.z + 0.3 }
        : null;
  }
  if (beach) patrol(beach, -26, 110, { x0: -30, x1: -21, z0: 22, z1: 225 });
  if (jetty) patrol(jetty, -58, -112, { r: 26, x: -66, z: -118 });
  if (sites.fort) {
    // Not outside the start, where every theft would be seen.
    patrol(sites.fort, 81.6, 120, { x0: 81.2, x1: 82.3, z0: 98, z1: 155 });
    patrol(sites.fort, 61.8, -40, { x0: 61.6, x1: 62.6, z0: -74, z1: -14 });
  }

  // Stand on the shop side of the Fort carts, reaching over a row of
  // fruit. Keep the original pedestrian layouts if a pitch is occupied.
  if (sites.fort) {
    const pitches = [];
    for (const side of [-1, 1]) {
      for (const { x, z } of fruitCarts(side, 0)) {
        const who = person({ role: "vendor" });
        for (const along of [0.5, -0.5, 0.23, -0.23]) {
          const seller = spawn(
            sites.fort,
            x + side * 0.84,
            z + along,
            (-side * Math.PI) / 2,
            POSE.vend,
            who,
            { role: "vendor", gap: 0.71 },
          );
          if (seller) {
            pitches.push({ x, z, seller });
            break;
          }
        }
      }
    }
    // On the broad corner pavements and in the gaps between shops.
    // Place after carts so queues never displace their stallholders.
    for (const [x, z, n] of [
      [62.1, 10.1, 3],
      [81.8, 9.8, 3],
      [55, 10.3, 2],
      [89.4, 10, 2],
      [61.9, -9.9, 3],
      [82.3, -10.3, 2],
      [53.4, -10, 3],
      [92, -9.7, 2],
      [62.4, -19, 2],
      [81.4, -24, 3],
      [61.9, -32, 3],
      [82.5, -42, 2],
    ])
      talkCircle(sites.fort, x, z, n, n === 3 ? 0.72 : 0.61, false, {
        role: "chai",
        gap: 0.75,
      });

    // Buyers stand at the short ends of the cart. Keep the long side
    // facing the shops free for people walking past the stall.
    for (const { x, z, seller } of pitches) {
      const group = [seller];
      for (const end of [-1, 1]) {
        if (z > 40 && end < 0) continue;
        const u = x + (rnd() - 0.5) * 0.43;
        const v = z + end * (1.47 + rnd() * 0.23);
        const yaw = Math.atan2((seller.x + x) * 0.5 - u, z - v);
        const buyer = spawn(
          sites.fort,
          u,
          v,
          yaw,
          Math.floor(rnd() * 3),
          null,
          { role: "customer", gap: 0.78 },
        );
        if (buyer) group.push(buyer);
      }
      if (group.length > 1) sim.talkGroup(group);
    }
    // Whoever fries the vadas stands at the end of the counter.
    for (const { x, z, yaw } of sites.fort.stands ?? [])
      for (const side of [-1, 1]) {
        const u = side * 1.6;
        const cook = spawn(
          sites.fort,
          x + u * Math.cos(yaw) + 0.13 * Math.sin(yaw),
          z - u * Math.sin(yaw) + 0.13 * Math.cos(yaw),
          yaw - side * 0.9,
          POSE.vend,
          null,
          { role: "vendor", gap: 0.6 },
        );
        if (cook) break;
      }
    if (sites.fort.coach) {
      for (const { x, z, yaw, pose } of busQueue(sites.fort.coach))
        spawn(sites.fort, x, z, yaw, pose, null, {
          role: "waiting",
          gap: 0.73,
        });
    }

    // Keep the market pairs on the four pavements around the junction.
    // Their shoulder-to-shoulder slots narrow to single file past stalls.
    for (const side of [-1, 1]) {
      const x = 72 + side * 10;
      const along = {
        ...sites.fort,
        clear: (u: number, v: number, r = 0.28) =>
          Math.abs(u - x) < 2 - r && v < -8 - r && sites.fort!.clear(u, v, r),
      };
      const home = { x0: x - 0.44, x1: x + 0.44, z0: -53, z1: -11 };
      for (const [i, z] of [-14, -26, -38, -47].entries()) {
        const pair = walkGroup(along, x, z, i % 2 ? 0 : Math.PI, home, true);
        if (i % 2 === 0 && pair.length === 2) pair[1].shopping = true;
      }
      for (const row of [-1, 1]) {
        const z = row * 9.58;
        const across = {
          ...sites.fort,
          clear: (u: number, v: number, r = 0.28) =>
            Math.abs(v - row * 10) < 2 - r &&
            (u - 72) * side > 8 + r &&
            sites.fort!.clear(u, v, r),
        };
        const route = {
          x0: side < 0 ? 26 : 86,
          x1: side < 0 ? 59 : 118,
          z0: z - 0.32,
          z1: z + 0.32,
        };
        const stops = row < 0 ? [14, 24, 32, 41] : [17, 32];
        for (const [i, offset] of stops.entries()) {
          const yaw = ((i % 2 ? side : -side) * Math.PI) / 2;
          const pair = walkGroup(
            across,
            72 + side * offset,
            z,
            yaw,
            route,
            true,
          );
          if (i !== 2 && pair.length === 2) pair[1].shopping = true;
        }
      }
    }
    // Work behind the recessed counter. The customer's line of sight
    // passes between the kettle and the glass pav display.
    const { x, z } = TEA_HOUSE;
    const cook = spawn(
      sites.fort,
      x + 0.82,
      z,
      -Math.PI / 2,
      POSE.vend,
      person({ role: "vendor" }),
      { role: "cook", free: true },
    );
    if (cook) {
      const guest = spawn(
        sites.fort,
        x - 0.72,
        z - 0.37,
        Math.PI / 2 - 0.24,
        POSE.talk,
        null,
        { role: "customer", gap: 0.57 },
      );
      const drinker = spawn(
        sites.fort,
        x - 0.93,
        z - 1.35,
        Math.PI / 2 - 0.44,
        POSE.phone,
        null,
        { role: "chai", gap: 0.62 },
      );
      if (guest) {
        cook.guest = guest;
        guest.server = cook;
        // Keep the plate handoff clear of the idle phone animation.
        guest.canPhone = false;
      }
      if (drinker) drinker.server = cook;
    }
  }
  // At the edge of each flock a visitor scatters a handful of grain.
  // Add them last so the photographic groups keep their original places.
  const feeders = [];
  if (jetty) {
    for (const [x, z, tx, tz] of [
      [-86.45, -93.18, -88.7, -95.4],
      [-87, -113.58, -86, -118],
      [-65, -131.58, -62, -127],
    ]) {
      const yaw = Math.atan2(tx - x, tz - z);
      const adult = spawn(
        jetty,
        x,
        z,
        yaw,
        POSE.talk,
        person({ role: "feeder", female: false }),
        { role: "feeder", gap: 0.72 },
      );
      if (!adult) continue;
      adult.feed = {
        time: feeders.length * 1.73,
        age: Infinity,
        shot: 0,
        start: new T.Vector3(),
        end: new T.Vector3(),
      };
      feeders.push(adult);
      const [dx, dz] = rot(yaw, 0.82, 0.15);
      const child = spawn(
        jetty,
        x + dx,
        z + dz,
        yaw - 0.19,
        POSE.talk,
        person({ role: "observer", child: true }),
        { role: "observer", gap: 0.58 },
      );
      if (child) child.watching = adult;
    }
  }
  const food = feeders.length
    ? feedingProps(scene, feeders as (Agent & Feeder)[])
    : null;
  let feedingBatch: Batch, footballBatch: Batch;
  const pairs: [Agent, Agent][] = [];
  if (beach) {
    // One pass crosses the edge of the wash. A second game is visible
    // on the open sand from the food stalls.
    for (const [x, z, yaw, span] of [
      [-56.25, 121.9, 0.25, 1.69],
      [-30.72, 121.8, 1.38, 1.51],
    ]) {
      const [dx, dz] = rot(yaw, 0, span);
      const spots = [
        [x - dx, z - dz, yaw],
        [x + dx, z + dz, yaw + Math.PI],
      ];
      if (
        spots.some(([px, pz]) => {
          const [mx, mz] = onto(beach, px, pz);
          return (
            !beach.clear(px, pz, 0.3) ||
            agents.some((a) => (a.x - mx) ** 2 + (a.z - mz) ** 2 < 0.72 ** 2)
          );
        })
      )
        continue;
      const team = spots.map(([px, pz, face], i) => {
        const who = person({ role: "football", child: true, female: false });
        Object.assign(who.o, {
          kind: "tee",
          mask: PIECES.tee,
          sleeve: 0,
          top: i ? 0x2ba0bb : 0xffbe2e,
          bottom: i ? 0xc53328 : 0x203553,
        });
        return spawn(beach, px, pz, face, POSE.talk, who, {
          role: "football",
          gap: 0.72,
        });
      });
      if (team.every(Boolean)) pairs.push(team as [Agent, Agent]);
    }
    // Pairs on the tideline, interspersed with the existing solo walkers.
    for (const [x, z] of [
      [-54, 58],
      [-58, 91],
      [-56, 105],
      [-55.6, 115],
      [-56.5, 142],
      [-52.9, 157],
      [-51.5, 181],
      [-53, 200],
    ]) {
      walkGroup(beach, x, z, z % 2 ? 0 : Math.PI, {
        x0: x - 1.25,
        x1: x + 1.55,
        z0: z - 8,
        z1: z + 8,
      });
    }
  }
  const football = pairs.length
    ? beachFootball(
        scene,
        beach!.place as Site,
        pairs as Parameters<typeof beachFootball>[2],
      )
    : null;
  let seats = 0,
    kerbBatch: Batch;
  const benchBatch: Batch[] = [],
    benchCount = [0, 0];
  for (const row of beach?.kerbSeats ?? []) {
    const friends = [];
    for (const [i, seat] of row.entries()) {
      const who = person({ role: "kerb", female: false });
      Object.assign(who.o, {
        kind: "shirt",
        mask: 0,
        sleeve: 0,
      });
      if (row === beach!.kerbSeats[0]) {
        who.o.pattern = i ? 1 : 0;
        who.o.top = i ? 0xc69574 : 0x658077;
        who.o.bottom = i ? 0x343238 : 0x4c5366;
      }
      const a = spawn(beach, seat.x, seat.z, seat.yaw, POSE.sit, who, {
        role: "kerb",
        lift: seat.lift,
        gap: 0.63,
      });
      if (!a) continue;
      a.kerbDrop = seatDrop(a as Agent & Resident);
      seats++;
      friends.push(a);
    }
    if (friends.length > 1) {
      sim.talkGroup(friends);
      friends[0].lookSide = 1;
      friends[1].lookSide = -1;
    }
  }
  if (beach) {
    // Face the customer towards the open end of the work surface.
    // Keep the path behind them clear, especially by the side coolers.
    const vendors = agents.filter(
      (a) => a.site === beach.place && a.role === "vendor",
    );
    for (const [i, vendor] of vendors.entries()) {
      if (i % 4 === 2) continue;
      const dz = (vendor.extra[2] - 0.5) * 0.82;
      const x = -16.46;
      const [vx, vz] = beach.frame
        ? [
            toSiteX(beach.frame, vendor.x, vendor.z),
            toSiteZ(beach.frame, vendor.x, vendor.z),
          ]
        : [vendor.x, vendor.z];
      const guest = spawn(
        beach,
        x,
        vz + dz,
        Math.atan2(vx - x, -dz),
        POSE.talk,
        null,
        { role: "ordering", gap: 0.72 },
      );
      if (!guest) continue;
      vendor.guest = guest;
      guest.server = vendor;
    }
    // Break up the long gaps between the picnic groups and the kerb.
    for (const [i, z] of [48, 67, 89, 101, 116, 150, 175, 206].entries()) {
      const x = -23.24 - 0.74 * (i % 3);
      talkCircle(beach, x, z, 3, 0.71, false, { role: "beach" });
    }
  }

  // The streamed map shares one pool, placed as the player moves. Last, so
  // the hand-built places keep the people they had.
  let streetCrowd: ReturnType<typeof createStreetCrowd> | null = null;
  if (sites.street) {
    const { open, count } = sites.street;
    let parked = 0;
    const extra = (opts: SpawnOptions) =>
      spawn(
        sites.street,
        -1e6 + 4 * parked++,
        -1e6,
        0,
        opts.mode ? POSE.walk : POSE.talk,
        null,
        { free: true, ...opts },
      );
    const walkers = Array.from({ length: Math.round(count * 0.75) }, () =>
      extra({ mode: "wander" }),
    );
    // Travelling shoppers carry their bags in markets and on local streets.
    for (const [i, a] of walkers.entries())
      if (a && i % 5 === 1 && !a.mood.young) a.shopping = true;
    const circles = [];
    for (let left = count - walkers.length; left > 1;) {
      const n = Math.min(left, left === 4 ? 2 : 2 + (circles.length % 2));
      circles.push(Array.from({ length: n }, () => extra({ role: "group" })));
      left -= n;
    }
    const patrols = Array.from({ length: count ? 2 : 0 }, () =>
      [0, 1].map(() => extra({ role: "police", mode: "wander" })!),
    );
    const sweepers = Array.from({ length: count ? 2 : 0 }, () =>
      extra({ role: "sweeper" })!,
    );
    streetCrowd = createStreetCrowd({
      sweepers,
      sim,
      patrols,
      open,
      walkers: walkers as Agent[],
      circles: circles as Agent[][],
      rnd,
    });
    // The stall locations are known even while their tiles are unloaded.
    // The simulation samples the ground as each resident comes into range.
    for (const cart of handcarts) {
      const { vendor: v, customer: c } = cartVisitors(cart);
      const vendor = spawn(sites.street, v.x, v.z, v.yaw, POSE.vend, null, {
        role: "vendor",
        free: true,
      });
      if (!vendor || cart.i % 4 === 3) continue;
      const guest = spawn(sites.street, c.x, c.z, c.yaw, POSE.talk, null, {
        role: "ordering",
        free: true,
      });
      if (guest) {
        vendor.guest = guest;
        guest.server = vendor;
      }
    }
  }
  if (sites.street) {
    const circles = new Map<string, Agent[]>(),
      placed: (Agent | null)[] = [];
    for (const f of districtFolk()) {
      const vendor = f.role === "vendor";
      const who = person({
        role: f.role,
        female:
          f.keeper || f.role === "watchman" || f.role === "driver"
            ? false
            : undefined,
      });
      if (f.keeper) {
        who.o.mask &= ~PIECES.apron;
        who.o.mask |= PIECES.vest;
      }
      if (f.role === "watchman")
        // Khaki shirt, navy trousers, belt and a peaked cap.
        Object.assign(who.o, {
          kind: "uniform",
          top: 0xa08d62,
          bottom: 0x262c3a,
          pattern: 0,
          sleeve: 0,
          mask: PIECES.cap | PIECES.belt,
        });
      const a = spawn(
        sites.street,
        f.x,
        f.z,
        f.yaw,
        vendor
          ? POSE.vend
          : f.role === "sightseer"
            ? POSE.photo
            : f.role === "idle" || f.role === "passenger"
              ? null
              : POSE.talk,
        who,
        { role: f.role, free: true, gap: 0.5 },
      );
      placed.push(a);
      if (!a) continue;
      if (f.role === "shopper") a.shopping = true;
      const server = f.server == null ? null : placed[f.server];
      if (server) {
        server.guest = a;
        a.server = server;
      }
      if (f.circle) {
        if (!circles.has(f.circle)) circles.set(f.circle, []);
        circles.get(f.circle)!.push(a);
      }
    }
    for (const friends of circles.values())
      if (friends.length > 1) sim.talkGroup(friends);
    for (const group of promenadeSeats()) {
      const friends = [];
      for (const seat of group) {
        const who = person({ role: "kerb", child: false });
        // The seated scans bend at the hips and knees. Use trousers so
        // the straight standing skirt never cuts across the bench.
        Object.assign(who.o, {
          kind: who.model ? "western" : "shirt",
          mask: 0,
        });
        if (who.model) who.o.bottom = rnd() < 0.5 ? 0x26334b : 0x38353b;
        const a = spawn(sites.street, seat.x, seat.z, seat.yaw, POSE.sit, who, {
          role: "bench",
          lift: seat.lift,
          free: true,
          gap: 0.63,
        });
        if (!a) continue;
        a.kerbDrop = benchDrop(seat.lift, a.scale);
        a.lookSide = seat.lookSide;
        a.onWall = seat.wall;
        friends.push(a);
        benchCount[who.model]++;
      }
      if (friends.length > 1) sim.talkGroup(friends);
    }
  }
  // The elevated decks have no ground-level navigation. People go up and down
  // one lane each way, bounded by the railings instead of the ground below.
  const street = sites.street;
  if (street?.open?.ready)
    for (const span of crossings) {
      const { site } = span;
      const deck: CrowdSite = {
        live: true,
        deck: () => street.open.ready(site.x, site.z),
        height: () =>
          ("y" in site ? site.y : street.height!(site.x, site.z)) + span.height,
        clear: (x, z, r) => deckClear(span, x, z, r),
      };
      const spacing = bridgeCircuit(span) / span.count;
      const speed = 1.12 + 0.23 * rnd();
      for (let i = 0; i < span.count; i++) {
        const who = person({ female: i % 2 === 1, child: false });
        if (!(who.o.mask & (PIECES.shawl | PIECES.sling)) && i % 3)
          who.o.mask = (who.o.mask & ~PIECES.plait) | PIECES.pack;
        const route = { s: (i + 0.62 * rnd()) * spacing };
        const { x, z, yaw } = onBridge(span, route.s);
        const a = spawn(deck, x, z, yaw, POSE.walk, who, {
          role: "walker",
          mode: "wander",
          free: true,
          gap: 0,
        })!;
        a.speed = speed; // nobody has to overtake in the narrow lanes
        a.guide = () => followBridge(span, route, a);
        a.home = {}; // on their feet again, they walk on
      }
    }
  if (sites.street) {
    for (const family of beachFamilies()) {
      const members = [];
      for (const { x, z, child, female } of family.members) {
        const a = spawn(
          sites.street,
          x,
          z,
          family.yaw,
          POSE.walk,
          person({ role: "group", child, female }),
          { role: "group", free: true, gap: 0.55 },
        );
        if (a) members.push(a);
      }
      if (members.length > 1) {
        const group = sim.walkGroup(members, {
          home: family.home,
          speed: 0.94,
        });
        group.target = family.target;
      }
    }
  }
  let cricketBatch: Batch;
  const cricket =
    street &&
    createCricket(scene, (x, z, yaw, bat, stadium) => {
      const who = person({ role: "cricket", female: false, child: false });
      Object.assign(who.o, {
        kind: "uniform",
        mask: PIECES.tee | (stadium ? PIECES.cap : 0),
        pattern: bat ? 8 : 7,
        sleeve: 0,
        top: bat ? 0x238aff : stadium ? 0xffb214 : 0xe45131,
        bottom: bat ? 0x154698 : stadium ? 0x193567 : 0xeee5cd,
        drape: bat ? 0x122d5c : 0xb9381c,
      });
      return spawn(street, x, z, yaw, POSE.talk, who, {
        role: "cricket",
        free: true,
        gap: 0,
      })!;
    });
  // Permanent shifts near the market drains and waterfront food stalls.
  function shift(
    site: CrowdSite | null | undefined,
    x: number,
    z: number,
    yaw: number,
  ) {
    if (!site) return;
    for (const offset of [0, 1.3, -1.3, 2.6, -2.6]) {
      const a = spawn(
        site,
        x + Math.sin(yaw) * offset,
        z + Math.cos(yaw) * offset,
        yaw,
        POSE.talk,
        null,
        { role: "sweeper", free: site === street, gap: 0.68 },
      );
      if (a) break;
    }
  }
  shift(jetty, -94, -100, 0.36);
  shift(sand, -20.15, 122, -0.16);
  shift(sites.fort, -9.4, 21, 0.12);
  for (const [f, u, v] of [
    [alley, 1.84, 10],
    [juhu, 1.7, 17],
  ] as const)
    shift(street, toMapX(f, u, v), toMapZ(f, u, v), f.yaw + 0.18);
  const staff = agents.filter((a) => a.role === "sweeper").length;
  const brooms = staff ? streetBrooms(scene, staff) : null;
  let sweepingBatch: Batch;
  const bags = crowdBags(scene, agents.filter((a) => a.shopping).length);
  const markets = new Set(["dharavi", "borivali", "bandraStation"]);
  const heading = { x: 0, z: -1 };
  const passers = commuters.map(onlooker);
  const stare = createStare({
    people: () => [...sim.active, ...passers],
  });
  const aim = new T.Vector3();
  // Along the middle of the screen: in third person the view is shifted to
  // keep the player off centre, so the camera's own axis is not it.
  function gazeOf(view: T.Camera, pos: T.Vector3) {
    view.updateMatrixWorld();
    sight.setFromMatrixPosition(view.matrixWorld);
    aim.set(0, 0, 0.5).unproject(view).sub(sight).normalize();
    return { eye: sight, dir: aim, at: pos, speed: sim.player.speed };
  }

  // One instanced body and one garment mesh per scan and pose, sized for
  // everyone; each frame fills them with whoever currently holds that pose.
  const instanced = (geometry: T.BufferGeometry, count: number) => {
    const attrs: PersonLook = {},
      names = ["oBottom", "oDrape", "oStyle", "oExtra", "oBuild", "oPose"];
    // In one buffer: thirty of them, six attributes each, were as much work to
    // hand over as everyone was to draw.
    const all = new T.InstancedInterleavedBuffer(
      new Float32Array(count * names.length * 4),
      names.length * 4,
    );
    all.setUsage(T.DynamicDrawUsage);
    names.forEach((name, i) => {
      attrs[name] = new T.InterleavedBufferAttribute(all, 4, i * 4);
      geometry.setAttribute(name, attrs[name]);
    });
    return attrs;
  };
  /** Four numbers of the person at `i`. */
  const put = (
    { data, offset }: T.InterleavedBufferAttribute,
    i: number,
    four: ArrayLike<number>,
  ) => data.array.set(four, i * data.stride + offset);
  const write = (
    attrs: PersonLook,
    mesh: T.InstancedMesh<any, T.MeshStandardMaterial>,
    i: number,
    p: RiderLook | Agent,
  ) => {
    mesh.setColorAt(i, p.look3.top);
    put(attrs.oBottom, i, p.look3.a);
    put(attrs.oDrape, i, p.look3.b);
    put(attrs.oStyle, i, p.look3.c);
    put(attrs.oExtra, i, p.extra);
    put(attrs.oBuild, i, p.build!);
    attrs.oPose.setXYZW(
      i,
      p.portraitId,
      p.pitch ?? 0,
      p.twist ?? 0,
      crowdPosture(p.pose, p.mode === "fallen", p.handLift),
    );
  };
  const flush = ({ oPose: { data } }: PersonLook, n: number) => {
    data.clearUpdateRanges();
    data.addUpdateRange(0, n * data.stride);
    data.needsUpdate = true;
  };
  // Somebody on their own, with geometries nobody else is drawn from.
  function makeFigure(
    modelId: number,
    body: T.BufferGeometry,
    garment: T.BufferGeometry,
  ): PoseBatch {
    const model = models[modelId];
    body.morphAttributes = {};
    garment.morphAttributes = {};
    const mesh = new T.InstancedMesh(body, model.mat, 1);
    const cloth = new T.InstancedMesh(garment, model.gMat, 1);
    const attrs = instanced(body, 1);
    for (const [k, v] of Object.entries(attrs)) garment.setAttribute(k, v);
    mesh.setColorAt(0, new T.Color());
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
  }
  const blends = createPoseBlends((model, body, cloth) => {
    const figure = makeFigure(model, body, cloth);
    figure.mesh.name = "Moving resident";
    figure.cloth.name = "Moving clothing";
    return figure;
  });
  const falls = new Map<Agent, ReturnType<typeof createFall>>();
  const jointsOf: Joints[][] = [];
  // Where the joints of somebody on their feet or in a seat are, in their own
  // frame, as they were last drawn.
  function stanceOf(a: Agent) {
    const pose =
      a.lastPose != null && isStriding(a.lastPose)
        ? a.lastPose + (Math.round(a.phase) % 8)
        : a.lastPose;
    const joints = ((jointsOf[a.model] ??= [])[pose] ??= bakedJoints(
      models[a.model],
      pose,
    ));
    const lean = Math.hypot(a.tiltX, a.tiltZ);
    tiltAxis.set(a.tiltZ, 0, -a.tiltX).normalize();
    tiltAxis.applyAxisAngle(up, -a.yaw);
    const out: Joints = {};
    for (const name in joints) {
      const p = (out[name] = joints[name].clone());
      if (lean > 1e-3) p.applyAxisAngle(tiltAxis, lean);
      // Off the bench or the kerb they were sitting on.
      if (isSeated(a.lastPose)) p.y += a.lift / a.scale;
    }
    return out;
  }
  function makeFall(a: Agent) {
    const c = Math.cos(a.yaw),
      s = Math.sin(a.yaw),
      shove = Math.hypot(a.kx, a.kz);
    // The way they were pushed, whichever way they were facing.
    const way =
      shove > 0.3
        ? {
            dx: (c * a.kx - s * a.kz) / shove,
            dz: (s * a.kx + c * a.kz) / shove,
            shove: shove / (a.scale * a.girth),
          }
        : {};
    const start = a.lying ?? (a.lastPose != null ? stanceOf(a) : null);
    const fall = createFall(
      models[a.model],
      a.fallSpeed!,
      (body, garment) => {
        const figure = makeFigure(a.model, body, garment);
        figure.mesh.name = "Fallen resident";
        figure.cloth.name = "Fallen clothing";
        return figure;
      },
      a.dead ? a.shot : null,
      { start, ...way, ...a.thrown },
    );
    a.tiltX = a.tiltZ = a.tiltVX = a.tiltVZ = 0;
    // The player walked away and came back: the body is where it fell.
    if (a.dead && a.settled) fall.settle();
    return fall;
  }
  const glide = new T.Vector3();
  // The body goes where the fall takes it, as far as the walls allow
  // (crowd-ai.ts). On the way up again they come round to face ahead.
  function fallOn(a: Agent, fall: ReturnType<typeof createFall>, dt: number) {
    if (!a.dead && a.timer <= RISE) {
      a.limp = false;
      a.yaw += fall.rise(1 - a.timer / RISE);
      return;
    }
    const c = Math.cos(a.yaw),
      s = Math.sin(a.yaw),
      w = a.scale * a.girth;
    glide.set(c * a.kx - s * a.kz, 0, s * a.kx + c * a.kz).divideScalar(w);
    const loose = fall.loose;
    fall.fall(Math.min(dt, 0.1), glide);
    if (loose) {
      a.kx = (c * glide.x + s * glide.z) * w;
      a.kz = (c * glide.z - s * glide.x) * w;
    }
    a.limp = fall.loose;
  }
  // Motorcycle riders who came off and are about on foot, at most this many.
  const THROWN = movers.length ? 6 : 0;
  const batches: Batch[] = [];
  if (agents.some((a) => a.model === officer))
    models.push(policeModel(models[0]));
  // Worked out now, not in the middle of the first accident.
  for (const { frames, garments, height } of models)
    for (const scan of [frames[0], garments[0]]) bind(scan, height);
  const updateDetail = await createCrowdDetail(commuters);
  const passengerFrames: T.BufferGeometry[][] = [];
  const trainFrames: Parameters<typeof createTrainPassengers>[2] = [];
  const drivers = movers;
  const driving = drivers.length ? drivingFrames(models[0]) : [];
  const riding = drivers.length ? ridingFrames(models[0]) : [];
  const batchOf = models.map((): Levels[] => []);
  // Anyone beyond this many of a scan fights with their arms down.
  const BRAWL = 12;
  const fightBatch: Batch[] = [];
  for (const [
    model,
    { mat, gMat, gDepth, frames, garments },
  ] of models.entries()) {
    const settled = agents.filter((p) => p.model === model).length;
    const count = settled + (model ? 0 : THROWN);
    if (!count) continue;
    if (!model && drivers.length) {
      weldNormals(driving);
      weldNormals(riding);
      for (const [first, ...keys] of [driving, riding])
        for (const attr of ["position", "normal"] as const)
          first.morphAttributes[attr] = keys.map((g) => g.attributes[attr]);
    }
    // Only the Mumbai of the game has trains.
    const inTrain =
      sites.trains && model < 2 ? seatedFrame(models[model], !!model) : null;
    if (inTrain) weldNormals([inTrain]);
    const last = inTrain ? [inTrain] : [];
    const farFrames =
      updateDetail &&
      distantFrames(
        model
          ? [...frames, ...last]
          : [...frames, ...driving, ...riding, ...last],
      );
    if (inTrain)
      trainFrames[model] = {
        seated: farFrames?.at(-1) ?? inTrain,
        standing: (farFrames ?? frames)[0],
      };
    const smallFrames = farFrames && distantFrames(frames, FIGURINE);
    passengerFrames[model] = farFrames ?? frames;
    const batch = (
      pose: number,
      body: T.BufferGeometry,
      garment: T.BufferGeometry,
      { capacity = count, distantBatch = false, small = false } = {},
    ) => {
      const mesh = new T.InstancedMesh(body, mat, capacity);
      // Allocate the morph texture before the first visibility pass reduces
      // mesh.count. A whole district can be offscreen on the first frame.
      const keys = weighKeys(mesh);
      padKeys(garment);
      mesh.setColorAt(0, new T.Color());
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = "Residents";
      mesh.count = 0;
      mesh.visible = false;
      const attrs = instanced(body, capacity);
      // The garments share the body's per-instance data.
      const cloth = new T.InstancedMesh(garment, gMat, capacity);
      cloth.instanceMatrix = mesh.instanceMatrix;
      cloth.instanceColor = mesh.instanceColor;
      cloth.morphTexture = mesh.morphTexture;
      for (const [k, a] of Object.entries(attrs)) garment.setAttribute(k, a);
      mesh.customDepthMaterial = models[model].depth;
      cloth.customDepthMaterial = gDepth;
      cloth.castShadow = cloth.receiveShadow = true;
      // Instances are culled one by one below. The detailed batch holds only
      // people within 16 m, whose shadows all land in the near cascade.
      for (const m of [mesh, cloth]) {
        m.userData.always = true;
        m.userData.nearOnly = !distantBatch && !!farFrames;
      }
      // Poses with a single batch simplify once nobody in it is close.
      const coarse = () => !distantBatch && levelFor(b.nearest) > 0;
      if (farFrames && !small)
        reduceDetail(mesh, {
          distance: Infinity,
          ratio: distantBatch ? 0.3 : 0.2,
          error: 0.01,
          // A body is 20,000 triangles up close and 4,000 from afar.
          caster: { ...CASTER, ratio: distantBatch ? 0.18 : 0.04 },
          coarse,
          nearest: distantBatch ? undefined : () => Math.sqrt(b.nearest),
        });
      // A street away the garments' folds are well under a pixel.
      if (farFrames)
        reduceDetail(cloth, {
          distance: distantBatch ? -1 : Infinity,
          ratio: small ? 0.04 : 0.3,
          error: small ? 0.025 : 0.008,
          loose: small,
          skip: thinHair(garment.attributes.gAttr, small ? undefined : 3),
          caster: { ...CASTER, skip: thinHair(garment.attributes.gAttr) },
          coarse,
        });
      cloth.name = "Resident clothing";
      cloth.count = 0;
      cloth.visible = false;
      scene.add(mesh, cloth);
      const b: Batch = {
        mesh,
        cloth,
        pose,
        attrs,
        body,
        garment,
        n: 0,
        keys,
        nearest: 0,
      };
      batches.push(b);
      return b;
    };
    function gestureBatch(
      keys: T.BufferGeometry[],
      capacity: number,
      clothing = garments[0],
      // The clothes in each key too, if anything on them moves.
      panels?: T.BufferGeometry[],
    ) {
      weldNormals(keys);
      const body = keys[0],
        garment = sharedPanels(clothing);
      garment.morphAttributes = {};
      for (const attr of ["position", "normal"] as const) {
        body.morphAttributes[attr] = keys
          .slice(1)
          .map((g) => g.attributes[attr]);
        garment.morphAttributes[attr] = keys
          .slice(1)
          .map((_, i) => (panels?.[i + 1] ?? garment).attributes[attr]);
      }
      const gesture = batch(POSE.talk, body, garment, { capacity });
      // This one batch serves every distance, far shadows included.
      for (const m of [gesture.mesh, gesture.cloth])
        m.userData.nearOnly = false;
      return gesture;
    }
    if (model === 0 && seats)
      kerbBatch = gestureBatch(
        kerbFrames(frames[0], frames[POSE.lounge], frames[POSE.phone]),
        seats,
        garments[POSE.phone],
      );
    if (benchCount[model])
      benchBatch[model] = gestureBatch(
        kerbFrames(
          frames[0],
          frames[POSE.lounge],
          frames[POSE.phone],
          model === 1 ? "benchFemale" : "bench",
        ),
        benchCount[model],
        garments[POSE.phone],
      );
    if (model === 1 && brooms)
      sweepingBatch = gestureBatch(sweepingFrames(frames[0]), staff);
    if (model === 0 && food)
      feedingBatch = gestureBatch(feedingFrames(frames[0]), feeders.length);
    if (model === 0 && football)
      footballBatch = gestureBatch(footballFrames(frames[0]), pairs.length * 2);
    if (model === 0 && cricket) {
      const { bodies, clothes } = cricketFrames(frames[0], garments[0]);
      cricketBatch = gestureBatch(
        bodies,
        cricket.capacity,
        garments[0],
        clothes,
      );
    }
    const brawl = fightFrames(frames[0], garments[0], model === 1);
    fightBatch[model] = gestureBatch(
      brawl.bodies,
      Math.min(BRAWL, count),
      garments[0],
      brawl.clothes,
    );
    for (const pose of SHOWN) {
      const near = batch(pose, frames[pose], garments[pose]);
      const simpler = [farFrames, smallFrames].map(
        (list, small) =>
          list &&
          batch(pose, list[pose], sharedPanels(garments[pose]), {
            distantBatch: true,
            small: !!small,
          }),
      );
      batchOf[model][pose] = [near, simpler[0] || near, simpler[1] || near];
    }
  }
  // The bus in the Fort has everyone aboard; those in the traffic are filled
  // as they join it, and keep their passengers whoever drives them.
  const aboard = new Map<Vehicle, ReturnType<typeof seatBus>>();
  let loads = 0;
  const board = (bus: Vehicle) =>
    aboard.set(
      bus,
      seatBus(bus, models, passengerFrames, {
        instanced,
        write,
        outfit,
        load: loads++,
      }),
    );
  if (sites.fort?.coach) board(sites.fort.coach);
  const trainPassengers =
    sites.trains && trainFrames.length === 2
      ? createTrainPassengers(scene, models, trainFrames, {
          instanced,
          write,
          outfit,
          panels: sharedPanels,
          evening: sites.trains.evening,
        })
      : null;
  function updateBuses(camera: T.Vector3) {
    for (const { root } of drivers)
      if (root.userData.bus && !aboard.has(root)) board(root);
    for (const [bus, update] of aboard)
      if (bus.parent) update(elapsed, camera);
      else aboard.delete(bus); // scrapped
  }
  // One mesh is shared by everyone on a motorcycle, another by those at the
  // controls of an auto or of something with a cabin (motorist.ts). Read each entry's root every
  // frame: a carjacking gives the entry a new body, which may be a different
  // kind of vehicle. Nobody stays in one once it is in flames, and the crew of a
  // parked patrol SUV is out on foot (main.ts).
  const seated = ({ root, police, parked }: TrafficEntry) => {
    const { bike, auto, tip, fire } = root.userData;
    if (tip || fire?.heat || (police && parked)) return false;
    return !!(bike || auto || cabinFor(root));
  };
  type Riders = {
    mesh: T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>;
    attrs: ReturnType<typeof instanced>;
    n: number;
  };
  const riderBatch = (geometry: T.BufferGeometry, name: string): Riders => {
    const size = Math.max(1, fleet);
    const mesh = new T.InstancedMesh(geometry, models[0].mat, size);
    mesh.name = name;
    weighKeys(mesh);
    mesh.setColorAt(0, new T.Color());
    mesh.customDepthMaterial = models[0].depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, attrs: instanced(geometry, size), n: 0 };
  };
  // Near and far versions of a pose, which are one and the same without
  // the simplifier.
  const riderLevels = (name: string, near: T.BufferGeometry, pose: number) => {
    const far = passengerFrames[0]?.[pose];
    const level = riderBatch(near, name);
    return far && far !== near
      ? [level, riderBatch(sharedPanels(far), name)]
      : [level, level];
  };
  const baked = models[0].frames;
  const riders = riderLevels(
    "Traffic riders",
    riding[0] ?? baked[POSE.ride],
    riding.length ? baked.length + driving.length : POSE.ride,
  );
  const motorists = driving.length
    ? riderLevels("Traffic drivers", driving[0], baked.length)
    : riders;
  const riderBatches = [...new Set([...riders, ...motorists])];
  // The hood or the body of the car casts the shadow.
  if (driving.length) for (const { mesh } of motorists) mesh.castShadow = false;
  // Autos and the black and yellow taxis are driven in khaki. A sedan with a
  // colour of its own is a private car.
  const uniformFor = ({ root, police, kind }: TrafficEntry) => {
    const { auto, cabin, bodyColor } = root.userData;
    if (police && !PLAIN_UNIFORM[kind]) return "police";
    const taxi = cabin === "Taxi" || cabin === "Omni";
    if (PLAIN_UNIFORM[kind]) return "driver";
    return auto || (taxi && bodyColor == null) ? "driver" : null;
  };
  const riderLooks: RiderLook[] = [];
  /** Whoever drives the vehicle `i` of the list, which may have grown. */
  function riderLook(i: number) {
    if (riderLooks[i]) return riderLooks[i];
    const entry = drivers[i],
      type = pickBodyType((i * 0.754877 + 0.31) % 1),
      portraitId = chooseFace(false, false, (i * 0.618034) % 1),
      look3 = outfit({
        ...dress(rnd, { role: uniformFor(entry) }),
        ...PLAIN_UNIFORM[entry.kind],
      }),
      bodySeed = rnd();
    look3.c[0] &= PIECES.uniform; // no loose garments are drawn
    return (riderLooks[i] = {
      pose: POSE.ride,
      portraitId,
      look3,
      extra: [0, hairGrey(portraitId, 0), bodySeed, 0],
      build: bodyBuild(type, bodySeed).map((value: number) => value * 0.62),
      bodyType: type,
      bodySeed,
    });
  }
  for (const i of drivers.keys()) riderLook(i);
  const seat = new T.Matrix4(),
    ridePose = new T.Matrix4();
  const [helmet, visor] = ridingHelmet().children.map(
    ({ geometry, material, name }) => {
      const mesh = new T.InstancedMesh(
        geometry,
        material,
        Math.max(1, fleet + THROWN),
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
  // The same where they sit further back.
  const heads = movers.length
    ? headShifts(bakedJoints(models[0], POSE.ride)).map((shift) =>
        new T.Matrix4().makeTranslation(shift).multiply(head),
      )
    : [];
  const local = new T.Matrix4();
  let helmets = 0;
  const mounted = new WeakMap<TrafficEntry, Vehicle>(); // traffic entry -> bike drawn with a rider
  const thrown: Thrown[] = []; // { a, entry, root } riders off their bikes
  // A bike went over: its rider comes off it in the pose they were sitting
  // in, at the speed they were going, and becomes a resident (crowd-ai.ts).
  const joints = (THROWN && {
    ride: bakedJoints(models[0], POSE.ride),
    rest: standingJoints(models[0].height),
  }) as { ride: Joints; rest: Joints };
  const skullAt = (THROWN && skullPoses(models[0])) as ReturnType<
    typeof skullPoses
  >;
  // The helmet's place on the standing scan, so that it starts out exactly
  // where the mounted rider wears it.
  const worn =
    THROWN &&
    segment({ rest: joints.rest, points: joints.ride }, "neck", "head")
      .invert()
      .multiply(head);
  function throwRider(entry: TrafficEntry, look: RiderLook, pos: XZ) {
    const { root } = entry,
      { tip } = root.userData;
    let who = (thrown.length >= THROWN && thrown[0]) as Thrown;
    if (who) {
      // Everyone is in use: take whoever is furthest away.
      for (const o of thrown)
        if (
          (o.a.x - pos.x) ** 2 + (o.a.z - pos.z) ** 2 >
          (who.a.x - pos.x) ** 2 + (who.a.z - pos.z) ** 2
        )
          who = o;
      drop(who.a);
    } else {
      const spare = agents.find((a) => a.role === "rider" && a.x === AWAY);
      who = {
        a:
          spare ??
          sim.add({
            x: AWAY,
            z: AWAY,
            role: "rider",
            ground: sites.road?.height ?? (() => 0.015),
            site: sites.road ?? null,
            canPhone: false,
          }),
      } as Thrown;
      thrown.push(who);
    }
    const { a } = who;
    Object.assign(who, { entry, root });
    const scale = takeSaddle(
      mountOf(root.userData),
      models[0].height,
      seat,
      [],
    );
    root.updateMatrix();
    ridePose.multiplyMatrices(root.matrix, seat);
    const at = new T.Vector3().setFromMatrixPosition(ridePose);
    Object.assign(a, look, {
      look3: { ...look.look3, b: look.look3.b.slice() },
      extra: look.extra.slice(),
      build: look.build!.slice(),
      model: 0,
      girth: 1,
      scale,
      height: models[0].height * scale,
      x: at.x,
      z: at.z,
      y: a.ground(at.x, at.z),
      yaw: root.rotation.y + Math.PI,
      dead: false,
      settled: false,
      lying: null,
      shot: null,
      guard: 0,
      rest: POSE.talk,
      bike: root,
      lclock: -2,
      shoveX: 0,
      shoveZ: 0,
      stuck: 0,
      stumble: 0,
      pitch: 0,
      twist: 0,
    });
    // Off the saddle to the side it falls, over the bars if it stopped dead.
    const c = Math.cos(root.rotation.y),
      s = Math.sin(root.rotation.y),
      aside = tip!.side * 1.5;
    let vx = (tip!.vx ?? 0) + c * aside,
      vz = (tip!.vz ?? 0) - s * aside;
    const v = Math.hypot(vx, vz),
      speed = Math.min(v, 10);
    vx *= speed / v;
    vz *= speed / v;
    const lift = Math.min(2.1, 0.7 + 0.14 * speed);
    const toLocal = new T.Matrix4()
      .compose(
        new T.Vector3(a.x, a.y, a.z),
        new T.Quaternion().setFromAxisAngle(up, a.yaw),
        new T.Vector3().setScalar(a.scale),
      )
      .invert()
      .multiply(ridePose);
    const start: Joints = {};
    for (const [name, p] of Object.entries(joints.ride))
      start[name] = p.clone().applyMatrix4(toLocal);
    const cy = Math.cos(a.yaw),
      sy = Math.sin(a.yaw);
    sim.throwOff(a, vx, vz, {
      start,
      lift,
      dx: (cy * vx - sy * vz) / speed,
      dz: (sy * vx + cy * vz) / speed,
      // Until the hips come down on the road.
      aloft:
        (lift + Math.sqrt(lift ** 2 + 19.6 * (start.hips.y - 0.15) * a.scale)) /
        9.81,
    });
    return a;
  }
  // Out of sight until the next bike goes over.
  function drop(a: Agent) {
    a.x = a.z = AWAY;
    a.mode = "idle";
    a.pose = POSE.talk;
    a.dead = false;
    calm(a.mood);
    a.thrown = a.lying = a.anchor = a.goal = a.bike = null;
    a.kx = a.kz = 0;
    const fall = falls.get(a);
    if (fall) bury(a, fall);
  }
  function bury(a: Agent, fall: ReturnType<typeof createFall>) {
    fall.dispose();
    for (const mesh of [fall.batch.mesh, fall.batch.cloth]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    falls.delete(a);
  }
  function tendRiders(pos: T.Vector3) {
    for (let i = thrown.length - 1; i >= 0; i--) {
      const { a, entry, root } = thrown[i];
      const { tip } = root.userData;
      const d = Math.hypot(a.x - pos.x, a.z - pos.z);
      // Traffic towed the bike away, or the player left them behind.
      if (d > ACTIVE || (!a.dead && (!tip || entry.root !== root || d > 80))) {
        thrown.splice(i, 1);
        drop(a);
      } else if (a.mode === "fallen" && !a.dead) {
        // Once up they go and stand by the bike, on the side they fell.
        const c = Math.cos(root.rotation.y),
          s = Math.sin(root.rotation.y);
        const side =
          Math.sign(
            c * (a.x - root.position.x) - s * (a.z - root.position.z),
          ) || 1;
        const out = side * (side === tip!.side ? 1.6 : 0.8);
        const x = root.position.x + c * out,
          z = root.position.z - s * out;
        const yaw = Math.atan2(root.position.x - x, root.position.z - z);
        const free = !a.site || a.site.clear(x, z, a.radius);
        a.anchor = free
          ? { x, z, yaw, pose: POSE.talk }
          : { x: a.x, z: a.z, yaw: a.yaw, pose: POSE.talk };
      }
    }
  }
  const skull = new T.Matrix4();
  // Whatever the head is doing in the batch or ragdoll just drawn.
  function wearHelmet(
    a: Agent,
    fall: ReturnType<typeof createFall> | undefined,
    matrix: T.Matrix4,
  ) {
    const w = isStriding(a.pose) ? weights : pair;
    if (fall) skull.copy(fall.skull);
    else skullAt(skull, a.pose, w.morphTargetInfluences);
    helmet.setMatrixAt(
      helmets++,
      local.multiplyMatrices(matrix, skull).multiply(worn as T.Matrix4),
    );
  }
  // One for each batch, with as many weights as it has keys.
  const [onBike, atControls] = [riding, driving].map((keys) => ({
    morphTargetInfluences: keys.slice(1).map(() => 0),
  }));
  function seatDrivers(pos: T.Vector3, camera: T.Vector3) {
    let h = 0;
    for (const b of riderBatches) b.n = 0;
    for (const [i, entry] of drivers.entries()) {
      const { root } = entry;
      const fell = root.userData.tip && mounted.get(entry) === root;
      mounted.delete(entry);
      if (fell) throwRider(entry, riderLook(i), pos);
      if (
        !seated(entry) ||
        !root.visible ||
        root.position.distanceToSquared(pos) > 65 ** 2
      )
        continue;
      const { bike, steered } = root.userData;
      const keys = bike ? onBike : atControls,
        weights = keys.morphTargetInfluences,
        { height } = models[0];
      const mount = bike ? mountOf(root.userData) : 0;
      if (bike) takeSaddle(mount, height, seat, weights, steered);
      else takeSeat(cabinFor(root), height, seat, weights, steered);
      // A car that has been thrown over turns inside its root.
      const { rollBody } = root.userData;
      if (rollBody) {
        rollBody.updateMatrix();
        seat.premultiply(rollBody.matrix);
      }
      root.updateMatrix();
      ridePose.multiplyMatrices(root.matrix, seat);
      entry.riderDetail = levelFor(
        root.position.distanceToSquared(camera),
        entry.riderDetail,
      );
      const b = (bike ? riders : motorists)[Math.min(1, entry.riderDetail)];
      b.mesh.setMatrixAt(b.n, ridePose);
      b.mesh.setMorphAt(b.n, keys as unknown as T.Mesh);
      write(b.attrs, b.mesh, b.n++, riderLook(i));
      if (bike) {
        mounted.set(entry, root);
        helmet.setMatrixAt(h++, local.multiplyMatrices(ridePose, heads[mount]));
      }
    }
    helmets = h;
    for (const { mesh, attrs, n } of riderBatches) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      if (mesh.morphTexture) mesh.morphTexture = nextTurn(mesh.morphTexture);
      flush(attrs, n);
    }
  }
  const contacts = models.map(({ frames }) => shoeContacts(frames));
  const foot = new T.Vector3();
  const disc = shadow(1, 1);
  const shade = new T.InstancedMesh(
    disc.geometry,
    disc.material,
    (agents.length + THROWN) * 3 + pairs.length,
  );
  shade.name = "Resident contact shadows";
  whiten(shade);
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage);
  shade.frustumCulled = false;
  shade.userData.underfoot = true;
  scene.add(shade);
  const weights = { morphTargetInfluences: Array(7).fill(0) };
  const pair = { morphTargetInfluences: [0, 0] };
  const one = { morphTargetInfluences: [0] };
  const benchPose = { morphTargetInfluences: [0, 0, 0] };
  const fists = { morphTargetInfluences: [0, 0, 0] };
  let elapsed = 0,
    updates = 0;
  // `bound` under 1 draws every key in towards the middle of them all, for
  // the shorter steps of a jog.
  function strideFrame(b: Batch, i: number, phase: number, bound = 1) {
    const f = phase % 8,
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
    if (bound < 1)
      for (let key = 0; key < 7; key++)
        w[key] = w[key] * bound + (1 - bound) / 8;
    b.mesh.setMorphAt(i, weights);
  }
  function animate(b: Batch, i: number, a: Agent) {
    const pose = b.pose;
    if (pose === POSE.walk) {
      strideFrame(b, i, a.phase);
    } else if (pose === POSE.run) {
      strideFrame(b, i, a.phase, a.bound);
    } else if (pose < 3) {
      // Talking: a little of the other two gestures; whoever has the floor
      // in a chat gestures in bursts, phrase by phrase.
      const phase = a.gesture + elapsed * (0.98 + 0.09 * a.gesture);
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
      if (
        a.role === "ordering" &&
        a.server?.orderTime != null &&
        a.server.pose === POSE.vend &&
        a.mode === "idle"
      ) {
        // Indicate a choice, relax the hand while the vendor prepares it.
        const t = a.server.orderTime;
        const ask =
          T.MathUtils.smoothstep(t, 0.15, 0.79) *
          (1 - T.MathUtils.smoothstep(t, 1.04, 1.81));
        pair.morphTargetInfluences[0] += ask * 0.73;
        pair.morphTargetInfluences[1] += a.server.serve * 0.34;
      }
      // Keep the three weights in the same frame order as the agent
      // changes batches. This eases into a new gesture instead of snapping.
      const w = pair.morphTargetInfluences;
      const mix = (a.talkMix ??= [0, 0, 0]);
      const alpha = a.wasTalking ? 1 - Math.exp(-7 * a.dt) : 1;
      const j = (pose + 1) % 3,
        k = (pose + 2) % 3;
      // With nothing to say, the arms hang: the first of the three poses.
      const quiet = 0.78 * (1 - a.speak!) * (a.role === "ordering" ? 0 : 1);
      if (j === 0) w[0] += quiet * (1 - w[0] - w[1]);
      if (k === 0) w[1] += quiet * (1 - w[0] - w[1]);
      mix[j] += (w[0] - mix[j]) * alpha;
      mix[k] += (w[1] - mix[k]) * alpha;
      mix[pose] = 1 - mix[j] - mix[k];
      w[0] = mix[j];
      w[1] = mix[k];
      b.mesh.setMorphAt(i, pair);
    } else if (pose === POSE.vend) {
      if (a.orderTime != null) {
        pair.morphTargetInfluences[0] = a.stir * (1 - a.serve);
        pair.morphTargetInfluences[1] = a.serve;
      } else if (a.site === sites.fort) {
        // Sort the top layer in short reaches, then offer a selection.
        pair.morphTargetInfluences[0] = a.sort * (1 - a.offer);
        pair.morphTargetInfluences[1] = a.offer;
      } else {
        // Stirring on the griddle; every few seconds a plate is handed over.
        const serve = Math.max(0, Math.sin(elapsed * 0.45 + a.gesture)) ** 6;
        const stir = 0.5 + 0.5 * Math.sin(elapsed * 3.1 + a.gesture * 3);
        pair.morphTargetInfluences[0] = stir * 0.85 * (1 - serve);
        pair.morphTargetInfluences[1] = serve;
      }
      b.mesh.setMorphAt(i, pair);
    } else if (pose === POSE.pole) {
      // Beckoning passers-by now and then.
      one.morphTargetInfluences[0] =
        Math.max(0, Math.sin(elapsed * 0.8 + a.gesture)) ** 2 *
        (0.75 + 0.25 * Math.sin(elapsed * 6 + a.gesture));
      b.mesh.setMorphAt(i, one);
    }
  }
  /** How far someone's mouth is open, 0 to 1: syllables, in phrases. */
  function speech(a: Agent) {
    if (!(a.speak > 0.05)) return 0;
    const t = elapsed + 3 * a.gesture,
      phrase = T.MathUtils.smoothstep(
        Math.sin(t * 1.7) + Math.sin(t * 0.73),
        -0.9,
        -0.3,
      );
    const syllable =
      0.5 + 0.32 * Math.sin(t * 17) + 0.3 * Math.sin(t * 10.7 + 1);
    return T.MathUtils.clamp(a.speak * phrase * syllable, 0, 1);
  }
  const yawQ = new T.Quaternion(),
    tiltQ = new T.Quaternion(),
    tiltAxis = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  const frustum = new T.Frustum();
  const projectionView = new T.Matrix4();
  const bounds = new T.Sphere(new T.Vector3(), 4);
  const sight = new T.Vector3();
  // Only residents actively changing build need a per-frame update. A new
  // target mid-transition starts from the current shape, even off camera.
  const changing: Map<
    Agent,
    { from: number[]; to: number[]; duration: number; elapsed: number }
  > = new Map();
  function setBodyType(
    resident: Agent | T.Object3D,
    type: string,
    duration = 0.6,
  ) {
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
  function updateCrowd(
    dt: number,
    pos: T.Vector3,
    camera: T.Vector3,
    view: T.Camera | null,
    driving: boolean,
  ) {
    elapsed += dt;
    updateBuses(camera);
    if (sites.trains)
      trainPassengers?.update(elapsed, camera, view, sites.trains.near(camera));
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
    seatDrivers(pos, camera);
    tendRiders(pos);
    if (streetCrowd) {
      if (view) {
        const e = view.matrixWorld.elements,
          l = Math.hypot(e[8], e[10]) || 1;
        heading.x = -e[8] / l;
        heading.z = -e[10] / l;
      }
      streetCrowd.update(pos, heading);
    }
    stare.update(
      dt,
      view && !driving && !sim.player.down ? gazeOf(view, pos) : null,
    );
    const active = sim.update(dt, pos, driving);
    cricket?.update(dt, pos);
    for (const [a, fall] of falls) {
      if (
        a.mode !== "fallen" ||
        Math.abs(a.x - pos.x) >= ACTIVE ||
        Math.abs(a.z - pos.z) >= ACTIVE
      )
        bury(a, fall);
      else fall.batch.mesh.visible = fall.batch.cloth.visible = false;
    }
    // Cull only the rendered instances. Walkers keep following their routes
    // behind the camera. Leave room for shadows and nearby reflections.
    if (view) {
      view.updateMatrixWorld();
      sight.setFromMatrixPosition(view.matrixWorld);
      frustum.setFromProjectionMatrix(
        projectionView.multiplyMatrices(
          view.projectionMatrix,
          view.matrixWorldInverse,
        ),
      );
    }
    for (const b of batches) {
      b.n = 0;
      b.nearest = Infinity;
    }
    blends.begin();
    updates++;
    let cnt = football?.(dt, pos, shade) ?? 0;
    bags?.reset();
    food?.reset(dt);
    brooms?.reset();
    for (const a of active) {
      const x = a.x,
        z = a.z;
      // Advance the order even if the cart is just outside the frustum
      // and only the customer is visible.
      const cooking =
        a.pose === POSE.vend && (a.guest != null || a.role === "cook");
      let clock = 0;
      if (cooking) {
        clock =
          elapsed * (a.role === "cook" ? 1 : 0.8 + 0.34 * a.extra[2]) +
          a.gesture;
        const t = (a.orderTime = clock % 7.8);
        a.serve =
          T.MathUtils.smoothstep(t, 2.8, 3.85) *
          (1 - T.MathUtils.smoothstep(t, 5.1, 6.25));
        a.stir =
          0.5 + 0.47 * Math.sin(3.9 * clock + 0.29 * Math.sin(clock * 6));
      }
      const d = (x - pos.x) ** 2 + (z - pos.z) ** 2;
      let fall = falls.get(a);
      if (a.mode === "fallen") {
        if (!fall) falls.set(a, (fall = makeFall(a)));
        fallOn(a, fall, dt);
        if (a.dead && !a.settled) a.settled = (a.downFor += dt) > 2.6;
      }
      if (d > 104 ** 2 || a.site?.deck?.() === false) continue;
      if (view && d > 12 ** 2) {
        bounds.center.set(x, a.y + 1, z);
        if (!frustum.intersectsSphere(bounds)) continue;
        if (wasHidden(bounds, sight)) continue;
      }
      const lens = (camera.x - x) ** 2 + (camera.z - z) ** 2;
      // Bending a body vertex by vertex is slow: every other frame will do for
      // those further off, who take turns.
      const rest =
        lens > (strained() ? 5 : 9) ** 2 && (updates + a.model) % 2 === 0;
      fall?.pose(rest);
      a.look3.b[3] = Math.max(
        T.MathUtils.smoothstep(d, 78 ** 2, 104 ** 2),
        1 - T.MathUtils.smoothstep(lens, 0.14 ** 2, 0.63 ** 2),
      );
      // Keep the landscape grip while the group checks its last shot.
      const reviewing = a.role === "photographer" && a.pose === POSE.phone;
      const level = batchOf[a.model][reviewing ? POSE.photo : a.pose];
      if (!blends.has(a)) a.detail = levelFor(lens, a.detail);
      const sweeping =
        !fall &&
        a.role === "sweeper" &&
        a.mode === "idle" &&
        a.pose === POSE.talk;
      const feeding =
        !fall && a.feed && a.mode === "idle" && a.pose === POSE.talk;
      const kicking =
        !fall && a.kick && a.mode === "idle" && a.pose === POSE.talk;
      const brawl = fightBatch[a.model];
      const brawling =
        !fall &&
        a.mode === "fight" &&
        a.pose === POSE.talk &&
        brawl.n < brawl.mesh.instanceMatrix.count;
      const onKerb = !fall && a.kerbDrop != null && a.pose === POSE.sit;
      const onBench = onKerb && a.role === "bench";
      const cricketer = cricket?.playing.get(a);
      const playing = cricketer && !cricketer.running;
      const b = sweeping
        ? sweepingBatch
        : playing
          ? cricketBatch
          : onBench
            ? benchBatch[a.model]
            : onKerb
              ? kerbBatch
              : kicking
                ? footballBatch
                : feeding
                  ? feedingBatch
                  : brawling
                    ? brawl
                    : (fall?.batch ?? level?.[a.detail]);
      if (!b) continue;
      const i = fall ? 0 : (b as Batch).n++;
      if (!fall) (b as Batch).nearest = Math.min((b as Batch).nearest, lens);
      a.dt = dt;
      a.speak = T.MathUtils.damp(a.speak ?? 0, a.talking ?? 0, 3, dt);
      // The middle of all the keys has both feet off the ground.
      const sink =
        !fall && a.pose === POSE.run ? (1 - a.bound!) * RUN_LIFT * a.scale : 0;
      dummy.position.set(x, a.y + 0.006 - sink, z);
      dummy.scale.set(a.scale * a.girth, a.scale, a.scale * a.girth);
      yawQ.setFromAxisAngle(up, a.yaw);
      const { tiltX: tx, tiltZ: tz } = a;
      const lean = Math.hypot(tx, tz);
      if (lean > 1e-5) {
        tiltAxis.set(tz / lean, 0, -tx / lean);
        tiltQ.setFromAxisAngle(tiltAxis, lean);
        dummy.quaternion.multiplyQuaternions(tiltQ, yawQ);
      } else dummy.quaternion.copy(yawQ);
      if (onKerb) sitOnKerb(dummy, a, a.model === 1);
      dummy.updateMatrix();
      b.mesh.setMatrixAt(i, dummy.matrix);
      const companion =
        a.mode === "slot" && a.group!.members.length === 2
          ? a.group!.members[1 - a.slot!]
          : null;
      if (fall) a.extra[3] = T.MathUtils.damp(a.extra[3], 0, 20, dt);
      else if (!isStriding(a.pose) || a.glanceAt || companion) {
        // Head turns towards whoever they are watching, else idles about.
        const phase = elapsed * (0.5 + 0.04 * a.gesture) + a.gesture;
        let target = a.seated
          ? Math.sin(phase) * 0.18 + Math.sin(phase * 2.7) * 0.065
          : 0.075 * Math.sin(elapsed * 0.9 + a.gesture) +
            0.046 * Math.sin(elapsed * 0.37 + 3 * a.gesture);
        // Seated speakers pass their gaze around the circle. Listeners
        // follow the speaker, with occasional glances at a passer-by.
        let who = a.glanceAt?.who;
        if (!who && a.server?.serve > 0.3) who = a.server;
        if (!who && cooking) {
          if (a.serve > 0.25) who = a.guest;
          else target -= 0.23 + 0.15 * Math.sin(phase * 2);
        }
        if (!who && companion) {
          const angle = Math.atan2(companion.x - x, companion.z - z) - a.yaw;
          const glance = T.MathUtils.smoothstep(
            Math.sin(phase * 1.34),
            0.51,
            0.94,
          );
          target += 0.46 * glance * Math.sin(angle);
        }
        if (a.role === "waiting" && a.mode === "idle") {
          const look = T.MathUtils.smoothstep(Math.sin(phase), 0.2, 0.76);
          target += 0.37 * look * Math.sin(phase * 0.45 + a.gesture);
        }
        if (a.seated && a.mode === "idle") {
          const group = a.group;
          if (group?.kind === "talk" && a === group.speaker) {
            const others = group.members.length - 1;
            const next = 1 + (Math.floor(phase * 0.78) % others);
            who =
              group.members[
                (group.members.indexOf(a) + next) % group.members.length
              ];
          } else if (!who && d < 36 && Math.sin(phase * 1.2) > 0.72) who = pos;
        }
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
      if (a.pose === POSE.sit) {
        // A few beats of emphasis per phrase, with time for the forearm
        // to settle back on the knee when a different speaker takes over.
        const accent = Math.max(0, Math.sin(rhythm * 1.23)) ** 2;
        const hand = Math.sin(rhythm * 0.57 + a.gesture) > 0 ? 1 : -1;
        const lift = a.talking
          ? hand * accent * (0.7 + 0.26 * Math.sin(rhythm * 4.1))
          : 0;
        a.handLift = T.MathUtils.damp(a.handLift ?? 0, lift, 7, dt);
      }
      const chai =
        onKerb || (!fall && a.role === "chai" && a.pose === POSE.phone);
      const focus = !chai && (a.pose === POSE.phone || a.pose === POSE.photo);
      const composing = !fall && (reviewing || a.pose === POSE.photo);
      if (composing) {
        const check =
          a.role === "sightseer"
            ? Math.sin(elapsed * 0.8 + a.gesture) > 0.46
            : reviewing;
        a.review = T.MathUtils.damp(a.review ?? +check, +check, 6, dt);
      }
      let nod = composing
        ? 0.38 * a.review + 0.024 * Math.sin(rhythm)
        : focus
          ? 0.047 * Math.sin(rhythm) + 0.035 * beat
          : a.pose === POSE.walk
            ? 0.019 * Math.cos((a.phase * Math.PI) / 2)
            : a.pose === POSE.run
              ? 0
              : 0.022 * Math.sin(rhythm) +
                beat *
                  (0.07 + 0.065 * (a.talking ?? 0)) *
                  Math.sin(3.6 * rhythm);
      let turn = composing
        ? (1 - a.review) * 0.09 * Math.sin(rhythm * 0.67)
        : a.pose === POSE.walk
          ? step * (0.036 + 0.03 * a.extra[2])
          : a.seated
            ? 0.054 * Math.sin(rhythm * 0.46) + 0.18 * a.extra[3]
            : a.pose < 3
              ? 0.045 * Math.sin(rhythm * 0.51) +
                0.075 * (a.speak ?? 0) * Math.sin(rhythm)
              : 0;
      if (chai) {
        const phase = (elapsed + a.gesture * 2) % (6.8 + 3.4 * a.extra[2]);
        a.sip =
          T.MathUtils.smoothstep(phase, 0, 0.87) *
          (1 - T.MathUtils.smoothstep(phase, 1.49, 2.58));
        nod =
          -0.16 +
          0.19 * Math.sin(a.sip * Math.PI) -
          0.03 * a.sip +
          nod * (1 - a.sip);
        a.extra[3] *= Math.exp(-16 * dt * a.sip);
      }
      if (
        a.server?.orderTime != null &&
        a.pose < 3 &&
        a.server.pose === POSE.vend
      ) {
        // Follow the plate up, then dip the chin in acknowledgement.
        const t = a.server.orderTime;
        const answer =
          T.MathUtils.smoothstep(t, 4.1, 4.42) *
          (1 - T.MathUtils.smoothstep(t, 4.42, 4.85));
        nod += 0.16 * (1 - a.server.serve) + 0.23 * answer;
        turn += 0.08 * a.server.serve;
      }
      if (cooking) {
        // Set the plate down between orders and look back to the stove.
        nod = 0.29 * (1 - a.serve) + 0.065 * Math.sin(clock * 4.1);
        turn = -0.08 * (1 - a.serve) + 0.045 * Math.sin(3.9 * clock);
      } else if (a.pose === POSE.vend && a.site === sites.fort) {
        const cycle = elapsed * (0.72 + 0.24 * a.extra[2]) + a.gesture;
        a.offer = Math.max(0, Math.sin(cycle)) ** 6;
        a.sort = 0.5 + 0.5 * Math.sin(3.4 * cycle + 0.62 * Math.sin(6 * cycle));
        nod = (0.32 + 0.09 * a.sort) * (1 - a.offer);
        turn = 0.24 * Math.sin(cycle * 1.7) * (1 - a.offer);
      }
      if (a.watching?.mode === "idle" && a.mode === "idle") {
        const time = a.watching.feed.time;
        const lift =
          T.MathUtils.smoothstep(time, 0.52, 0.94) *
          (1 - T.MathUtils.smoothstep(time, 1.1, 1.74));
        const watch =
          T.MathUtils.smoothstep(time, 3.49, 4.34) *
          (1 - T.MathUtils.smoothstep(time, 5.13, 5.69));
        a.extra[3] = -0.53 * watch - 0.36 * lift;
        nod = 0.45 - 0.84 * watch - 0.44 * lift;
        turn = -0.24 * watch;
      }
      if (onKerb) {
        // Turn to a companion between sips, keeping the rim aligned at the lips.
        const glance = Math.sin(a.gesture + elapsed * 0.93);
        const side = a.lookSide ?? 0;
        a.extra[3] = side * (0.24 + 0.26 * glance) * (1 - a.sip);
        nod -= 0.135 + 0.12 * a.sip;
        turn = side * 0.085 * (1 - a.sip);
      }
      if (kicking) {
        nod = 0.14 + 0.48 * a.kick.attention;
        turn =
          -0.12 * a.kick.morphTargetInfluences[0] +
          0.17 * a.kick.morphTargetInfluences[2];
        a.extra[3] = -0.13 * a.kick.attention;
      }
      if (sweeping) {
        nod = 0.4;
        turn = 0;
        a.extra[3] = 0;
      }
      if (feeding) {
        const time = a.feed.time;
        const follow =
          T.MathUtils.smoothstep(time, 0.67, 1.1) *
          (1 - T.MathUtils.smoothstep(time, 1.14, 1.95));
        nod = 0.46 - 0.4 * follow;
        turn = 0;
      }
      const swing = brawling ? swingOf(a.mood) : null;
      const thrown = swing ? extension(swing, a.mood.brawl.progress) : 0;
      const hand = swing?.hand === "Left" ? -1 : 1;
      a.guard = T.MathUtils.damp(a.guard ?? 0, +brawling, 11, dt);
      if (brawling) {
        // Chin down, shoulders rolling, then the trunk behind the punch.
        a.extra[3] = 0;
        nod = 0.16;
        turn = 0.05 * Math.sin(5 * elapsed + a.gesture) + 0.42 * hand * thrown;
      }
      // Looking back at the player, whatever the head was doing.
      const { regard } = a,
        steady = 1 - (a.sip ?? 0);
      if (regard && !a.heed) a.heedYaw = a.extra[3];
      a.heed = fall ? 0 : T.MathUtils.damp(a.heed ?? 0, +!!regard, 6, dt);
      if (regard) {
        a.heedYaw = T.MathUtils.damp(a.heedYaw, regard.head, 7, dt);
        // The scans sit with the chin down, lowest of all on the kerb.
        a.heedPitch = regard.pitch - (onKerb ? 0.36 : a.seated ? 0.25 : 0);
        a.heedTwist = regard.chest;
      } else if (a.heed < 0.01) a.heed = 0;
      const heed = a.heed * (chai ? steady : 1);
      if (heed) {
        nod = T.MathUtils.lerp(nod, a.heedPitch, heed);
        turn = T.MathUtils.lerp(turn, a.heedTwist, heed);
      }
      a.pitch = T.MathUtils.damp(a.pitch ?? 0, fall ? 0 : nod, 12, dt);
      a.twist = T.MathUtils.damp(a.twist ?? 0, fall ? 0 : turn, 16, dt);
      if (focus) a.extra[3] *= Math.exp(-8 * dt);
      const idling = a.extra[3];
      if (heed) a.extra[3] = T.MathUtils.lerp(idling, a.heedYaw, heed);
      // The helmet is drawn on its own: hold the head still inside it.
      const rider = a.role === "rider";
      if (rider) a.extra[3] = a.pitch = a.twist = 0;
      write(b.attrs, b.mesh, i, a);
      a.extra[3] = idling;
      if (!fall && lens < 12 ** 2)
        b.attrs.oBottom.setW(i, a.look3.a[3] + 2 * Math.round(15 * speech(a)));
      if (chai) b.attrs.oPose.setW(i, 0.1 + 0.8 * a.sip);
      if (composing)
        b.attrs.oPose.setW(i, crowdPosture(POSE.photo, false, a.review));
      if (!fall && a.pose === POSE.vend && a.site === sites.fort) {
        b.attrs.oPose.setW(
          i,
          a.role === "cook" ? -1.5 : 1.16 + 0.31 * (1 - a.sort) * (1 - a.offer),
        );
      }
      if (rider) b.attrs.oPose.setW(i, -2);
      // Whatever they were carrying is put down for the fight.
      if (
        a.shopping &&
        (!a.street ||
          markets.has(a.route?.walk?.id) ||
          a.route?.beat ||
          (a.route?.street && localStreet(a.route.street))) &&
        !fall &&
        a.mood.state === "calm" &&
        (isStriding(a.pose) || a.pose < 3)
      ) {
        const swing = bags!.carry(a, dummy.matrix, isStriding(a.pose), dt);
        b.attrs.oPose.setW(i, -3 + swing);
      }
      // Arms that have nothing else to do. They come down for whoever speaks.
      const carries =
        a.gait?.carry &&
        !fall &&
        !rider &&
        b === level?.[a.detail] &&
        (a.pose === POSE.walk || a.pose < 3);
      let onPhone = false;
      if (carries) {
        const alone = !a.group && !a.company,
          call = a.gait.carry === CARRY.call;
        const want =
          b.attrs.oPose.getW(i) === 0 &&
          a.mood.state === "calm" &&
          a.server == null &&
          a.guest == null &&
          (call ? alone : a.speak < 0.3);
        a.poise = T.MathUtils.damp(a.poise ?? +want, +want, 4.5, dt);
        if (a.poise > 0.01) {
          onPhone = call;
          b.attrs.oPose.setW(
            i,
            carriedPosture(a.poise, isStriding(a.pose) ? a.phase : 0),
          );
        }
      } else a.poise = 0;
      let worn = b.attrs.oStyle.getX(i);
      if (a.pose !== POSE.phone && a.pose !== POSE.photo && !onPhone)
        worn &= ~PIECES.phone;
      else worn |= PIECES.phone;
      if (isStriding(a.pose)) worn |= PIECES.walking;
      b.attrs.oStyle.setX(i, worn);
      if (fall) {
        b.mesh.visible = b.cloth.visible = true;
        b.mesh.instanceMatrix.needsUpdate =
          b.mesh.instanceColor!.needsUpdate = true;
        flush(b.attrs, 1);
      } else if (onBench) {
        const rock = a.onWall
          ? 0.5 +
            0.46 *
              Math.sin(elapsed * 2.13 + a.gesture) *
              (0.65 + 0.35 * Math.sin(rhythm * 0.42))
          : 0;
        benchPose.morphTargetInfluences[0] = a.kerbDrop - rock;
        benchPose.morphTargetInfluences[1] = Math.abs(a.handLift) * (1 - a.sip);
        benchPose.morphTargetInfluences[2] = rock;
        b.mesh.setMorphAt(i, benchPose);
      } else if (onKerb) {
        pair.morphTargetInfluences[0] = a.kerbDrop;
        pair.morphTargetInfluences[1] = Math.abs(a.handLift) * (1 - a.sip);
        b.mesh.setMorphAt(i, pair);
      } else if (brawling) {
        const w = fists.morphTargetInfluences;
        w[0] = a.guard * (1 - thrown);
        w[1] = hand > 0 ? a.guard * thrown : 0;
        w[2] = hand < 0 ? a.guard * thrown : 0;
        b.mesh.setMorphAt(i, fists);
      } else if (playing) {
        b.attrs.oBuild.setXYZW(i, 0, 0, 0, 0);
        b.attrs.oPose.setXYZW(i, a.portraitId, 0, 0, -2);
        b.mesh.setMorphAt(i, cricketer);
      } else if (kicking) {
        b.attrs.oPose.setW(i, -2);
        b.mesh.setMorphAt(i, a.kick);
      } else if (sweeping) {
        b.attrs.oPose.setZ(i, 0);
        b.attrs.oPose.setW(i, -2);
        b.attrs.oBuild.setXYZW(i, 0, 0, 0, 0);
        b.mesh.setMorphAt(
          i,
          brooms!.sweep(dummy.matrix, elapsed * 3 + a.gesture),
        );
      } else if (feeding) {
        // Keep the grip in scan coordinates and the packet on its palm.
        b.attrs.oPose.setW(i, -2);
        b.attrs.oBuild.setXYZW(i, 0, 0, 0, 0);
        food!.pose(a as Agent & Feeder, dummy.matrix, b.mesh, i, dt);
      } else animate(b as Batch, i, a);
      if (cricketer?.bat) {
        const swing = cricket!.bat(cricketer, dummy.matrix);
        if (cricketer.running) b.attrs.oPose.setW(i, -3 + swing);
      }
      if (!fall) a.lastPose = a.pose;
      // The helmet goes with a whole pose, not with one on the way.
      if (!rider) {
        const { body, garment } = fall
          ? { body: b.mesh.geometry, garment: b.cloth.geometry }
          : (b as Batch);
        const alone = blends.draw(a, b, body, garment, i, dt, {
          near: lens < (strained() ? BLEND_RANGE / 2 : BLEND_RANGE) ** 2,
          rest,
          span: cricketer
            ? 0.1
            : fall
              ? 0.14
              : a.seated !== a.wasSeated
                ? 0.5
                : 0.32,
        });
        if (alone) {
          if (fall) b.mesh.visible = b.cloth.visible = false;
          else (b as Batch).n--;
        }
      }
      a.wasSeated = a.seated;
      if (rider) wearHelmet(a, fall, dummy.matrix);
      a.wasTalking = a.pose < 3;
      if (d < 52 ** 2) {
        const sat = a.seated,
          s = a.scale * 1.08;
        dummy.rotation.set(-Math.PI / 2, 0, a.yaw);
        dummy.position.set(x, onKerb ? a.y + 0.005 : a.y + 0.02, z);
        dummy.scale.set(
          (sat ? 1.35 : 0.83) * s,
          (onKerb ? 0.48 : a.pose === POSE.lounge ? 1.55 : sat ? 1.16 : 0.68) *
            s,
          1,
        );
        dummy.updateMatrix();
        shade.setMatrixAt(cnt++, dummy.matrix);
        if (onKerb && !a.onWall && d < 22 ** 2) {
          for (const side of [-1, 1]) {
            foot
              .set(side * 0.143, 0, shoeCentre - (onBench ? 0.075 : 0))
              .multiplyScalar(a.scale * a.girth)
              .applyQuaternion(yawQ);
            dummy.position.set(
              x + foot.x,
              a.site!.height!(x + foot.x, z + foot.z) + 0.016,
              z + foot.z,
            );
            dummy.scale.set(0.285 * a.scale, 0.485 * a.scale, 1);
            dummy.updateMatrix();
            shade.setMatrixAt(cnt++, dummy.matrix);
          }
        }
        if (!sat && !fall && d < 22 ** 2) {
          a.site?.reflectVisitor?.(x, a.y, z, a.height);
          // Reuse the broad shadow batch for the two sharper contacts.
          // The stride weights are those just uploaded by animate().
          const width = a.scale * a.girth;
          const distance = 1 - T.MathUtils.smoothstep(d, 15 ** 2, 22 ** 2);
          for (let side = 0; side < 2; side++) {
            if (kicking && side === 0) continue;
            contacts[a.model](
              foot,
              a.pose,
              side,
              weights.morphTargetInfluences,
            );
            if (isStriding(a.pose)) foot.z *= a.strideScale;
            foot.y -= sink / a.scale;
            const contact =
              distance * (1 - T.MathUtils.smoothstep(foot.y, 0.012, 0.085));
            if (contact <= 0) continue;
            const planted = foot.y < 0.024;
            foot.y = 0;
            foot.multiplyScalar(width).applyQuaternion(yawQ);
            if (planted && isStriding(a.pose) && a.moving)
              a.site?.footfall?.(a, side, x + foot.x, z + foot.z, a.yaw, width);
            dummy.position.set(x + foot.x, a.y + 0.021, z + foot.z);
            dummy.scale.set(0.245 * width * contact, 0.46 * width * contact, 1);
            dummy.updateMatrix();
            shade.setMatrixAt(cnt++, dummy.matrix);
          }
        }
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
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, n * 3);
      mesh.instanceColor!.needsUpdate = true;
      flush(b.attrs, n);
      if (mesh.morphTexture)
        mesh.morphTexture = cloth.morphTexture = nextTurn(mesh.morphTexture);
    }
    visor.count = helmet.count = helmets;
    if (helmets) helmet.instanceMatrix.needsUpdate = true;
    food?.flush();
    brooms?.flush();
    bags?.flush();
    shade.count = cnt;
    shade.instanceMatrix.clearUpdateRanges();
    if (cnt) {
      shade.instanceMatrix.addUpdateRange(0, cnt * 16);
      shade.instanceMatrix.needsUpdate = true;
    }
  }
  // For physics and other systems: every resident as a live, world-space
  // agent ({ x, y, z, yaw, role, pose, radius, height, seated, mode, ... };
  // x and z are writable) and a way to shove one.
  updateCrowd.agents = agents;
  updateCrowd.setBodyType = setBodyType;
  updateCrowd.impact = sim.impact;
  updateCrowd.strike = sim.strike;
  updateCrowd.alarm = sim.alarm;
  updateCrowd.horrify = sim.horrify;
  updateCrowd.settle = sim.settle;
  const startOver = sim.remember();
  /** Everyone back on their feet, where they were when the game began. */
  updateCrowd.reset = () => {
    for (const { a } of thrown.splice(0)) drop(a);
    streetCrowd?.reset();
    startOver();
  };
  /** Residents whose punch lands this frame. */
  updateCrowd.blows = sim.blows;
  /**
   * Kill a resident: they go down for good, the ragdoll taking the bullet or
   * blow at `point` (world) travelling along `dir` (world unit vector) with
   * `power` m/s. Returns false if they were already dead.
   */
  updateCrowd.shoot = (a: Agent, point: T.Vector3, dir: XZ, power: number) => {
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
    // Rebuild the fall for a resident already knocked over by something
    // else, from the way they lie (or fly) now.
    const fall = falls.get(a);
    a.lying = null;
    if (fall) {
      a.thrown = null;
      a.lying = fall.points;
      bury(a, fall);
    } // else a rider just off the saddle still starts out from there
    return true;
  };
  /** Those still on their motorcycles, as a bullet finds them. */
  updateCrowd.riders = {
    cast(ray: T.Ray, reach: number) {
      let ref: TrafficEntry | null = null;
      for (const entry of drivers) {
        const { root } = entry;
        if (entry.live === false || mounted.get(entry) !== root) continue;
        if (ray.distanceSqToPoint(root.position) > 2.5 ** 2) continue;
        takeSaddle(mountOf(root.userData), models[0].height, seat, []);
        root.updateMatrix();
        ridePose.multiplyMatrices(root.matrix, seat);
        const d = riderDistance(ray, reach, joints.ride, ridePose);
        if (d === Infinity) continue;
        reach = d;
        ref = entry;
      }
      return ref && { point: ray.at(reach, new T.Vector3()), ref };
    },
    /**
     * Shoot one dead, as shoot() does, once their bike has been knocked over.
     * Returns who came off it, or null if nobody was on it.
     */
    shoot(entry: TrafficEntry, point: T.Vector3, dir: XZ, power: number) {
      const { root } = entry;
      if (mounted.get(entry) !== root || !root.userData.tip) return null;
      mounted.delete(entry);
      const look = riderLook(drivers.indexOf(entry));
      const a = throwRider(entry, look, root.position);
      updateCrowd.shoot(a, point, dir, power);
      return a;
    },
  };
  /** World position of a fallen resident's hips, or null. */
  updateCrowd.bodyOf = (a: Agent) => {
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
  /** The constables' scan, to make figures of (constable.ts). */
  updateCrowd.officer = models[officer] as CrowdModel | undefined;
  /**
   * A constable gives chase as a figure of their own (police-force.ts), and
   * takes up their beat again where that leaves them.
   */
  updateCrowd.leave = (a: Agent) => {
    a.onCall = {
      anchor: a.anchor,
      mode: a.home || a.route ? "wander" : "idle",
    };
    freshen(a, AWAY, AWAY, 0);
    a.anchor = null;
    a.mode = "idle";
  };
  updateCrowd.rejoin = (a: Agent, at: XZ, yaw: number) => {
    const { anchor, mode } = a.onCall!;
    a.onCall = null;
    freshen(a, at.x, at.z, yaw);
    a.y = a.ground(a.x, a.z) + a.lift;
    a.anchor = anchor;
    a.mode = anchor ? "idle" : mode;
    if (a.mode === "wander") a.pose = POSE.walk;
  };
  updateCrowd.sim = sim;
  return updateCrowd;
}
