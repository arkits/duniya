import { promenadeDetails } from "./promenade.ts";
// Builds the Tempest seafront from layout.ts: storm sky, churning sea, wet
// cracked promenade with puddle reflections, sea wall, tetrapods, sodium
// street lamps and the lit city along the crescent. Everything is parented to
// one group placed at the arena origin.
import { createBreakers } from "./breakers.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { clipHorizontalReflection } from "../../render/reflection.ts";
import { COAST } from "./fight.ts";
import {
  ARC,
  RINGS,
  SEA_LEVEL,
  WALL_TOP,
  skyline,
  debris,
  lamps,
  LIT_LAMPS,
  polar,
  tetrapods,
  WALL_BREAKS,
  zToAngle,
} from "./layout.ts";
import { concreteMaps, promenadeMaps } from "./textures.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { XZ } from "../../types/vehicles.ts";
import type { Storm } from "../../types/shaders.ts";

export const SODIUM = new T.Color(1.0, 0.52, 0.18);

const NOISE_GLSL = `
float h21(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm4(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+vec2(7.1,3.7);a*=.5;}return s;}
`;

// Ring sector mesh between two radii over the arc, planar UVs in metres/tile.
function sector(
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  y: number,
  tile: number,
  segA = 220,
  segR = 8,
) {
  const pos = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= segA; i++) {
    const a = a0 + ((a1 - a0) * i) / segA;
    for (let j = 0; j <= segR; j++) {
      const r = r0 + ((r1 - r0) * j) / segR;
      const p = polar(r, a);
      pos.push(p.x, y, p.z);
      uv.push(p.x / tile, -p.z / tile);
    }
  }
  for (let i = 0; i < segA; i++)
    for (let j = 0; j < segR; j++) {
      const a = i * (segR + 1) + j,
        b = a + segR + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Sweep a 2D profile [(dr, y)] along the wall arc.
function sweep(
  profile: number[][],
  a0: number,
  a1: number,
  r: number,
  seg = 400,
) {
  const pos = [],
    uv = [],
    idx = [];
  const lens = [0];
  for (let k = 1; k < profile.length; k++)
    lens.push(
      lens[k - 1] +
        Math.hypot(
          profile[k][0] - profile[k - 1][0],
          profile[k][1] - profile[k - 1][1],
        ),
    );
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg;
    for (let k = 0; k < profile.length; k++) {
      const p = polar(r + profile[k][0], a);
      pos.push(p.x, profile[k][1], p.z);
      uv.push((a * r) / 4, lens[k] / 4);
    }
  }
  const n = profile.length;
  for (let i = 0; i < seg; i++)
    for (let k = 0; k < n - 1; k++) {
      const a = i * n + k,
        b = a + n;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function skyDome(U: Storm) {
  const m = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: U,
    vertexShader: `varying vec3 vDir;
void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vDir;
uniform float time,flash,surge;uniform vec3 flashDir,bossPos,camLocal;
uniform sampler2D cloudMap;
${NOISE_GLSL}
void main(){
 vec3 d=normalize(vDir);
 float h=asin(d.y);
 float az=atan(d.x,-d.z);
 vec2 uv=vec2(.5+(az-.67)*.63662,(h+.11)*1.39);
 float vapor=fbm4(uv*6.+vec2(.024*time,0.));
 uv+=vec2(.011*sin(time*.23)+.033*vapor,.02*vapor);
 vec3 cloud=texture2D(cloudMap,uv).rgb;
 vec3 mist=vec3(.091,.124,.145)+vec3(.051,.025,.008)*max(0.,-d.x);
 cloud=mix(cloud,vec3(dot(cloud,vec3(.23,.56,.21))),.28);
 // A low, backlit cloud shelf over Vritra. The higher layer catches sheet
 // lightning through gaps in the lower scud as the surge gathers.
 vec3 anchor=normalize(bossPos+vec3(0.,16.,0.)-camLocal);
 float window=pow(max(0.,dot(anchor,d)),14.);
 float light=(.07+.025*sin(time*3.1)+.3*surge)*window;
 vec3 storm=mix(vec3(.016,.027,.037),cloud*vec3(.63,.69,.74),.66+.25*window);
 storm+=vec3(.52,.77,1.)*light*(.23+vapor+smoothstep(.025,.24,cloud.g));
 vec3 col=mix(mist,storm,smoothstep(-.022,.18,h));
 col=mix(col,vec3(.031,.048,.055),smoothstep(.395,1.15,h));
 float spark=pow(max(0.,dot(d,normalize(flashDir))),6.);
 col+=flash*(vec3(.45,.65,.9)*spark*(.09+vapor+1.4*cloud.g)+vec3(.024,.04,.068));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(900, 48, 24), m);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  sky.onBeforeRender = (_r, _s, c) => {
    sky.position.copy(c.position);
    sky.parent!.worldToLocal(sky.position);
    sky.updateMatrixWorld();
  };
  return sky;
}

// Polar grid over the bay: from just under the wall out to the far water,
// densest near the wall in front of the spawn (angle PI).
function seaGeometry() {
  const radii = [],
    angles = [];
  // Concentrate the budget where the breakers silhouette against the bay.
  for (let i = 0; i <= 144; i++) {
    const u = i / 144;
    radii.push(COAST.r + 0.6 - 64 * u - 696 * u ** 4);
  }
  for (let j = -128; j <= 228; j++) {
    const u = Math.abs(j) / 80;
    angles.push(Math.PI + Math.sign(j) * (0.106 * u + 0.064 * u ** 3));
  }
  const pos = [],
    idx = [];
  for (const a of angles)
    for (const r of radii) {
      const p = polar(r, a);
      pos.push(p.x, 0, p.z);
    }
  const n = radii.length;
  for (let j = 0; j < angles.length - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function seaMaterial(U: Storm) {
  const m = new T.MeshStandardMaterial({
    color: 0x0b1418,
    roughness: 0.36,
    metalness: 0,
    envMapIntensity: 1.2,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = patchShader(
      s.vertexShader,
      [
        "#include <common>",
        `#include <common>
uniform float time,surge;uniform vec3 bossPos,coast;
varying vec3 vLocal;varying float vCrest;
// Swell running in to the wall: sum of directional waves (local metres).
float swell(vec2 p,out vec2 g){
 g=vec2(0.);float h=0.;
 vec3 W[5];
 W[0]=vec3(-.97,.24,.11);W[1]=vec3(-.8,-.6,.17);W[2]=vec3(-.99,-.1,.29);W[3]=vec3(-.6,.8,.41);W[4]=vec3(-.92,.38,.63);
 float A[5];A[0]=.7;A[1]=.4;A[2]=.28;A[3]=.18;A[4]=.1;
 // swell steepens as it runs into the shallows by the wall
 float wd=coast.z-length(p-coast.xy);
 float shoal=1.22+.47*exp(-max(0.,wd)/14.);
 float S[5];S[0]=.9;S[1]=1.1;S[2]=1.45;S[3]=1.9;S[4]=2.6;
 for(int i=0;i<5;i++){
  vec2 dir=normalize(W[i].xy);float k=W[i].z;
  float ph=dot(dir,p)*k-time*S[i];
  float s=sin(ph);
  float c=cos(ph);
  // sharpen crests
  float peak=.5+.5*s;
  float sh=pow(peak,1.85)*2.-.8;
  h+=A[i]*sh*shoal;
  g+=A[i]*c*k*dir*1.85*pow(peak,.85)*shoal;
 }
 // titan's surge: water mounds up around him while a wave is telegraphed
 float db=length(p-bossPos.xz);
 h+=surge*3.2*exp(-db*db/500.);
 // Break the lip before it reaches the coping. The flood shader carries
 // that water over the top, even when the surge towers over the titan.
 float apron=smoothstep(0.,5.5,wd);
 h*=apron;
 g*=apron;
 return h;
}`,
      ],
      [
        "#include <beginnormal_vertex>",
        `vec2 sg;float sh0=swell(position.xz,sg);
vec3 objectNormal=normalize(vec3(-sg.x,1.,-sg.y));
#ifdef USE_TANGENT
vec3 objectTangent=vec3(1.,0.,0.);
#endif`,
      ],
      [
        "#include <begin_vertex>",
        `vec3 transformed=position;transformed.y+=sh0;vLocal=transformed;vCrest=sh0;`,
      ],
    );
    s.fragmentShader = patchShader(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>
uniform sampler2D whitecaps;uniform float time,flash;uniform vec3 coast,bossPos;
varying vec3 vLocal;varying float vCrest;
${NOISE_GLSL}`,
      ],
      [
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 sp=vLocal.xz;
float wallDist=coast.z-length(sp-coast.xy);
float streak=fbm4(sp*vec2(.35,.12)+vec2(time*.25,0.));
float churn=fbm4(sp*.22+vec2(time*.12,time*.05));
float foam=smoothstep(.73,1.48,vCrest+streak*.83)*smoothstep(.19,.56,churn);
// breaker lines rolling in to the wall, and broken white water against it
float roll=sin(wallDist*.42+time*2.3+streak*5.);
float breakers=smoothstep(.55,.95,roll)*exp(-wallDist*.045)*smoothstep(.3,.6,churn+streak*.4);
float shore=exp(-wallDist*.16)*smoothstep(.3,.6,fbm4(sp*.5+vec2(time*.6,0.)));
foam=clamp(foam+breakers+shore+smoothstep(.62,.8,churn)*.25,0.,1.);
// whitewater boiling around the titan's waist
float db=length(sp-bossPos.xz);
foam=clamp(foam+exp(-db*db/90.)*smoothstep(.3,.6,streak+.2),0.,1.);
vec2 flow=sp+vec2(time*1.32,time*.25)+vec2(churn,streak)*1.56;
vec3 water=texture2D(whitecaps,flow*.041).rgb*.74+texture2D(whitecaps,sp*.119+vec2(.04*time,-.06*time)).rgb*.49;
foam*=smoothstep(.018,.225,water.g+.115*streak);
float lip=smoothstep(.56,1.37,vCrest+.31*churn);
vec3 swellColor=mix(vec3(.006,.013,.019),vec3(.026,.081,.088),lip);
diffuseColor.rgb=mix(swellColor+water*.42,vec3(.33,.43,.47)*(.46+water.g+.36*churn),foam);`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `float roughnessFactor=mix(.31,.7,foam);`,
      ],
      [
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{ // small chop
 float e=.15;vec2 q=sp*1.7+vec2(time*.8,time*.3);
 float n0=vnoise(q),nx=vnoise(q+vec2(e,0.)),nz=vnoise(q+vec2(0.,e));
 vec3 bump=vec3(n0-nx,0.,n0-nz)*1.1*(1.-foam);
 normal=normalize(normal+(viewMatrix*vec4(bump,0.)).xyz);
}`,
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
totalEmissiveRadiance+=diffuseColor.rgb*.65+flash*vec3(.05,.07,.1)*(.3+foam)
 +vec3(.043,.064,.078)*grazing*(1.-foam);`,
      ],
    );
  };
  return m;
}

