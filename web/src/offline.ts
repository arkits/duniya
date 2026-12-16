// Registers the service worker (build/sw.js), which keeps the files the game
// has used so that it can start without a connection.

// The browser forgets requests past 250 by default, and loading makes more.
performance.setResourceTimingBufferSize?.(2000);

let started = false;

/**
 * Call once the game is running, so caching does not compete with loading.
 * Later calls do nothing.
 */
export async function keepOffline() {
  if (started) return;
  started = true;
  // The dev server has no worker. `serviceWorker` is missing without HTTPS.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const workers = navigator.serviceWorker;
  const controlled = !!workers.controller;
  try {
    await workers.register("/sw.js");
    if (controlled) return; // it has already seen every request
    const { active } = await workers.ready;
    const urls = performance.getEntriesByType("resource").map((e) => e.name);
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker takes no origin
    active?.postMessage({ type: "keep", urls: [...new Set(urls)] });
  } catch (e) {
    // Private windows and blocked storage. The game plays the same online.
    console.warn("Offline play is unavailable", e);
  }
}
