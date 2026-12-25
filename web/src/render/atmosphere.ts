// Coastal daylight: sky dome, sea, haze, image-based ambient and the sun.
// One sky model drives all four so the horizon, water reflections, fog and
// building ambient agree. Colours below are linear unless marked sRGB.
import * as T from "three";
import { TWILIGHT, CITY_REFLECTIONS } from "./coastal-water.ts";
import {
  JUHU_SURF,
  SEA_FACE_FRAMES,
  SEA_FACE_SURF,
} from "../world/open/surf.ts";
import { windTime } from "./breeze.ts";
import { WATER_GLSL, WATER_LIFT, waterUniforms } from "./water-surface.ts";
import { DECK } from "../districts/sealink.ts";
import { ARMOUR_SPANS, SEAWALL, WALL_FACE } from "../districts/seawall.ts";
import { armourWashGLSL } from "../districts/tetrapod.ts";
import { aerial, aerialWeights } from "./aerial.ts";
import { siteGLSL } from "./site-glsl.ts";
import { CHOWPATTY, SEA_LINK, siteLight, type Frame } from "../world/sites.ts";
import { START_TIME, skyAt } from "../gameplay/city-time.ts";
import { lightLamps } from "./lamp-glow.ts";
import type { Mood } from "../world/open/moods.ts";

// Reference afternoon light for the static environment probe. The live
// sky, shadows and sea use the orbit in lightAt.
export const SUN_OFFSET = Object.freeze({ x: -10, y: 43, z: -61 });
const len = Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z);
export const SUN_DIR = Object.freeze([
  SUN_OFFSET.x / len,
  SUN_OFFSET.y / len,
  SUN_OFFSET.z / len,
]);

// Displayed (sRGB) colour shared by fog, the dome below the horizon and the
// haze band, so they meet without a seam after tone mapping.
export const HAZE_SRGB = 0xded6c9;
// Of clear air. Streets stay crisp for several blocks, and the edge of the
// streamed map (1.8 km) still fades out. The weather adds to it.
export const FOG_DENSITY = 0.00085;
export const SEA_LEVEL = -1.55;
export const SHORE_X = -13;

const ZENITH = [0.07, 0.2, 0.52];
const HORIZON = [0.6, 0.7, 0.8];
const SUN_TINT = [1.0, 0.93, 0.82];
// Sunlit dust, stone and tarmac, which light the shade from below.
const GROUND = [0.42, 0.36, 0.285];

// Clear-sky radiance for a unit direction (JS twin of GLSL skyBase).
export function skyRadiance([x, y, z]: [number, number, number]) {
  if (y < 0) {
    const g = Math.min(1, -y * 6);
    return HORIZON.map((h, i) => h + (GROUND[i] - h) * g);
  }
  const t = (1 - y) ** 6;
  const mu = Math.max(0, x * SUN_DIR[0] + y * SUN_DIR[1] + z * SUN_DIR[2]);
  const halo = 0.09 * mu ** 8 + 0.3 * mu ** 64;
  return ZENITH.map((zc, i) => zc + (HORIZON[i] - zc) * t + SUN_TINT[i] * halo);
}

// Low-res equirect radiance map (three.js equirectUv convention); the
// renderer PMREM-filters it for diffuse + specular ambient.
export function skyEnvironmentData(w = 128, h = 64) {
  const data = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const th = ((j + 0.5) / h - 0.5) * Math.PI;
    for (let i = 0; i < w; i++) {
      const ph = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
      const c = skyRadiance([
        Math.cos(ph) * Math.cos(th),
        Math.sin(th),
        Math.sin(ph) * Math.cos(th),
      ]);
      // average cloud cover lifts and greys the upper sky a little
      const cloud = th > 0.12 ? 0.12 : 0;
      const k = (j * w + i) * 4;
      // Keep the ambient neutral: walls and haze all round a street send most
      // of the light into its shade, not the blue overhead.
      const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      for (let n = 0; n < 3; n++) {
        const v = c[n] + (lum - c[n]) * 0.62;
        data[k + n] = v + (0.78 - v) * cloud;
      }
      data[k + 3] = 1;
    }
  }
  return data;
}