function floodSheet(U: Storm, gaps: number[][]) {
  const g = sector(
    RINGS.wall - 0.1,
    RINGS.wall + 11,
    Math.PI - 0.12,
    Math.PI + 0.12,
    0.03,
    1,
    240,
    22,
  );
  const m = new T.MeshStandardMaterial({
    color: 0x0c1317,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    depthWrite: false,
  });
  const gapUniform = gaps.map(([a, b]) => new T.Vector2(a, b));
  while (gapUniform.length < 4) gapUniform.push(new T.Vector2(9, 9));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      whitecaps: U.whitecaps,
      time: U.time,
      coast: U.coast,
      flash: U.flash,
      gaps: { value: gapUniform },
    });
    sh.vertexShader = patchShader(
      sh.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vFl;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvFl=position;"],
    );
    sh.fragmentShader = patchShader(
      sh.fragmentShader,
      [
        "#include <common>",
        `#include <common>
uniform float time,flash;uniform vec3 coast;uniform vec2 gaps[4];uniform sampler2D whitecaps;
varying vec3 vFl;
${NOISE_GLSL}`,
      ],
      [
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 rel=vFl.xz-coast.xy;
float inl=length(rel)-coast.z;
float ang=atan(rel.y,rel.x);ang+=ang<0.?6.2831853:0.;
float along=ang*coast.z;
// breaches let the sea pour further inland
float gap=0.;
for(int i=0;i<4;i++)gap=max(gap,1.-smoothstep(0.,.006,max(gaps[i].x-ang,ang-gaps[i].y)));
// swash: sheets advance and drain on a slow beat, staggered along the wall
float beat=.5+.5*sin(time*.85+along*.06+sin(along*.13)*2.);
float reach=1.9+gap*3.1+beat*(2.5+gap*1.6)+fbm4(vec2(along*.15,time*.2))*2.5;
float edge=inl+fbm4(vec2(along*.4,inl*.3)+time*.3)*2.2;
float sheet=1.-smoothstep(reach-1.8,reach,edge);
vec2 fp=vec2(along*.9,inl*1.4-time*1.6*(.4+beat));
vec2 drift=vec2(inl-time*.35,along*.77)+.6*vec2(fbm4(fp),fbm4(fp+3.));
vec3 froth=texture2D(whitecaps,drift*.106).rgb;
float plume=gap*(1.-smoothstep(.1,4.6,inl))*(.64+.36*beat);
froth+=texture2D(whitecaps,drift*.247+vec2(-time*.17,.1)).rgb*plume;
float lace=smoothstep(.028,.40,froth.g);
lace=max(lace,(1.-smoothstep(0.,.58,abs(edge-reach+.7)))*min(1.,froth.g*3.));
float bore=1.-smoothstep(.0,.58,abs(edge-reach+1.1));
lace=max(lace,bore*smoothstep(.01,.26,froth.g+.08*beat));
lace=max(lace,plume*(.16+.6*froth.g));
diffuseColor.rgb=mix(froth+vec3(.013,.026,.031),vec3(.49,.6,.61),lace*.74);
diffuseColor.a=sheet*(.38+.56*lace);
float laceR=lace;`,
      ],
      [
        "#include <roughnessmap_fragment>",
        "float roughnessFactor=mix(.04,.6,laceR);",
      ],
      [
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.62+flash*vec3(.1,.12,.16)*laceR;",
      ],
    );
  };
  const mesh = new T.Mesh(g, m);
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  return mesh;
}

// Trickles run over the coping and down to the wash. Reuse the wall profile
// and exactly its unbroken spans, so no curtain hangs over an open breach.
function overflow(U: Storm, spans: number[][]) {
  const pieces = [];
  for (const [start, end] of spans) {
    const lo = Math.max(start, Math.PI - 0.12),
      hi = Math.min(end, Math.PI + 0.12);
    if (hi <= lo) continue;
    const g = sweep(
      [
        [0.045, 0.01],
        [0.018, WALL_TOP - 0.075],
        [-0.039, WALL_TOP + 0.012],
        [-0.68, WALL_TOP + 0.012],
      ],
      lo,
      hi,
      RINGS.wall,
      Math.ceil((hi - lo) * 720),
    );
    pieces.push(g);
  }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: U.time,
      whitecaps: U.whitecaps,
      flash: U.flash,
      surge: U.surge,
    },
    vertexShader: `
      varying vec2 flow;
      void main(){
        flow=uv*4.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D whitecaps;
      uniform float time,flash,surge;
      varying vec2 flow;
      ${NOISE_GLSL}
      void main(){
        float x=flow.x;
        float band=vnoise(vec2(x*.42,time*.49));
        float streak=vnoise(vec2(x*12.,flow.y*1.9+time*2.6));
        vec3 tex=texture2D(whitecaps,vec2(x*.39,flow.y*.23+time*.55)).rgb;
        float cascade=smoothstep(.6,.91,band+.28*surge+streak*.14);
        float toe=1.-smoothstep(.0,.21,flow.y);
        float a=(.03+.42*cascade+.24*toe)*(1.-smoothstep(.66,1.34,flow.y));
        vec3 col=mix(vec3(.064,.093,.11),vec3(.49,.68,.71),tex.g*.75+streak*.31+toe*.28);
        gl_FragColor=vec4(col+flash*.14,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sheet = new T.Mesh(mergeGeometries(pieces), mat);
  sheet.renderOrder = 2;
  return sheet;
}

function windowMaterial() {
  return new T.ShaderMaterial({
    fog: true,
    uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {}]),
    vertexShader: `
attribute vec4 info;
varying vec3 vFace;varying vec3 vN;varying vec4 vInfo;
#include <fog_pars_vertex>
void main(){
 vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
 vFace=position*sc;vN=normal;vInfo=info;
 vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}`,
    fragmentShader: `
uniform float flash;uniform sampler2D facade;
varying vec3 vFace;varying vec3 vN;varying vec4 vInfo;
#include <fog_pars_fragment>
void main(){
 vec3 col=vec3(.013,.02,.023)*(1.+vInfo.y*.6);
 if(abs(vN.y)<.5 && vInfo.w<.5){
  vec2 f=abs(vN.x)>.5?vec2(vFace.z,vFace.y):vec2(vFace.x,vFace.y);
  vec2 t=f/vec2(24.,26.)+floor(vec2(vInfo.z*.17,vInfo.z*.63))/8.;
 vec3 base=texture2D(facade,t).rgb;
 float light=smoothstep(.033,.21,base.r-base.b);
 // Broken strips of lit flats and concrete balcony slabs, scaled in metres.
 vec2 apartment=floor(f/vec2(3.25,3.1));
 float occupied=fract(sin(dot(apartment+vInfo.z,vec2(15.34,37.12)))*241.59);
 float balcony=1.-smoothstep(.02,.063+fwidth(f.y)*.19,abs(fract(f.y/3.1)-.11));
 col=base*(.48+.36*vInfo.y)*(.56+.44*abs(vN.x));
 col+=light*mix(vec3(.63,.34,.15),vec3(.39,.46,.5),step(.66,occupied))*(.5+occupied);
 col*=1.-.33*balcony;
 col+=vec3(.046,.032,.018)*(1.-smoothstep(0.,9.,f.y));
 }
 if(vInfo.w>1.5)col=vec3(.84,.06,.027);
 col+=flash*vec3(.02,.025,.035);
 // Let distant windows fade into the same mist as the horizon instead of
 // turning the entire back row into a flat, opaque silhouette.
 #ifdef FOG_EXP2
   float haze=1.-exp(-.78*fogDensity*fogDensity*vFogDepth*vFogDepth);
   col=mix(col,fogColor,haze*.84);
 #endif
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,
  });
}

function tetrapodGeometry(close: boolean) {
  const legs = [
    [0, 1, 0],
    [0.943, -0.333, 0],
    [-0.471, -0.333, 0.816],
    [-0.471, -0.333, -0.816],
  ].map((d) => {
    // Keep the chamfer on the exposed end where wet concrete catches light.
    const g = close
      ? new T.LatheGeometry(
          [
            new T.Vector2(0.62, 0),
            new T.Vector2(0.354, 1.435),
            new T.Vector2(0.296, 1.495),
            new T.Vector2(0.259, 1.5),
            new T.Vector2(0, 1.5),
          ],
          14,
        )
      : new T.CylinderGeometry(0.34, 0.62, 1.5, 7).translate(0, 0.75, 0);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        new T.Vector3(...d),
      ),
    );
    return g;
  });
  const core = new T.IcosahedronGeometry(0.62, close ? 1 : 0);
  core.deleteAttribute("uv");
  for (const l of legs) l.deleteAttribute("uv");
  const g = mergeGeometries(
    [core, ...legs.map((l) => l.toNonIndexed())].map((x) =>
      x.index ? x.toNonIndexed() : x,
    ),
  );
  // Use separate cap coordinates so a circular end never samples one
  // horizontal row of the concrete texture.
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const horizontal = Math.abs(n.getY(i)) > 0.72;
    uv[i * 2] =
      (horizontal || Math.abs(n.getX(i)) < 0.72 ? p.getX(i) : p.getZ(i)) * 0.4;
    uv[i * 2 + 1] = (horizontal ? p.getZ(i) : p.getY(i)) * 0.4;
  }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return g;
}

function wetConcrete(
  C: {
    map: T.DataTexture;
    roughnessMap: T.DataTexture;
    normalMap: T.DataTexture;
  },
  maps: Record<string, T.Texture<HTMLImageElement>>,
) {
  const mat = new T.MeshStandardMaterial({
    map: maps.seawall,
    roughnessMap: C.roughnessMap,
    normalMap: C.normalMap,
    normalScale: new T.Vector2(0.36, 0.36),
    color: 0xe4ded4,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.aggregate = { value: C.map };
    s.vertexShader =
      "varying vec3 surface;\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
        surface=(instanceMatrix*vec4(position,1.)).xyz;
      #else
        surface=position;
      #endif`,
      ]);
    s.fragmentShader =
      "uniform sampler2D aggregate; varying vec3 surface;\n" +
      patchShader(
        s.fragmentShader,
        [
          "#include <map_fragment>",
          `#include <map_fragment>
        vec2 q=vec2(surface.x*.57+surface.z,surface.y+surface.x*.76);
        float stone=texture2D(aggregate,q*.46).g;
        float stain=texture2D(aggregate,q*vec2(.91,.21)).r;
        float wash=1.-smoothstep(-.24,.91,surface.y+.92*stain);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.78,.72)*stone,.39)*(1.-.28*wash);
      `,
        ],
        [
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.16+stain,.52+.43*wash);
      `,
        ],
        [
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
        vec3 worldNormal=inverseTransformDirection(normal,viewMatrix);
        float sheen=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),4.);
        totalEmissiveRadiance+=vec3(.11,.15,.2)*sheen*max(0.,worldNormal.y)+.14*diffuseColor.rgb;
      `,
        ],
      );
  };
  return mat;
}

