// Generated PBR textures for the temple: weathered rock-cut stone, carved
// relief panels and wet floor. Everything is drawn on canvases at load time
// from seeded noise, so no image files ship with the arena.
import * as T from "three";
import { rng } from "./layout.js";

function makeNoise(seed) {
  const r = rng(seed),
    N = 256,
    perm = new Uint8Array(N * 2),
    val = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    perm[i] = i;
    val[i] = r();
  }
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < N; i++) perm[i + N] = perm[i];
  const fade = (t) => t * t * (3 - 2 * t);
  // Tileable value noise with period p.
  return function noise(x, y, p = 256) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      fx = fade(x - xi),
      fy = fade(y - yi);
    const h = (a, b) =>
      val[perm[((((a % p) + p) % p) & 255) + perm[(((b % p) + p) % p) & 255]]];
    const a = h(xi, yi),
      b = h(xi + 1, yi),
      c = h(xi, yi + 1),
      d = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function fbm(noise, x, y, oct, period) {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x * f, y * f, period * f);
    a *= 0.5;
    f *= 2;
  }
  return s;
}

function canvas(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}

function texture(c, srgb, repeat = true) {
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Normal map (tangent space) from a height array. */
function normalFrom(height, size, strength) {
  const c = canvas(size),
    ctx = c.getContext("2d"),
    img = ctx.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength,
        dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1),
        i = (y * size + x) * 4;
      img.data[i] = (-dx / l) * 127.5 + 127.5;
      img.data[i + 1] = (dy / l) * 127.5 + 127.5;
      img.data[i + 2] = (1 / l) * 127.5 + 127.5;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;

/**
 * Weathered rock-cut stone: blotchy warm basalt-sandstone, chisel marks,
 * cracks, mineral streaks and a hint of damp moss.
 */
export function stoneTextures(size = 512, seed = 11, opts = {}) {
  const noise = makeNoise(seed),
    noise2 = makeNoise(seed + 7);
  const height = new Float32Array(size * size);
  const color = canvas(size),
    rough = canvas(size);
  const ci = color.getContext("2d").createImageData(size, size),
    ri = rough.getContext("2d").createImageData(size, size);
  const base = opts.base ?? [0.38, 0.34, 0.3],
    dark = opts.dark ?? [0.16, 0.14, 0.12],
    moss = [0.2, 0.24, 0.13];
  const P = 8; // noise period in cells across the tile
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * P,
        v = (y / size) * P;
      const big = fbm(noise, u * 0.5, v * 0.5, 4, P / 2);
      const fine = fbm(noise2, u * 4, v * 4, 3, P * 4);
      // Cracks: thin valleys of ridged noise.
      const rid = Math.abs(fbm(noise2, u + 3, v, 4, P) - 0.5);
      const crack = 1 - clamp01(rid / 0.03);
      // Horizontal chisel marks.
      const chisel = 0.5 + 0.5 * Math.sin(v * 22 + fine * 6);
      const h = big * 0.6 + fine * 0.3 + chisel * 0.06 - crack * 0.35;
      height[y * size + x] = h;
      const t = clamp01(big * 1.3 - 0.15 + (fine - 0.5) * 0.4);
      const m =
        clamp01((fbm(noise, u + 9, v + 2, 3, P) - 0.58) * 5) *
        (opts.moss ?? 0.4);
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) {
        let c = mix(dark[k], base[k], t);
        c = mix(c, moss[k], m);
        c *= 1 - crack * 0.55;
        ci.data[i + k] = Math.pow(clamp01(c), 1 / 2.2) * 255;
      }
      ci.data[i + 3] = 255;
      const r = clamp01(0.82 - fine * 0.2 + crack * 0.1 - m * 0.2);
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = r * 255;
      ri.data[i + 3] = 255;
    }
  color.getContext("2d").putImageData(ci, 0, 0);
  rough.getContext("2d").putImageData(ri, 0, 0);
  return {
    map: texture(color, true),
    roughnessMap: texture(rough, false),
    normalMap: texture(normalFrom(height, size, opts.bump ?? 7), false),
  };
}

/**
 * Carved pillar panel: bead-and-reel borders, a lotus band, an arched niche
 * with a seated figure, and scrollwork. Drawn as a height field in 2D, then
 * shaded into albedo (recesses darkened) and a normal map.
 */
