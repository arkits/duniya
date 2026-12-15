// Physically based bloom: a mip chain of 13-tap downsamples (Karis average on
// the first to stop fireflies) and 3x3 tent upsamples added back up the chain
// (Jimenez, "Next Generation Post Processing in Call of Duty"). The composite
// mixes the half-resolution result in with a small weight, like UE's
// "Bloom Intensity" with the standard (non-FFT) method.
import * as T from "three";
import { fullscreen, target } from "./pass.ts";

const LEVELS = { low: 4, high: 5 };

export function createBloom(
  renderer: T.WebGLRenderer,
  { quality = "high" } = {},
) {
  const levels = LEVELS[quality as keyof typeof LEVELS] ?? LEVELS.high;
  const mips = Array.from({ length: levels }, () => target());
  const source = { value: null as T.Texture | null },
    texel = { value: new T.Vector2() },
    first = { value: 1 },
    spread = { value: 1 };

  const down = fullscreen(
    { source, texel, first },
    `
uniform sampler2D source;uniform vec2 texel;uniform float first;
vec3 s(float x,float y){return min(texture2D(source,v+texel*vec2(x,y)).rgb,vec3(48.));}
float karis(vec3 c){return 1./(1.+dot(c,vec3(.2126,.7152,.0722))*first);}
void main(){
  vec3 a=s(-2.,2.),b=s(0.,2.),c=s(2.,2.),d=s(-2.,0.),e=s(0.,0.),f=s(2.,0.),
       g=s(-2.,-2.),h=s(0.,-2.),i=s(2.,-2.),j=s(-1.,1.),k=s(1.,1.),l=s(-1.,-1.),m=s(1.,-1.);
  // five overlapping 2x2 boxes, weighted; Karis-weighted on the first level
  vec3 g0=(j+k+l+m)*.25,g1=(a+b+d+e)*.25,g2=(b+c+e+f)*.25,g3=(d+e+g+h)*.25,g4=(e+f+h+i)*.25;
  float w0=.5*karis(g0),w1=.125*karis(g1),w2=.125*karis(g2),w3=.125*karis(g3),w4=.125*karis(g4);
  vec3 o=(g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4);
  gl_FragColor=vec4(o,1.);
}`,
  );
  const up = fullscreen(
    { source, texel, spread },
    `
uniform sampler2D source;uniform vec2 texel;uniform float spread;
vec3 s(float x,float y){return texture2D(source,v+texel*spread*vec2(x,y)).rgb;}
void main(){
  vec3 o=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.
        +s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.);
  gl_FragColor=vec4(o/16.,1.);
}`,
    {
      blending: T.CustomBlending,
      blendEquation: T.AddEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      transparent: true,
    },
  );

  function setSize(w: number, h: number) {
    mips.forEach((m, i) =>
      m.setSize(
        Math.max(1, Math.ceil(w / 2 ** (i + 1))),
        Math.max(1, Math.ceil(h / 2 ** (i + 1))),
      ),
    );
  }

  /** Downsample `input` (full-res HDR) through the chain and back up. */
  function render(input: T.Texture) {
    let src = input,
      w = (input.image as ImageData).width,
      h = (input.image as ImageData).height;
    for (let i = 0; i < levels; i++) {
      source.value = src;
      texel.value.set(1 / w, 1 / h);
      first.value = i === 0 ? 1 : 0;
      renderer.setRenderTarget(mips[i]);
      down.render(renderer);
      src = mips[i].texture;
      w = mips[i].width;
      h = mips[i].height;
    }
    for (let i = levels - 1; i > 0; i--) {
      source.value = mips[i].texture;
      texel.value.set(1 / mips[i].width, 1 / mips[i].height);
      renderer.setRenderTarget(mips[i - 1]);
      up.render(renderer);
    }
    // Normalise: each level contributed once on top of level 0.
    return mips[0].texture;
  }

  return { texture: mips[0].texture, levels, setSize, render };
}