const v3 = (a: number[]) => `vec3(${a.map((n) => n.toFixed(4)).join(",")})`;
const SKY_GLSL = `
uniform float evening,golden,dusk,night,overcast;
uniform vec3 MOON;
uniform vec3 SUN;
${TWILIGHT}
vec3 skyBase(vec3 d){
  float y=max(d.y,0.);
  float mu=max(dot(d,SUN),0.);
  vec3 c=mix(${v3(ZENITH)},${v3(HORIZON)},pow(1.-y,6.));
  c+=${v3(SUN_TINT)}*(.09*pow(mu,8.)+.3*pow(mu,64.));
  if(golden<=0.)return c;
  // A low sun: amber along the horizon, warmest on its own side of the sky.
  float side=.5+.5*dot(normalize(d.xz+1.e-5),normalize(SUN.xz));
  vec3 low=mix(vec3(.72,.46,.36),vec3(1.12,.56,.2),side*side);
  vec3 high=mix(vec3(.17,.25,.42),vec3(.42,.36,.36),side*side);
  vec3 g=mix(high,low,pow(1.-y,3.6));
  g+=vec3(1.,.52,.17)*(.2*pow(mu,5.)+.55*pow(mu,48.));
  if(dusk>0.){
    // The sun has gone: rose along the skyline, slate blue overhead.
    vec3 rose=mix(vec3(.56,.46,.5),vec3(.95,.6,.46),side*side);
    vec3 slate=mix(vec3(.17,.23,.38),vec3(.27,.3,.42),side);
    g=mix(g,mix(slate,rose,pow(1.-y,4.2)),dusk);
  }
  return mix(c,g,golden);
}
// Shared by the sky and both sides of the water surface.
vec3 air(vec3 d,vec3 daylight){
  vec3 indigo=mix(vec3(.006,.014,.046),vec3(.086,.107,.17),pow(1.-max(d.y,0.),4.));
  float moon=max(0.,dot(d,MOON));
  indigo+=vec3(.42,.63,1.)*(.1*pow(moon,18.)+.26*pow(moon,320.));
  vec3 sky=mix(mix(daylight,twilight(d),evening),indigo,night);
  vec3 grey=mix(vec3(.32,.4,.48),vec3(.016,.028,.052),evening);
  return mix(sky,grey,overcast*.83);
}`;

