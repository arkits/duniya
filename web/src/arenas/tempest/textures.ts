// Generated PBR textures for the Tempest arena (no image files needed).
// Each builder returns tileable maps: base colour (sRGB), roughness (G),
// normal, and for the promenade a puddle mask shared with the reflector.
import * as T from "three";
import { fbm, rng, smoothstep } from "./noise.ts";

function dataTexture(data: Uint8Array, size: number, srgb = false) {
  const t = new T.DataTexture(data, size, size, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Normal map from a height field (tileable central differences).
function normalsFrom(height: Float32Array, size: number, strength: number) {
  const out = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) =>
    height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out[i] = (-dx / l) * 127 + 128;
      out[i + 1] = (dy / l) * 127 + 128;
      out[i + 2] = (1 / l) * 127 + 128;
      out[i + 3] = 255;
    }
  return out;
}

// Draw a jagged crack as a random walk into a height/darkness field.
function crack(
  field: Float32Array,
  size: number,
  r: () => number,
  x: number,
  y: number,
  steps: number,
  width: number,
) {
  let a = r() * Math.PI * 2;
  for (let s = 0; s < steps; s++) {
    a += (r() - 0.5) * 0.9;
    x += Math.cos(a) * 1.4;
    y += Math.sin(a) * 1.4;
    const w = width * (1 - s / steps) + 0.6;
    for (let oy = -2; oy <= 2; oy++)
      for (let ox = -2; ox <= 2; ox++) {
        const d = Math.hypot(ox, oy);
        if (d > w) continue;
        const i =
          ((((Math.round(y) + oy) % size) + size) % size) * size +
          ((((Math.round(x) + ox) % size) + size) % size);
        field[i] = Math.max(field[i], 1 - d / (w + 0.5));
      }
    if (r() < 0.02 && steps - s > 20)
      crack(field, size, r, x, y, (steps - s) >> 1, w * 0.6);
  }
}

// Cracked, rain-soaked concrete promenade with slab joints and puddles.
// Tile = 12 m; slabs 3 m square.
export function promenadeMaps(size = 1024) {
  const r = rng(21);
  const cracks = new Float32Array(size * size);
  for (let i = 0; i < 26; i++)
    crack(cracks, size, r, r() * size, r() * size, 60 + r() * 160, 1.6);
  const albedo = new Uint8Array(size * size * 4),
    rough = new Uint8Array(size * size * 4),
    wet = new Uint8Array(size * size * 4),
    height = new Float32Array(size * size);
  const slab = size / 4;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size,
        i = y * size + x;
      const n = fbm(u, v, 6, 5, 1);
      const grit = fbm(u, v, 64, 2, 9);
      const stain = fbm(u, v, 3, 4, 4);
      // slab joints
      const jx = Math.min(x % slab, slab - (x % slab)),
        jy = Math.min(y % slab, slab - (y % slab));
      const joint = 1 - smoothstep(0.5, 2.5, Math.min(jx, jy));
      // per-slab tone and tilt so puddles collect on some slabs
      const sx = Math.floor(x / slab),
        sy = Math.floor(y / slab);
      const tone = fbm((sx + 0.5) / 4, (sy + 0.5) / 4, 4, 1, 33);
      const c = cracks[i];
      // puddles: low areas of a broad noise, biased per slab
      const pool = smoothstep(
        0.52,
        0.6,
        fbm(u, v, 3, 4, 7) + (tone - 0.5) * 0.18 + joint * 0.06,
      );
      const h = n * 0.6 + grit * 0.25 - joint * 0.6 - c * 0.8;
      height[i] = h * (1 - pool * 0.92);
      let g = 40 + n * 40 + grit * 20 + (tone - 0.5) * 24 - stain * 20;
      g *= 1 - 0.55 * joint - 0.7 * c;
      g *= 1 - 0.35 * pool; // standing water darkens
      const k = i * 4;
      albedo[k] = g * 0.98;
      albedo[k + 1] = g * 0.96;
      albedo[k + 2] = g * 0.93;
      albedo[k + 3] = 255;
      const ro = 0.42 + grit * 0.18 + c * 0.2 - pool * 0.4;
      rough[k] = 255;
      rough[k + 1] = Math.max(0.04, Math.min(1, ro)) * 255;
      rough[k + 2] = 255;
      rough[k + 3] = 255;
      wet[k] = wet[k + 1] = wet[k + 2] = pool * 255;
      wet[k + 3] = 255;
    }
  return {
    map: dataTexture(albedo, size, true),
    roughnessMap: dataTexture(rough, size),
    normalMap: dataTexture(normalsFrom(height, size, 3.2), size),
    wet: dataTexture(wet, size),
    tile: 12,
  };
}

// Weathered sea-wall / tetrapod concrete: mottled, streaked, algae at the foot.
export function concreteMaps(size = 512, seed = 2) {
  const albedo = new Uint8Array(size * size * 4),
    rough = new Uint8Array(size * size * 4),
    height = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size,
        i = y * size + x,
        k = i * 4;
      const n = fbm(u, v, 5, 5, seed);
      const pits = fbm(u, v, 48, 2, seed + 3);
      const streak = fbm(u * 0.25, v * 4, 8, 3, seed + 5);
      const g = 88 + n * 70 - streak * 40 - (pits > 0.7 ? 40 : 0);
      albedo[k] = g * 0.95;
      albedo[k + 1] = g * 0.97;
      albedo[k + 2] = g * 0.96;
      albedo[k + 3] = 255;
      rough[k] = rough[k + 2] = rough[k + 3] = 255;
      rough[k + 1] = (0.55 + pits * 0.3 - streak * 0.2) * 255;
      height[i] = n * 0.7 + pits * 0.3 - (pits > 0.7 ? 0.4 : 0);
    }
  return {
    map: dataTexture(albedo, size, true),
    roughnessMap: dataTexture(rough, size),
    normalMap: dataTexture(normalsFrom(height, size, 2.2), size),
  };
}

// Fine airborne drops in red, a separate soft mist envelope in alpha.
export function sprayTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const r = rng(129);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5,
        v = y / size - 0.5;
      const d = Math.hypot(u, v) * 2;
      const n = fbm(x / size, y / size, 4, 5, 8);
      const fine = fbm(x / size, y / size, 16, 3, 12);
      const a =
        Math.max(0, 1 - d) ** 1.4 *
        smoothstep(0.35, 0.8, n + 0.3 * (1 - d)) *
        (0.45 + 0.75 * fine);
      const k = (y * size + x) * 4;
      const density = Math.max(0, 1 - d) * smoothstep(0.23, 0.71, n);
      data[k] = r() < density * 0.29 ? 255 : 0;
      data[k + 3] = Math.min(255, a * 260);
    }
  const t = dataTexture(data, size);
  t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  return t;
}
