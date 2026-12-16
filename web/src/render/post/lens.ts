// Final display pass: contrast-adaptive sharpening, lateral chromatic
// aberration that grows toward the frame edge, and fine animated grain
// (also dithers 8-bit banding in skies). Driving fast streaks the edges of the
// frame away from its centre. UE: Tonemapper Sharpen, Chromatic
// Aberration, Film Grain.
import * as T from "three";
import { fullscreen } from "./pass.ts";

export function createLens(
  renderer: T.WebGLRenderer,
  { quality = "high", lens }: { quality?: string; lens?: any } = {},
) {
  const u = {
    source: { value: null as T.Texture | null },
    pixel: { value: new T.Vector2() },
    sharpen: { value: quality === "high" ? lens.sharpen : 0 },
    aberration: { value: quality === "high" ? lens.aberration : 0 },
    grain: { value: lens.grain / 255 },
    time: { value: 0 },
    rush: { value: 0 },
  };
  const pass = fullscreen(
    u,
    `
uniform sampler2D source;uniform vec2 pixel;uniform float sharpen,aberration,grain,time,rush;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  vec3 c=texture2D(source,v).rgb;
  if(sharpen>0.){
    vec3 n=texture2D(source,v+vec2(0.,pixel.y)).rgb,s=texture2D(source,v-vec2(0.,pixel.y)).rgb,
         e=texture2D(source,v+vec2(pixel.x,0.)).rgb,w=texture2D(source,v-vec2(pixel.x,0.)).rgb;
    vec3 mn=min(c,min(min(n,s),min(e,w))),mx=max(c,max(max(n,s),max(e,w)));
    // CAS-style: sharpen less where local contrast is already high
    vec3 amp=sqrt(clamp(min(mn,1.-mx)/max(mx,1e-3),0.,1.));
    vec3 wgt=-amp*sharpen*.2;
    c=clamp((c+(n+s+e+w)*wgt)/(1.+4.*wgt),0.,1.);
  }
  if(aberration>0.){
    vec2 d=v-.5;
    vec2 off=d*dot(d,d)*aberration*8.;
    c.r=mix(c.r,texture2D(source,v-off).r,.85);
    c.b=mix(c.b,texture2D(source,v+off).b,.85);
  }
  if(rush>0.){
    vec2 d=v-.5;
    float streak=rush*smoothstep(.2,.7,length(d));
    if(streak>.01){
      float jitter=ign(gl_FragCoord.xy+fract(time)*vec2(71.,113.));
      vec3 sum=vec3(0.);
      for(int i=0;i<7;i++)sum+=texture2D(source,v-d*streak*.085*(float(i)+jitter)/7.).rgb;
      c=mix(c,sum/7.,min(1.,streak*5.));
    }
  }
  c+=(ign(gl_FragCoord.xy+fract(time)*vec2(113.,71.))-.5)*grain;
  gl_FragColor=vec4(c,1.);
}`,
  );
  return {
    /** Temporal anti-aliasing softens the picture more than FXAA does. */
    set sharpen(amount: number) {
      u.sharpen.value = quality === "high" ? amount : 0;
    },
    /** 0..1, how strongly speed streaks the edges. */
    set rush(amount: number) {
      u.rush.value = amount;
    },
    render(input: T.Texture, width: number, height: number) {
      u.source.value = input;
      u.pixel.value.set(1 / width, 1 / height);
      u.time.value = (performance.now() * 0.001) % 1000;
      pass.render(renderer);
    },
  };
}
