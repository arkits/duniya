// Ripples: the wave equation on a square of water that follows the player.
//
//   const waves = createWaves({ cells, size });
//   waves.centre(x, z)            move the square; what it held moves along
//   waves.shape(depthAt)          tell it the still depth, in metres, of every
//                                 cell; 0 or less is land, which reflects
//   waves.press(x, z, r, h, v, foam)
//                                 raise the surface by h metres and push it at
//                                 v m/s inside a soft disc of radius r
//   waves.step(dt)
//   waves.height(x, z), waves.slope(x, z, out)
//   waves.write(bytes)            RGBA8 for the GPU: height, slopes, foam
//
// Every pair of neighbouring cells swaps water through the face between them,
// faster where it is deep. What leaves one enters the other, so ripples keep
// their volume, bend towards a shore and bounce off a quay. The outermost
// cells soak waves up, so the edge of the square never shows.

/** m of height that the red channel spans, about its middle. */
export const WAVE_SPAN = 1.2;
/**
 * Slope that the green and blue channels span, about their middle. They hold
 * its root, as the faint rings far from a splash matter most to the eye.
 */
export const SLOPE_SPAN = 2.4;

const G = 9.81;
const FASTEST = 2.3; // m/s: short ripples don't outrun a swimmer by much
const STEP = 1 / 60;
const SPONGE = 14; // cells
const STILL = 4e-4; // m or m/s below which nothing is seen to move

