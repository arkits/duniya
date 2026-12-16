import { noteLoaded, noteStage } from "./telemetry/sentry.ts";

// Reserve the last few percent for the first rendered frame.
const EXPECTED = 19; // promises main.ts tracks before the first frame
const el = (id: string) => document.getElementById(id);
let done = 0,
  finished = false;

function paint(progress: number) {
  const load = el("load");
  if (!load) return;
  load.style.setProperty("--p", progress as unknown as string);
  el("load-percent")!.textContent = Math.round(progress * 100) + "%";
}

export function stage(text: string) {
  if (!finished) noteStage(text);
  const status = el("load-stage");
  if (status && !finished) status.textContent = text;
}

export function track<V>(promise: Promise<V>): Promise<V> {
  return Promise.resolve(promise).then((v) => {
    done++;
    paint(Math.min(done / EXPECTED, 0.97));
    return v;
  });
}

export function finishLoading() {
  if (finished) return;
  stage("Chalo!");
  noteStage("playing");
  noteLoaded();
  finished = true;
  const load = el("load");
  if (!load) return;
  paint(1);
  load.classList.add("done");
  setTimeout(() => load.remove(), 900);
}

function fail() {
  const load = el("load");
  if (!load || finished) return;
  load.classList.add("failed");
  stage("Traffic jam. Refresh to try again.");
}
addEventListener("error", fail);
addEventListener("unhandledrejection", fail);
