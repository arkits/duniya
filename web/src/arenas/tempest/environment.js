import { promenadeDetails } from "./promenade.js";
// Builds the Tempest seafront from layout.js: storm sky, churning sea, wet
// cracked promenade with puddle reflections, sea wall, tetrapods, sodium
// street lamps and the lit city along the crescent. Everything is parented to
// one group placed at the arena origin.
import { createBreakers } from "./breakers.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { COAST } from "./fight.js";
import {
  ARC,
  RINGS,
  SEA_LEVEL,
  WALL_TOP,
  buildings,
  debris,
  lamps,
  LIT_LAMPS,
  polar,
  tetrapods,
  WALL_BREAKS,
  zToAngle,
} from "./layout.js";
import { concreteMaps, promenadeMaps } from "./textures.js";

export const SODIUM = new T.Color(1.0, 0.52, 0.18);

const NOISE_GLSL = `
float h21(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm4(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+vec2(7.1,3.7);a*=.5;}return s;}
`;

// Ring sector mesh between two radii over the arc, planar UVs in metres/tile.
function sector(r0, r1, a0, a1, y, tile, segA = 220, segR = 8) {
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
function sweep(profile, a0, a1, r, seg = 400) {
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

function skyDome(U) {
  const m = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: U,
    vertexShader: `varying vec3 vDir;
void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vDir;
uniform float time,flash;uniform vec3 flashDir;
uniform sampler2D cloudMap;
${NOISE_GLSL}
void main(){
 vec3 d=normalize(vDir);
 float h=asin(d.y);
 float az=atan(d.x,-d.z);
 vec2 uv=vec2(.5+(az-.67)*.63662,(h+.061)*1.39);
 float vapor=fbm4(uv*6.+vec2(.024*time,0.));
 uv+=vec2(.011*sin(time*.23)+.033*vapor,.02*vapor);
 vec3 cloud=texture2D(cloudMap,uv).rgb;
 vec3 mist=vec3(.096,.13,.14)+vec3(.043,.02,.008)*max(0.,-d.x);
 cloud=mix(cloud,vec3(dot(cloud,vec3(.23,.56,.21))),.28);
vec3 col=mix(mist,cloud*vec3(.73,.755,.71),smoothstep(-.03,.24,h));
 col=mix(col,vec3(.031,.048,.055),smoothstep(.58,1.38,h));
 float spark=pow(max(0.,dot(d,normalize(flashDir))),6.);
 col+=flash*(vec3(.45,.65,.9)*spark*(.14+1.9*vapor)+vec3(.024,.04,.068));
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
    sky.parent.worldToLocal(sky.position);
    sky.updateMatrixWorld();
  };
  return sky;
}

// Polar grid over the bay: from just under the wall out to the far water,
// densest near the wall in front of the spawn (angle PI).
function seaGeometry() {
  const radii = [],
    angles = [];
  for (let i = 0; i <= 110; i++)
    radii.push(COAST.r + 0.6 - (i / 110) ** 1.9 * 760);
  for (let j = -60; j <= 150; j++)
    angles.push(Math.PI + Math.sign(j) * (Math.abs(j) / 40) ** 1.5 * 0.24);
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

function seaMaterial(U) {
  const m = new T.MeshStandardMaterial({
    color: 0x0b1418,
    roughness: 0.36,
    metalness: 0,
    envMapIntensity: 1.2,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace(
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
 float shoal=1.+.5*exp(-max(0.,wd)/14.);
 float S[5];S[0]=.9;S[1]=1.1;S[2]=1.45;S[3]=1.9;S[4]=2.6;
 for(int i=0;i<5;i++){
  vec2 dir=normalize(W[i].xy);float k=W[i].z;
  float ph=dot(dir,p)*k-time*S[i];
  float s=sin(ph);
  float c=cos(ph);
  // sharpen crests
  float sh=pow(.5+.5*s,1.6)*2.-1.;
  h+=A[i]*sh*shoal;
  g+=A[i]*c*k*dir*1.3*shoal;
 }
 // titan's surge: water mounds up around him while a wave is telegraphed
 float db=length(p-bossPos.xz);
 h+=surge*3.2*exp(-db*db/500.);
 // pinned flat where the grid tucks under the wall
 h*=smoothstep(-.6,1.5,wd);
 return h;
}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `vec2 sg;float sh0=swell(position.xz,sg);
vec3 objectNormal=normalize(vec3(-sg.x,1.,-sg.y));
#ifdef USE_TANGENT
vec3 objectTangent=vec3(1.,0.,0.);
#endif`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed=position;transformed.y+=sh0;vLocal=transformed;vCrest=sh0;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D whitecaps;uniform float time,flash;uniform vec3 coast,bossPos;
varying vec3 vLocal;varying float vCrest;
${NOISE_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 sp=vLocal.xz;
float wallDist=coast.z-length(sp-coast.xy);
float streak=fbm4(sp*vec2(.35,.12)+vec2(time*.25,0.));
float churn=fbm4(sp*.22+vec2(time*.12,time*.05));
float foam=smoothstep(.8,1.6,vCrest+streak*.9)*smoothstep(.25,.65,churn);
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
foam*=smoothstep(.028,.26,water.g+.08*streak);
diffuseColor.rgb=mix(water*.66,vec3(.35,.46,.5),foam*.91);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor=mix(.55,.78,foam);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{ // small chop
 float e=.15;vec2 q=sp*1.7+vec2(time*.8,time*.3);
 float n0=vnoise(q),nx=vnoise(q+vec2(e,0.)),nz=vnoise(q+vec2(0.,e));
 vec3 bump=vec3(n0-nx,0.,n0-nz)*1.1*(1.-foam);
 normal=normalize(normal+(viewMatrix*vec4(bump,0.)).xyz);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance+=diffuseColor.rgb*.64+flash*vec3(.05,.07,.1)*(.3+foam);`,
      );
  };
  return m;
}

function floodSheet(U, gaps) {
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
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFl;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFl=position;",
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float time,flash;uniform vec3 coast;uniform vec2 gaps[4];uniform sampler2D whitecaps;
varying vec3 vFl;
${NOISE_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 rel=vFl.xz-coast.xy;
float inl=length(rel)-coast.z;
float ang=atan(rel.y,rel.x);ang+=ang<0.?6.2831853:0.;
float along=ang*coast.z;
// breaches let the sea pour further inland
float gap=0.;
for(int i=0;i<4;i++)gap=max(gap,smoothstep(.006,0.,max(gaps[i].x-ang,ang-gaps[i].y)));
// swash: sheets advance and drain on a slow beat, staggered along the wall
float beat=.5+.5*sin(time*.85+along*.06+sin(along*.13)*2.);
float reach=1.9+gap*3.1+beat*(2.5+gap*1.6)+fbm4(vec2(along*.15,time*.2))*2.5;
float edge=inl+fbm4(vec2(along*.4,inl*.3)+time*.3)*2.2;
float sheet=1.-smoothstep(reach-1.8,reach,edge);
vec2 fp=vec2(along*.9,inl*1.4-time*1.6*(.4+beat));
vec2 drift=vec2(inl-time*.35,along*.77)+.6*vec2(fbm4(fp),fbm4(fp+3.));
vec3 froth=texture2D(whitecaps,drift*.106).rgb;
float lace=smoothstep(.054,.49,froth.g);
lace=max(lace,(1.-smoothstep(0.,.58,abs(edge-reach+.7)))*min(1.,froth.g*3.));
diffuseColor.rgb=mix(froth,vec3(.49,.6,.61),lace*.76);
diffuseColor.a=sheet*(.28+.54*lace);
float laceR=lace;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor=mix(.04,.6,laceR);",
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.62+flash*vec3(.1,.12,.16)*laceR;",
      );
  };
  const mesh = new T.Mesh(g, m);
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  return mesh;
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
 vFace=(position+vec3(0.,.5,0.))*sc;vN=normal;vInfo=info;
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
 if(abs(vN.y)<.5){
  vec2 f=abs(vN.x)>.5?vec2(vFace.z,vFace.y):vec2(vFace.x,vFace.y);
  vec2 t=f/vec2(24.,26.)+floor(vec2(vInfo.z*.17,vInfo.z*.63))/8.;
 vec3 base=texture2D(facade,t).rgb;
 float light=smoothstep(.033,.21,base.r-base.b);
 col=base*(.53+.41*vInfo.y)*(.71+.29*abs(vN.x))+light*vec3(.7,.36,.14);
 col+=vec3(.012,.009,.006)*(1.-smoothstep(0.,9.,f.y));
 }
 col+=flash*vec3(.02,.025,.035);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
}`,
  });
}

function tetrapodGeometry() {
  const legs = [
    [0, 1, 0],
    [0.943, -0.333, 0],
    [-0.471, -0.333, 0.816],
    [-0.471, -0.333, -0.816],
  ].map((d) => {
    const g = new T.CylinderGeometry(0.34, 0.62, 1.5, 10, 1);
    g.translate(0, 0.75, 0);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        new T.Vector3(...d),
      ),
    );
    return g;
  });
  const core = new T.IcosahedronGeometry(0.62, 1);
  core.deleteAttribute("uv");
  for (const l of legs) l.deleteAttribute("uv");
  const g = mergeGeometries(
    [core, ...legs.map((l) => l.toNonIndexed())].map((x) =>
      x.index ? x.toNonIndexed() : x,
    ),
  );
  // box-projected UVs so the concrete texture shows
  const p = g.attributes.position,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + p.getZ(i)) * 0.4;
    uv[i * 2 + 1] = p.getY(i) * 0.4;
  }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function lampGeometry(height, reach) {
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
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.15, "rgba(255,255,255,.55)");
  g.addColorStop(0.45, "rgba(255,255,255,.12)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

export function createEnvironment({ origin, maps }) {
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
  const concrete = new T.MeshStandardMaterial({
    map: maps.seawall,
    emissiveMap: maps.seawall,
    emissive: 0x9b8f82,
    roughnessMap: C.roughnessMap,
    normalMap: C.normalMap,
    roughness: 1,
    color: 0xeee1cf,
  });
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
  for (const [g0, g1] of gaps) {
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
  pieces.push(
    sweep(parapet, from, ARC.to, RINGS.wall, Math.round((ARC.to - from) * 700)),
  );
  const wall = new T.Mesh(mergeGeometries(pieces), concrete);
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);
  // Broken parapet blocks tipped into each breach.
  const brokenGeo = new T.BoxGeometry(1, 1, 1);
  const broken = new T.InstancedMesh(brokenGeo, concrete, gaps.length * 3);
  gaps.forEach(([g0, g1], i) => {
    for (let k = 0; k < 3; k++) {
      const a = g0 + ((g1 - g0) * (k + 0.5)) / 3;
      const p = polar(RINGS.wall - 0.4 + (k % 2) * 0.6, a);
      q.setFromEuler(e.set(0.35 * (k - 1), -a + 0.4 * (k - 1), 0.5 - 0.3 * k));
      m.compose(
        v.set(p.x, 0.05 + 0.1 * k, p.z),
        q,
        s.set(0.75, WALL_TOP + 0.1, 1.3 + 0.3 * k),
      );
      broken.setMatrixAt(i * 3 + k, m);
    }
  });
  broken.castShadow = broken.receiveShadow = true;
  group.add(broken);

  // Sheet of sea water surging through the breaches and over the promenade.
  group.add(floodSheet(U, gaps));

  // Tetrapods.
  const tp = tetrapods();
  const tetra = new T.InstancedMesh(tetrapodGeometry(), concrete, tp.length);
  tp.forEach((t, i) => {
    q.setFromEuler(e.set(...t.rot));
    m.compose(v.set(t.x, t.y, t.z), q, s.setScalar(t.scale));
    tetra.setMatrixAt(i, m);
  });
  tetra.castShadow = tetra.receiveShadow = true;
  group.add(tetra);

  // Debris: broken slabs on the promenade.
  const db = debris();
  const slabs = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    concrete,
    db.length,
  );
  db.forEach((d, i) => {
    q.setFromEuler(e.set(...d.rot));
    m.compose(v.set(d.x, d.size[1] * 0.3, d.z), q, s.set(...d.size));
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
    new T.BoxGeometry(0.9, 0.22, 0.42),
    new T.MeshStandardMaterial({
      color: 0x111111,
      emissive: SODIUM,
      emissiveIntensity: 26,
    }),
    L.length,
  );
  const headPos = [];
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
      color: new T.Color(1.0, 0.55, 0.22).multiplyScalar(2.2),
      size: 9.6,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  group.add(glow);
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
  const B = buildings();
  const box = new T.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const city = new T.InstancedMesh(box, windowMaterial(), B.length);
  const info = new Float32Array(B.length * 4);
  B.forEach((b, i) => {
    q.setFromAxisAngle(new T.Vector3(0, 1, 0), -b.a);
    m.compose(v.set(b.x, -0.12, b.z), q, s.set(b.d, b.h, b.w));
    city.setMatrixAt(i, m);
    info.set([b.lit, b.hue, b.seed, 0], i * 4);
  });
  city.geometry = box.clone();
  city.geometry.setAttribute("info", new T.InstancedBufferAttribute(info, 4));
  city.material.uniforms.flash = U.flash;
  city.material.uniforms.facade = { value: maps.facade };
  city.frustumCulled = false;
  group.add(city);

  // Puddle reflections on the promenade near the fight.
  const shader = Reflector.ReflectorShader;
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
        shader.vertexShader.replace(
          "vUv =",
          "worldPoint=(modelMatrix*vec4(position,1.)).xyz; vUv =",
        ),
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
 gl_FragColor=vec4(r*.53,w*fres*.75*(1.-smoothstep(40.,60.,d)));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,
    },
  });
  puddles.rotation.x = -Math.PI / 2;
  puddles.position.set(-4, 0.025, -14);
  puddles.material.transparent = true;
  puddles.material.depthWrite = false;
  puddles.renderOrder = -2;
  group.add(puddles);
  // Sprites and additive volumes don't survive the low-res mirror pass (point
  // sizes are in screen pixels); hide them while the reflection renders.
  const noMirror = [glow, ...cones, createBreakers(group, maps, U)];
  const mirror = puddles.onBeforeRender;
  puddles.onBeforeRender = function (...args) {
    const was = noMirror.map((o) => o.visible);
    for (const o of noMirror) o.visible = false;
    mirror.apply(this, args);
    noMirror.forEach((o, i) => (o.visible = was[i]));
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
    puddles,
    noMirror,
    update(dt, t) {
      U.time.value = t;
      puddles.material.uniforms.time.value = t;
    },
  };
}
