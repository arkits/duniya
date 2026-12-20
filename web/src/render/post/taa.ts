// Temporal anti-aliasing on the display-referred image. The scene, AO and
// composite render with a sub-pixel Halton jitter (taa-state.ts); this pass
// reprojects last frame's resolved image through the depth buffer and the
// previous camera, rejects stale history and blends. UE: r.AntiAliasingMethod
// = TemporalAA, with r.TemporalAA.Upsampling off. With `upsample` the history
// has the size of the canvas and taau.ts resolves into it.
//
// Per pixel:
// - Depth dilation: reproject with the nearest depth of the 3x3 block so
//   foreground silhouettes carry their own motion instead of the sky's.
// - Two history candidates. A follows the camera (the static world); B stays
//   on screen (things that move with the camera: the player, the car being
//   driven, held weapons). History alpha stores each pixel's view depth, and
//   whichever candidate agrees with the expected depth wins.
// - Depth disagreement (disocclusion, other moving objects) lowers
//   confidence: tighter colour clipping and a faster blend. A clip of the
//   history to the current 3x3 colour distribution (variance box in YCoCg,
//   bounded by min/max) catches what depth misses.
// - Independent motion at constant depth (traffic, limbs) is found without a
//   velocity buffer: history outside the current 3x3 range marks the pixel
//   as moving, which tightens the clip and takes ~92% of the current frame.
// - The current frame is resampled with a jitter-aware Gaussian, so pixels
//   that drop their history do not wobble with the jitter.
// - Keys-cubic history sampling (high quality): Catmull-Rom when still,
//   sharper lobes in proportion to the fractional reprojection offset so
//   slow pans do not soften through repeated resampling.
import * as T from "three";
import { depthDefines, fullscreen, target, VIEW_POS_GLSL } from "./pass.ts";
import { createTemporalState, phasesFor } from "./taa-state.ts";
import { TAAU_MAIN } from "./taau.ts";

const SHARED_GLSL = `${VIEW_POS_GLSL}
uniform sampler2D current,depth,history;
uniform vec2 pixel,jitter;
uniform mat4 camWorld,prevView,prevProj;
uniform float historyValid;

vec3 toYCoCg(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}
vec3 fromYCoCg(vec3 c){return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z);}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}

// Pull h toward the box centre until it lies inside [lo, hi].
vec3 clipBox(vec3 h,vec3 lo,vec3 hi){
  vec3 c=.5*(hi+lo),e=.5*(hi-lo)+1e-4,d=h-c,a=abs(d/e);
  float m=max(a.x,max(a.y,a.z));
  return m>1.?c+d/m:h;
}

#ifdef BICUBIC
// Five-tap Keys cubic (corner taps dropped), from bilinear fetches. a=-.5
// is Catmull-Rom; more negative a deepens the negative lobes, undoing the
// low-pass a fractional-pixel resample adds each frame in motion.
vec3 historyAt(vec2 uv,float a){
  vec2 pos=uv/pixel,c=floor(pos-.5)+.5,f=pos-c,g=1.-f;
  vec2 w0=a*f*g*g,w3=a*g*f*f,w12=1.-w0-w3,w2=g*g*((a+2.)*g-(a+3.))+1.;
  vec2 t0=(c-1.)*pixel,t3=(c+2.)*pixel,t12=(c+w2/w12)*pixel;
  float a0=w12.x*w0.y,b=w0.x*w12.y,m=w12.x*w12.y,r=w3.x*w12.y,s=w12.x*w3.y;
  vec3 h=texture2D(history,vec2(t12.x,t0.y)).rgb*a0+texture2D(history,vec2(t0.x,t12.y)).rgb*b
    +texture2D(history,t12).rgb*m+texture2D(history,vec2(t3.x,t12.y)).rgb*r
    +texture2D(history,vec2(t12.x,t3.y)).rgb*s;
  return max(h/(a0+b+m+r+s),0.);
}
#else
vec3 historyAt(vec2 uv,float a){return texture2D(history,uv).rgb;}
#endif
`;

