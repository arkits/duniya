// Plays the benchmark scenarios (src/bench/scenarios.ts) on a production build
// and prints what each frame took, next to an earlier run if there is one.
//
//   npm run bench                          every scenario
//   npm run bench -- fort-drive gateway    some of them
//   --runs=3         plays each this often and reports the middle run
//   --save=before    keeps the result in bench/before.json
//   --against=before compares with that file
//   --query="scale=1&off=ao"  extra switches for the game's address
//                    isolate: GPU times that compare, and no frame rate
//                    census: what is drawn, kept in the file of --save
//   --graphics='{"puddles":false}'  choices from the settings menu
//   --size=1728x1000@2        window and pixel ratio
//   --profile        where the time in the game's own code goes
//   --unlocked       as many frames as it can, to see how much room is left
//   --shots=DIR      pictures along the way, which upset the timing
//   --url=…          a server that is already running, instead of building
//
// cpu is what the game's code takes on the clock. thread and driver are the
// processor time of its thread and of the browser's GPU process: compare those
// when other programs are running. All are ms per frame.
//
// Needs a GPU. Close other heavy programs first: they count against the game.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { loadavg } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { scenarios } from "../src/bench/scenarios.ts";
import { middle } from "../src/bench/stats.ts";

const { values: args, positionals: ids } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: "string", default: "1" },
    save: { type: "string" },
    against: { type: "string" },
    query: { type: "string", default: "" },
    graphics: { type: "string" },
    size: { type: "string", default: "1728x1000@2" },
    profile: { type: "boolean" },
    shots: { type: "string" },
    url: { type: "string" },
    unlocked: { type: "boolean" },
  },
});
const root = fileURLToPath(new URL("..", import.meta.url));
const file = (name) => root + "bench/" + name + ".json";
await mkdir(root + "bench", { recursive: true });

let server,
  url = args.url;
if (!url) {
  const outDir = "bench/dist";
  await build({
    root,
    logLevel: "error",
    // Names in a profile, at no cost to the speed.
    build: { outDir, minify: !args.profile },
  });
  server = await preview({ root, build: { outDir }, preview: { port: 4180 } });
  url = server.resolvedUrls.local[0];
}

const [, width, height, ratio] = args.size.match(/^(\d+)x(\d+)(?:@(.+))?$/);
const browser = await chromium.launch({
  // The full browser: the headless shell has no GPU on every platform.
  channel: "chromium",
  args: [
    ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
    ...(process.env.CHROMIUM_ARGS?.split(/\s+/).filter(Boolean) ?? []),
    "--ignore-gpu-blocklist",
    "--mute-audio",
    ...(args.unlocked
      ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"]
      : []),
  ],
});

