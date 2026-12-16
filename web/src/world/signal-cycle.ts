// How every traffic light in the city changes. No three.js, so traffic and the
// tests share it. A signal counts from the top: 0 red, 1 amber, 2 green.

/** s, through every light and back. */
export const CYCLE = 32;

// Same 32 s cycle as MumbaiSurface.hlsl, including a second of all-red
// clearance between directions. Indices follow the lights from top to bottom.
export function signalAspect(axis: number, seconds: number) {
  const phase = (seconds + (axis === 0 ? 16 : 0)) % CYCLE;
  return phase < 12 ? 2 : phase < 15 ? 1 : 0;
}

/** The same for a shader: the light of one lens, counted from the top. */
export const SIGNAL_LIGHTS = `
vec3 signalLight(float lens,float axis,float seconds,float power){
  float phase=mod(seconds+(axis<.5?16.:0.),${CYCLE}.);
  float aspect=phase<12.?2.:phase<15.?1.:0.;
  vec3 tint=lens<.5?vec3(1.,.005,.001):lens<1.5?vec3(1.,.319,.001):vec3(0.,1.,.275);
  return power>.5&&abs(lens-aspect)<.5?tint*1.4:tint*.046+.012;
}
`;