export const TAAU_GLSL = SHARED_GLSL + TAAU_MAIN;
export const TAA_GLSL = `${SHARED_GLSL}
void main(){
  // Current neighbourhood: colour moments, bounds, jitter-aware resample,
  // nearest depth.
  vec3 m1=vec3(0.),m2=vec3(0.),lo=vec3(1e4),hi=vec3(-1e4),cur=vec3(0.);
  float wsum=0.,near=-1.;
  vec2 best=v;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)),uv=v+o*pixel;
    vec3 s=texture2D(current,uv).rgb,y=toYCoCg(s);
    m1+=y;m2+=y*y;lo=min(lo,y);hi=max(hi,y);
    // Texel o holds the unjittered image at o - jitter.
    vec2 d=o-jitter;
    float w=exp(-3.7*dot(d,d));
    cur+=s*w;wsum+=w;
    float n=nearness(texture2D(depth,uv).r);
    if(n>near){near=n;best=uv;}
  }
  cur/=wsum;
  vec3 vp=viewPosAt(best,fromNearness(near));
  float z=-vp.z;
  if(historyValid<.5){gl_FragColor=vec4(cur,z);return;}

  // Candidate A: camera reprojection of the nearest surface.
  vec4 wp=camWorld*vec4(vp,1.),pv=prevView*wp,pc=prevProj*pv;
  vec2 puv=pc.xy/pc.w*.5+.5+(v-best);
  float expectZ=-pv.z;
  bool inside=pc.w>0.&&all(greaterThanEqual(puv,vec2(0.)))&&all(lessThanEqual(puv,vec2(1.)));
  float eA=inside?abs(texture2D(history,puv).a-expectZ)/max(expectZ,1e-3):1e3;
  // Candidate B: the same screen position.
  vec4 hB=texture2D(history,v);
  float eB=abs(hB.a-z)/max(z,1e-3);
  // A wins unless it clearly fails: on a road seen from a moving car the
  // depth under a fixed screen point barely changes, so B would also pass.
  bool useB=eA>.03&&eB<eA*.5;
  float err=useB?eB:eA;
  vec2 mv=useB?vec2(0.):(puv-v)/pixel;
  float motion=length(mv);
  // Subpixel-aware reconstruction: a resample at fractional offset f blurs
  // by ~f(1-f) per axis and the blur compounds through the feedback loop.
  // Sharpen the history kernel in proportion, once there is real motion;
  // integer and zero offsets keep plain Catmull-Rom (thin static edges).
  vec2 fr=fract(puv/pixel-.5);fr=fr*(1.-fr)*4.;
  float a=-.5-.5*max(fr.x,fr.y)*smoothstep(.02,.25,motion);
  vec3 hist=useB?hB.rgb:historyAt(puv,a);

  float conf=1.-smoothstep(.03,.15,err);
  // Independent motion across a nearly constant-depth surface (traffic,
  // limbs, a crowd) passes both depth tests. Detect it as history lying
  // outside the current 3x3 colour range: jittered samples of a static
  // edge span its history, so wires and fine texture keep their history.
  // The range is the min/max box tightened to 1.1 sigma: at 1.5 a sub-pixel
  // (0.4-4 px/frame) mover's lagged history stays inside and smears. Below
  // ~0.8 converged static edges start to trip it and lose their history.
  vec3 mu=m1/9.,sig=sqrt(max(m2/9.-mu*mu,0.));
  vec3 hy=toYCoCg(hist),out3=max(max(lo,mu-1.1*sig)-hy,hy-min(hi,mu+1.1*sig));
  float outside=max(out3.x,.75*max(out3.y,out3.z));
  float moving=smoothstep(.01,.06,outside);
  // Tighter clip where the history is doubtful or the object moved.
  float g=mix(.75,1.25,conf)*(1.-.4*moving);
  vec3 h=fromYCoCg(clipBox(toYCoCg(hist),max(lo,mu-g*sig),min(hi,mu+g*sig)));

  // Blend weight of the current frame: low when still, higher in motion
  // (resampling blur) and when the history is doubtful. Moving objects take
  // almost all of the current frame, which is already resampled to the
  // unjittered centre: sharp, and no trail of last frame's position.
  // The ramp saturates by 2px: slow pans are where the compounding
  // resample blur shows most.
  float alpha=mix(.08,.2,clamp(motion*.5,0.,1.));
  alpha=mix(.78,alpha,conf);
  float changed=abs(luma(cur)-luma(hist))-.65*sig.x;
  alpha=max(alpha,max(.6*smoothstep(.035,.18,changed),.92*moving));
  if(!useB&&!inside)alpha=1.;
  // Luma weighting keeps bright specks from flickering through the blend.
  float wc=alpha/(1.+luma(cur)),wh=(1.-alpha)/(1.+luma(h));
  gl_FragColor=vec4((cur*wc+h*wh)/(wc+wh),z);
}`;