function lampGeometry(height: number, reach: number) {
  const pole = new T.CylinderGeometry(0.07, 0.13, height, 8);
  pole.translate(0, height / 2, 0);
  const curve = new T.QuadraticBezierCurve3(
    new T.Vector3(0, height - 0.6, 0),
    new T.Vector3(0, height + 0.35, 0),
    new T.Vector3(reach, height + 0.1, 0),
  );
  const arm = new T.TubeGeometry(curve, 12, 0.055, 6);
  const base = new T.CylinderGeometry(0.2, 0.24, 0.8, 8);
  base.translate(0, 0.4, 0);
  const g = mergeGeometries(
    [pole, arm.toNonIndexed(), base]
      .map((x) => (x.index ? x.toNonIndexed() : x))
      .map((x) => {
        x.deleteAttribute("uv");
        return x;
      }),
  );
  return g;
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.085, "rgba(255,255,255,.27)");
  g.addColorStop(0.22, "rgba(255,255,255,.074)");
  g.addColorStop(0.48, "rgba(255,255,255,.017)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

export function createEnvironment({
  origin,
  maps,
}: {
  origin: Readonly<XZ>;
  maps: Record<string, T.Texture<HTMLImageElement>>;
}) {
  const group = new T.Group();
  group.name = "TempestArena";
  const m = new T.Matrix4(),
    q = new T.Quaternion(),
    e = new T.Euler(),
    v = new T.Vector3(),
    s = new T.Vector3();
  group.position.set(origin.x, 0, origin.z);
  const U = {
    time: { value: 0 },
    flash: { value: 0 },
    flashDir: { value: new T.Vector3(0.6, 0.5, -0.6) },
    surge: { value: 0 },
    bossPos: { value: new T.Vector3() },
    cloudMap: { value: maps.monsoon },
    whitecaps: { value: maps.surf },
    coast: { value: new T.Vector3(COAST.cx, COAST.cz, COAST.r) },
  };

  promenadeDetails(group, maps, U);
  const sky = skyDome(U);
  group.add(sky);

  const sea = new T.Mesh(seaGeometry(), seaMaterial(U));
  sea.position.y = SEA_LEVEL;
  sea.receiveShadow = true;
  group.add(sea);

  // Ground: promenade, road, kerb and the city floor behind.
  const P = promenadeMaps();
  const promenadeMat = new T.MeshStandardMaterial({
    map: maps.seawall,
    emissiveMap: maps.seawall,
    emissive: 0x888888,
    roughnessMap: P.roughnessMap,
    normalMap: P.normalMap,
    normalScale: new T.Vector2(0.8, 0.8),
    roughness: 1,
    metalness: 0,
    envMapIntensity: 1,
  });
  const promenade = new T.Mesh(
    sector(RINGS.wall - 0.05, RINGS.walk, ARC.from, ARC.to, 0, P.tile),
    promenadeMat,
  );
  promenade.receiveShadow = true;
  group.add(promenade);
  const roadMat = promenadeMat.clone();
  roadMat.color = new T.Color(0.45, 0.45, 0.47);
  roadMat.normalScale = new T.Vector2(0.4, 0.4);
  const road = new T.Mesh(
    sector(RINGS.walk + 0.3, RINGS.road, ARC.from, ARC.to, -0.12, 7),
    roadMat,
  );
  road.receiveShadow = true;
  group.add(road);
  const C = concreteMaps();
  const concrete = wetConcrete(C, maps);
  const kerb = new T.Mesh(
    sweep(
      [
        [0.3, -0.12],
        [0.3, 0.0],
        [0, 0.0],
      ],
      ARC.from,
      ARC.to,
      RINGS.walk,
    ),
    concrete,
  );
  group.add(kerb);
  const land = new T.Mesh(
    sector(
      RINGS.road,
      RINGS.road + 900,
      ARC.from - 0.1,
      ARC.to + 0.3,
      -0.12,
      9,
      120,
      6,
    ),
    new T.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.6 }),
  );
  group.add(land);

  // Sea wall: low parapet with a battered face dropping into the sea,
  // smashed open in a few places near the fight.
  const parapet = [
    [0, -0.02],
    [0, WALL_TOP - 0.08],
    [-0.05, WALL_TOP],
    [-0.7, WALL_TOP],
    [-0.75, WALL_TOP - 0.08],
    [-0.8, -0.6],
    [-2.2, SEA_LEVEL - 3],
  ];
  const breach = [
    [0, -0.02],
    [-0.35, -0.22],
    [-0.8, -0.6],
    [-2.2, SEA_LEVEL - 3],
  ];
  const gaps = WALL_BREAKS.map(([z0, z1]) => [zToAngle(z1), zToAngle(z0)]).sort(
    (a, b) => a[0] - b[0],
  );
  let from = ARC.from;
  const pieces = [];
  const spans = [];
  for (const [g0, g1] of gaps) {
    spans.push([from, g0]);
    pieces.push(
      sweep(
        parapet,
        from,
        g0,
        RINGS.wall,
        Math.max(2, Math.round((g0 - from) * 700)),
      ),
    );
    pieces.push(sweep(breach, g0, g1, RINGS.wall, 6));
    from = g1;
  }
  spans.push([from, ARC.to]);
  pieces.push(
    sweep(parapet, from, ARC.to, RINGS.wall, Math.round((ARC.to - from) * 700)),
  );
  const wall = new T.Mesh(mergeGeometries(pieces), concrete);
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);
  // Broken parapet blocks tipped into each breach.
  const brokenGeo = new T.DodecahedronGeometry(0.71);
  // Flatten the slabs but leave their chipped ends and corners exposed.
  const fragment = brokenGeo.attributes.position;
  for (let i = 0; i < fragment.count; i++) {
    fragment.setXYZ(
      i,
      T.MathUtils.clamp(fragment.getX(i), -0.52, 0.52),
      T.MathUtils.clamp(fragment.getY(i), -0.32, 0.32),
      T.MathUtils.clamp(fragment.getZ(i), -0.56, 0.56),
    );
  }
  brokenGeo.computeVertexNormals();
  const broken = new T.InstancedMesh(brokenGeo, concrete, gaps.length * 3);
  gaps.forEach(([g0, g1], i) => {
    for (let k = 0; k < 3; k++) {
      const a = g0 + ((g1 - g0) * (k + 0.5)) / 3;
      const p = polar(RINGS.wall - 0.17 + (k % 2) * 0.61, a);
      q.setFromEuler(
        e.set(0.47 * (1 - k), -a + 0.53 * (k - 1), 0.34 - 0.22 * k),
      );
      m.compose(
        v.set(p.x, k === 1 ? -0.09 : 0.08, p.z),
        q,
        s.set(0.97, WALL_TOP, 1.18 + 0.15 * k),
      );
      broken.setMatrixAt(i * 3 + k, m);
    }
  });
  broken.castShadow = broken.receiveShadow = true;
  group.add(broken);

  // Sheet of sea water surging through the breaches and over the promenade.
  group.add(floodSheet(U, gaps), overflow(U, spans));

  // Tetrapods.
  const tp = tetrapods();
  // Concentrate the chamfers and shadows near the breaches and fight.
  for (const close of [true, false]) {
    const row = tp.filter((t) => Math.abs(t.z) < 74 === close);
    const tetra = new T.InstancedMesh(
      tetrapodGeometry(close),
      concrete,
      row.length,
    );
    row.forEach((t, i) => {
      q.setFromEuler(e.set(t.rot[0], t.rot[1], t.rot[2]));
      m.compose(v.set(t.x, t.y, t.z), q, s.setScalar(t.scale));
      tetra.setMatrixAt(i, m);
    });
    tetra.castShadow = close;
    tetra.receiveShadow = true;
    group.add(tetra);
  }

  // Debris: broken slabs on the promenade.
  const db = debris();
  const slabs = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    concrete,
    db.length,
  );
  db.forEach((d, i) => {
    q.setFromEuler(e.set(d.rot[0], d.rot[1], d.rot[2]));
    m.compose(v.set(d.x, d.size[1] * 0.3, d.z), q, s.fromArray(d.size));
    slabs.setMatrixAt(i, m);
  });
  slabs.castShadow = slabs.receiveShadow = true;
  group.add(slabs);

  // Street lamps.
  const L = lamps();
  // A lamp on the promenade side of the kerb frames the approach.
  const lampAngle = zToAngle(-25);
  L.push({
    ...polar(RINGS.wall + 12.4, lampAngle),
    a: lampAngle,
    height: 8.6,
    reach: 2.4,
  });
  const poleMat = new T.MeshStandardMaterial({
    color: 0x2a2d2f,
    roughness: 0.35,
    metalness: 0.6,
  });
  const poles = new T.InstancedMesh(
    lampGeometry(L[0].height, L[0].reach),
    poleMat,
    L.length,
  );
  const heads = new T.InstancedMesh(
    new T.BoxGeometry(0.65, 0.14, 0.36),
    new T.MeshStandardMaterial({
      color: 0x111111,
      emissive: SODIUM,
      emissiveIntensity: 14,
    }),
    L.length,
  );
  const headPos: T.Vector3[] = [];
  L.forEach((l, i) => {
    // arm points seaward: towards the bay centre
    const yaw = Math.atan2(-(COAST.cz - l.z), COAST.cx - l.x);
    q.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
    m.compose(v.set(l.x, 0, l.z), q, s.setScalar(1));
    poles.setMatrixAt(i, m);
    const hx = l.x + Math.cos(-yaw) * l.reach,
      hz = l.z + Math.sin(-yaw) * l.reach;
    m.compose(v.set(hx, l.height + 0.02, hz), q, s.setScalar(1));
    heads.setMatrixAt(i, m);
    headPos.push(new T.Vector3(hx, l.height - 0.12, hz));
  });
  poles.castShadow = true;
  group.add(poles, heads);
  const glow = new T.Points(
    new T.BufferGeometry().setFromPoints(headPos),
    new T.PointsMaterial({
      map: glowTexture(),
      color: new T.Color(1.0, 0.51, 0.19).multiplyScalar(1.55),
      size: 14.8,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  group.add(glow);
  // The same soft falloff as the street lamps, in cold electric blue. Depth
  // testing lets the titan's fingers mask the glow as his hands close.
  const chargeGlow = new T.SpriteMaterial({
    map: glow.material.map,
    color: new T.Color(1.1, 2.8, 5.2),
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const handLights = Array.from({ length: 2 }, () => {
    const halo = new T.Sprite(chargeGlow);
    halo.scale.setScalar(9.7);
    halo.renderOrder = 5;
    group.add(halo);
    return halo;
  });
  // Rain-lit cones under the near lamps.
  const coneGeo = new T.ConeGeometry(4.2, 8.4, 24, 1, true);
  coneGeo.translate(0, -4.2, 0);
  const coneMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time: U.time },
    vertexShader: `varying vec3 vN;varying vec3 vV;varying float vY;
void main(){vec4 w=modelMatrix*vec4(position,1.);vN=normalize(mat3(modelMatrix)*normal);vV=normalize(cameraPosition-w.xyz);vY=-position.y/8.4;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float time;varying vec3 vN;varying vec3 vV;varying float vY;
void main(){float edge=pow(abs(dot(vN,vV)),1.1);gl_FragColor=vec4(vec3(1.,.55,.2)*.094*edge*(1.-vY)*(1.-vY),1.);}`,
  });
  const cones = [];
  const near = headPos
    .map((p) => ({ p, d: Math.hypot(p.x, p.z + 8) }))
    .sort((a, b) => a.d - b.d);
  for (const { p } of near.slice(0, 8)) {
    const c = new T.Mesh(coneGeo, coneMat);
    cones.push(c);
    c.position.copy(p);
    group.add(c);
  }
  const lights = near.slice(0, LIT_LAMPS).map(({ p }) => {
    const l = new T.PointLight(SODIUM, 153, 30, 2);
    l.position.copy(p).add(new T.Vector3(0, -0.4, 0));
    group.add(l);
    return l;
  });

  // City along the crescent.
  const B = skyline();
  const box = new T.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const city = new T.InstancedMesh(box, windowMaterial(), B.length);
  const info = new Float32Array(B.length * 4);
  B.forEach((b, i) => {
    q.setFromAxisAngle(new T.Vector3(0, 1, 0), -b.a);
    m.compose(v.set(b.x, b.y - 0.12, b.z), q, s.set(b.d, b.h, b.w));
    city.setMatrixAt(i, m);
    info.set([b.lit, b.hue, b.seed, b.kind], i * 4);
  });
  city.geometry = box.clone();
  city.geometry.setAttribute("info", new T.InstancedBufferAttribute(info, 4));
  city.material.uniforms.flash = U.flash;
  city.material.uniforms.facade = { value: maps.facade };
  city.frustumCulled = false;
  group.add(city);

  // Puddle reflections on the promenade near the fight.
  const shader = (Reflector as any).ReflectorShader;
  const puddles = new Reflector(new T.PlaneGeometry(70, 110), {
    textureWidth: 768,
    textureHeight: 432,
    multisample: 0,
    clipBias: 0.0002,
    shader: {
      ...shader,
      uniforms: {
        ...shader.uniforms,
        wet: { value: P.wet },
        tile: { value: P.tile },
        origin: { value: new T.Vector2(origin.x, origin.z) },
        time: U.time,
      },
      vertexShader:
        "varying vec3 worldPoint;\n" +
        patchShader(shader.vertexShader, [
          "vUv =",
          "worldPoint=(modelMatrix*vec4(position,1.)).xyz; vUv =",
        ]),
      fragmentShader: `
varying vec3 worldPoint;varying vec4 vUv;
uniform sampler2D tDiffuse,wet;uniform float tile,time;uniform vec2 origin;
${NOISE_GLSL}
void main(){
 vec2 p=worldPoint.xz-origin;
 vec3 v=cameraPosition-worldPoint;float d=length(v);
 float w=texture2D(wet,vec2(p.x,-p.y)/tile).r;
 if(w<.02||d>60.)discard;
 // rain ripples wobble the reflection
 float rip=vnoise(p*6.+time*3.)-.5;
 vec2 uv=vUv.xy/vUv.w+vec2(rip*.006,rip*.012);
 vec3 r=texture2D(tDiffuse,uv).rgb;
 float fres=.25+.75*pow(1.-clamp(v.y/d,0.,1.),3.);
 gl_FragColor=vec4(r*.72,w*fres*.83*(1.-smoothstep(40.,60.,d)));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,
    },
  });
  puddles.rotation.x = -Math.PI / 2;
  puddles.position.set(-4, 0.025, -14);
  const water = puddles.material as T.ShaderMaterial;
  water.transparent = true;
  water.depthWrite = false;
  puddles.renderOrder = -2;
  group.add(puddles);
  // Sprites and additive volumes don't survive the low-res mirror pass (point
  // sizes are in screen pixels); hide them while the reflection renders.
  const noMirror: T.Object3D[] = [
    glow,
    ...handLights,
    ...cones,
    createBreakers(group, maps, U),
  ];
  const mirror = puddles.onBeforeRender;
  puddles.onBeforeRender = function (renderer, scene, main, ...args) {
    const was = noMirror.map((o) => o.visible);
    for (const o of noMirror) o.visible = false;
    const before = scene.onBeforeRender;
    scene.onBeforeRender = function (r, s, cam, ...rest) {
      before.call(this, r, s, cam, ...rest);
      clipHorizontalReflection(
        puddles,
        puddles.position.y,
        cam as T.PerspectiveCamera,
        main,
      );
    };
    try {
      mirror.call(this, renderer, scene, main, ...args);
    } finally {
      scene.onBeforeRender = before;
      noMirror.forEach((o, i) => (o.visible = was[i]));
    }
  };

  // Ambient for a storm night: cold sky fill, a whisper of sodium bounce.
  const hemi = new T.HemisphereLight(0xd0e2eb, 0x877e71, 1.02);
  group.add(hemi);

  return {
    group,
    uniforms: U,
    sea,
    sky,
    hemi,
    lampLights: lights,
    handLights,
    puddles,
    noMirror,
    update(dt: number, t: number) {
      U.time.value = t;
      water.uniforms.time.value = t;
    },
  };
}