function skyMaterial() {
  return new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: true,
    uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {}]),
    vertexShader: `varying vec3 vDir;
void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vDir;uniform float windTime,murk;
#include <fog_pars_fragment>
${SKY_GLSL}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
// fine octaves of noise; the rest are taken at their average.
float fbm(vec2 p,int fine){float s=0.,a=.5;for(int i=0;i<fine;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s+a-.0156;}
void main(){
  vec3 d=normalize(vDir);
  vec3 col=mix(skyBase(d),vec3(.79,.75,.64),mix(.06,.21,murk));
  col=mix(col,skyBase(d),dusk);
  float mu=dot(d,SUN);
  float up=smoothstep(.015,.3,d.y);
  // Fair-weather cumulus on a flat cloud deck, lit from the sun side.
  vec2 q=d.xz/max(d.y+.08,.04)*1.9+vec2(11.,3.)-windTime*vec2(.021,.01);
  vec2 w=vec2(fbm(q*.5,3),fbm(q*.5+5.2,3));
  float n=fbm(q+w*1.4,6);
  float fair=1.-overcast;
  float cover=smoothstep(.56-.02*fair,.74-.04*fair,n+.35*overcast);
  float lit=fbm(q+w*1.4+SUN.xz*.35,4);
  float shade=clamp(.5+(n-lit)*5.,0.,1.);
  // The middle of a cloud is deep enough to keep the sun off its underside.
  float belly=smoothstep(.6,.8,n);
  vec3 cloud=mix(vec3(.6,.65,.73),vec3(1.2,1.17,1.1),clamp(shade+.3-.55*belly,0.,1.));
  cloud+=${v3(SUN_TINT)}*.35*pow(max(mu,0.),12.);
  cloud=mix(cloud,mix(vec3(.5,.38,.4),vec3(1.25,.74,.42),shade)*(.72+.5*pow(max(mu,0.),3.)),golden);
  cloud=mix(cloud,mix(vec3(.36,.34,.44),vec3(.94,.6,.56),shade),dusk);

  // Sunlit haze below the cloud deck warms the view down the avenue.
  float sunHaze=(1.-smoothstep(.04,.44,d.y))*(.25+.58*pow(max(mu,0.),4.));
  sunHaze*=mix(mix(.2,1.,golden),1.,murk);
  col=mix(col,mix(vec3(.91,.79,.615),vec3(1.08,.62,.27),golden),sunHaze*(1.-.35*golden)*(1.-.8*dusk));
  // sun disc + glare, hidden behind thick cloud
  // The low sun is wide and soft enough to look at.
  float disc=smoothstep(mix(.99985,.99935,golden),mix(.99995,.9997,golden),mu)*mix(40.,9.,golden)+pow(max(mu,0.),900.)*3.;
  col=air(d,col);
  col+=mix(${v3(SUN_TINT)},vec3(1.,.57,.22),golden)*disc*step(0.,d.y)*(1.-dusk)*(1.-overcast);
  if(night>0.){
    // A sparse star field on a stereographic projection, clear of seams.
    vec2 p=d.xz/(1.+max(d.y,0.))*135.;
    float seed=hash(floor(p));
    float star=(1.-smoothstep(.015,.14,length(fract(p)-.5)))*smoothstep(.984,1.,seed);
    float moon=smoothstep(.99963,.99973,dot(d,MOON));
    col+=night*(1.-overcast)*(vec3(.65,.81,1.)*star*up+vec3(2.6,3.,3.2)*moon);
  }
  cloud=mix(cloud,mix(vec3(.12,.16,.22),vec3(.61,.66,.72),shade),overcast);
  cloud=mix(cloud,mix(vec3(.018,.023,.05),vec3(.096,.105,.16),shade),evening);
  cloud*=1.-night*.55;
  col=mix(col,cloud,cover*up*min(1.,.82+.18*overcast));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // haze band in display space: identical to scene fog at the horizon
  #ifdef USE_FOG
  float haze=1.-smoothstep(-.005,mix(.05,.106,murk),d.y);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,max(haze,mix(.03,.12,murk)*(1.-up)));
  #endif
}`,
  });
}