export function createTAA(
  renderer: T.WebGLRenderer,
  {
    quality = "high",
    upsample = false,
    now,
  }: { quality?: string; upsample?: boolean; now?: () => number } = {},
) {
  const history = [target(), target()];
  const u = {
    current: { value: null as T.Texture | null },
    depth: { value: null as T.DepthTexture | null },
    history: { value: null as T.Texture | null },
    pixel: { value: new T.Vector2() },
    texel: { value: new T.Vector2() },
    jitter: { value: new T.Vector2() },
    projInv: { value: new T.Matrix4() },
    camWorld: { value: new T.Matrix4() },
    prevView: { value: new T.Matrix4() },
    prevProj: { value: new T.Matrix4() },
    historyValid: { value: 0 },
  };
  const pass = fullscreen(u, upsample ? TAAU_GLSL : TAA_GLSL, {
    defines: {
      ...depthDefines(renderer),
      ...(quality === "high" ? { BICUBIC: "" } : {}),
    },
  });
  const state = createTemporalState(now ? { now } : {});
  let index = 0;

  return {
    state,
    get texture() {
      return history[index].texture;
    },
    /** The size of the result: the canvas's if it scales up. */
    setSize(w: number, h: number) {
      if (w === history[0].width && h === history[0].height) return;
      for (const t of history) t.setSize(w, h);
      u.pixel.value.set(1 / w, 1 / h);
      state.reset("resize");
    },
    /** Drop history next frame (teleport, scene switch, cutscene). */
    reset(reason: string) {
      state.reset(reason);
    },
    /** Jitter the camera; call before rendering the scene at this size. */
    begin(camera: T.PerspectiveCamera, w: number, h: number) {
      u.texel.value.set(1 / w, 1 / h);
      if (!upsample) return state.begin(camera, w, h);
      // Another drawing size is no reason to start over.
      const { width, height } = history[0];
      return state.begin(camera, w, h, {
        phases: phasesFor(height / h),
        history: { width, height },
      });
    },
    /** Resolve into the next history target; returns its texture. */
    resolve(
      currentTexture: T.Texture,
      depthTexture: T.DepthTexture | null,
      camera: T.PerspectiveCamera,
    ) {
      const read = history[index],
        write = history[index ^ 1];
      u.current.value = currentTexture;
      u.depth.value = depthTexture;
      u.history.value = read.texture;
      u.jitter.value.copy(state.jitter);
      u.projInv.value.copy(state.projInv);
      u.camWorld.value.copy(camera.matrixWorld);
      u.prevView.value.copy(state.prevView);
      u.prevProj.value.copy(state.prevProj);
      u.historyValid.value = state.historyValid ? 1 : 0;
      renderer.setRenderTarget(write);
      pass.render(renderer);
      index ^= 1;
      return write.texture;
    },
    /** Restore the camera's projection and remember this frame. */
    end(camera: T.PerspectiveCamera) {
      state.end(camera);
    },
  };
}
