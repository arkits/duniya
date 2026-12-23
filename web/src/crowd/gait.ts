// How somebody carries themselves: the length and pace of their steps, and
// what the arms do when they neither swing nor talk. The scans have one walk.
// The arms are turned in the vertex shader about the shoulder and the elbow,
// from the pose at rest, so that any walk and any stance can have them.
import * as T from "three";
import { STRIDE } from "./crowd-ai.ts";
import { PIECES } from "./crowd-outfits.ts";

/** What the arms are up to, as packed by packGait(). */
export const CARRY = {
  free: 0,
  /** Hands clasped behind the back. */
  behind: 1,
  /** On the phone. */
  call: 2,
  /** A thumb behind the strap of the bag. */
  strap: 3,
  folded: 4,
  hips: 5,
};

/** Joints of each scan's left arm at rest, m: shoulder, elbow, palm. */
const JOINTS = [
  [
    [0.185, 1.49, 0.005],
    [0.2, 1.19, 0.01],
    [0.245, 0.88, 0.185],
  ],
  [
    [0.18, 1.39, 0],
    [0.195, 1.115, 0.01],
    [0.22, 0.83, 0.19],
  ],
];
type Point = [out: number, up: number, ahead: number];
/** Of one arm: the elbow from the shoulder, and the palm from the elbow. */
type Reach = [Point, Point, twist?: number];
/** For each way of carrying them, the left arm and the right. */
const REACHES: (Reach | null)[][] = [
  [null, null],
  [
    [[0.07, -0.26, -0.13], [-0.27, -0.19, -0.075], 0.35],
    [[0.07, -0.265, -0.11], [-0.265, -0.23, -0.02], 0.35],
  ],
  [null, [[0.09, -0.12, 0.27], [-0.18, 0.24, -0.23], 0.3]],
  [null, [[0.11, -0.26, -0.09], [-0.15, 0.2, 0.2], 0.6]],
  [
    [
      [0.075, -0.25, 0.09],
      [-0.345, 0.015, 0.1],
    ],
    [
      [0.075, -0.255, 0.1],
      [-0.33, 0.1, 0.12],
    ],
  ],
  [
    [[0.21, -0.21, -0.08], [-0.21, -0.22, 0.12], 0.9],
    [[0.21, -0.21, -0.08], [-0.21, -0.22, 0.12], 0.9],
  ],
];

/**
 * Turns of the upper arm and of the forearm on it, as an axis and an angle, of
 * a left arm. No axis leaves the arm to the walk.
 */