function seaMaterial() {
  const material = new T.ShaderMaterial({
    fog: true,
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog,
      { time: { value: 0 } },
    ]),
    // PATCH is the finer square around the player (water-surface.ts).
    vertexShader: `varying vec3 wPos;
#include <fog_pars_vertex>
#ifdef PATCH
${WATER_GLSL}
${WATER_LIFT}
#endif
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  #ifdef PATCH
  w.y+=waterLift(w.xz);
  #endif
  wPos=w.xyz;
  vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: `uniform float time;varying vec3 wPos;
#include <fog_pars_fragment>
${SKY_GLSL}
${siteGLSL(SEA_LINK)}
${armourWashGLSL(ARMOUR_SPANS, WALL_FACE)}
${CITY_REFLECTIONS}
${WATER_GLSL}
${JUHU_SURF}
${SEA_FACE_FRAMES}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 s=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),s.x),mix(hash(i+vec2(0,1)),hash(i+1.),s.x),s.y);}
// each octave fades out once it is smaller than ~3 pixels (fp = metres/pixel)
float oct(float f,float fp){return 1.-smoothstep(.12,.45,f*fp);}
float height(vec2 p,float fp){
  float h=0.;
  h+=.30*oct(.11,fp)*noise(p*.11+vec2(time*.05,time*.02));
  h+=.22*oct(.22,fp)*sin(dot(p,vec2(.21,.07))+time*1.0+2.*noise(p*.05));
  h+=.16*oct(.26,fp)*sin(dot(p,vec2(.12,-.23))+time*.8+2.*noise(p*.04+3.));
  h+=.40*oct(.55,fp)*noise(p*.55+vec2(time*.3,time*.1));
  h+=.22*oct(1.6,fp)*noise(p*1.6-vec2(time*.2,time*.4));
  return h;
}
void main(){
  vec2 sq=squareUv(wPos.xz);
  vec3 ground=bedAt(sq);
  #ifdef PATCH
  if(ground.y<.5)discard;
  #else
  if(inSquare(wPos)&&ground.y>=.5)discard;
  #endif
  vec3 toEye=cameraPosition-wPos;float dist=length(toEye);vec3 eye=toEye/dist;
  vec2 p=wPos.xz;
  // footprint along the stretched (depth) axis of a grazing view
  float fp=max(length(dFdx(p)),length(dFdy(p)));
  float amp=.32;
  float e=.25+fp*.5;
  float h0=height(p,fp);
  vec2 g=vec2(height(p+vec2(e,0),fp)-h0,height(p+vec2(0,e),fp)-h0)/e;
  float still=wPos.y;
  vec4 stir=vec4(0.);
  #ifdef PATCH
  still=square.w;
  float within=squareFade(sq);
  // Ripples finer than a pixel only sparkle.
  // Drawn steeper than they are: rings have to read among the wind waves.
  stir=ripplesAt(sq)*within*vec4(1.,vec2(1.9*(1.-smoothstep(.15,.7,fp))),1.);
  #endif
  vec2 roll=swell(p,swellTime,fp).yz*swellScale(still);
  #ifdef PATCH
  roll*=shoal(ground.x);
  #endif
  vec3 n=normalize(vec3(-g.x*amp-roll.x-stir.y,1.,-g.y*amp-roll.y-stir.z));
  #ifdef PATCH
  if(!gl_FrontFacing){
    // From below: the whole sky fits into a round window overhead. Outside it
    // the surface is a mirror of the murk.
    vec3 up=refract(-eye,-n,1.333);
    float open=0.;
    vec3 above=vec3(0.);
    if(dot(up,up)>.5){
      up.y=max(up.y,.02);
      open=1.-pow(1.-clamp(dot(up,n),0.,1.),4.);
      vec3 u=normalize(up);
      above=air(u,skyBase(u))*.8+(1.-overcast)*(1.-evening)*(1.-dusk)*${v3(SUN_TINT)}*pow(max(dot(u,SUN),0.),220.)*9.;
    }
    vec3 murk=mix(vec3(.02,.1,.12),vec3(.012,.03,.05),evening)*(.55+.6*max(SUN.y,0.));
    float froth=stir.w*smoothstep(.2,.7,noise(p*3.1+time*.4));
    gl_FragColor=vec4(mix(mix(murk,above,open),vec3(.5,.62,.62)*(1.-.8*evening),.6*froth),mix(1.,.62,open));
    return;
  }
  #endif
  vec3 r=reflect(-eye,n);r.y=max(r.y,.015);
  float cosT=max(dot(n,eye),0.);
  float F=.02+.98*pow(1.-cosT,5.);
  vec3 sky=air(normalize(r),skyBase(normalize(r)));
  vec3 deep=vec3(.010,.042,.052),shallow=vec3(.035,.10,.095);
  vec3 body=mix(deep,shallow,.35+.4*clamp(n.x*3.,0.,1.))*(.55+.6*max(SUN.y,0.));
  // Unresolved small waves diffuse the reflection near the horizon.
  vec3 reflection=sky*vec3(.36,.51,.57);
  vec3 col=mix(body*(1.-evening*.76),reflection,F);
  col*=.894+.18*noise(vec2(p.x*.065,p.y*.12)+time*.043);
  // Broken highlights on the coastal water from distant windows and lamps.
  float s=max(dot(r,SUN),0.);
  float ripple=noise(p*vec2(2.8,1.1)-vec2(.64,.21)*time);
  float sparkle=smoothstep(.7,.94,ripple);
  if(golden>0.){
    // A low sun lights every facet. Cross two turned layers to hide the grid.
    vec2 q=mat2(.82,.57,-.57,.82)*p+.35*g;
    float facets=noise(q*vec2(4.3,2.1)+vec2(.5,-.3)*time)*noise(mat2(.36,.93,-.93,.36)*q*vec2(3.1,5.7)-time*.42);
    sparkle=mix(sparkle,smoothstep(.36,.66,facets),golden);
  }
  col+=evening*cityReflections(eye,g.x,ripple);
  // At grazing angles a pixel covers many wavelets. Blend their glints
  // into a sun path rather than letting subpixel highlights flicker away.
  float azimuth=dot(normalize(r.xz+vec2(1.e-6)),normalize(SUN.xz));
  float glitter=mix(sparkle,.12+.08*noise(p*.082+time*.09),smoothstep(.14,2.,fp));
  float sunPath=smoothstep(.76,.995,azimuth)*smoothstep(.006,.05,eye.y);
  col+=(1.-overcast)*mix(vec3(1.,.82,.57),vec3(1.25,.6,.2),golden)*sunPath*(.12+glitter*2.25)*(1.-evening)*(1.-.93*dusk);
  col+=night*(1.-overcast)*vec3(.44,.67,1.)*pow(max(dot(r,MOON),0.),160.)*(.38+sparkle*2.);
  col+=(1.-overcast)*(1.-evening)*(1.-dusk)*${v3(SUN_TINT)}*(pow(s,900.)*14.+pow(s,90.)*.5);
  // Shadows of the deck and the piers of the sea link.
  vec3 link=toSite(wPos);
  float along=-link.x;
  float span=smoothstep(${(-DECK.x1).toFixed(0)}.,${(-DECK.x1 + 8).toFixed(0)}.,along)*(1.-smoothstep(${(-DECK.x0 - 8).toFixed(0)}.,${(-DECK.x0).toFixed(0)}.,along));
  if(span>0.){
    float strip=abs(link.z+g.x*2.)-9.5;
    float pier=abs(mod(along,30.)-15.+g.y*1.7);
    col*=1.-span*(.35*(1.-smoothstep(-1.,2.,strip))+.43*(1.-smoothstep(.8,1.9,pier))*(1.-smoothstep(-6.,1.,strip)));
  }
  vec2 beach=beachFrame(p);
  if(abs(beach.y)<61. && beach.x>-49. && beach.x< -15.){
    float shoal=smoothstep(-49.,-25.,beach.x)*(1.-smoothstep(32.,61.,abs(beach.y)));
    float crest=cos(breakerPhase(beach,time)+.74*(ripple-.5));
    float bubbles=noise(beach*vec2(3.7,2.6)-vec2(time*1.24,.0));
    float lace=smoothstep(.34,.8,bubbles+.24*ripple);
    float white=smoothstep(.76,.996,crest+.105*(bubbles-.5))*(.21+.66*lace);
    col=mix(col,vec3(.13,.24,.24),.24*shoal*(1.-evening));
    col=mix(col,vec3(.78,.82,.8)*(1.-.77*evening),white*shoal);
  }
  ${SEA_FACE_SURF}
  // whitewater worked up among the tetrapods of Marine Drive, and the paler,
  // aerated water just beyond it
  float off=max(-p.x,0.);
  float aw=armourWash(vec2(p.y+g.y*.5,off+g.x*.5),time);
  float near=(1.-smoothstep(${(WALL_FACE + 2).toFixed(1)},${(WALL_FACE + 11).toFixed(1)},off))*step(${SEAWALL[0]}.,p.y)*step(p.y,${SEAWALL[1]}.)*step(.1,off);
  col=mix(col,col*vec3(1.25,1.5,1.45)+vec3(.01,.025,.025),near*.6*(1.-F));
  col=mix(col,vec3(.78,.81,.8)*(.6+.5*max(SUN.y,0.))*(1.-evening*.6),aw);
  float alpha=1.;
  #ifdef PATCH
  // Froth whipped up by whatever broke the surface, in patches of bubbles.
  vec2 fizz=p+.5*stir.yz+.12*vec2(noise(p*1.7+time*.2),noise(p*1.9-time*.2));
  // Ridges of noise make a net of bubbles; the finest fade with distance.
  float net=1.-abs(2.*noise(fizz*3.4)-1.);
  float lather=net*net*.5+.3*noise(fizz*9.3-time*.25)+.28*mix(.5,noise(fizz*27.),oct(27.,fp));
  float churned=smoothstep(.92-.8*stir.w,1.12-.55*stir.w,lather+.12)*smoothstep(.02,.16,stir.w);
  col=mix(col,vec3(.8,.84,.83)*(.62+.5*max(SUN.y,0.))*(1.-evening*.72),churned*.9);
  // What lies below shows through, less of it the longer the way there.
  vec3 sunk=refract(-eye,n,.75);
  float way=max(ground.x+wPos.y-still,0.)/max(-sunk.y,.2);
  float clear=mix(exp(-.95*way),0.,smoothstep(1.6,4.5,ground.x));
  clear=max(clear,bodySight(wPos,-eye));
  alpha=1.-(1.-F)*clear*(1.-churned)*within;
  #endif
  gl_FragColor=vec4(col,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
  });
  Object.assign(material.uniforms, waterUniforms);
  return material;
}

