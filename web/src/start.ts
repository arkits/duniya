// The page's entry point: the start screen. The game, and everything it
// downloads, waits for the Play button.
import { canGoFullscreen, goLandscape } from "./gameplay/fullscreen.ts";
import { isHandheld } from "./render/device.ts";
import { benching, seedRandom } from "./bench/seed.ts";

// Before anything in the city is placed at random.
if (benching()) seedRandom();

const load = document.getElementById("load")!;
const handheld = isHandheld();
const installed = matchMedia(
  "(display-mode: standalone), (display-mode: fullscreen)",
).matches;

// On an iPhone only the installed game is full screen.
if (handheld && !installed && !canGoFullscreen())
  document.getElementById("install")!.hidden = false;

document.getElementById("play")!.addEventListener(
  "click",
  () => {
    // The physics engine needs it. iOS Lockdown Mode, among others, has none.
    if (typeof WebAssembly === "undefined") {
      load.classList.remove("waiting");
      load.classList.add("failed");
      document.getElementById("load-stage")!.textContent =
        "This browser blocks WebAssembly, which the game needs.";
      return;
    }
    performance.mark("play"); // load times count from here
    if (handheld) void goLandscape();
    load.classList.remove("waiting");
    import("./main.ts").catch((e) => {
      // loading.ts reports failures too, unless it is what failed to arrive.
      load.classList.add("failed");
      document.getElementById("load-stage")!.textContent =
        "Traffic jam. Refresh to try again.";
      throw e;
    });
  },
  { once: true },
);
