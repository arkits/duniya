// Screen-space ambient occlusion at half resolution (scalable AO in the
// spirit of McGuire's SAO), followed by a depth-aware blur. Output texture:
// r = ambient visibility (1 = open), g = linear view distance, so the
// composite can upsample it without halos. Maps to UE's SSAO settings
// (Intensity, Radius, Fade Out Distance).
import * as T from "three";
import { depthDefines, fullscreen, target, VIEW_POS_GLSL } from "./pass.ts";

// contact: extra short-range taps that ground feet, props and kerbs (the
// wide disc alone is too coarse to darken a thin gap under an object).
export const AO_PRESETS = {
  low: { samples: 6, contact: 0, blur: true },
  high: { samples: 10, contact: 4, blur: true },
};

/** Ambient visibility left in the deepest corner. */
const AO_FLOOR = 0.35;

export function createAO(
  renderer: T.WebGLRenderer,
  {
    quality = "high",
    radius = 1.1,
    intensity = 2.6,
    fade = 70,
    contactRadius = 0.28,
    contactIntensity = 1.6,
  } = {},
) {
  const q = AO_PRESETS[quality as keyof typeof AO_PRESETS] ?? AO_PRESETS.high;
  const rgTarget = () =>
    target({ format: T.RGFormat, minFilter: T.NearestFilter });
  const raw = rgTarget(),
    blurred = rgTarget(),
    result = q.blur ? rgTarget() : raw;
  const projInv = { value: new T.Matrix4() },
    proj = { value: new T.Matrix4() },
    depth = { value: null as T.DepthTexture | null },
    fullPixel = { value: new T.Vector2() },
    halfPixel = { value: new T.Vector2() };
  const settings = {
    radius: { value: radius },
    intensity: { value: intensity },
    fade: { value: fade },
    contactRadius: { value: contactRadius },
    contactIntensity: { value: contactIntensity },
  };

  const sample = fullscreen(
    { depth, projInv, proj, fullPixel, ...settings },
    `${VIEW_POS_GLSL}
#define SAMPLES ${q.samples}
#define CONTACT ${q.contact}
#define FLOOR ${AO_FLOOR}
uniform sampler2D depth;
uniform mat4 proj;
uniform vec2 fullPixel;
uniform float radius,intensity,fade,contactRadius,contactIntensity;
// Reconstruct on the ray through the exact texel we read. Half-resolution
// UVs can land between full-resolution pixels, making a sloped wall look
// corrugated when neighbouring depths round in different directions.
vec3 positionAt(ivec2 pixel,float d){
  return viewPosAt((vec2(pixel)+.5)*fullPixel,d);
}
vec3 P(ivec2 pixel){
  return positionAt(pixel,texelFetch(depth,pixel,0).r);
}
// Prefer the smaller depth jump. At a screen edge only the inward
// difference is valid, since clamping the other would give a zero vector.
vec3 tangentAt(ivec2 pixel,ivec2 offset,ivec2 last,vec3 p){
  ivec2 lo=pixel-offset,hi=pixel+offset;
  if(any(lessThan(lo,ivec2(0))))return P(hi)-p;
  if(any(greaterThan(hi,last)))return p-P(lo);
  vec3 a=p-P(lo),b=P(hi)-p;
  return abs(a.z)<abs(b.z)?a:b;
}
void main(){
  // First pixel of each 2x2 block, including a partial block at odd sizes.
  ivec2 pixel=ivec2(gl_FragCoord.xy)*2;
  ivec2 last=textureSize(depth,0)-1;
  float d=texelFetch(depth,pixel,0).r;
  vec3 p=positionAt(pixel,d);
  float z=-p.z;
  if(nearness(d)<=0.||z>fade||min(last.x,last.y)<2){gl_FragColor=vec4(1.,z,0.,1.);return;}
  vec3 dx=tangentAt(pixel,ivec2(2,0),last,p);
  vec3 dy=tangentAt(pixel,ivec2(0,2),last,p);
  vec3 n=normalize(cross(dx,dy));
  if(dot(n,p)>0.)n=-n;
  // Disc of 'radius' metres projected to uv, capped so close-ups stay cheap.
  vec2 disc=radius*vec2(proj[0][0],proj[1][1])*.5/z;
  float s=min(1.,.12/disc.y);
  disc*=s/fullPixel;
  float r2=radius*radius*s*s;
  float spin=ign(gl_FragCoord.xy)*6.2831853;
  float sum=0.;
  for(int i=0;i<SAMPLES;i++){
    float a=(float(i)+.5)/float(SAMPLES);
    float ang=a*43.98+spin;
    ivec2 offset=ivec2(round(vec2(cos(ang),sin(ang))*disc*a));
    vec3 w=P(clamp(pixel+offset,ivec2(0),last))-p;
    float vv=dot(w,w),vn=dot(w,n);
    float f=max(r2-vv,0.)/r2;
    sum+=f*f*f*max(vn-.15*sqrt(vv)-.001*z,0.)/(.01+vv);
  }
  float occluded=sum*intensity*2.4*radius*s/float(SAMPLES);
#if CONTACT>0
  // Contact shading: a small disc (at least ~2 texels so it never collapses
  // onto the centre pixel) catches the narrow crease where an object meets
  // the ground. Same horizon falloff and self-shadow bias as the wide term,
  // faded out with distance where the disc is sub-pixel anyway.
  vec2 cdisc=max(contactRadius*vec2(proj[0][0],proj[1][1])*.5/z/fullPixel,vec2(2.));
  float cr=max(contactRadius,4.*z*fullPixel.y/proj[1][1]);
  float cr2=cr*cr,csum=0.;
  for(int i=0;i<CONTACT;i++){
    float a=(float(i)+.5)/float(CONTACT);
    float ang=a*6.2831853+spin*1.618+.7853982;
    ivec2 offset=ivec2(round(vec2(cos(ang),sin(ang))*cdisc*sqrt(a)));
    vec3 w=P(clamp(pixel+offset,ivec2(0),last))-p;
    float vv=dot(w,w),vn=dot(w,n);
    float f=max(cr2-vv,0.)/cr2;
    csum+=f*f*max(vn-.2*sqrt(vv)-.0015*z,0.)/(.002+vv);
  }
  float contact=csum*contactIntensity*cr/float(CONTACT);
  occluded+=contact*(1.-smoothstep(fade*.25,fade*.45,z));
#endif
  // Neighbours a few centimetres away push the sum far past 1 in a corner,
  // which would paint it black. Light shading is kept as it is and deep
  // corners level off at FLOOR, since they still see some of the room.
  float ao=1.-(1.-FLOOR)*(1.-exp(-occluded/(1.-FLOOR)));
  ao=mix(ao,1.,smoothstep(fade*.55,fade,z));
  gl_FragColor=vec4(ao,z,0.,1.);
}`,
    { defines: depthDefines(renderer) },
  );
  const source = { value: raw.texture },
    direction = { value: new T.Vector2() };
  const blur = fullscreen(
    { source, direction },
    `
uniform sampler2D source;uniform vec2 direction;
void main(){
  vec2 c=texture2D(source,v).rg;
  float sum=c.r,wsum=1.;
  for(int i=-3;i<=3;i++){
    if(i==0)continue;
    vec2 s=texture2D(source,v+direction*float(i)).rg;
    float w=exp(-float(i*i)*.18)*max(0.,1.-abs(s.g-c.g)/(.04*c.g+.05));
    sum+=s.r*w;wsum+=w;
  }
  gl_FragColor=vec4(sum/wsum,c.g,0.,1.);
}`,
  );

  function setSize(w: number, h: number) {
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    for (const t of new Set([raw, blurred, result])) t.setSize(hw, hh);
    fullPixel.value.set(1 / w, 1 / h);
    halfPixel.value.set(1 / hw, 1 / hh);
  }

  function render(
    depthTexture: T.DepthTexture | null,
    camera: T.PerspectiveCamera,
  ) {
    depth.value = depthTexture;
    projInv.value.copy(camera.projectionMatrixInverse);
    proj.value.copy(camera.projectionMatrix);
    renderer.setRenderTarget(raw);
    sample.render(renderer);
    if (!q.blur) return;
    source.value = raw.texture;
    direction.value.set(halfPixel.value.x, 0);
    renderer.setRenderTarget(blurred);
    blur.render(renderer);
    source.value = blurred.texture;
    direction.value.set(0, halfPixel.value.y);
    renderer.setRenderTarget(result);
    blur.render(renderer);
  }

  return { texture: result.texture, setSize, render, settings };
}