export function carvingTextures(size = 512, seed = 3) {
  const c = canvas(size),
    g = c.getContext("2d");
  const s = size / 512;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, size, size);
  g.save();
  g.scale(s, s);
  const raised = "#c8c8c8",
    sunk = "#3a3a3a";
  // Border frames.
  g.strokeStyle = raised;
  g.lineWidth = 14;
  g.strokeRect(14, 14, 484, 484);
  g.strokeStyle = sunk;
  g.lineWidth = 6;
  g.strokeRect(30, 30, 452, 452);
  // Bead rows top and bottom.
  g.fillStyle = raised;
  for (let x = 44; x < 470; x += 22)
    for (const y of [48, 464]) {
      g.beginPath();
      g.ellipse(x + 11, y, 8, 6, 0, 0, Math.PI * 2);
      g.fill();
    }
  // Lotus petal band.
  for (let x = 40; x < 480; x += 36) {
    g.fillStyle = raised;
    g.beginPath();
    g.moveTo(x, 420);
    g.quadraticCurveTo(x + 18, 360, x + 36, 420);
    g.fill();
    g.fillStyle = sunk;
    g.beginPath();
    g.moveTo(x + 10, 418);
    g.quadraticCurveTo(x + 18, 386, x + 26, 418);
    g.fill();
  }
  // Niche with arch.
  g.fillStyle = sunk;
  g.beginPath();
  g.moveTo(130, 350);
  g.lineTo(130, 170);
  g.quadraticCurveTo(256, 60, 382, 170);
  g.lineTo(382, 350);
  g.closePath();
  g.fill();
  g.strokeStyle = raised;
  g.lineWidth = 12;
  g.stroke();
  // Seated figure in the niche.
  g.fillStyle = "#b4b4b4";
  g.beginPath();
  g.ellipse(256, 168, 24, 30, 0, 0, Math.PI * 2); // head
  g.fill();
  g.beginPath();
  g.moveTo(232, 150);
  g.lineTo(256, 108);
  g.lineTo(280, 150);
  g.fill(); // crown
  g.beginPath();
  g.moveTo(214, 205);
  g.quadraticCurveTo(256, 190, 298, 205);
  g.lineTo(306, 290);
  g.lineTo(206, 290);
  g.closePath();
  g.fill(); // torso
  g.beginPath();
  g.ellipse(256, 312, 86, 26, 0, 0, Math.PI * 2);
  g.fill(); // crossed legs
  g.lineWidth = 16;
  g.strokeStyle = "#b4b4b4";
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.moveTo(256 + sx * 40, 212);
    g.quadraticCurveTo(256 + sx * 78, 250, 256 + sx * 34, 286);
    g.stroke(); // arms
    g.beginPath();
    g.moveTo(256 + sx * 40, 214);
    g.quadraticCurveTo(256 + sx * 96, 190, 256 + sx * 92, 140);
    g.stroke(); // raised second arms
  }
  // Scroll rosettes in the spandrels.
  g.lineWidth = 6;
  g.strokeStyle = raised;
  for (const [x, y] of [
    [78, 110],
    [434, 110],
    [78, 260],
    [434, 260],
  ]) {
    for (let r = 26; r > 4; r -= 9) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.restore();
  // Soften to a sculpted height field.
  const soft = canvas(size),
    sg = soft.getContext("2d");
  sg.filter = `blur(${2.2 * s}px)`;
  sg.drawImage(c, 0, 0);
  const data = sg.getImageData(0, 0, size, size).data;
  const noise = makeNoise(seed);
  const height = new Float32Array(size * size);
  const color = canvas(size),
    ci = color.getContext("2d").createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const n = fbm(noise, (x / size) * 16, (y / size) * 16, 4, 16);
      const h = data[i * 4] / 255;
      height[i] = h * 2.2 + n * 0.35;
      const ao = clamp01(0.35 + h * 0.9);
      const tone = 0.75 + n * 0.5;
      const rgb = [0.4, 0.35, 0.3];
      for (let k = 0; k < 3; k++)
        ci.data[i * 4 + k] =
          Math.pow(clamp01(rgb[k] * tone * ao), 1 / 2.2) * 255;
      ci.data[i * 4 + 3] = 255;
    }
  color.getContext("2d").putImageData(ci, 0, 0);
  return {
    map: texture(color, true, false),
    normalMap: texture(normalFrom(height, size, 9), false, false),
  };
}

/** Soft round sprite used by particles and glows. */
export function glowTexture(size = 64) {
  const c = canvas(size),
    g = c.getContext("2d"),
    grad = g.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2,
    );
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.5)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return texture(c, false, false);
}
