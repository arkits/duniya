// Canvas-generated PBR textures for the mill: wet concrete, peeling plaster
// over brick, rusted steel, corrugated sheeting, grimy window grids and an
// overcast sky. Deterministic (seeded) so every load looks the same.
import * as T from "three";
import { HALL, FIRES, wetness } from "./layout.ts";

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Tileable value-noise fbm on an n x n grid, returns Float32Array 0..1. */
function fbm(n: number, seed: number, base = 4, octaves = 5, gain = 0.5) {
  const out = new Float32Array(n * n);
  const r = rand(seed);
  let amp = 1,
    total = 0;
  for (let o = 0, cells = base; o < octaves; o++, cells *= 2) {
    const g = new Float32Array(cells * cells).map(() => r());
    const step = cells / n;
    for (let y = 0; y < n; y++) {
      const gy = y * step,
        y0 = Math.floor(gy),
        fy = gy - y0,
        sy = fy * fy * (3 - 2 * fy),
        r0 = (y0 % cells) * cells,
        r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < n; x++) {
        const gx = x * step,
          x0 = Math.floor(gx),
          fx = gx - x0,
          sx = fx * fx * (3 - 2 * fx),
          c0 = x0 % cells,
          c1 = (x0 + 1) % cells;
        const a = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx,
          b = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx;
        out[y * n + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function canvas(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function texture(
  c: HTMLCanvasElement,
  { srgb = true, repeat = [1, 1], aniso = 8 } = {},
) {
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  return t;
}

/** Paint per-pixel from a function returning [r, g, b] (0..255). */
function paint(
  n: number,
  fn: (x: number, y: number, i: number) => number[],
  h = n,
) {
  const c = canvas(n, h),
    ctx = c.getContext("2d")!,
    img = ctx.createImageData(n, h),
    d = img.data;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < n; x++, i += 4) {
      const [r, g, b, a = 255] = fn(x, y, y * n + x);
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = a;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

function crackPaths(
  ctx: CanvasRenderingContext2D,
  r: () => number,
  n: number,
  count: number,
  len: number,
  width: number,
  color: string,
) {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let k = 0; k < count; k++) {
    let x = r() * n,
      y = r() * n,
      a = r() * Math.PI * 2;
    ctx.lineWidth = width * (0.5 + r());
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 6 + r() * len;
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 1.2;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      ctx.lineTo(x, y);
      if (r() < 0.075) {
        // Hairline fracture branching off the primary rupture.
        const b = a + (r() > 0.5 ? 1 : -1) * (0.35 + r() * 0.5);
        ctx.lineTo(x + Math.cos(b) * 12, y + Math.sin(b) * 12);
        ctx.lineTo(x + Math.cos(b - 0.3) * 19, y + Math.sin(b - 0.3) * 19);
        ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
}

/** Tiled concrete slab, 4 m per tile: colour, roughness and bump. */
export function concrete() {
  const n = 1024,
    big = fbm(n, 11, 4, 6),
    fine = fbm(n, 12, 64, 3),
    stain = fbm(n, 13, 3, 4),
    r = rand(14);
  const col = paint(n, (x, y, i) => {
    const s = Math.max(0, stain[i] - 0.48) * 3;
    const v =
      93 +
      (big[i] - 0.5) * 71 +
      (fine[i] - 0.5) * 65 -
      s * 29 +
      (r() - 0.5) * 31;
    // Spalled concrete wears away at the expansion seams. Vary their
    // width with the same aggregate that controls the wet highlights.
    const edge = Math.min(x, y, n - 1 - x, n - 1 - y);
    const joint = edge < 1 + 17 * Math.max(0, fine[i] - 0.45) ? 0.29 : 1;
    return [
      v * joint,
      (v * 0.98 - 5 * s) * joint,
      (v * 0.932 - 12 * s) * joint,
    ];
  });
  const ctx = col.getContext("2d")!;
  crackPaths(ctx, r, n, 21, 45, 3.5, "rgba(20,19,18,0.75)");
  for (let k = 0; k < 12500; k++) {
    // aggregate speckle
    ctx.fillStyle = r() > 0.58 ? "rgba(182,175,159,.52)" : "rgba(18,15,14,.63)";
    ctx.fillRect(r() * n, r() * n, 1 + r() * 4, 1 + r() * 3);
  }
  const rough = paint(n, (x, y, i) => {
    const v = 186 + (fine[i] - 0.5) * 129 - Math.max(0, stain[i] - 0.5) * 231;
    return [v, v, v];
  });
  const bump = canvas(n);
  bump.getContext("2d")!.drawImage(col, 0, 0);
  return {
    map: texture(col),
    roughnessMap: texture(rough, { srgb: false }),
    bumpMap: texture(bump, { srgb: false }),
  };
}

/**
 * Whole-floor mask (one texel = 12.5 cm): R wetness, G scorch / soot,
 * B grime toward the walls. Read in the floor shader by world position.
 */
export function floorMask() {
  const sx = 8,
    w = (HALL.maxX - HALL.minX) * sx,
    h = (HALL.maxZ - HALL.minZ) * sx,
    n = 512,
    warp = fbm(n, 21, 6, 4);
  const c = paint(
    w,
    (x, y) => {
      const wx = HALL.minX + (x + 0.5) / sx,
        wz = HALL.minZ + (y + 0.5) / sx;
      const nv = warp[(y % n) * n + (x % n)];
      const chop = warp[((y * 6) % n) * n + ((x * 6) % n)] - 0.5;
      const wet = T.MathUtils.clamp(
        wetness(wx + (nv - 0.5) * 3, wz + chop * 1.8) * (0.83 + chop * 0.9) +
          (nv - 0.56) * 1.9,
        0,
        1,
      );
      let soot = 0;
      for (const f of FIRES)
        soot = Math.max(
          soot,
          1 - Math.hypot(wx - f.x, wz - f.z) / (2.4 * f.size + 0.8),
        );
      const edge = Math.min(
        wx - HALL.minX,
        HALL.maxX - wx,
        wz - HALL.minZ,
        HALL.maxZ - wz,
      );
      const grime = Math.max(0, 1 - edge / 7) * (0.5 + nv);
      return [
        wet * 255,
        Math.max(0, soot) * 255 * (0.6 + nv * 0.6),
        Math.min(1, grime) * 255,
      ];
    },
    h,
  );
  const t = texture(c, { srgb: false, aniso: 4 });
  // Row zero represents minZ, which is sampled at v=0 in floorMaterial.
  t.flipY = false;
  t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  return t;
}

/** Peeling lime plaster with brick showing through and rain streaks. */
export function plaster() {
  const n = 1024,
    big = fbm(n, 31, 3, 6),
    fine = fbm(n, 32, 48, 3),
    peel = fbm(n, 33, 5, 5),
    streak = fbm(n, 34, 16, 3),
    r = rand(35);
  const brick = (x: number, y: number) => {
    const bh = 22,
      bw = 56,
      row = Math.floor(y / bh),
      off = row % 2 ? bw / 2 : 0,
      mx = (x + off) % bw,
      my = y % bh;
    return mx < 3 || my < 3 ? 0 : 1;
  };
  const tint = Array.from({ length: 64 }, () => 0.75 + r() * 0.4);
  const col = paint(n, (x, y, i) => {
    const p = peel[i];
    const vert = streak[((y >> 3) % 128) * n + x];
    const wash = Math.max(0, vert - 0.45) * 1.6 * (1 - y / n) + (y / n) * 0.35;
    if (p > 0.6) {
      // exposed brick
      const b = brick(x, y),
        t = tint[(Math.floor(y / 22) * 7 + Math.floor(x / 56)) % 64];
      const v = 0.7 + (fine[i] - 0.5) * 0.4;
      return b
        ? [128 * t * v, 70 * t * v, 52 * t * v]
        : [92 * v, 88 * v, 80 * v];
    }
    const edge = p > 0.56 ? 0.55 : 1;
    const v =
      (0.82 + (big[i] - 0.5) * 0.4 + (fine[i] - 0.5) * 0.14 - wash * 0.4) *
      edge;
    return [180 * v, 178 * v, 160 * v];
  });
  const rough = paint(n, (x, y, i) => {
    const v = peel[i] > 0.6 ? 220 : 200 + (fine[i] - 0.5) * 50;
    return [v, v, v];
  });
  return {
    map: texture(col),
    roughnessMap: texture(rough, { srgb: false }),
    bumpMap: texture(col, { srgb: false }),
  };
}

/** Mottled rust over flaking grey-green paint. */
export function rust(seed = 41) {
  const n = 512,
    big = fbm(n, seed, 4, 6),
    fine = fbm(n, seed + 1, 32, 3),
    paintMask = fbm(n, seed + 2, 6, 4);
  const col = paint(n, (x, y, i) => {
    const v = 0.55 + (fine[i] - 0.5) * 0.5;
    if (paintMask[i] > 0.58) return [70 * v, 78 * v, 70 * v];
    const k = big[i];
    return [(120 + k * 80) * v, (58 + k * 34) * v, (30 + k * 14) * v];
  });
  const rough = paint(n, (x, y, i) => {
    const v = paintMask[i] > 0.58 ? 150 : 215 + (fine[i] - 0.5) * 60;
    return [v, v, v];
  });
  return {
    map: texture(col),
    roughnessMap: texture(rough, { srgb: false }),
    bumpMap: texture(col, { srgb: false }),
  };
}

/** Corrugated roof sheet: rust with ribs every 7.6 cm (bump only). */
export function corrugated() {
  const base = rust(51);
  const n = 256,
    ribs = paint(n, (x) => {
      const v = 128 + 120 * Math.sin((x / n) * Math.PI * 2 * 8);
      return [v, v, v];
    });
  base.bumpMap = texture(ribs, { srgb: false });
  return base;
}

/** Steel window grid (4 x 6 panes) with grimy, cracked and missing glass. */
export function windowGrid(seed = 61, cols = 4, rows = 6) {
  const w = 256,
    h = 384,
    c = canvas(w, h),
    ctx = c.getContext("2d")!,
    r = rand(seed);
  ctx.clearRect(0, 0, w, h);
  const pw = w / cols,
    ph = h / rows;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const roll = r();
      if (roll < 0.15) continue;
      const g = 72 + r() * 70;
      ctx.save();
      ctx.translate(i * pw, j * ph);
      ctx.beginPath();
      ctx.moveTo(0, ph);
      ctx.lineTo(0, 0);
      ctx.lineTo(pw, 0);
      if (roll < 0.49) {
        // Splintered panes retain shards along the top and left edges.
        for (let k = 0; k <= 7; k++)
          ctx.lineTo(pw * (1 - k * 0.112), ph * (0.08 + r() * 0.43));
        ctx.lineTo(pw * 0.32, ph * 0.7);
        ctx.lineTo(pw * 0.09, ph * 0.62);
      } else ctx.lineTo(pw, ph);
      ctx.closePath();
      ctx.fillStyle = `rgba(${g},${g + 6},${g + 4},${0.58 + r() * 0.36})`;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = "rgba(39,28,16,.11)";
      for (let k = 0; k < 45; k++)
        ctx.fillRect(r() * pw, 0, r() * 3, (0.1 + r() * 0.9) * ph);
      ctx.restore();
    }
  ctx.fillStyle = "#1d1a17";
  for (let i = 0; i <= cols; i++) ctx.fillRect(i * pw - 4, 0, 8, h);
  for (let j = 0; j <= rows; j++) ctx.fillRect(0, j * ph - 4, w, 8);
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(w - 12, 0, 12, h);
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 12, w, 12);
  const t = texture(c, { aniso: 4 });
  t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  return t;
}

/** Overcast sky: grey cumulus layers, brighter toward one side. */
export function overcast() {
  const n = 1024,
    a = fbm(n, 71, 4, 7, 0.55),
    b = fbm(n, 72, 8, 5);
  const c = paint(
    n,
    (x, y, i) => {
      const k = a[i] * 0.75 + b[i] * 0.25;
      const v = 120 + (k - 0.5) * 190 + (1 - y / (n / 2)) * 20;
      return [v * 0.95, v * 0.98, v * 1.03];
    },
    n / 2,
  );
  const t = texture(c, { aniso: 2 });
  t.wrapT = T.ClampToEdgeWrapping;
  return t;
}

/** Soft smoke puff for billboards (alpha in the alpha channel). */
export function smokePuff() {
  const n = 128,
    f = fbm(n, 81, 4, 5);
  const c = paint(n, (x, y, i) => {
    const dx = x / n - 0.5,
      dy = y / n - 0.5,
      d = Math.hypot(dx, dy) * 2;
    const a = Math.max(0, 1 - d) ** 1.5 * (0.35 + f[i] * 0.9);
    return [255, 255, 255, Math.min(255, a * 255)];
  });
  const t = texture(c, { srgb: false, aniso: 1 });
  t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  return t;
}

/** Scorch mark with radial cracks, for impact decals (alpha only). */
export function scorch() {
  const n = 256,
    f = fbm(n, 91, 6, 5),
    r = rand(92);
  const c = paint(n, (x, y, i) => {
    const d = Math.hypot(x / n - 0.5, y / n - 0.5) * 2;
    const a = Math.max(0, 1 - d * (0.8 + f[i] * 0.5)) ** 0.7;
    return [20, 16, 14, a * 230];
  });
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = "rgba(8,6,5,0.95)";
  for (let k = 0; k < 9; k++) {
    let x = n / 2,
      y = n / 2,
      a = (k / 9) * Math.PI * 2 + r() * 0.4;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      a += (r() - 0.5) * 0.6;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      ctx.lineTo(x, y);
      ctx.lineWidth = Math.max(0.6, 3 - s * 0.2);
    }
    ctx.stroke();
  }
  const t = texture(c, { srgb: true, aniso: 4 });
  t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  return t;
}
