// [overall fullness, shoulder breadth, hips/seat, abdominal fullness].
// Keep the proportions separate from height and from the animation state.
const profiles = {
  slim: [-0.89, -0.66, -0.54, -0.58],
  average: [0, 0, 0, 0],
  athletic: [0.11, 1.19, -0.15, -0.54],
  curvy: [0.32, -0.18, 1.2, 0.08],
  stocky: [0.71, 0.85, 0.35, 0.34],
  round: [0.44, -0.19, 0.19, 1.36],
  heavy: [1.16, 0.29, 0.76, 1.07],
};
export const BODY_TYPES = Object.keys(profiles);

export function pickBodyType(roll: number) {
  if (roll < 0.17) return "slim";
  if (roll < 0.46) return "average";
  if (roll < 0.58) return "athletic";
  if (roll < 0.7) return "curvy";
  if (roll < 0.81) return "stocky";
  if (roll < 0.9) return "round";
  return "heavy";
}

export function bodyBuild(type: string, seed: number, child = false) {
  if (!Object.hasOwn(profiles, type))
    throw new RangeError("Unknown body type " + type);
  let state = Math.floor(seed * 4294967296);
  return profiles[type as keyof typeof profiles].map((value) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const variation = seed == null ? 0 : (state / 4294967296 - 0.5) * 0.32;
    return (value + variation) * (child ? 0.36 : 1);
  });
}

// Approximate the widest part for passing space, including forward clearance.
export function bodyRadius(
  [mass, shoulders, hips, belly]: readonly number[],
  child?: boolean,
) {
  return (
    (child ? 0.22 : 0.28) +
    0.035 * mass +
    Math.max(0.035 * shoulders, 0.032 * hips, 0.037 * belly)
  );
}

// Relative heights of the landmarks are shared by both crowd scans and
// the Fort rig. Keep the soles planted and taper into the original neck.
// Use the same function on the surface, outer layers, and depth pass.
export const BODY_FIT = `
vec2 bodyDelta(vec3 rest,float stature,vec4 build){
 float h=rest.y/stature;
 float mass=build.x, shoulders=build.y, hips=build.z, belly=build.w;
 float thigh=smoothstep(.22,.47,h);
 float waist=smoothstep(.463,.622,h);
 float chest=smoothstep(.574,.766,h);
 float neck=smoothstep(.792,.878,h);
 float fade=smoothstep(.08,.22,h)*(1.-neck);
 float width=mix(.127*mass,.202*mass+.143*hips,thigh);
 width=mix(width,.234*mass+.137*belly,waist);
 width=mix(width,.126*mass+.146*shoulders,chest);
 // Widen the stance only slightly. At the sides, carry hands away from
 // the waist without stretching fingers by the full scale of the torso.
 float outer=smoothstep(.15,.203,abs(rest.x))*smoothstep(.38,.482,h);
 float reach=.191*mass+.105*max(hips,belly)+.038*shoulders;
 width=mix(width,mix(reach,.13*mass+.147*shoulders,smoothstep(.48,.801,h)),outer);
 float x=clamp(rest.x,-.239,.239);
 float depth=mix(.157*mass,.213*mass+.077*hips,thigh);
 depth=mix(depth,.18*mass+.106*belly,waist);
 depth=mix(depth,.158*mass+.115*shoulders,chest);
 depth=mix(depth,.14*mass,outer);
 float abdomen=smoothstep(.407,.619,h)*(1.-smoothstep(.599,.783,h));
 float front=smoothstep(.005,.128,rest.z)*(1.-outer);
 float seat=smoothstep(.31,.493,h)*(1.-waist)*smoothstep(.02,.12,-rest.z);
 float z=clamp(rest.z,-.145,.173)*depth+.043*belly*abdomen*front-.023*hips*seat;
 return vec2(x*width,z)*fade;
}
`;
