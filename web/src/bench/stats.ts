// What a run of frames comes down to. Pure, and shared with scripts/bench.mjs.

/** One drawn frame. Times in ms. */
export interface Sample {
  /** Since the frame before it was due. */
  interval: number;
  /** Spent in the game's own code. */
  cpu: number;
  /** Spent drawing, when the GPU can say. */
  gpu: number | null;
  calls: number;
  triangles: number;
  /** Share of the full resolution. */
  scale: number;
}

export interface Summary {
  frames: number;
  /** Refreshes at 60 Hz that had no new frame to show. */
  dropped: number;
  fps: number;
  interval: Spread;
  cpu: Spread;
  gpu: Spread | null;
  calls: number;
  triangles: number;
  scale: number;
  /** The slowest frames: when they came, in s, and what they took. */
  worst: { at: number; interval: number; cpu: number; gpu: number | null }[];
}
export interface Spread {
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

const REFRESH = 1000 / 60;
const round = (v: number) => Math.round(v * 100) / 100;
const mean = (list: number[]) =>
  list.reduce((sum, v) => sum + v, 0) / (list.length || 1);

/** The value that a share `q` of a sorted list does not exceed. */
export function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

export function spread(values: number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    mean: round(mean(sorted)),
    p50: round(quantile(sorted, 0.5)),
    p95: round(quantile(sorted, 0.95)),
    p99: round(quantile(sorted, 0.99)),
    max: round(sorted.at(-1) ?? 0),
  };
}

/** Refreshes missed by one frame that took `interval` ms. */
export const missed = (interval: number) =>
  Math.max(0, Math.round(interval / REFRESH) - 1);

export function summarize(samples: Sample[]): Summary {
  const intervals = samples.map((s) => s.interval),
    gpu = samples.map((s) => s.gpu).filter((v): v is number => v !== null),
    total = intervals.reduce((sum, v) => sum + v, 0);
  let clock = 0;
  const timed = samples.map((s) => {
    clock += s.interval;
    return { at: round(clock / 1000), ...s };
  });
  return {
    frames: samples.length,
    dropped: intervals.reduce((sum, v) => sum + missed(v), 0),
    fps: round((1000 * samples.length) / (total || 1)),
    interval: spread(intervals),
    cpu: spread(samples.map((s) => s.cpu)),
    gpu: gpu.length ? spread(gpu) : null,
    calls: Math.round(mean(samples.map((s) => s.calls))),
    triangles: Math.round(mean(samples.map((s) => s.triangles))),
    scale: round(mean(samples.map((s) => s.scale))),
    worst: timed
      .sort((a, b) => b.interval - a.interval)
      .slice(0, 5)
      .map(({ at, interval, cpu, gpu }) => ({
        at,
        interval: round(interval),
        cpu: round(cpu),
        gpu: gpu === null ? null : round(gpu),
      })),
  };
}

/** Pure: of several runs of one scenario, the middle one by `key`. */
export function middle<V>(runs: V[], key: (run: V) => number): V {
  const sorted = [...runs].sort((a, b) => key(a) - key(b));
  return sorted[(sorted.length - 1) >> 1];
}
