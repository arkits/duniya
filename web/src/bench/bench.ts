// The in-game benchmark. Open the game with ?bench, or ?bench=fort-drive,gateway
// for some of the scenarios, and press Play: it plays them one after another
// and shows what each frame cost. `npm run bench` does the same from the
// command line and compares the result with an earlier one.
//
// The game moves 1/60 s per frame however long the frame took and chance is
// seeded, so every run draws nearly the same pictures. What varies is when
// tiles and models arrive. Only the resolution follows the real pace, as it
// does in play. ?scale=1 pins that as well.
import type { WebGLRenderer } from "three";
import { scenarios } from "./scenarios.ts";
import { seedRandom } from "./seed.ts";
import { summarize } from "./stats.ts";
import type { Game } from "./scenarios.ts";
import type { Sample, Summary } from "./stats.ts";

const STEP = 1000 / 60;
const START = 60000; // ms on the game's clock, later than any page is ready
const SETTLE = 5; // s of play before measuring: tiles land, sharpness adapts

export interface BenchRun extends Summary {
  id: string;
  /** Every frame, as [interval, cpu, gpu, calls, scale]. */
  trace: (number | null)[][];
  /** The next random number: the same after two runs that went alike. */
  chance: number;
  /** With ?census, every draw of a few frames in a row halfway through. */
  census?: Record<string, Draws>[];
}
export interface BenchReport {
  done: boolean;
  running: string;
  /** s into that scenario, from below 0 while it settles. */
  at: number | null;
  /** Where it holds still for a picture, with ?stops, until this is raised. */
  stopAt: number;
  /** Frames drawn so far, in all of them. */
  ticks: number;
  gpu: string;
  size: [number, number];
  runs: BenchRun[];
  errors: string[];
}

/**
 * Times whole frames on the GPU. Passes overlap there, so no finer split adds
 * up, and so do frames once the GPU falls behind: then this reads up to twice
 * too much. With ?isolate each frame is waited for. That says nothing about
 * the frame rate, but the GPU times of two versions can be compared.
 */
function gpuClock(renderer: WebGLRenderer, isolate: boolean) {
  const gl = renderer.getContext() as WebGL2RenderingContext,
    ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const waiting: [WebGLQuery, Sample][] = [],
    pixel = new Uint8Array(4);
  return {
    frame(sample: Sample, draw: () => void) {
      if (!ext) return draw();
      const query = gl.createQuery()!;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      try {
        draw();
      } finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        waiting.push([query, sample]);
        // finish() does not wait in Chromium. Reading a pixel does.
        if (isolate)
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      }
    },
    collect() {
      while (waiting.length) {
        const [query, sample] = waiting[0];
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
        waiting.shift();
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
          sample.gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(query);
      }
    },
  };
}

interface Draws {
  calls: number;
  triangles: number;
}
/**
 * What one frame draws, by pass and mesh, for ?census. Shadow maps, the puddles
 * and the cabin's mirrors each have a pass of their own.
 */
function census(renderer: WebGLRenderer, draw: () => void) {
  const found: Record<string, Draws> = {},
    { renderBufferDirect } = renderer,
    { render } = renderer.info;
  renderer.renderBufferDirect = (...args) => {
    const [camera, , , material, object] = args,
      { calls, triangles } = render;
    renderBufferDirect.apply(renderer, args);
    const target = renderer.getRenderTarget(),
      pass = (material as { isMeshDepthMaterial?: boolean }).isMeshDepthMaterial
        ? "shadow " + (target?.width ?? "")
        : (camera as { isOrthographicCamera?: boolean }).isOrthographicCamera
          ? "post"
          : (target?.width ?? "screen") + " wide";
    let named = object;
    while (!named.name && named.parent) named = named.parent;
    const key = [pass, named.name || "?", material.name || material.type].join(
        " | ",
      ),
      sum = (found[key] ??= { calls: 0, triangles: 0 });
    sum.calls += render.calls - calls;
    sum.triangles += render.triangles - triangles;
  };
  try {
    draw();
  } finally {
    renderer.renderBufferDirect = renderBufferDirect;
  }
  return found;
}

