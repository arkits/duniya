// Per-location look: aerial haze, bloom and colour grade as plain data.
// No three.js import so the values can be unit tested and copied into an
// Unreal post-process volume per district (names follow UE where possible:
// exposure compensation in EV, white balance in Kelvin, contrast, saturation,
// lift/gamma/gain, exponential height fog with directional inscattering).
// Colours are sRGB hex like an artist would pick them; the film converts them.

export const GRADES = Object.freeze({
  // Sunlit sandstone stays warm. Keep the asphalt and shaded fabrics neutral.
  fort: {
    exposure: 0.23,
    whiteTemp: 6560,
    tint: 0.0,
    contrast: 1.035,
    saturation: 0.84,
    lift: [0.014, 0.019, 0.025],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.0, 1.01, 1.028],
    shadowTint: 0x2b3440,
    highlightTint: 0xffe6ca,
    haze: {
      color: 0xd8c8b0,
      sun: 0xffc78f,
      density: 0.00114,
      falloff: 0.04,
      start: 52,
      sunPower: 6,
      opacity: 0.75,
    },
    bloom: 0.05,
  },

  // A light veil behind the bridge pylons keeps the coastal skyline legible.
  bridge: {
    exposure: 0.14,
    whiteTemp: 6750,
    tint: 0.0,
    contrast: 1.04,
    saturation: 0.96,
    lift: [0.012, 0.012, 0.016],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.03, 1.01, 0.97],
    shadowTint: 0x39404a,
    highlightTint: 0xffe2bd,
    haze: {
      color: 0xd9d5cb,
      sun: 0xffd29c,
      density: 0.00084,
      falloff: 0.012,
      start: 99,
      sunPower: 5,
      opacity: 0.85,
    },
    bloom: 0.065,
  },

  // Purple-blue dusk with orange lamps: cool shade, warm highlights.
  night: {
    exposure: 0.11,
    whiteTemp: 6500,
    tint: 0.0,
    contrast: 1.045,
    saturation: 0.8,
    lift: [0.016, 0.016, 0.019],
    gamma: [1.0, 1.0, 1.02],
    gain: [1.01, 1.015, 0.97],
    shadowTint: 0x28283a,
    highlightTint: 0xffb066,
    haze: {
      color: 0x6c5670,
      sun: 0xff8a5a,
      density: 0.00116,
      falloff: 0.04,
      start: 45,
      sunPower: 4,
      opacity: 0.6,
    },
    bloom: 0.1,
  },

  // The hour before sunset on the west coast: amber haze, long shadows.
  golden: {
    exposure: 0.17,
    whiteTemp: 6950,
    tint: 0.01,
    contrast: 1.06,
    saturation: 0.9,
    lift: [0.016, 0.013, 0.016],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.02, 1.0, 0.97],
    shadowTint: 0x353446,
    highlightTint: 0xffcf94,
    haze: {
      color: 0xe0b48a,
      sun: 0xff9a4e,
      density: 0.0009,
      falloff: 0.02,
      start: 70,
      sunPower: 5,
      opacity: 0.8,
    },
    bloom: 0.085,
  },

  // Just after sunset at Powai Lake: rose and slate, with the lamps lit.
  dusk: {
    exposure: 0.2,
    whiteTemp: 6350,
    tint: 0.02,
    contrast: 1.05,
    saturation: 0.94,
    lift: [0.015, 0.015, 0.021],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.0, 0.99, 1.01],
    shadowTint: 0x2f3550,
    highlightTint: 0xffd0b0,
    haze: {
      color: 0xb3a0a8,
      sun: 0xe0a08c,
      density: 0.0008,
      falloff: 0.02,
      start: 80,
      sunPower: 3,
      opacity: 0.7,
    },
    bloom: 0.11,
  },

  // Hazy warm harbour light around the Gateway.
  harbour: {
    exposure: 0.08,
    whiteTemp: 6675,
    tint: 0.0,
    contrast: 1.06,
    saturation: 0.88,
    lift: [0.01, 0.01, 0.013],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.015, 1.0, 0.98],
    shadowTint: 0x353845,
    highlightTint: 0xffcf95,
    haze: {
      color: 0xd9cbb4,
      sun: 0xffc48a,
      density: 0.00097,
      falloff: 0.025,
      start: 62,
      sunPower: 5,
      opacity: 0.8,
    },
    bloom: 0.055,
  },
});

