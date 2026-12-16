// What the eye sees under water, shared by the game (writes it every frame,
// gameplay/water.ts) and the composite pass (reads it). Colour goes first from
// the reds, the distance dissolves into the murk, and sunlight gathered by the
// waves dances over the bed and hangs in shafts.

/** Mutable state read by post/composite.ts every frame. */
export const underwater = {
  /** The lens is in the water, or close enough for a wave to lap at it. */
  on: false,
  /** Height of the surface at the lens. */
  level: 0,
  /** 0 the sea, 1 a lake green with weed. */
  green: 0,
  /** Daylight, 0..1. */
  light: 1,
  time: 0,
};

/** Share of red, green and blue that a metre of water takes away, roughly. */
export const ABSORB = { sea: [0.3, 0.085, 0.07], lake: [0.34, 0.15, 0.3] };

const v3 = (a: number[]) => `vec3(${a.map((n) => n.toFixed(3)).join(",")})`;
export const UNDERWATER_GLSL = `
uniform vec4 under; // on, level, green, light
uniform float underTime;
// Light gathered into a moving net by the waves above.
float caustic(vec2 p,float t){
  vec2 q=mod(p*1.6,6.28318)-250.,i=q;
  float c=1.;
  for(int n=0;n<3;n++){
    float s=t*(1.-3.5/float(n+1));
    i=q+vec2(cos(s-i.x)+sin(s+i.y),sin(s-i.y)+cos(s+i.x));
    c+=1./length(vec2(q.x/(sin(i.x+s)/.005),q.y/(cos(i.y+s)/.005)));
  }
  c=1.17-pow(c/3.,1.4);
  return pow(abs(c),8.);
}
vec3 submerge(vec3 c,vec3 eye,vec3 dir,float dist,bool sky,vec3 sunDir){
  float level=under.y;
  // Looking up, the water ends at the surface.
  float way=dist;
  if(dir.y>.001)way=min(way,(level-eye.y)/dir.y);
  way=clamp(way,0.,90.);
  vec3 at=eye+dir*way;
  float deep=max(level-at.y,0.);
  vec3 down=normalize(vec3(sunDir.x,max(sunDir.y,.35)*1.9,sunDir.z));
  vec3 absorb=mix(${v3(ABSORB.sea)},${v3(ABSORB.lake)},under.z);
  float net=0.;
  if(!sky&&deep>.04){
    // The waves' net, sharpest a little below them, on whatever lies there.
    vec2 projectionXZ=at.xz-down.xz/down.y*deep;
    net=caustic(projectionXZ*.62,underTime*.8)*smoothstep(0.,.5,deep)*exp(-deep*.13);
    c*=1.+net*3.4*under.w;
  }
  // Light lost on the way down to it, and on the way here.
  c*=exp(-absorb*(way+.8*deep));
  vec3 murk=mix(vec3(.018,.15,.18),vec3(.034,.082,.045),under.z)*(.24+.76*under.w);
  float mid=max(level-mix(eye.y,at.y,.5),0.);
  murk*=exp(-mid*.13)*(1.+.55*clamp(dir.y,-.8,1.));
  // Shafts: the same net, seen edge on through the haze.
  float shaft=0.,reach=min(way,14.);
  float jitter=ign(gl_FragCoord.xy);
  for(int k=0;k<6;k++){
    vec3 p=eye+dir*reach*(float(k)+jitter)/6.;
    float below=max(level-p.y,0.);
    shaft+=caustic((p.xz-down.xz/down.y*below)*.2,underTime*.35)*exp(-below*.2);
  }
  shaft*=reach/6.*.055*under.w*(1.-.6*under.z);
  return mix(murk,c,exp(-way*mix(.14,.21,under.z)))+murk*shaft*4.;
}
`;
