// Concrete tetrapods for the Marine Drive seawall, the whitewater they
// break the swell into, and the spray thrown up when a surge hits them.
import { bufferSize } from "../render/buffer-size.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchShader } from "../render/patch-shader.ts";

/** Unit directions of a tetrapod's four legs (tetrahedral). */
export const LEGS = Object.freeze(
  [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map((d) => Object.freeze(new T.Vector3(...d).normalize())),
);

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * A tetrapod of unit scale: four tapered legs reaching `reach` m from the
 * centre, each ending in a bevelled flat face, joined by a rounded hub that
 * fills the crotches. Attribute `ao` (0..1) darkens the crotches, where the
 * legs shade each other. `fine: false` drops the bevels and hub for distant use.
 */
export function tetrapodGeometry({
  sides = 12,
  reach = 1.2,
  root = 0.43,
  tip = 0.21,
  fine = true,
} = {}) {
  const up = new T.Vector3(0, 1, 0),
    parts = [],
    bevel = fine ? 0.08 : 0,
    shaftLen = reach - bevel;
  for (const d of LEGS) {
    const q = new T.Quaternion().setFromUnitVectors(up, d),
      leg = [];
    const shaft = new T.CylinderGeometry(tip, root, shaftLen, sides, 1, true);
    shaft.translate(0, shaftLen / 2, 0);
    leg.push(shaft);
    const face = tip * (fine ? 0.74 : 1);
    if (fine) {
      const chamfer = new T.CylinderGeometry(face, tip, bevel, sides, 1, true);
      chamfer.translate(0, shaftLen + bevel / 2, 0);
      leg.push(chamfer);
    }
    const cap = new T.CircleGeometry(face, sides);
    cap.rotateX(-Math.PI / 2);
    cap.translate(0, reach, 0);
    leg.push(cap);
    for (const g of leg) parts.push(g.applyQuaternion(q));
  }
  if (fine) parts.push(new T.IcosahedronGeometry(root * 1.12, 1));
  const g = mergeGeometries(
    parts.map((p) => {
      const n = p.index ? p.toNonIndexed() : p;
      for (const k of Object.keys(n.attributes))
        if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k);
      return n;
    }),
  );
  const pos = g.attributes.position,
    uv = g.attributes.uv,
    ao = new Float32Array(pos.count),
    v = new T.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Distance from the nearest leg axis versus distance along it: points
    // deep in a crotch are close to the centre and far from every axis.
    let along = 0;
    for (const d of LEGS) along = Math.max(along, v.dot(d));
    ao[i] = 0.6 + 0.4 * smooth(0.18, 0.75, along / reach);
    uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * 0.9 + along * 0.4);
  }
  g.setAttribute("ao", new T.BufferAttribute(ao, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * Wet tide band, algae at the waterline and crotch occlusion for a tetrapod
 * material. Call from the material's onBeforeCompile with the shader.
 */
export function weatherTetrapods(
  sh: T.WebGLProgramParametersWithUniforms,
  sea: number,
) {
  sh.vertexShader =
    "attribute float ao;\nvarying float vTpAo;\nvarying vec3 vTpW;\n" +
    patchShader(sh.vertexShader, [
      "#include <begin_vertex>",
      `#include <begin_vertex>
  vec4 tpW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  tpW = instanceMatrix * tpW;
  #endif
  vTpW = (modelMatrix * tpW).xyz;
  vTpAo = ao;`,
    ]);
  sh.fragmentShader =
    "varying float vTpAo;\nvarying vec3 vTpW;\n" +
    patchShader(
      sh.fragmentShader,
      [
        "#include <map_fragment>",
        `#include <map_fragment>
  // A ragged tide line: splash keeps the stone dark well above still water.
  float tpLine = vTpW.y + 0.13 * sin(vTpW.x * 1.7 + vTpW.z * 0.6) * sin(vTpW.z * 2.3 - vTpW.x * 0.4);
  float tpWet = 1.0 - smoothstep(${(sea + 0.3).toFixed(2)}, ${(sea + 1.15).toFixed(2)}, tpLine);
  float tpWeed = 1.0 - smoothstep(${(sea - 0.3).toFixed(2)}, ${(sea + 0.3).toFixed(2)}, tpLine);
  // weathered concrete greys out under salt and sun
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.45);
  diffuseColor.rgb *= vTpAo * mix(1.0, 0.66, tpWet);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.6, 0.38), tpWeed * 0.85);`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.36, tpWet * 0.85);`,
      ],
      [
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= vTpAo;`,
      ],
    );
}

/** [metres out from the wall face, centre height above still water]. */
export const ARMOUR_ROWS = Object.freeze([
  [0.75, 1.45],
  [1.85, 0.8],
  [2.95, 0.15],
  [4.05, -0.45],
  [5.15, -0.95],
]);
/** Outermost reach of the armour toe from the wall face. */
export const ARMOUR_TOE = 6.1;

/**
 * Tetrapods heaped in staggered rows against a wall face that runs along x
 * at z = side * face. ground(x, z) (optional) lifts any that would sink into
 * a beach. Returns [x, y, z, scale] entries.
 */
export function armourSlope({
  x0,
  x1,
  face,
  side,
  sea,
  rnd,
  ground = null,
  pitch = 1.32,
}: {
  x0: number;
  x1: number;
  face: number;
  side: number;
  sea: number;
  rnd: () => number;
  ground?: ((x: number, z: number) => number) | null;
  pitch?: number;
}) {
  const out: number[][] = [];
  ARMOUR_ROWS.forEach(([d, h], row) => {
    for (let x = x0 + (row % 2) * pitch * 0.5; x < x1; x += pitch) {
      const s = 0.86 + rnd() * 0.28,
        px = x + (rnd() - 0.5) * 0.55,
        pz = side * (face + d + (rnd() - 0.5) * 0.45);
      let y = sea + h + (rnd() - 0.5) * 0.3;
      if (ground) y = Math.max(y, ground(px, pz) + 0.32 * s);
      out.push([px, y, pz, s]);
    }
  });
  return out;
}

const WASH_SURGE = `
float armourSurge(float x,float t){return .5+.5*sin(x*.21-t*1.1);}`;

/** GLSL for noise and for the cells of bubbles that foam is made of. */
export const BUBBLES = `
float awHash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float awNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(awHash(i),awHash(i+vec2(1,0)),f.x),mix(awHash(i+vec2(0,1)),awHash(i+1.),f.x),f.y);}
// cell edges of rising bubbles: 0 inside a cell, 1 on its rim
float awCells(vec2 p){vec2 i=floor(p),f=fract(p);float a=8.,b=8.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);
    vec2 c=o+.5+.42*sin(6.28*vec2(awHash(i+o),awHash(i+o+19.7)));float d=dot(f-c,f-c);
    if(d<a){b=a;a=d;}else if(d<b)b=d;}
  return 1.-smoothstep(.0,.2,sqrt(b)-sqrt(a));}`;

/**
 * GLSL for whitewater around the armour: `float armourWash(vec2 xz, float t)`
 * returns 0..1 foam cover for still-water points beside the given wall spans
 * ([x0, x1] pairs, faces at |z| = face).
 */
export function armourWashGLSL(
  spans: readonly (readonly number[])[],
  face: number,
) {
  const run = spans
    .map(
      ([a, b]) =>
        `run=max(run,smoothstep(${a.toFixed(1)},${(a + 5).toFixed(1)},p.x)*(1.-smoothstep(${(b - 5).toFixed(1)},${b.toFixed(1)},p.x)));`,
    )
    .join("");
  return `${WASH_SURGE}
${BUBBLES}
float armourWash(vec2 p,float t){
  float run=0.;${run}
  float d=abs(p.y)-${face.toFixed(2)};
  if(run<=0.||d<-1.||d>12.)return 0.;
  float amp=.55+.45*awNoise(vec2(p.x*.035,t*.08));
  float surge=armourSurge(p.x,t)*amp;
  float reach=${(ARMOUR_TOE - 1.2).toFixed(2)}+3.2*surge;
  vec2 q=p+vec2(0.,sign(p.y)*t*.35);
  float lace=awNoise(q*vec2(.8,1.3))*.6+awNoise(q*2.6+t*.2)*.4;
  float cells=awCells(q*3.4+awNoise(q*.9)*2.);
  float body=1.-smoothstep(reach-2.2,reach+.8,d);
  float churn=1.-clamp(d/reach,0.,1.);
  float thick=smoothstep(.62-.4*surge-.45*churn,.86-.2*churn,lace);
  // dense where it churns, opening into bubbles towards its edge
  float f=body*thick*mix(.6+.4*churn,1.,cells);
  // torn streamers of spent foam drift out past the surge
  float streak=smoothstep(.6,.8,awNoise(q*vec2(.5,2.2)+lace))*awNoise(q*1.3-t*.1);
  f=max(f,(1.-smoothstep(reach,reach+5.,d))*streak*cells*.22);
  return clamp(f*run,0.,1.);
}`;
}

/**
 * Spray thrown up as surges reach the armour: GPU-animated points, bursting
 * in step with armourSurge so spray and whitewater agree.
 * emitters: [x, y, z, side] at the waterline among the tetrapods.
 */
export function createSpray(emitters: number[][], { per = 36 } = {}) {
  const n = emitters.length * per,
    origin = new Float32Array(n * 3),
    seed = new Float32Array(n * 4);
  let s = 9029;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  emitters.forEach(([x, y, z, side], e) => {
    const strength = rnd();
    for (let k = 0; k < per; k++) {
      const i = e * per + k;
      origin.set([x + (rnd() - 0.5) * 2.2, y, z + side * (rnd() - 0.3)], i * 3);
      seed.set([strength, rnd(), rnd(), side], i * 4);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(origin, 3));
  g.setAttribute("seed", new T.BufferAttribute(seed, 4));
  g.computeBoundingSphere();
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog,
      { time: { value: 0 }, scale: { value: 400 }, light: { value: 1 } },
    ]),
    vertexShader: `attribute vec4 seed;uniform float time,scale;varying float vA;varying float vR;
${WASH_SURGE}
float sh(float n){return fract(sin(n)*43758.5453);}
#include <fog_pars_vertex>
void main(){
  const float P=6.2832/1.1;
  // the surge crest passes this x when (x*.21 - t*1.1) = pi/2 (mod 2pi)
  float t0=(position.x*.21-1.5708)/1.1;
  float k=floor((time-t0)/P),tt=time-t0-k*P-seed.z*.35;
  float hit=step(.42,sh(k*7.13+seed.x*91.7));
  float life=1.3+.8*seed.x;
  float on=hit*step(0.,tt)*step(tt,life);
  float a=seed.y*6.2832,sp=.7+1.6*seed.z;
  vec3 v=vec3(cos(a)*sp,(4.+5.*seed.x)*(.5+.5*sh(seed.y*13.)),(sin(a)*.6-.35)*sp*seed.w);
  vec3 p=position+v*tt+vec3(0.,-4.9*tt*tt,0.);
  float age=clamp(tt/life,0.,1.);
  vA=on*(1.-age)*smoothstep(0.,.08,tt)*(.55+.45*seed.x);
  vR=sh(seed.y*71.+k);
  vec4 mvPosition=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mvPosition;
  gl_PointSize=on>0.?min(scale*(.35+1.3*age)*(.6+.8*seed.z)/max(-mvPosition.z,.5),scale*.12):0.;
  #include <fog_vertex>
}`,
    fragmentShader: `uniform float light;varying float vA;varying float vR;
#include <fog_pars_fragment>
void main(){
  vec2 c=gl_PointCoord-.5;float r=length(c)*2.;
  // soft droplet cloud, thinning to mist at its rim
  float puff=exp(-r*r*3.2)*(1.-smoothstep(.75,1.,r));
  puff*=.8+.2*fract(sin(dot(floor(gl_PointCoord*7.)+vR*13.,vec2(12.9,78.2)))*43758.5);
  if(vA*puff<.01)discard;
  gl_FragColor=vec4(vec3(.92,.94,.95)*light,vA*puff*.75);
  #include <fog_fragment>
}`,
  });
  const points = new T.Points(g, mat);
  // The drops fly a few metres from where they start.
  g.boundingSphere!.radius += 12;
  points.renderOrder = 3;
  points.name = "armour-spray";
  points.onBeforeRender = (r, scene, cam) => {
    mat.uniforms.scale.value =
      (bufferSize(r, _v).y * cam.projectionMatrix.elements[5]) / 2;
    // Follow the daylight: the environment dims from 0.6 by day towards dusk.
    mat.uniforms.light.value = Math.min(
      Math.max((scene.environmentIntensity ?? 0.6) / 0.6, 0.35),
      1,
    );
  };
  return points;
}
const _v = new T.Vector2();
