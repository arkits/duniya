// Drives the #load screen in index.html: a fare meter that ticks up as the
// city's assets arrive, and a status line naming the stage in progress.
// The screen is plain DOM + CSS so it keeps animating while world
// generation blocks the main thread between awaits.
const EXPECTED = 18; // promises main.js tracks before the first frame
const el = (id) => document.getElementById(id);
let done = 0,
  finished = false;

function paint() {
  const p = Math.min(done / EXPECTED, 0.97);
  el("load")?.style.setProperty("--p", p.toFixed(3));
  const fare = el("load-fare");
  if (fare) fare.textContent = String(Math.round(p * 100)).padStart(3, "0");
}

export function stage(text) {
  const s = el("load-stage");
  if (!s || finished) return;
  s.textContent = text;
  s.classList.remove("tick");
  void s.offsetWidth; // restart the fade-in
  s.classList.add("tick");
}

export function track(promise) {
  return Promise.resolve(promise).then((v) => {
    done++;
    paint();
    return v;
  });
}

export function finishLoading() {
  if (finished) return;
  stage("Chalo!");
  finished = true;
  const load = el("load");
  if (!load) return;
  load.style.setProperty("--p", "1");
  el("load-fare").textContent = "100";
  load.classList.add("done");
  setTimeout(() => load.remove(), 1100);
}

function fail() {
  const load = el("load");
  if (!load || finished) return;
  load.classList.add("failed");
  el("load-stage").textContent = "Traffic jam. Refresh to try again.";
}
addEventListener("error", fail);
addEventListener("unhandledrejection", fail);
