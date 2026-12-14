// Screen-space ambient occlusion at half resolution (scalable AO in the
// spirit of McGuire's SAO), followed by a depth-aware blur. Output texture:
// r = ambient visibility (1 = open), g = linear view distance, so the
// composite can upsample it without halos. Maps to UE's SSAO settings
// (Intensity, Radius, Fade Out Distance).
import * as T from "three";
import { fullscreen, target, VIEW_POS_GLSL } from "./pass.js";

const SETTINGS = {
  low: { samples: 6, blur: false },
  high: { samples: 10, blur: true },
};

export function createAO(
  renderer,
  { quality = "high", radius = 1.1, intensity = 2.6, fade = 70 } = {},
) {
  const q = SETTINGS[quality] ?? SETTINGS.high;
  const rgTarget = () =>
    target({ format: T.RGFormat, minFilter: T.NearestFilter });
  const raw = rgTarget(),
    blurred = rgTarget(),
    result = q.blur ? rgTarget() : raw;
  const projInv = { value: new T.Matrix4() },
    proj = { value: new T.Matrix4() },
    depth = { value: null },
    fullPixel = { value: new T.Vector2() },
    halfPixel = { value: new T.Vector2() };
  const settings = {
    radius: { value: radius },
    intensity: { value: intensity },
    fade: { value: fade },
  };

  const sample = fullscreen(
    { depth, projInv, proj, fullPixel, ...settings },
    `${VIEW_POS_GLSL}
#define SAMPLES ${q.samples}
uniform sampler2D depth;
uniform mat4 proj;
uniform vec2 fullPixel;
uniform float radius,intensity,fade;
vec3 P(vec2 uv){return viewPosAt(uv,texture2D(depth,uv).r);}
void main(){
  float d=texture2D(depth,v).r;
  vec3 p=viewPosAt(v,d);
  float z=-p.z;
  if(d>=1.||z>fade){gl_FragColor=vec4(1.,z,0.,1.);return;}
  // Normal from the smaller of the two one-sided depth differences.
  vec2 ox=vec2(fullPixel.x*2.,0.),oy=vec2(0.,fullPixel.y*2.);
  vec3 r=P(v+ox),l=P(v-ox),u=P(v+oy),b=P(v-oy);
  vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l;
  vec3 dy=abs(u.z-p.z)<abs(p.z-b.z)?u-p:p-b;
  vec3 n=normalize(cross(dx,dy));
  if(dot(n,p)>0.)n=-n;
  // Disc of 'radius' metres projected to uv, capped so close-ups stay cheap.
  vec2 disc=radius*vec2(proj[0][0],proj[1][1])*.5/z;
  float s=min(1.,.12/disc.y);
  disc*=s;
  float r2=radius*radius*s*s;
  float spin=ign(gl_FragCoord.xy)*6.2831853;
  float sum=0.;
  for(int i=0;i<SAMPLES;i++){
    float a=(float(i)+.5)/float(SAMPLES);
    float ang=a*43.98+spin;
    vec2 uv=v+vec2(cos(ang),sin(ang))*disc*a;
    vec3 w=P(uv)-p;
    float vv=dot(w,w),vn=dot(w,n);
    float f=max(r2-vv,0.)/r2;
    sum+=f*f*f*max(vn-.15*sqrt(vv)-.001*z,0.)/(.01+vv);
  }
  float ao=max(0.,1.-sum*intensity*2.4*radius*s/float(SAMPLES));
  ao=mix(ao,1.,smoothstep(fade*.55,fade,z));
  gl_FragColor=vec4(ao,z,0.,1.);
}`,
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

  function setSize(w, h) {
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    for (const t of new Set([raw, blurred, result])) t.setSize(hw, hh);
    fullPixel.value.set(1 / w, 1 / h);
    halfPixel.value.set(1 / hw, 1 / hh);
  }

  function render(depthTexture, camera) {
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