function turns([shoulder, elbow, palm]: number[][], reach: Reach | null) {
  if (!reach)
    return [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
  const V = (p: number[]) => new T.Vector3(...p);
  const upper = V(elbow).sub(V(shoulder)).normalize(),
    fore = V(palm).sub(V(elbow)).normalize();
  const first = new T.Quaternion().setFromUnitVectors(
    upper,
    V(reach[0]).normalize(),
  );
  const second = new T.Quaternion()
    .setFromUnitVectors(
      fore,
      V(reach[1]).normalize().applyQuaternion(first.clone().invert()),
    )
    .multiply(new T.Quaternion().setFromAxisAngle(fore, reach[2] ?? 0));
  return [first, second].map((q) => {
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const s = Math.hypot(q.x, q.y, q.z);
    return [q.x / s, q.y / s, q.z / s, 2 * Math.atan2(s, q.w)];
  });
}
const table = JOINTS.flatMap((joints) =>
  REACHES.flatMap((arms) => arms.flatMap((reach) => turns(joints, reach))),
);
const ROW = REACHES.length * 4;

// Steps come in lengths of STEP between SHORT and LONG; 0 is a plain walk.
const SHORT = 0.66,
  STEP = 0.03,
  LENGTHS = 16;

export interface Gait {
  /** Length of the steps, of those of the scan. */
  reach: number;
  /** m/s for a body of the size of the scan. */
  speed: number;
  carry: number;
}

/** How somebody walks and stands. The seed also dresses them. */
export function gaitOf(
  seed: number,
  {
    mask,
    grey,
    mass = 0,
    child = false,
    female = false,
    walking = false,
  }: {
    mask: number;
    /** 0 to 1. */
    grey: number;
    /** See body-types.ts. */
    mass?: number;
    child?: boolean;
    female?: boolean;
    walking?: boolean;
  },
): Gait {
  const roll = (k: number) => (seed * k) % 1,
    old = T.MathUtils.smoothstep(grey, 0.2, 0.75);
  const long = mask & PIECES.long;
  let reach =
    (long ? 0.76 : female ? 0.93 : 0.98) +
    0.14 * (roll(311) - 0.5) -
    0.03 * Math.max(0, mass) -
    (long ? 0.05 : 0.17) * old;
  reach =
    SHORT +
    STEP *
      T.MathUtils.clamp(Math.round((reach - SHORT) / STEP), 1, LENGTHS - 1);
  // Steps a second hardly change with their length. The old and the heavy
  // take their time, children trot.
  const beat =
    0.8 +
    0.17 * roll(127) +
    (long ? 0.05 : 0) +
    (child ? 0.06 : 0) -
    0.1 * old -
    0.03 * Math.max(0, mass);
  let carry = CARRY.free;
  const r = roll(173);
  if (!child) {
    if (mask & (PIECES.pack | PIECES.sling)) {
      if (r < 0.45) carry = CARRY.strap;
      else if (r < 0.6) carry = CARRY.call;
    } else if (!female && r < 0.1 + 0.45 * old) carry = CARRY.behind;
    else if (r > 0.86) carry = CARRY.call;
    else if (!walking && r > 0.62) carry = CARRY.folded;
    else if (!walking && r > 0.5) carry = CARRY.hips;
  }
  return { reach, speed: STRIDE * reach * beat, carry };
}

/** For oStyle.w, on top of the shade of the shoes. */
export const packGait = ({ reach, carry }: Gait) =>
  Math.round((reach - SHORT) / STEP) + LENGTHS * carry;

/**
 * For oPose.w while the arms are carried.
 * @param phase of the walk, in keys. Pass none while they stand.
 * @param part how much of the way the arms have come, 0 to 1
 */
export const carriedPosture = (part: number, phase = 0) =>
  -4 - (Math.floor(phase * 32) % 256) - 0.98 * part;

/**
 * Where the trunk of each scan is at each key of the walk: how far from where
 * it stands, m, and how far round. Measured on them (gait.test.mjs does so
 * too), and constants of the shader: as uniforms they are sent for every draw.
 */
export const SWAY = [
  [
    [0.024, 0.0218, 0, 0],
    [0.0189, 0.0109, 0.0042, 0.0734],
    [0.0027, -0.0167, 0.0058, 0.1004],
    [-0.0151, -0.0012, 0.0041, 0.0718],
    [-0.024, 0.0218, 0, 0],
    [-0.0185, 0.014, -0.0042, -0.074],
    [-0.0021, -0.0105, -0.0058, -0.1017],
    [0.0154, -0.0008, -0.0041, -0.0716],
  ],
  [
    [0.024, 0.02, 0, 0],
    [0.0199, -0.0052, 0, 0.0295],
    [0.0034, -0.0341, -0.0001, 0.0335],
    [-0.0139, -0.0004, 0, 0.0311],
    [-0.024, 0.0203, 0, 0],
    [-0.0199, -0.0045, 0, -0.0298],
    [-0.0034, -0.0354, 0.0001, -0.0329],
    [0.0139, -0.0012, 0, -0.0308],
  ],
];

/**
 * How much of the shoulder's turn each vertex takes, 0 to 1: all of it up to
 * the armpit, less and less over the shoulder, none on the flank beside it.
 */
export function armWeights(
  rest: ArrayLike<number>,
  index: ArrayLike<number>,
  female: boolean,
) {
  const n = rest.length / 3,
    armpit = female ? 1.31 : 1.41,
    weld = new Map<string, number>(),
    id = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((c) => Math.round(rest[3 * i + c] * 2000)).join();
    if (!weld.has(key)) weld.set(key, i);
    id[i] = weld.get(key)!;
  }
  const near: Set<number>[] = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < index.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const a = id[index[t + j]],
        b = id[index[t + ((j + 1) % 3)]];
      if (a === b) continue;
      near[a].add(b);
      near[b].add(a);
    }
  // Below the armpit nothing but the hand leads to the sleeve.
  const arm = new Uint8Array(n),
    next: number[] = [];
  for (let i = 0; i < n; i++)
    if (
      id[i] === i &&
      Math.abs(rest[3 * i]) > 0.2 &&
      Math.abs(rest[3 * i + 1] - armpit * 0.67) < 0.03
    )
      next.push(i);
  for (const i of next) arm[i] = 1;
  while (next.length)
    for (const j of near[next.pop()!])
      if (!arm[j] && rest[3 * j + 1] < armpit) {
        arm[j] = 1;
        next.push(j);
      }
  // In between, every vertex takes the average of those round it.
  const weight = new Float32Array(n),
    loose: number[] = [];
  for (let i = 0; i < n; i++) {
    if (id[i] !== i) continue;
    const x = Math.abs(rest[3 * i]),
      y = rest[3 * i + 1];
    if (arm[i]) weight[i] = 1;
    if (near[i].size && (arm[i] ? y > armpit - 0.05 : y >= armpit && x > 0.1))
      loose.push(i);
  }
  for (let k = 0; k < 160; k++)
    for (const i of loose) {
      let sum = 0;
      for (const j of near[i]) sum += weight[j];
      weight[i] = sum / near[i].size;
    }
  for (let i = 0; i < n; i++) weight[i] = weight[id[i]];
  return weight;
}

