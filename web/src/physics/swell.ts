// The long waves that run over open water whether or not anything disturbs it.
// The same four trains move the drawn surface (GLSL) and whatever floats on it
// (JavaScript), so a swimmer rides the wave they can see.

/** One wave train: which way it runs, how long it is and how high. */
interface Train {
  kx: number; // rad/m
  kz: number;
  w: number; // rad/s
  a: number; // m, crest above still water
}

const G = 9.81;
// Deep-water dispersion: longer waves travel faster.
const train = (length: number, heading: number, a: number): Train => {
  const k = (2 * Math.PI) / length;
  return {
    kx: k * Math.cos(heading),
    kz: k * Math.sin(heading),
    w: Math.sqrt(G * k),
    a,
  };
};
// Rolling in from the west, spread a little so the crests break up.
export const TRAINS: readonly Train[] = Object.freeze([
  train(11.3, 0.16, 0.052),
  train(6.7, -0.42, 0.034),
  train(4.1, 0.71, 0.017),
  train(2.6, -0.95, 0.009),
]);

/** A pond has no fetch to build waves over. `level` is its still surface. */
export const swellScale = (level: number) => (level > -1 ? 0.16 : 1);

/** Waves die out over the last of the depth, m. */
export function shoal(depth: number) {
  const t = Math.min(1, Math.max(0, (depth - 0.15) / 1.6));
  return t * t * (3 - 2 * t);
}

/** Height above still water, before swellScale() and shoal(). */
export function swell(x: number, z: number, t: number) {
  let y = 0;
  for (const { kx, kz, w, a } of TRAINS)
    y += a * Math.sin(kx * x + kz * z - w * t);
  return y;
}

const f = (n: number) => n.toFixed(5);
/** vec3 swell(vec2 p, float t, float fp): height, then its two slopes. */
export const SWELL_GLSL = `
float swellScale(float level){return level>-1.?.16:1.;}
float shoal(float depth){return smoothstep(.15,1.75,depth);}
vec3 swell(vec2 p,float t,float fp){
  vec3 s=vec3(0.);float a,c;
${TRAINS.map(
  ({ kx, kz, w, a }) =>
    // A train shorter than a few pixels only shimmers.
    `  a=${f(a)}*(1.-smoothstep(.12,.45,fp*${f(Math.hypot(kx, kz) / (2 * Math.PI))}));c=${f(kx)}*p.x+${f(kz)}*p.y-${f(w)}*t;
  s+=a*vec3(sin(c),${f(kx)}*cos(c),${f(kz)}*cos(c));`,
).join("\n")}
  return s;
}`;
