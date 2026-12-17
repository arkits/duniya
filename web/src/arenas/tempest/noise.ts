// Small deterministic noise + RNG helpers shared by texture and layout code.
// No three.js import.

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function hash2(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Tileable value noise: coordinates wrap every `period` cells.
export function valueNoise(
  x: number,
  y: number,
  period: number,
  seed = 0,
  tall = period, // the same along y
) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi;
  const w = (v: number, n: number) => ((v % n) + n) % n;
  const x0 = w(xi, period),
    x1 = w(xi + 1, period),
    y0 = w(yi, tall),
    y1 = w(yi + 1, tall);
  const a = hash2(x0, y0, seed),
    b = hash2(x1, y0, seed),
    c = hash2(x0, y1, seed),
    d = hash2(x1, y1, seed);
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Tileable fbm over [0,1)^2 with `base` cells on the first octave, and
// `squeeze` times as many along v.
export function fbm(
  u: number,
  v: number,
  base = 4,
  octaves = 5,
  seed = 0,
  squeeze = 1,
) {
  let sum = 0,
    amp = 0.5,
    norm = 0,
    f = base;
  for (let i = 0; i < octaves; i++) {
    sum +=
      amp * valueNoise(u * f, v * f * squeeze, f, seed + i * 17, f * squeeze);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