function show(report: BenchReport) {
  const table = document.createElement("pre");
  table.style.cssText =
    "position:fixed;inset:0;z-index:99;margin:0;padding:24px;overflow:auto;" +
    "background:#0c1418f2;color:#e8eef0;font:13px/1.5 ui-monospace,monospace";
  const row = (...cells: (string | number)[]) =>
    cells
      .map((c, i) => (i ? String(c).padStart(10) : String(c).padEnd(18)))
      .join("");
  table.textContent = [
    report.gpu + ", " + report.size.join(" × "),
    "",
    row(
      "",
      "FPS",
      "dropped",
      "p99 ms",
      "max ms",
      "CPU p95",
      "GPU p95",
      "scale",
    ),
    ...report.runs.map((r) =>
      row(
        r.id,
        r.fps.toFixed(1),
        r.dropped,
        r.interval.p99,
        r.interval.max,
        r.cpu.p95,
        r.gpu?.p95 ?? "–",
        r.scale,
      ),
    ),
    ...report.errors,
  ].join("\n");
  document.body.append(table);
}

/**
 * Takes over the frame loop. `frame(now, clock)` plays one frame: `now` is the
 * game's time and `clock` the real one.
 */
export function createBench(
  renderer: WebGLRenderer,
  frame: (now: number, clock: number) => void,
  game: Game & { release(): void; heal(): void },
) {
  const switches = new URLSearchParams(location.search),
    asked = switches.get("bench"),
    ids = asked ? asked.split(",") : Object.keys(scenarios);
  const gl = renderer.getContext(),
    info = gl.getExtension("WEBGL_debug_renderer_info");
  const report: BenchReport = (globalThis.__bench = {
    done: false,
    running: "",
    at: null,
    stopAt: 0,
    ticks: 0,
    gpu: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    runs: [],
    errors: [],
  });
  const clock = gpuClock(renderer, switches.has("isolate"));
  // A frame is several passes.
  renderer.info.autoReset = false;

  // Signals and swells go by the time of day, which is the same every time. It
  // stands still until a scenario is set up, however long that takes.
  let now = performance.now(),
    last = now,
    samples: Sample[] = [],
    at: number | null = null, // s into the scenario, once it is set up
    step: ((t: number) => void) | null = null;
  function tick(time: number) {
    requestAnimationFrame(tick);
    clock.collect();
    report.ticks++;
    const sample: Sample = {
      interval: time - last,
      cpu: 0,
      gpu: null,
      calls: 0,
      triangles: 0,
      scale: 1,
    };
    last = time;
    const going = at !== null && !(stops && at >= report.stopAt);
    if (going) now += STEP;
    game.heal();
    const start = performance.now();
    if (going) step?.((at! += 1 / 60));
    report.at = at;
    renderer.info.reset();
    const draw = () => frame(now, time);
    if (counting && at !== null && at >= halfway && counts.length < 4)
      counts.push(census(renderer, draw));
    else clock.frame(sample, draw);
    sample.cpu = performance.now() - start;
    sample.calls = renderer.info.render.calls;
    sample.triangles = renderer.info.render.triangles;
    sample.scale = game.scale;
    if (at !== null && at > 0) samples.push(sample);
  }
  const counting = switches.has("census"),
    stops = switches.has("stops");
  let counts: Record<string, Draws>[] = [],
    halfway = 0;
  const until = (ready: () => boolean) =>
    new Promise<void>((resolve) => {
      const look = () => (ready() ? resolve() : setTimeout(look, 20));
      look();
    });

  async function play(id: string) {
    const scenario = scenarios[id];
    if (!scenario) throw new Error("No scenario called " + id);
    report.running = id;
    seedRandom();
    await scenario.setup(game);
    seedRandom();
    now = Math.max(now, START);
    samples = [];
    counts = [];
    halfway = scenario.seconds / 2;
    step = (t) => scenario.step?.(game, t, 1 / 60);
    at = -SETTLE;
    report.stopAt = 0;
    await until(() => at! >= scenario.seconds);
    at = step = null;
    game.release();
    const taken = samples,
      chance = Math.random();
    // The last of the GPU's answers.
    await new Promise((resolve) => setTimeout(resolve, 200));
    report.runs.push({
      id,
      ...summarize(taken),
      chance,
      trace: taken.map((s) =>
        [s.interval, s.cpu, s.gpu, s.calls, s.scale].map(
          (v) => v && Math.round(v * 100) / 100,
        ),
      ),
      ...(counting && { census: counts }),
    });
  }

  requestAnimationFrame(tick);
  void (async () => {
    await until(() => !document.getElementById("load"));
    for (const id of ids)
      try {
        // oxlint-disable-next-line no-await-in-loop -- one at a time
        await play(id);
      } catch (e) {
        at = step = null;
        report.errors.push(id + ": " + (e as Error).message);
      }
    report.done = true;
    show(report);
  })();
}
