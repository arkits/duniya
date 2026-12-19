import { fullscreen } from "./pass.ts";
import { Vector3, type Texture, type WebGLRenderer } from "three";

// Shadows, midtones, highlights and corners: cold for an arrest, red for a death.
const BUSTED = {
  shadow: new Vector3(0.042, 0.094, 0.14),
  mid: new Vector3(0.22, 0.41, 0.59),
  high: new Vector3(0.73, 0.84, 0.88),
  corner: new Vector3(0.1, 0.115, 0.14),
};
const WASTED = {
  shadow: new Vector3(0.12, 0.012, 0.01),
  mid: new Vector3(0.6, 0.085, 0.06),
  high: new Vector3(0.93, 0.5, 0.42),
  corner: new Vector3(0.13, 0.02, 0.018),
};

// Reuse the last resolved frame. The arrest or death stays on the GPU, including
// when a resize clears the drawing buffer during the hold.
export function createBustedPass(renderer: WebGLRenderer) {
  const uniforms = {
    source: { value: null as Texture | null },
    scale: { value: 1 },
    time: { value: 0 },
    shadow: { value: BUSTED.shadow },
    mid: { value: BUSTED.mid },
    high: { value: BUSTED.high },
    corner: { value: BUSTED.corner },
  };
  const pass = fullscreen(
    uniforms,
    `
uniform sampler2D source;
uniform float scale, time;
uniform vec3 shadow, mid, high, corner;

float lightAt(vec2 uv) {
  return dot(texture2D(source, uv).rgb, vec3(.24, .66, .10));
}
void main() {
  vec2 d = v - .5;
  vec2 uv = .5 + d * scale;
  float edge = smoothstep(.012, .34, dot(d, d));
  // Radial defocus and a red/cyan split, strongest at the corners.
  vec2 shift = d * (.001 + .012 * edge);
  float a = lightAt(uv - shift);
  float b = lightAt(uv - shift * .5);
  float c = lightAt(uv);
  float e = lightAt(uv + shift * .5);
  float f = lightAt(uv + shift);
  float l = (a + b + c + e + f) * .2;
  vec3 tint = mix(shadow, mid, l);
  tint = mix(tint, high, smoothstep(.42,1.,l));
  tint += vec3(.34,-.26,-.22) * (a + b - e - f) * .5;
  tint = mix(tint, corner, .68 * edge);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy + time,
    vec2(.06711,.00584))));
  gl_FragColor = vec4(tint + (grain - .5) * .035, 1.);
}`,
  );
  return (source: Texture, seconds: number, wasted: boolean) => {
    const { shadow, mid, high, corner } = wasted ? WASTED : BUSTED;
    uniforms.shadow.value = shadow;
    uniforms.mid.value = mid;
    uniforms.high.value = high;
    uniforms.corner.value = corner;
    uniforms.source.value = source;
    uniforms.time.value = seconds * 70;
    uniforms.scale.value = 1 - 0.018 * seconds;
    pass.render(renderer);
  };
}
