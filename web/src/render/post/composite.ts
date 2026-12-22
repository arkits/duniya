// HDR -> display composite: ambient occlusion, aerial perspective (height fog
// with sun-direction inscattering, long-range scattering and screen-space sun
// shafts in the city), bloom, exposure / white balance, ACES
// tone mapping and a parametric colour grade. Writes sRGB-encoded colour with
// luma in alpha for the anti-aliasing pass. Each block corresponds to a UE
// post-process volume setting (see post/grades.ts).
import * as T from "three";
import { depthDefines, fullscreen, VIEW_POS_GLSL } from "./pass.ts";
import { aerial } from "../aerial.ts";
import { underwater, UNDERWATER_GLSL } from "../underwater.ts";

const SHAFT_STEPS = 10;

/**
 * Pure: screen position of the sun and how strongly to draw shafts.
 * @param sunDir world direction towards the sun (unit)
 * @param camWorld camera matrixWorld
 * @param proj camera projection matrix
 * @returns facing 0 = sun behind/aside
 */
export function sunScreen(
  sunDir: T.Vector3,
  camWorld: T.Matrix4,
  proj: T.Matrix4,
  out = { uv: new T.Vector2(), facing: 0 },
): { uv: T.Vector2; facing: number } {
  const e = camWorld.elements;
  // world -> view rotation is the transpose of the camera's rotation.
  const x = e[0] * sunDir.x + e[1] * sunDir.y + e[2] * sunDir.z,
    y = e[4] * sunDir.x + e[5] * sunDir.y + e[6] * sunDir.z,
    z = e[8] * sunDir.x + e[9] * sunDir.y + e[10] * sunDir.z;
  const len = Math.hypot(x, y, z) || 1;
  const fwd = -z / len;
  out.facing = T.MathUtils.smoothstep(fwd, 0.15, 0.6);
  if (fwd <= 1e-3) return (out.uv.set(0.5, 2), out);
  const p = proj.elements;
  const cx = p[0] * x + p[4] * y + p[8] * z,
    cy = p[1] * x + p[5] * y + p[9] * z,
    w = p[3] * x + p[7] * y + p[11] * z;
  out.uv.set(cx / w / 2 + 0.5, cy / w / 2 + 0.5);
  return out;
}

/**
 * Pure mirror of the shader's aoTint(): RGB multiplier for scene-linear
 * colour `c` given ambient visibility `a` (1 = open).
 */
export function aoTint(a: number, c: number[], strength = 1) {
  const smooth = (x: number, lo: number, hi: number) =>
    T.MathUtils.smoothstep(x, lo, hi);
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const k =
    strength *
    (1 - 0.45 * smooth(l, 0.6, 3)) *
    T.MathUtils.lerp(0.6, 1, smooth(l, 0.006, 0.08));
  const peak = Math.max(c[0], c[1], c[2], 1e-4);
  return c.map((ch) => {
    const albedo = (0.6 * ch) / peak;
    const A = 2.0404 * albedo - 0.3324,
      B = -4.7951 * albedo + 0.6417,
      C = 2.7552 * albedo + 0.6903;
    const m = Math.max(a, ((a * A + B) * a + C) * a);
    return 1 + (m - 1) * k;
  });
}

