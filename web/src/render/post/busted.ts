import { fullscreen } from "./pass.ts";
import type { Texture, WebGLRenderer } from "three";

// Reuse the last resolved frame. The arrest stays on the GPU, including
// when a resize clears the drawing buffer during the hold.
export function createBustedPass(renderer: WebGLRenderer) {
  const uniforms = {
    source: { value: null as Texture | null },
    scale: { value: 1 },
    time: { value: 0 },
  };
  const pass = fullscreen(
    uniforms,
    `
uniform sampler2D source;
uniform float scale, time;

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
  vec3 blue = mix(vec3(.042,.094,.14), vec3(.22,.41,.59), l);
  blue = mix(blue, vec3(.73,.84,.88), smoothstep(.42,1.,l));
  blue += vec3(.34,-.26,-.22) * (a + b - e - f) * .5;
  blue = mix(blue, vec3(.10,.115,.14), .68 * edge);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy + time,
    vec2(.06711,.00584))));
  gl_FragColor = vec4(blue + (grain - .5) * .035, 1.);
}`,
  );
  return (source: Texture, seconds: number) => {
    uniforms.source.value = source;
    uniforms.time.value = seconds * 70;
    uniforms.scale.value = 1 - 0.018 * seconds;
    pass.render(renderer);
  };
}