// The weights share an attribute with how much of a vertex is the shirt; there
// is no attribute to spare.
const PARTS = 63;
export function packArms(zone: T.BufferAttribute, weights: Float32Array) {
  const packed = zone.clone();
  for (let i = 0; i < packed.count; i++)
    packed.setX(i, zone.getX(i) + 2 * Math.round(PARTS * weights[i]));
  return packed;
}

const glsl = (v: number) => v.toFixed(4);
const joint = (k: number) =>
  `(stand>1.8?${JOINTS.map((j) => `vec3(${j[k].map(glsl)})`).join(":")})`;

/** Needs oStyle, oExtra, oPose and `stand`. */
export const GAIT = `
const vec4 SWAY[16]=vec4[](${SWAY.flat()
  .map((v) => `vec4(${v.map(glsl)})`)
  .join(",")});
const vec4 TURNS[${table.length}]=vec4[](${table
  .map((v) => `vec4(${v.map(glsl)})`)
  .join(",")});
// Set for whatever is drawn before shape(): where it is at rest, and how much
// of it the shoulder and the elbow take along.
vec3 atRest=vec3(0.);float armPart=0.;
vec4 unpackZone(vec4 z){return vec4(mod(z.x,2.),z.yzw);}
float armOf(vec4 z){return floor(z.x*.5)/${PARTS}.;}
bool carried(){return oPose.w< -3.5;}
float carriedPart(){return min(1.,fract(-oPose.w)/.97);}
float stepLength(){
  float k=mod(floor(oStyle.w),${LENGTHS}.);
  return k<.5?1.-.26*mod(oStyle.x,2.):${glsl(SHORT)}+${glsl(STEP)}*k;
}
vec3 turnBy(vec3 v,vec4 by,float part){
  float a=by.w*part,s=sin(a),c=cos(a);
  return v*c+cross(by.xyz,v)*s+by.xyz*dot(by.xyz,v)*(1.-c);
}
/** 0 for an arm that is left to swing. The hand of the table is a left one. */
float carriedBy(vec3 rest,out vec4 upper,out vec4 fore){
  int way=int(oStyle.w/${LENGTHS}.);
  int row=(stand>1.8?0:${ROW})+way*4+(rest.x>0.?0:2);
  upper=TURNS[row];fore=TURNS[row+1];
  return upper.w>0.?armPart:0.;
}
float forearm(vec3 rest){
  float elbow=${joint(1)}.y;
  return armPart*(1.-smoothstep(elbow-.06,elbow+.07,rest.y));
}
vec3 carriedNormal(vec3 n,vec3 rest){
  vec4 upper,fore;
  float take=carriedBy(rest,upper,fore);
  if(take<.001)return n;
  float side=sign(rest.x),part=carriedPart();
  n.x*=side;
  n=turnBy(turnBy(n,fore,forearm(rest)*part),upper,take*part);
  n.x*=side;
  return n;
}
/** @param p where the walk or the stance has it, already with their build */
vec3 carriedArm(vec3 p,inout vec3 rest,vec4 build,float walking){
  vec4 upper,fore;
  float take=carriedBy(rest,upper,fore);
  if(take<.001)return p;
  float side=sign(rest.x),part=carriedPart(),low=forearm(rest);
  vec3 shoulder=${joint(0)},elbow=${joint(1)};
  vec3 q=atRest;
  // Below the elbow the arm goes with the elbow, however wide the hips are.
  vec2 wide=bodyDelta(rest,stand,build),at=bodyDelta(elbow*vec3(side,1.,1.),stand,build);
  q.xz+=mix(wide,at,low);
  q.x*=side;
  elbow.xz+=at*vec2(side,1.);
  q=elbow+turnBy(q-elbow,fore,low*part);
  q=shoulder+turnBy(q-shoulder,upper,take*part);
  // Clear of the belly, or of the seat.
  float way=floor(oStyle.w/${LENGTHS}.);
  if(way==${CARRY.folded}.||way==${CARRY.behind}.){
    float ahead=way==${CARRY.folded}.?1.:-1.;
    q.z+=low*part*max(0.,ahead*bodyDelta(vec3(0.,stand*(ahead>0.?.67:.52),.14*ahead),stand,build).y)*ahead;
  }
  q.x*=side;
  if(walking>.5){
    float key=floor(-oPose.w-4.)/32.;
    int k=int(key)%8,scan=stand>1.8?0:8;
    vec4 s=mix(SWAY[scan+k],SWAY[scan+(k+1)%8],fract(key));
    q.xz+=s.w*vec2(q.z,-q.x);
    q+=s.xyz;
  }
  // From here on it goes with the shoulders.
  float on=take*smoothstep(0.,.3,part);
  rest.y=mix(rest.y,max(rest.y,.78*stand),on);
  return mix(p,q,on);
}
`;
