// Temporal anti-aliasing that also scales up: the world is drawn small with a
// sub-pixel jitter, and the history is kept at the size of the canvas. Each
// frame's samples land somewhere else between those of the last, so over a few
// frames they fill in the pixels in between. The idea of FSR 2 and of
// UE's r.TemporalAA.Upsampling, within what WebGL 2 can do.
//
// It shares its reprojection with taa.ts. What differs:
// - A drawn sample counts for an output pixel by how close it fell to it. A
//   pixel with none nearby this frame keeps its history.
// - One frame cannot tell whether the history's finer detail is right: it
//   never saw it. So the tests for stale history and the clip look at the
//   history blurred to the size of a drawn pixel, and the detail on top
//   survives for as long as they pass.
// - The jitter makes outlines jump by more than an output pixel, so history
//   counts as the same surface anywhere between the nearest and the farthest
//   depth around.

/** `pixel` is one of the history's, `texel` one of the drawn picture's. */
export const TAAU_MAIN = `
uniform vec2 texel;

// How far (as a share) a depth lies outside of a range.
float apart(float d,float lo,float hi){return max(max(lo-d,d-hi),0.)/max(lo,1e-3);}

// The history as the drawn picture would show it, with the detail lost.
vec3 coarseAt(vec2 uv,vec2 r){
  return .25*(texture2D(history,uv+r).rgb+texture2D(history,uv-r).rgb
    +texture2D(history,uv+vec2(r.x,-r.y)).rgb+texture2D(history,uv+vec2(-r.x,r.y)).rgb);
}

void main(){
  vec2 ratio=texel/pixel,at=v/texel;
  // The drawn texel whose content is nearest: texel t shows t - jitter.
  vec2 mid=floor(at+jitter)+.5;
  vec3 m1=vec3(0.),m2=vec3(0.),lo=vec3(1e4),hi=vec3(-1e4),soft=vec3(0.),fine=vec3(0.);
  float wsum=0.,fsum=0.,near=-1.,far=2.,own=0.;
  vec2 best=v;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)),uv=(mid+o)*texel;
    vec3 s=texture2D(current,uv).rgb,y=toYCoCg(s);
    m1+=y;m2+=y*y;lo=min(lo,y);hi=max(hi,y);
    vec2 d=mid+o-jitter-at,f=d*ratio;
    float w=exp(-1.5*dot(d,d)),n=nearness(texture2D(depth,uv).r);
    soft+=s*w;wsum+=w;
    w=exp(-2.8*dot(f,f));
    fine+=s*w;fsum+=w;
    if(n>near){near=n;best=uv;}
    far=min(far,n);
    if(i==0&&j==0)own=n;
  }
  soft/=wsum;
  vec3 vp=viewPosAt(best,fromNearness(near));
  float z=-vp.z,zFar=-viewPosAt(v,fromNearness(far)).z,zOwn=-viewPosAt(v,fromNearness(own)).z;
  if(historyValid<.5){gl_FragColor=vec4(soft,zOwn);return;}

  // As in taa.ts: the history either followed the camera or stayed on screen.
  vec4 wp=camWorld*vec4(vp,1.),pv=prevView*wp,pc=prevProj*pv;
  vec2 puv=pc.xy/pc.w*.5+.5+(v-best);
  float was=-pv.z/max(z,1e-3);
  bool inside=pc.w>0.&&all(greaterThanEqual(puv,vec2(0.)))&&all(lessThanEqual(puv,vec2(1.)));
  float eA=inside?apart(texture2D(history,puv).a,z*was,zFar*was):1e3;
  float eB=apart(texture2D(history,v).a,z,zFar);
  bool useB=eA>.03&&eB<eA*.5;
  float err=useB?eB:eA;
  if(useB)puv=v;
  float motion=length((puv-v)/pixel);
  vec2 fr=fract(puv/pixel-.5);fr=fr*(1.-fr)*4.;
  vec3 hist=historyAt(puv,-.5-.5*max(fr.x,fr.y)*smoothstep(.02,.25,motion));
  vec3 coarse=coarseAt(puv,.4*texel*sqrt(max(1.-1./(ratio*ratio),0.)));

  float conf=1.-smoothstep(.03,.15,err);
  vec3 mu=m1/9.,sig=sqrt(max(m2/9.-mu*mu,0.));
  vec3 hy=toYCoCg(coarse),out3=max(max(lo,mu-1.5*sig)-hy,hy-min(hi,mu+1.5*sig));
  float outside=max(out3.x,.75*max(out3.y,out3.z));
  float moving=smoothstep(.01,.06,outside);
  float changed=.6*smoothstep(.035,.18,abs(luma(soft)-luma(coarse))-.65*sig.x);
  // What moves by itself within that range: without this, pixels that got a
  // sample this frame stand out from those that did not, as a fine grid.
  float doubt=smoothstep(.5,1.,length(toYCoCg(soft)-hy)/(length(sig)+.01));
  float trust=conf*(1.-max(moving,max(changed,doubt)));
  float g=mix(.75,1.25,conf)*(1.-.4*moving);
  vec3 kept=clipBox(hy,max(lo,mu-g*sig),min(hi,mu+g*sig));
  // The blurred history cannot show a pattern as fine as one pixel, so what
  // the clip moves could build one up unseen. Detail goes where the clip acts,
  // and never leads far outside the colours around.
  vec3 off=abs(kept-hy)/(sig+.004);
  float calm=1.-smoothstep(.25,1.5,max(off.x,max(off.y,off.z)));
  vec3 h=kept+(toYCoCg(hist)-hy)*trust*calm;
  h=max(fromYCoCg(clipBox(h,lo-.5*sig,hi+.5*sig)),0.);

  // Where the history holds, only samples that fell close to this pixel add to
  // it. Elsewhere this frame has to do, smoothed over the drawn pixels.
  vec3 cur=mix(soft,fine/max(fsum,1e-6),trust*step(1e-5,fsum));
  float alpha=mix(.25,.6,clamp(motion*.5,0.,1.))*mix(min(fsum,1.),1.,doubt);
  alpha=mix(.78,alpha,conf);
  alpha=max(alpha,max(changed,.92*moving));
  if(!useB&&!inside)alpha=1.;
  float wc=alpha/(1.+luma(cur)),wh=(1.-alpha)/(1.+luma(h));
  gl_FragColor=vec4((cur*wc+h*wh)/(wc+wh),zOwn);
}`;