// Lens settings shared by all locations (UE: Vignette, Grain, Chromatic
// Aberration, and r.Tonemapper.Sharpen).
export const LENS = Object.freeze({
  vignette: 0.22,
  grain: 0.9, // in 8-bit steps
  aberration: 0.00038,
  // Kept low: sharpening amplifies sub-pixel crawl on cables and window grids.
  sharpen: 0.08,
});

/**
 * Location weights from the atmosphere's blend factors (each 0..1).
 * night = Chowpatty dusk, bridge = Sea Link, harbour = Gateway; Fort is the
 * remainder. The weights always sum to 1.
 */
export function zoneWeights({
  night = 0,
  bridge = 0,
  harbour = 0,
  golden = 0,
  dusk = 0,
} = {}) {
  const n = clamp01(night),
    b = clamp01(bridge) * (1 - n),
    h = clamp01(harbour) * (1 - clamp01(bridge)) * (1 - n);
  // Only used on the streamed map, where the others are zero.
  const g = clamp01(golden) * (1 - n - b - h);
  return {
    night: n,
    bridge: b,
    harbour: h,
    golden: g * (1 - clamp01(dusk)),
    dusk: g * clamp01(dusk),
    fort: Math.max(0, 1 - n - b - h - g),
  };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** sRGB hex -> linear [r,g,b]. */
export function hexToLinear(hex: number) {
  return [16, 8, 0].map((s) => {
    const c = ((hex >> s) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

/**
 * White balance gains, like a camera's white balance setting (and UE's
 * WhiteTemp): above 6500 K the image warms, below it cools. `tint` > 0 adds
 * magenta. Gains are normalised to keep luminance roughly constant.
 */
export function whiteBalance(kelvin = 6500, tint = 0) {
  const t = (kelvin - 6500) / 1000; // + warms
  const g = [1 + 0.085 * t, 1 - 0.006 * t - 0.04 * tint, 1 - 0.115 * t];
  g[0] += 0.02 * tint;
  g[2] += 0.02 * tint;
  const lum = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  return g.map((x) => x / lum);
}

/** Weighted blend of the grades (colours blended in linear space). */
export function blendGrades(
  weights:
    | { storm: number }
    | { temple: number }
    | ReturnType<typeof zoneWeights>,
  grades = GRADES as Record<string, any>,
) {
  const out = {
    exposure: 0,
    wb: [0, 0, 0],
    contrast: 0,
    saturation: 0,
    lift: [0, 0, 0],
    gamma: [0, 0, 0],
    gain: [0, 0, 0],
    shadowTint: [0, 0, 0],
    highlightTint: [0, 0, 0],
    hazeColor: [0, 0, 0],
    hazeSun: [0, 0, 0],
    density: 0,
    falloff: 0,
    start: 0,
    sunPower: 0,
    opacity: 0,
    bloom: 0,
  };
  const add3 = (a: number[], b: number[], w: number) =>
    a.forEach((_, i) => (a[i] += b[i] * w));
  for (const [key, w] of Object.entries(weights)) {
    const g = grades[key];
    if (!g || !w) continue;
    out.exposure += g.exposure * w;
    add3(out.wb, whiteBalance(g.whiteTemp, g.tint), w);
    out.contrast += g.contrast * w;
    out.saturation += g.saturation * w;
    add3(out.lift, g.lift, w);
    add3(out.gamma, g.gamma, w);
    add3(out.gain, g.gain, w);
    add3(out.shadowTint, hexToLinear(g.shadowTint), w);
    add3(out.highlightTint, hexToLinear(g.highlightTint), w);
    add3(out.hazeColor, hexToLinear(g.haze.color), w);
    add3(out.hazeSun, hexToLinear(g.haze.sun), w);
    out.density += g.haze.density * w;
    out.falloff += g.haze.falloff * w;
    out.start += g.haze.start * w;
    out.sunPower += g.haze.sunPower * w;
    out.opacity += g.haze.opacity * w;
    out.bloom += g.bloom * w;
  }
  return out;
}