export function createComposite(renderer: T.WebGLRenderer) {
  const u = {
    source: { value: null as T.Texture | null },
    depth: { value: null as T.DepthTexture | null },
    ao: { value: null as T.Texture | null },
    bloom: { value: null as T.Texture | null },
    lamps: { value: null as T.Texture | null },
    lampsOn: { value: false },
    aoPixel: { value: new T.Vector2() },
    aoStrength: { value: 1 },
    projInv: { value: new T.Matrix4() },
    camWorld: { value: new T.Matrix4() },
    camY: { value: 0 },
    sunDir: { value: new T.Vector3(0, 1, 0) },
    hazeColor: { value: new T.Vector3(0.8, 0.7, 0.6) },
    hazeSun: { value: new T.Vector3(1, 0.7, 0.4) },
    haze: { value: new T.Vector4(0.003, 0.03, 20, 6) }, // density, falloff, start, sunPower
    hazeOpacity: { value: 0.85 },
    sunUv: { value: new T.Vector2(0.5, 2) },
    shafts: { value: 0 }, // 0 disables the shaft march entirely
    aerialDepth: { value: 0 },
    bloomMix: { value: 0.05 },
    bloomLevels: { value: 6 },
    exposure: { value: 1 },
    wb: { value: new T.Vector3(1, 1, 1) },
    contrast: { value: 1 },
    saturation: { value: 1 },
    lift: { value: new T.Vector3() },
    gamma: { value: new T.Vector3(1, 1, 1) },
    gain: { value: new T.Vector3(1, 1, 1) },
    shadowTint: { value: new T.Vector3(0.5, 0.5, 0.5) },
    highlightTint: { value: new T.Vector3(0.5, 0.5, 0.5) },
    vignette: { value: 0.2 },
    aspect: { value: 16 / 9 },
    debugView: { value: 0 }, // 1 = ambient occlusion only
    under: { value: new T.Vector4() }, // on, level, green, light
    underTime: { value: 0 },
  };
  const pass = fullscreen(
    u,
    `${VIEW_POS_GLSL}
uniform sampler2D source,ao,bloom,lamps;
uniform highp sampler2D depth;
uniform bool lampsOn;
uniform vec2 aoPixel,sunUv;
uniform mat4 camWorld;
uniform vec3 sunDir,hazeColor,hazeSun,wb,lift,gamma,gain,shadowTint,highlightTint;
uniform vec4 haze;
uniform float shafts,aerialDepth,debugView,camY,hazeOpacity,bloomMix,bloomLevels,exposure,contrast,saturation,aoStrength,vignette,aspect;

float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
// Applied occlusion as an RGB multiplier. Multi-bounce (Jimenez et al.
// 2016, GTAO) with the pixel's own chroma standing in for albedo: creases
// keep some light bounced off their walls and pick up a little of the
// surface's colour instead of going grey-black. Very dark pixels (dark skin,
// asphalt, night shade) are already low: occluding them at full strength
// crushes form into a flat silhouette, so strength eases there, and on
// bright sunlit pixels where direct light dominates the ambient term.
vec3 aoTint(float a,vec3 c,float strength){
  float l=luma(c);
  float k=strength*(1.-.45*smoothstep(.6,3.,l))*mix(.6,1.,smoothstep(.006,.08,l));
  vec3 albedo=.6*c/max(max(c.r,max(c.g,c.b)),1e-4);
  vec3 A=2.0404*albedo-.3324,B=-4.7951*albedo+.6417,C=2.7552*albedo+.6903;
  vec3 m=max(vec3(a),((a*A+B)*a+C)*a);
  return mix(vec3(1.),m,k);
}

// Bilateral upsample of the half-res AO (r) using its stored distance (g).
float occlusion(vec2 uv,float z){
  vec2 base=(floor(uv/aoPixel-.5)+.5)*aoPixel;
  float sum=0.,wsum=1e-4;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 p=base+vec2(float(i),float(j))*aoPixel;
    vec2 s=texture2D(ao,p).rg;
    vec2 f=1.-abs((uv-p)/aoPixel);
    float w=max(f.x*f.y,1e-3)/(1e-3+abs(s.g-z)/(.05*z+.02));
    sum+=s.r*w;wsum+=w;
  }
  return sum/wsum;
}
// The same for the light of the street lamps, against the depth of the pixels
// it was worked out for.
float lamplight(vec2 uv,float z){
  ivec2 last=textureSize(lamps,0)-1;
  vec2 at=(uv*vec2(textureSize(depth,0))-.5)*.5,base=floor(at),f=at-base;
  float sum=0.,wsum=1e-6;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    ivec2 p=clamp(ivec2(base)+ivec2(i,j),ivec2(0),last);
    float there=-viewPosAt(uv,max(texelFetch(depth,p*2,0).r,1e-7)).z;
    float w=max((i==0?1.-f.x:f.x)*(j==0?1.-f.y:f.y),1e-3)/(1e-3+abs(there-z)/(.05*z+.02));
    sum+=texelFetch(lamps,p,0).r*w;wsum+=w;
  }
  return sum/wsum;
}
// Fraction of open sky along the screen ray towards the sun: buildings and
// trees between the pixel and the sun cut it into shafts. Off-screen samples
// clamp to the border, which is sky above the skyline in street views.
float sunOpen(vec2 uv){
  vec2 to=sunUv-uv;
  float l=length(to*vec2(aspect,1.));
  vec2 st=to*(min(l,.5)/max(l,1e-4))/float(STEPS);
  float j=ign(gl_FragCoord.xy),open=0.;
  for(int i=0;i<STEPS;i++){
    vec2 s=clamp(uv+st*(float(i)+j),0.,1.);
    open+=step(nearness(texture2D(depth,s).r),1e-5);
  }
  return open/float(STEPS);
}
${UNDERWATER_GLSL}
// three.js ACESFilmicToneMapping (Hill's RRT+ODT fit), identical look.
vec3 RRTAndODTFit(vec3 v){vec3 a=v*(v+.0245786)-.000090537;vec3 b=v*(.983729*v+.4329510)+.238081;return a/b;}
vec3 aces(vec3 color){
  const mat3 IN=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));
  const mat3 OUT=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));
  color*=1./.6;
  color=IN*color;color=RRTAndODTFit(color);color=OUT*color;
  return clamp(color,0.,1.);
}
vec3 toSRGB(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
  vec3 c=texture2D(source,v).rgb;
  float d=texture2D(depth,v).r;
  bool sky=nearness(d)<=1e-5;
  vec3 vp=viewPosAt(v,sky?fromNearness(1e-4):d);
  float z=-vp.z;
  float dist=sky?1400.:length(vp);
  // Ambient occlusion: full in shade, eased on very bright (sunlit) pixels.
  if(!sky&&z<70.){
    float a=occlusion(v,z);
    if(debugView>.5){gl_FragColor=vec4(vec3(a),1.);return;}
    c*=aoTint(a,c,aoStrength);
  }
  // Street lamps, warm on each surface's own colour. What is already bright
  // gains little, and where many lamps meet the light levels off.
  if(lampsOn&&!sky){
    float lamp=1.-exp(-2.2*lamplight(v,z));
    c+=vec3(1.,.62,.3)*.34*lamp*mix(c,vec3(luma(c)),.5)/(luma(c)+.018);
  }
  vec3 dir=normalize((camWorld*vec4(vp,0.)).xyz);
  // The surface can cut across the lens: judge each pixel a little way out.
  float wet=0.,line_=0.;
  if(under.x>.5){
    float lap=camY+dir.y*.13+.004*sin(dot(dir.xz,vec2(9.,7.))*3.+underTime*3.)-under.y;
    wet=1.-smoothstep(-.002,.002,lap);
    line_=1.-smoothstep(0.,.006,abs(lap));
  }
  vec3 sunk=wet>0.?submerge(c,camWorld[3].xyz,dir,dist,sky,sunDir):c;
  // Aerial perspective: exponential height fog, warm toward the sun.
  float ry=dir.y*max(dist-haze.z,0.);
  float fall=haze.y*ry;
  float line=abs(fall)>.001?(1.-exp(-fall))/fall:1.-.5*fall;
  float density=haze.x*exp(-haze.y*max(camY,0.));
  float amount=(1.-exp(-density*max(dist-haze.z,0.)*line))*hazeOpacity*(sky?.7:1.);
  float mu=max(dot(dir,sunDir),0.);
  float glow=pow(mu,haze.w);
  // Sun shafts: air lit through gaps glows, air in a building's shadow
  // doesn't. Only towards the sun, and only for the air in front of the pixel.
  float open=1.,shaft=0.;
  if(shafts>0.&&glow>.02){
    open=sunOpen(v);
    float air=sky?1.:1.-exp(-dist*.012);
    shaft=shafts*air*glow;
  }
  vec3 fogCol=hazeColor+hazeSun*(.55*glow+.9*pow(mu,haze.w*6.))*mix(1.,open,.6*min(shafts,1.));
  c=mix(c,fogCol,amount);
  c+=hazeSun*shaft*open*.32;
  // Long-range scattering: distant facades lose saturation and contrast to
  // the haze so streets read in depth (city only).
  if(aerialDepth>0.&&!sky){
    float far=aerialDepth*(1.-exp(-max(dist-60.,0.)*.004));
    vec3 veil=mix(vec3(luma(c)),c,.55);
    c=mix(c,mix(veil,fogCol,.35),far*.6);
  }
  c=mix(c,sunk,wet)*(1.-.5*line_);
  // Bloom: energy-conserving mix of the blurred chain.
  c=mix(c,texture2D(bloom,v).rgb/bloomLevels,bloomMix);
  // Exposure and white balance in scene-linear, then the filmic curve.
  c=aces(c*exposure*wb);
  vec3 g=toSRGB(c);
  // Grade in display space: contrast around mid grey, lift/gamma/gain,
  // split toning, saturation.
  g=clamp((g-.45)*contrast+.45,0.,1.);
  g=gain*(g+lift*(1.-g));
  g=pow(max(g,0.),1./gamma);
  float l=luma(g);
  vec3 st=shadowTint/max(luma(shadowTint),1e-4)-1.,ht=highlightTint/max(luma(highlightTint),1e-4)-1.;
  g+=st*.035*(1.-smoothstep(0.,.5,l))+ht*.03*smoothstep(.4,1.,l)*l;
  l=luma(g);
  g=mix(vec3(l),g,saturation);
  // Vignette (optical falloff), slightly oval.
  vec2 q=(v-.5)*vec2(aspect,1.)/aspect*1.9;
  g*=1.-vignette*smoothstep(.35,1.25,dot(q,q));
  g=clamp(g,0.,1.);
  gl_FragColor=vec4(g,sqrt(luma(g)));
}`,
    { defines: { ...depthDefines(renderer), STEPS: SHAFT_STEPS } },
  );
  const proj = new T.Matrix4(),
    sun = { uv: u.sunUv.value, facing: 0 };
  function render(renderer: T.WebGLRenderer) {
    // City-only effects; arenas (aerial.city = 0) keep their own look.
    const city = aerial.city;
    if (city > 0) {
      proj.copy(u.projInv.value).invert();
      sunScreen(u.sunDir.value, u.camWorld.value, proj, sun);
    } else sun.facing = 0;
    u.shafts.value = city * aerial.shafts * sun.facing;
    u.aerialDepth.value = city * aerial.depth;
    const { on, level, green, light, time } = underwater;
    u.under.value.set(city && on ? 1 : 0, level, green, light);
    u.underTime.value = time;
    pass.render(renderer);
  }
  return { uniforms: u, render };
}