export function createWaves({
  cells = 256,
  size = 0.2,
}: { cells?: number; size?: number } = {}) {
  const N = cells,
    count = N * N,
    span = N * size;
  let h = new Float32Array(count),
    v = new Float32Array(count),
    foam = new Float32Array(count);
  // Conductance of the face towards +x and +z of each cell.
  const east = new Float32Array(count),
    south = new Float32Array(count),
    open = new Uint8Array(count);
  const keep = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const edge = Math.min(i, N - 1 - i) / SPONGE;
    keep[i] = edge < 1 ? 1 - 0.16 * (1 - edge) ** 2 : 1;
  }
  let x0 = 0, // world corner of cell (0, 0)
    z0 = 0,
    live = false,
    carry = 0;

  function slide(from: Float32Array, di: number, dj: number) {
    const to = new Float32Array(count);
    const a = Math.max(0, -di),
      b = Math.min(N, N - di);
    for (let j = Math.max(0, -dj); j < Math.min(N, N - dj); j++)
      if (b > a)
        to.set(
          from.subarray((j + dj) * N + a + di, (j + dj) * N + b + di),
          j * N + a,
        );
    return to;
  }

  function once() {
    const dt = STEP;
    for (let j = 1; j < N - 1; j++) {
      const row = j * N;
      for (let k = row + 1, end = row + N - 1; k < end; k++) {
        if (!open[k]) continue;
        const y = h[k];
        v[k] +=
          east[k] * (h[k + 1] - y) +
          east[k - 1] * (h[k - 1] - y) +
          south[k] * (h[k + N] - y) +
          south[k - N] * (h[k - N] - y);
      }
    }
    let peak = 0;
    const calm = Math.exp(-0.55 * dt),
      fade = Math.exp(-0.62 * dt);
    for (let j = 1; j < N - 1; j++) {
      const row = j * N,
        kj = keep[j];
      for (let i = 1; i < N - 1; i++) {
        const k = row + i;
        if (!open[k]) continue;
        const edge = kj * keep[i];
        v[k] *= calm * edge;
        h[k] = (h[k] + v[k] * dt) * edge;
        foam[k] *= fade;
        const size = Math.max(Math.abs(h[k]), Math.abs(v[k]), 0.02 * foam[k]);
        if (size > peak) peak = size;
      }
    }
    if (peak < STILL) api.calm();
  }

  function cellAt(x: number, z: number) {
    return [(x - x0) / size - 0.5, (z - z0) / size - 0.5];
  }

  const api = {
    cells: N,
    size,
    span,
    get x0() {
      return x0;
    },
    get z0() {
      return z0;
    },
    /** Is anything moving? */
    get live() {
      return live;
    },
    /** Returns true when the square moved. `grid` m: it only lands on those. */
    centre(x: number, z: number, grid = size) {
      const nx = Math.round((x - span / 2) / grid) * grid,
        nz = Math.round((z - span / 2) / grid) * grid,
        di = Math.round((nx - x0) / size),
        dj = Math.round((nz - z0) / size);
      if (!di && !dj) return false;
      x0 = nx;
      z0 = nz;
      if (!live) return true;
      if (Math.abs(di) >= N || Math.abs(dj) >= N) api.calm();
      else {
        h = slide(h, di, dj);
        v = slide(v, di, dj);
        foam = slide(foam, di, dj);
      }
      return true;
    },
    shape(depthAt: (i: number, j: number) => number) {
      const speed = new Float32Array(count),
        scale = STEP / (size * size);
      for (let j = 0, k = 0; j < N; j++)
        for (let i = 0; i < N; i++, k++) {
          const depth = depthAt(i, j);
          open[k] = depth > 0.015 ? 1 : 0;
          speed[k] = open[k] ? Math.min(FASTEST ** 2, G * depth) * scale : 0;
          if (!open[k]) h[k] = v[k] = foam[k] = 0;
        }
      for (let k = 0; k < count; k++) {
        const i = k % N;
        east[k] = i < N - 1 ? Math.min(speed[k], speed[k + 1]) : 0;
        south[k] = k < count - N ? Math.min(speed[k], speed[k + N]) : 0;
      }
    },
    press(x: number, z: number, r: number, rise: number, push = 0, froth = 0) {
      // Anything narrower than the lattice would only ring on it.
      r = Math.max(r, 1.35 * size);
      const [ci, cj] = cellAt(x, z),
        reach = (1.6 * r) / size;
      if (ci < -reach || cj < -reach || ci > N + reach || cj > N + reach)
        return;
      const s = (size / r) ** 2;
      for (
        let j = Math.max(1, Math.ceil(cj - reach));
        j <= Math.min(N - 2, cj + reach);
        j++
      )
        for (
          let i = Math.max(1, Math.ceil(ci - reach));
          i <= Math.min(N - 2, ci + reach);
          i++
        ) {
          const k = j * N + i;
          if (!open[k]) continue;
          const w = Math.exp(-2 * s * ((i - ci) ** 2 + (j - cj) ** 2));
          h[k] = Math.max(-0.55, Math.min(0.55, h[k] + rise * w));
          v[k] = Math.max(-4, Math.min(4, v[k] + push * w));
          foam[k] = Math.min(1, foam[k] + froth * w);
        }
      live = true;
    },
    step(dt: number) {
      if (!live) return (carry = 0);
      carry = Math.min(carry + dt, 3 * STEP);
      for (; api.live && carry >= STEP * 0.999; carry -= STEP) once();
      return carry;
    },
    height(x: number, z: number) {
      if (!live) return 0;
      const [u, w] = cellAt(x, z),
        i = Math.floor(u),
        j = Math.floor(w);
      if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
      const s = u - i,
        t = w - j,
        k = j * N + i;
      return (
        (h[k] * (1 - s) + h[k + 1] * s) * (1 - t) +
        (h[k + N] * (1 - s) + h[k + N + 1] * s) * t
      );
    },
    slope(x: number, z: number, out = { x: 0, z: 0 }) {
      out.x = (api.height(x + size, z) - api.height(x - size, z)) / (2 * size);
      out.z = (api.height(x, z + size) - api.height(x, z - size)) / (2 * size);
      return out;
    },
    calm() {
      h.fill(0);
      v.fill(0);
      foam.fill(0);
      live = false;
      carry = 0;
    },
    /** Water above still level, m³. */
    volume() {
      let sum = 0;
      for (const y of h) sum += y;
      return sum * size * size;
    },
    write(bytes: Uint8Array) {
      const tall = 255 / WAVE_SPAN,
        steep = 2 / SLOPE_SPAN / (2 * size),
        root = (s: number) => {
          const r = 127 * Math.sqrt(Math.min(1, Math.abs(s) * steep));
          return 128.5 + (s < 0 ? -r : r);
        };
      for (let j = 1; j < N - 1; j++)
        for (let i = 1; i < N - 1; i++) {
          const k = j * N + i,
            o = 4 * k;
          // The half rounds. Uint8Array only cuts off.
          const r = 128.5 + h[k] * tall,
            g = open[k]
              ? root(
                  (open[k + 1] ? h[k + 1] : h[k]) -
                    (open[k - 1] ? h[k - 1] : h[k]),
                )
              : 128,
            b = open[k]
              ? root(
                  (open[k + N] ? h[k + N] : h[k]) -
                    (open[k - N] ? h[k - N] : h[k]),
                )
              : 128;
          bytes[o] = r < 0 ? 0 : r > 255 ? 255 : r;
          bytes[o + 1] = g;
          bytes[o + 2] = b;
          bytes[o + 3] = 255 * foam[k];
        }
    },
  };
  return api;
}
export type Waves = ReturnType<typeof createWaves>;