/** Self time by function, in ms per frame. */
function hottest(profile, frames) {
  const self = new Map(),
    names = new Map(
      profile.nodes.map(({ id, callFrame: f }) => [
        id,
        (f.functionName || "(anonymous)") +
          " " +
          f.url.split("/").at(-1).replace(/-.*/, "") +
          ":" +
          (f.lineNumber + 1),
      ]),
    );
  profile.samples.forEach((id, i) => {
    const name = names.get(id);
    self.set(name, (self.get(name) ?? 0) + profile.timeDeltas[i]);
  });
  return [...self]
    .filter(([name]) => !/^\((idle|program)\)/.test(name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(
      ([name, us]) => (us / 1000 / frames).toFixed(3).padStart(8) + "  " + name,
    );
}

/**
 * Processor time of the game's thread and of the process that hands its
 * drawing to the GPU, in ms. Unlike the time on the clock it leaves out when
 * other programs had the processor.
 */
async function workMeter(page) {
  const own = await page.context().newCDPSession(page),
    all = await browser.newBrowserCDPSession();
  await own.send("Performance.enable", { timeDomain: "threadTicks" });
  return async () => {
    const [{ metrics }, { processInfo }, ticks] = await Promise.all([
      own.send("Performance.getMetrics"),
      all.send("SystemInfo.getProcessInfo"),
      page.evaluate(() => globalThis.__bench?.ticks),
    ]);
    return {
      ticks,
      game: 1000 * metrics.find((m) => m.name === "ThreadTime").value,
      driver: 1000 * processInfo.find((p) => p.type === "GPU").cpuTime,
    };
  };
}

async function pass(list) {
  const page = await browser.newPage({
    viewport: { width: +width, height: +height },
    deviceScaleFactor: +(ratio ?? 1),
  });
  const errors = [],
    shots = new Set();
  page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (args.graphics)
    await page.addInitScript(
      (chosen) => localStorage.setItem("duniya.graphics", chosen),
      args.graphics,
    );
  try {
    await page.goto(
      `${url}?bench=${list.join(",")}&${args.query}${args.shots ? "&stops" : ""}`,
    );
    await page.click("#play");
    const cdp = await page.context().newCDPSession(page);
    if (args.profile) await cdp.send("Profiler.enable");
    const work = await workMeter(page),
      spent = {};
    let seen = "",
      from,
      report;
    for (;;) {
      report = await page.evaluate(
        () => globalThis.__bench && { ...__bench, runs: __bench.runs.length },
      );
      if (errors.length) throw new Error("In " + seen + ": " + errors[0]);
      if (report && report.running !== seen) {
        if (seen && args.profile) {
          const { profile } = await cdp.send("Profiler.stop"),
            name = file("profile-" + seen).replace("json", "cpuprofile");
          await writeFile(name, JSON.stringify(profile));
        }
        seen = report.running;
        if (args.profile) await cdp.send("Profiler.start");
      }
      if (report?.at > 0) {
        const now = await work();
        from ??= now;
        const frames = now.ticks - from.ticks;
        if (frames)
          spent[seen] = {
            game: (now.game - from.game) / frames,
            driver: (now.driver - from.driver) / frames,
          };
      } else from = undefined;
      const shot = seen + "-" + report?.stopAt;
      // It stands still until told where to stop next.
      if (args.shots && report?.at >= report?.stopAt && !shots.has(shot)) {
        shots.add(shot);
        await mkdir(args.shots, { recursive: true });
        await page.screenshot({
          path: args.shots + "/" + shot + ".jpg",
          scale: "css",
          quality: 60,
        });
        await page.evaluate(() => void (__bench.stopAt += 5));
      }
      if (report?.done) break;
      await page.waitForTimeout(250);
    }
    report = await page.evaluate(() => __bench);
    for (const run of report.runs) run.work = spent[run.id];
    if (args.profile) {
      const { profile } = await cdp.send("Profiler.stop"),
        // Settling is on it as well.
        frames = (report.runs.at(-1)?.frames ?? 1) + 300;
      console.log(seen + ", ms a frame by function");
      console.log(hottest(profile, frames).join("\n"));
      const name = file("profile-" + seen).replace("json", "cpuprofile");
      await writeFile(name, JSON.stringify(profile));
    }
    return report;
  } finally {
    await page.close();
  }
}

const COLUMNS = [
  ["fps", (r) => r.fps],
  ["dropped", (r) => r.dropped],
  ["p95", (r) => r.interval.p95],
  ["p99", (r) => r.interval.p99],
  ["max", (r) => r.interval.max],
  ["cpu", (r) => r.cpu.mean],
  ["cpu95", (r) => r.cpu.p95],
  ["thread", (r) => r.work?.game ?? NaN],
  ["driver", (r) => r.work?.driver ?? NaN],
  ["gpu", (r) => r.gpu?.mean ?? NaN],
  ["gpu95", (r) => r.gpu?.p95 ?? NaN],
  ["calls", (r) => r.calls],
  ["Mtri", (r) => r.triangles / 1e6],
  ["scale", (r) => r.scale],
  // The same for two runs that went alike.
  ["run", (r) => Math.floor(r.chance * 1000)],
];
const number = (v) =>
  Number.isNaN(v) ? "–" : v >= 100 || v === 0 ? v.toFixed(0) : v.toFixed(2);

try {
  const passes = [];
  // Each on a page of its own, or it would begin as the last one left things.
  for (let i = 0; i < +args.runs; i++) {
    const reports = [];
    for (const id of ids.length ? ids : Object.keys(scenarios))
      reports.push(await pass([id]));
    passes.push({
      ...reports[0],
      runs: reports.flatMap((r) => r.runs),
      errors: reports.flatMap((r) => r.errors),
    });
  }
  const errors = passes.flatMap((p) => p.errors);
  const runs = passes[0].runs.map(({ id }) => {
    const { trace, ...run } = middle(
      passes.map((p) => p.runs.find((r) => r.id === id)).filter(Boolean),
      (r) => r.interval.mean + r.cpu.mean,
    );
    return { ...run, trace };
  });
  const before = args.against
    ? JSON.parse(await readFile(file(args.against), "utf8")).runs
    : [];
  console.log(
    `${passes[0].gpu}, ${passes[0].size.join(" × ")}, load ${loadavg()[0].toFixed(1)}`,
  );
  console.log(
    " ".repeat(16) + COLUMNS.map(([name]) => name.padStart(9)).join(""),
  );
  for (const run of runs) {
    const was = before.find((r) => r.id === run.id);
    if (was)
      console.log(
        "  was".padEnd(16) +
          COLUMNS.map(([, of]) => number(of(was)).padStart(9)).join(""),
      );
    console.log(
      run.id.padEnd(16) +
        COLUMNS.map(([, of]) => number(of(run)).padStart(9)).join(""),
    );
  }
  const dropped = runs.reduce((sum, r) => sum + r.dropped, 0),
    frames = runs.reduce((sum, r) => sum + r.frames, 0);
  console.log(
    `${dropped} dropped of ${frames + dropped} refreshes (${((100 * dropped) / (frames + dropped)).toFixed(2)}%)`,
  );
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  }
  if (args.save)
    await writeFile(
      file(args.save),
      JSON.stringify({ taken: new Date().toISOString(), runs }),
    );
} finally {
  await browser.close();
  await server?.close();
}
