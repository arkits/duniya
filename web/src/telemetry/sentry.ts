// Error reporting. Imported first by main.ts so it also covers failures while
// the other modules load. Does nothing unless the build has VITE_SENTRY_DSN.
import {
  init,
  browserTracingIntegration,
  captureConsoleIntegration,
  captureMessage,
  logger,
  setContext,
  setTag,
  startInactiveSpan,
} from "@sentry/browser";
import { createCrashMarker } from "./crash-marker.ts";
import type * as T from "three";

const dsn = import.meta.env.VITE_SENTRY_DSN;
const HEARTBEAT = 5000; // ms
let marker: ReturnType<typeof createCrashMarker> | null = null;

if (dsn) {
  init({
    dsn,
    release: __RELEASE__ || undefined,
    environment: __DEPLOY_ENV__,
    dataCollection: { userInfo: false, cookies: false },
    // three.js reports shader compile and link failures with console.error.
    integrations: [
      captureConsoleIntegration({ levels: ["error"] }),
      browserTracingIntegration({
        // Textures inside models load from blob: URLs, not over the network.
        shouldCreateSpanForRequest: (url) => !/^(blob|data):/.test(url),
      }),
    ],
    tracesSampleRate: 1,
    tracePropagationTargets: [], // static files only, nothing to trace into
    attachStacktrace: false, // title messages by their text
  });
  watchForKills();
}

function watchForKills() {
  let storage;
  try {
    storage = localStorage;
  } catch {
    return; // storage blocked
  }
  marker = createCrashMarker({ storage });
  const last = marker.takePrevious();
  if (last)
    captureMessage("Page was killed while running", {
      level: "fatal",
      tags: { stage: last.stage, quality: last.quality },
      contexts: {
        "killed page": {
          ...last,
          secondsAlive: Math.round((last.seenAt - last.startedAt) / 1000),
        },
      },
    });
  marker.start({ stage: "starting" });
  // A page killed in the background is normal, so only count visible ones.
  const alive = () => !document.hidden && marker!.resume();
  const visibility = () =>
    document.hidden ? marker!.pause() : marker!.resume();
  document.addEventListener("visibilitychange", visibility);
  addEventListener("pagehide", () => marker!.pause());
  addEventListener("pageshow", alive);
  setInterval(alive, HEARTBEAT);
}

/** Note what the game is doing, for the report if the page is killed. */
export function noteStage(stage: string) {
  marker?.update({ stage });
  if (dsn) logger.info("Stage: " + stage);
}

/**
 * Report how long the game took to load, by device. Sentry's own page load
 * includes the wait on the start screen.
 */
export function noteLoaded() {
  const play = performance.getEntriesByName("play")[0]; // from start.ts
  if (!dsn || !play) return;
  const startTime = (performance.timeOrigin + play.startTime) / 1000;
  startInactiveSpan({ name: "Load game", op: "game.load", startTime }).end();
}

/** Attach GPU details and report lost WebGL contexts. */
export function watchRenderer(renderer: T.WebGLRenderer, quality: string) {
  if (!dsn) return;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  setTag("quality", quality);
  setContext("webgl", {
    renderer: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    maxTextureSize: renderer.capabilities.maxTextureSize,
    reversedDepth: renderer.capabilities.reversedDepthBuffer,
    pixelRatio: renderer.getPixelRatio(),
    canvas: renderer.domElement.width + "x" + renderer.domElement.height,
  });
  marker?.update({ quality });
  renderer.domElement.addEventListener("webglcontextlost", () => {
    const { memory } = renderer.info;
    captureMessage("WebGL context lost", {
      level: "error",
      contexts: {
        "gpu memory": {
          textures: memory.textures,
          geometries: memory.geometries,
        },
      },
    });
  });
}
