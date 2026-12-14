// Bakes the Chowpatty beach textures into public/chowpatty/.
//   node scripts/chowpatty-textures.mjs
// Everything is procedural and seeded, so the output is reproducible. Headless
// Chromium does the pixel work through a 2D canvas and hands back JPEG bytes.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(
  dirname(fileURLToPath(import.meta.url)),
  "../public/chowpatty",
);
mkdirSync(out, { recursive: true });

// Runs inside the page. Returns { name: dataURL }.
function bake() {
  let seed = 9071;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const hash = (x, y, s) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + s * 1442695;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // Tileable value noise: lattice of period p over a [0,1) square.
  const noise = (u, v, p, s) => {
    const x = u * p,
      y = v * p,
      i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j,
      sx = fx * fx * (3 - 2 * fx),
      sy = fy * fy * (3 - 2 * fy),
      m = (a) => ((a % p) + p) % p;
    const a = hash(m(i), m(j), s),
      b = hash(m(i + 1), m(j), s),
      c = hash(m(i), m(j + 1), s),
      d = hash(m(i + 1), m(j + 1), s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (u, v, p, o, s) => {
    let t = 0,
      a = 0.5,
      n = 0;
    for (let k = 0; k < o; k++) {
      t += a * noise(u, v, p << k, s + k * 31);
      n += a;
      a *= 0.5;
    }
    return t / n;
  };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  function emit(N, rgb) {
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const g = c.getContext("2d"),
      img = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++)
      for (let k = 0; k < 3; k++)
        img.data[i * 4 + k] = clamp(rgb[i * 3 + k], 0, 255);
    for (let i = 0; i < N * N; i++) img.data[i * 4 + 3] = 255;
    g.putImageData(img, 0, 0);
    return c.toDataURL("image/jpeg", 0.9);
  }
  function normals(N, H, strength) {
    const rgb = new Float32Array(N * N * 3);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const at = (a, b) => H[((b + N) % N) * N + ((a + N) % N)];
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength,
          dy = (at(x, y + 1) - at(x, y - 1)) * strength,
          l = Math.hypot(dx, dy, 1),
          i = (y * N + x) * 3;
        rgb[i] = (-dx / l) * 127.5 + 127.5;
        rgb[i + 1] = (dy / l) * 127.5 + 127.5;
        rgb[i + 2] = (1 / l) * 127.5 + 127.5;
      }
    return emit(N, rgb);
  }
  const result = {};

  // ---- Sand: 1024px over 6 m. Wind ripples, grain, shells, trampled prints.
  {
    const N = 1024,
      H = new Float32Array(N * N),
      A = new Float32Array(N * N * 3),
      prints = new Float32Array(N * N);
    // Footprint trails: pairs of heel/ball ovals along wandering walks.
    for (let w = 0; w < 26; w++) {
      let x = rnd() * N,
        y = rnd() * N,
        dir = rnd() * Math.PI * 2;
      const steps = 6 + rnd() * 14,
        size = 0.8 + rnd() * 0.35,
        depth = 0.5 + rnd() * 0.6;
      for (let s = 0; s < steps; s++) {
        dir += (rnd() - 0.5) * 0.35;
        const side = s % 2 ? 1 : -1,
          cx = x + Math.cos(dir + Math.PI / 2) * side * 9 * size,
          cy = y + Math.sin(dir + Math.PI / 2) * side * 9 * size;
        const ca = Math.cos(dir),
          sa = Math.sin(dir),
          R = 30 * size;
        for (let dy = -R; dy <= R; dy++)
          for (let dx = -R; dx <= R; dx++) {
            const along = (dx * ca + dy * sa) / size,
              across = (-dx * sa + dy * ca) / size;
            // sole outline: ball ahead, heel behind, waisted between
            const width = 10.5 - 3 * Math.exp(-((along - 2) ** 2) / 30);
            const e = (along / 21) ** 2 + (across / width) ** 2;
            const blur = fbm((cx + dx) / N, (cy + dy) / N, 64, 2, 7) * 0.35;
            const v = e < 1 ? (1 - e) ** 0.4 : 0;
            const rim =
              e > 0.85 && e < 1.6
                ? Math.sin(((e - 0.85) / 0.75) * Math.PI) * 0.35
                : 0;
            const px = Math.round(cx + dx),
              py = Math.round(cy + dy),
              i = (((py % N) + N) % N) * N + (((px % N) + N) % N);
            prints[i] =
              Math.max(prints[i], v * depth * (1 - blur)) - rim * depth * 0.4;
          }
        x += ca * 42 * size;
        y += sa * 42 * size;
      }
    }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N,
          v = y / N,
          i = y * N + x;
        const warp = fbm(u, v, 4, 3, 11);
        const blot = fbm(u, v, 3, 4, 21);
        // asymmetric wind ripples, crest every ~12 cm, broken by warp
        const ph = (u * 0.94 + v * 0.34) * 48 + warp * 9;
        const saw = ph - Math.floor(ph);
        const ripple =
          (saw < 0.7 ? saw / 0.7 : (1 - saw) / 0.3) *
          (0.4 + 0.6 * fbm(u, v, 8, 2, 41));
        const grain = hash(x, y, 5),
          fine = fbm(u, v, 128, 2, 61);
        H[i] =
          blot * 1.2 +
          ripple * 0.55 +
          fine * 0.4 +
          grain * 0.18 -
          prints[i] * 2.2;
        // albedo
        const tone =
          0.8 + 0.34 * blot + 0.08 * (ripple - 0.5) - prints[i] * 0.12;
        let r = 205 * tone,
          g = 170 * tone,
          b = 124 * tone;
        if (grain > 0.985)
          ((r *= 0.55), (g *= 0.52), (b *= 0.5)); // dark mineral
        else if (grain < 0.01)
          ((r = r * 0.5 + 125), (g = g * 0.5 + 120), (b = b * 0.5 + 112)); // shell
        else if (grain < 0.05) ((r *= 0.93), (g *= 0.88), (b *= 0.8));
        const s = (hash(x >> 1, y >> 1, 9) - 0.5) * 22;
        A[i * 3] = r + s;
        A[i * 3 + 1] = g + s * 0.9;
        A[i * 3 + 2] = b + s * 0.8;
      }
    // Scatter shell fragments and twigs as small bright/dark blobs.
    for (let k = 0; k < 340; k++) {
      const x = Math.floor(rnd() * N),
        y = Math.floor(rnd() * N),
        rr = 1 + rnd() * 3.5,
        bright = rnd() < 0.7;
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          if (dx * dx + dy * dy > rr * rr) continue;
          const i = ((((y + dy) % N) + N) % N) * N + ((((x + dx) % N) + N) % N);
          const c = bright ? [236, 226, 206] : [96, 80, 62];
          for (let q = 0; q < 3; q++)
            A[i * 3 + q] = A[i * 3 + q] * 0.3 + c[q] * 0.7;
          H[i] += 0.5;
        }
    }
    result.sand = emit(N, A);
    result.sand_n = normals(N, H, 2.2);
  }

  // ---- Paving: 1024px over 2.4 m. 600 mm slabs, worn granite and red sandstone.
  {
    const N = 1024,
      S = 256,
      H = new Float32Array(N * N),
      A = new Float32Array(N * N * 3);
    const slabs = [];
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const red = hash(i, j, 3) > 0.8;
        const k = rnd() * 26;
        const base = red
          ? [138 + k, 104 + k * 0.7, 92 + k * 0.6]
          : [124 + k, 121 + k, 115 + k * 0.9];
        slabs.push({
          base,
          tilt: [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6],
          crack: rnd() < 0.3 ? rnd() : -1,
        });
      }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * N + x,
          sx = Math.floor(x / S),
          sy = Math.floor(y / S),
          lx = (x % S) / S,
          ly = (y % S) / S,
          slab = slabs[sy * 4 + sx];
        const edge = Math.min(lx, ly, 1 - lx, 1 - ly) * S; // px to joint
        const joint = clamp((edge - 3) / 6);
        const u = x / N,
          v = y / N;
        const wear = fbm(u, v, 6, 4, 101),
          speck = hash(x, y, 77),
          stain = fbm(u, v, 3, 3, 131);
        let h =
          joint * (0.8 + slab.tilt[0] * (lx - 0.5) + slab.tilt[1] * (ly - 0.5));
        h += fbm(u, v, 64, 3, 151) * 0.25 + speck * 0.08;
        let crackLine = 0;
        if (slab.crack >= 0) {
          const cy =
            0.2 + slab.crack * 0.6 + (fbm(u, v, 16, 2, 171) - 0.5) * 0.2;
          crackLine = clamp(1 - (Math.abs(ly - cy) * S) / 1.6);
        }
        h -= crackLine * 0.6;
        H[i] = h;
        const shade =
          (0.78 + 0.3 * wear) *
          (0.55 + 0.45 * joint) *
          (1 - crackLine * 0.4) *
          (1 - 0.25 * clamp((stain - 0.55) * 4));
        const sp = speck > 0.92 ? 1.18 : speck < 0.08 ? 0.82 : 1;
        for (let q = 0; q < 3; q++)
          A[i * 3 + q] = joint > 0 ? slab.base[q] * shade * sp : 52 + 10 * wear;
      }
    result.paving = emit(N, A);
    result.paving_n = normals(N, H, 3.2);
  }

  // ---- Tarp: woven polythene with creases. Greyscale, tinted per stall.
  {
    const N = 512,
      A = new Float32Array(N * N * 3);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N,
          v = y / N,
          weave = ((x >> 1) + (y >> 1)) % 2 ? 0.96 : 1.02;
        const crease = Math.abs(fbm(u, v, 4, 4, 201) - 0.5) * 2;
        const c =
          (0.78 + 0.22 * (1 - Math.pow(1 - crease, 6))) *
          weave *
          (0.9 + 0.12 * fbm(u, v, 16, 2, 211));
        const dirt =
          1 - 0.18 * clamp((fbm(u, v, 2, 3, 221) - 0.5) * 3) * clamp(v * 2);
        for (let q = 0; q < 3; q++) A[(y * N + x) * 3 + q] = 255 * c * dirt;
      }
    result.tarp = emit(N, A);
  }

  // ---- Grime: chipped paint / dirty steel multiplier for carts and furniture.
  {
    const N = 512,
      A = new Float32Array(N * N * 3);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N,
          v = y / N;
        const chip = fbm(u, v, 8, 4, 301),
          streak = fbm(u * 0.2, v, 16, 3, 311);
        const rust = clamp((chip - 0.66) * 7);
        const base = 0.92 + 0.08 * hash(x, y, 9) - 0.18 * streak * v;
        const i = (y * N + x) * 3;
        A[i] = 255 * (base * (1 - rust) + rust * 0.55);
        A[i + 1] = 255 * (base * (1 - rust) + rust * 0.34);
        A[i + 2] = 255 * (base * (1 - rust) + rust * 0.22);
      }
    result.grime = emit(N, A);
  }
  return result;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const maps = await page.evaluate(bake);
  for (const [name, url] of Object.entries(maps)) {
    const file = join(out, name + ".jpg");
    writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
    console.log("wrote", file);
  }
} finally {
  await browser.close();
}