/** An offset on a place's own axes, turned to the map's. */
const facing = ({ cos, sin }: Frame, x: number, y: number, z: number) =>
  new T.Vector3(x * cos + z * sin, y, z * cos - x * sin);

/**
 * Builds sky, sea, haze, environment lighting and the sun.
 * @returns sun (castShadow, already in scene with its
 *   target). Place it each frame at playerPos + offset, target playerPos.
 *   sun.userData has { offset, sky, sea } for callers that need them.
 */
export function setupAtmosphere(
  scene: T.Scene,
  {
    evening = { value: 0 },
    panorama,
    tar,
    dusk = new T.Texture(),
    ocean = null,
  }: {
    evening?: T.IUniform<number>;
    panorama?: T.Texture | null;
    tar?: T.Texture;
    dusk?: T.Texture;
    ocean?: any;
  } = {},
): T.DirectionalLight {
  // The sky and water share the same daylight direction and evening texture.
  void panorama;
  void tar;
  scene.fog = new T.FogExp2(HAZE_SRGB, FOG_DENSITY);
  scene.background = null;

  const env = new T.DataTexture(
    skyEnvironmentData(),
    128,
    64,
    T.RGBAFormat,
    T.FloatType,
  );
  env.mapping = T.EquirectangularReflectionMapping;
  env.colorSpace = T.LinearSRGBColorSpace;
  env.magFilter = env.minFilter = T.LinearFilter;
  env.needsUpdate = true;
  scene.environment = env;
  scene.environmentIntensity = 1;

  const skyMat = skyMaterial();
  skyMat.uniforms.windTime = windTime;
  const murk = (skyMat.uniforms.murk = { value: 0 });
  const sky = new T.Mesh(new T.SphereGeometry(10, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  sky.onBeforeRender = (_r, _s, c) => {
    sky.position.copy(c.position);
    sky.updateMatrixWorld();
  };
  scene.add(sky);

  const seaMat = seaMaterial();
  // `ocean` [x0, x1, z0, z1] surrounds the streamed map; otherwise the water
  // only fills the bay west of the Fort seawall.
  const [x0, x1, z0, z1] = ocean ?? [SHORE_X - 2400, SHORE_X, -2000, 2000];
  // Kilometre-wide triangles clip imprecisely at grazing angles, exposing
  // wedges of deep water through the shallows. Keep the ocean in one draw.
  const width = x1 - x0,
    depth = z1 - z0;
  const sea = new T.Mesh(
    new T.PlaneGeometry(
      width,
      depth,
      Math.ceil(width / 192),
      Math.ceil(depth / 192),
    ),
    seaMat,
  );
  // The plane spans every camera position. Skip static scenery splitting.
  sea.frustumCulled = false;
  sea.rotation.x = -Math.PI / 2;
  sea.position.set((x0 + x1) / 2, SEA_LEVEL, (z0 + z1) / 2);
  sea.onBeforeRender = () => {
    seaMat.uniforms.time.value = performance.now() * 0.001;
  };
  scene.add(sea);

  // Faint fill for anything not using the environment map.
  const fill = new T.HemisphereLight(0xfff1db, 0xe1c8ae, 0.74);
  scene.add(fill);

  // Diffuse bounce from the street on the shaded sandstone and passing vehicles.
  const bounce = new T.DirectionalLight(0xffe1b9, 0.65);
  bounce.position.set(5, 1, 3);
  scene.add(bounce);
  const sun = new T.DirectionalLight(0xffe0b7, 4.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -41,
    right: 41,
    top: 41,
    bottom: -41,
    near: 1,
    far: 170,
  });
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00025;
  sun.position.set(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z);

  dusk.colorSpace = T.SRGBColorSpace;
  dusk.wrapS = T.ClampToEdgeWrapping;
  const direction = new T.Vector3(...SUN_DIR);
  const moon = new T.Vector3();
  const night = { value: 0 },
    overcast = { value: 0 },
    wet = { value: 0 };
  const golden = { value: 0 },
    gloam = { value: 0 };
  const skyUniforms = {
    evening,
    wet,
    golden,
    dusk: gloam,
    night,
    overcast,
    MOON: { value: moon },
    afterglow: { value: dusk },
    SUN: { value: direction },
  };
  for (const m of [skyMat, seaMat]) Object.assign(m.uniforms, skyUniforms);
  const dayFog = new T.Color(0xcdd8df),
    duskFog = new T.Color(0x645c66),
    nightFog = new T.Color(0x344264),
    rainFog = new T.Color(0x98aab5),
    mistFog = new T.Color(0xffdfcb),
    woodFog = new T.Color(0x8f9c80),
    goldFog = new T.Color(0xe2b184),
    roseFog = new T.Color(0xb39da3);
  const daySun = new T.Color(0xffe0b6),
    lampLight = new T.Color(0xffb97c),
    moonLight = new T.Color(0x99beff),
    dayFillColor = fill.color.clone(),
    wallLight = new T.Color(0xf6e6d0),
    tubeLight = new T.Color(0xfff0d2),
    stormLight = new T.Color(0xd0e1f4),
    lowSun = new T.Color(0xffbb80),
    afterSun = new T.Color(0xffc9ad);
  const dayBounce = bounce.color.clone(),
    duskBounce = new T.Color(0x9cb6f4);
  const dayFill = bounce.position.clone(),
    seaFill = facing(CHOWPATTY, -5, 3, 2),
    promenade = facing(CHOWPATTY, 45, 42, -16);
  // Location blend weights, read by the film for per-location grading.
  const zones = {
    night: 0,
    bridge: 0,
    harbour: 0,
    golden: 0,
    dusk: 0,
    lookout: 0,
    cloud: 0,
    dark: 0,
    murk: 0,
  };
  // open: 0 in the Fort .. 1 out on the streamed map.
  function lightAt(
    pos: { x: number; z: number },
    beach?: { setNight(k: number): void } | null,
    open = 0,
    {
      forest = 0,
      golden: coast = 0,
      dusk: hills = 0,
      lookout = 0,
      indoors = 0,
    }: Partial<Mood> & { indoors?: number } = {},
    weather = skyAt(START_TIME),
  ) {
    windTime.value = performance.now() * 0.001;
    const { night: market, bridge, harbour } = siteLight(pos.x, pos.z);
    const {
      angle,
      height,
      cloud,
      mist,
      rain,
      evening: lamps,
      night: dark,
    } = weather;
    // The coasts catch the low light a little earlier. Travelling never
    // changes which side of the horizon the sun is on.
    const gold = weather.golden * (1 + 0.35 * coast * (1 - weather.golden));
    const rose = weather.dusk * (1 + 0.55 * hills * (1 - weather.dusk));
    evening.value = lamps;
    night.value = dark;
    golden.value = gold;
    gloam.value = rose;
    overcast.value = cloud;
    // How much of the view the weather takes away.
    murk.value = Math.max(mist, rain, 0.5 * cloud);
    // The woods hold on to mist and rain. A clear day leaves them a trace.
    const damp = forest * (0.2 + 0.8 * murk.value);
    lightLamps(lamps);
    wet.value = weather.wet;
    Object.assign(zones, {
      night: lamps,
      bridge: bridge * (1 - gold),
      harbour: harbour * (1 - gold),
      golden: gold * (1 - cloud),
      dusk: rose,
      lookout,
      cloud,
      dark,
      murk: murk.value,
    });
    Object.assign(aerial, aerialWeights(zones));
    aerial.shafts *= (1 - cloud) * (1 - rose);
    aerial.depth *= 0.35 + 0.65 * murk.value;
    beach?.setNight(0.07 + 0.93 * lamps);
    scene
      .fog!.color.copy(dayFog)
      .lerp(goldFog, gold)
      .lerp(roseFog, rose)
      .lerp(mistFog, mist * 0.46)
      .lerp(woodFog, damp)
      .lerp(rainFog, cloud)
      .lerp(duskFog, lamps)
      .lerp(nightFog, dark);
    (scene.fog as T.FogExp2).density =
      FOG_DENSITY * (1 - 0.5 * lookout) +
      0.003 * damp +
      (0.003 * mist + 0.0004 * cloud + 0.0016 * rain) * (1 - 0.8 * lookout);

    const sodium = market * lamps;
    // Walls and paving on both sides pass the daylight on into the shade of a
    // street. Open ground by the water has only the sky.
    const street =
      (1 - 0.55 * open) *
      (1 - Math.max(harbour, bridge, market)) *
      (1 - forest) *
      (1 - lamps) *
      (1 - 0.6 * cloud) *
      (1 - 0.5 * rose);
    scene.environmentIntensity =
      (0.7 + 0.42 * street - 0.09 * gold - 0.37 * lamps - 0.11 * dark) *
      (1 - 0.22 * cloud);
    fill.color
      .copy(dayFillColor)
      .lerp(wallLight, 0.6 * street)
      .lerp(stormLight, cloud)
      .lerp(moonLight, lamps);
    fill.intensity =
      0.72 +
      1 * street +
      0.12 * cloud * (1 - lamps) -
      0.44 * lamps -
      0.09 * gold * (1 - lamps);
    // Tube lights on a shop floor, whatever the hour.
    fill.color.lerp(tubeLight, indoors);
    fill.intensity += (2.1 - fill.intensity) * indoors;
    bounce.color
      .copy(dayBounce)
      .lerp(stormLight, cloud)
      .lerp(duskBounce, lamps);
    bounce.position.copy(dayFill).lerp(seaFill, sodium);
    bounce.intensity = 0.62 - 0.36 * lamps - 0.12 * dark;
    sun.color
      .copy(daySun)
      .lerp(lowSun, gold)
      .lerp(afterSun, rose)
      .lerp(stormLight, cloud)
      .lerp(moonLight, lamps)
      .lerp(lampLight, sodium);
    sun.intensity = T.MathUtils.lerp(
      (4.75 - 0.5 * street - 0.9 * forest - 0.55 * gold - 3.3 * rose) *
        (1 - 0.88 * cloud),
      0.74 - 0.27 * cloud + 0.85 * market,
      lamps,
    );

    // The two arcs tilt away from the zenith, keeping the shadow camera
    // stable at noon and midnight. Hand the key to the moon in twilight.
    const east = Math.cos(angle);
    direction.set(east, 0.86 * height, -0.51 * height).normalize();
    moon.set(-east, -0.72 * height, -0.69 * height).normalize();
    sun.userData.offset.copy(direction).lerp(moon, lamps);
    sun.userData.offset.y = Math.max(0.16, sun.userData.offset.y);
    sun.userData.offset.normalize().multiplyScalar(74).lerp(promenade, sodium);
  }
  sun.userData = {
    lightAt,
    wet,
    evening,
    zones,
    dusk,
    offset: new T.Vector3(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z),
    sky,
    sea,
  };
  scene.add(sun, sun.target);
  return sun;
}
