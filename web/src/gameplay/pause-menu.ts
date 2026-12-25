// Pause menu (Esc). The city freezes behind a dimmed, blurred veil. Items:
// resume, the city map, photos, a controls card, settings and a guarded
// restart. The sound has its own button in the corner.
// Arrow keys or W/S move, Enter picks, N switches the sound, Esc steps back out.

/** Setting, label, its choices (a switch without) and a note. */
import { clockText, describeSky } from "./city-time.ts";
import type { createWeather, WeatherChoice } from "./weather.ts";
import type { createGraphics } from "../render/graphics.ts";
import type { GraphicsOptions } from "../render/graphics.ts";

type GraphicsRow = [
  key: string,
  label: string,
  choices?: [value: string, text: string][],
  note?: string,
];

const STORE = "duniya.settings";
const REPO = "github.com/arkits/duniya";
export const defaults = {
  sensitivity: 1,
  invertY: false,
  showFps: true,
  sound: true,
  // Bumps in the road (world/road-bumps.ts).
  potholes: true,
  breakers: true,
};
export type Settings = typeof defaults;

/** Settings from storage, falling back to defaults for anything missing. */
export function loadSettings(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(STORE) ?? "{}");
    const out = { ...defaults };
    if (Number.isFinite(saved.sensitivity))
      out.sensitivity = Math.min(2.5, Math.max(0.25, saved.sensitivity));
    if (typeof saved.invertY === "boolean") out.invertY = saved.invertY;
    if (typeof saved.showFps === "boolean") out.showFps = saved.showFps;
    if (typeof saved.sound === "boolean") out.sound = saved.sound;
    if (typeof saved.potholes === "boolean") out.potholes = saved.potholes;
    if (typeof saved.breakers === "boolean") out.breakers = saved.breakers;
    return out;
  } catch {
    return { ...defaults };
  }
}
function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    // Private windows and blocked storage: settings last for this visit.
  }
}

const CONTROLS: [title: string, rows: [key: string, action: string][]][] = [
  [
    "On foot",
    [
      ["WASD", "Move"],
      ["Shift", "Sprint"],
      ["Space", "Jump / vault"],
      ["E", "Enter vehicle / eat at a stall"],
      ["C", "Change character"],
      ["V", "First / third person"],
      ["Wheel", "Zoom"],
    ],
  ],
  [
    "Weapons",
    [
      ["Tab", "Weapon wheel"],
      ["Q", "Swap weapon"],
      ["LMB", "Punch / slash / fire"],
      ["RMB", "Block / iron sights"],
      ["F", "Kick"],
      ["R", "Reload"],
      ["H", "Holster"],
    ],
  ],
  [
    "Driving",
    [
      ["WASD", "Drive"],
      ["Space", "Brake"],
      ["H", "Horn"],
      ["F", "Find a fare / police siren"],
      ["E", "Get out"],
    ],
  ],
  [
    "Flying",
    [
      ["9", "Airport runway"],
      ["0", "Helipad · W/S forward/back, release to hover"],
      ["E", "Board / exit at rest"],
      ["W", "Throttle"],
      ["S", "Brake / reverse"],
      ["A D", "Steer / bank"],
      ["Space", "Take off / climb"],
      ["X", "Descend"],
    ],
  ],
  [
    "Trains",
    [
      ["E", "Sit · stand up · buy a ticket · drive from the front"],
      ["W S", "Power / brake"],
      ["Space", "Brake hard"],
      ["H", "Horn"],
      ["V", "Inside / outside view"],
    ],
  ],
  [
    "City",
    [
      ["M", "Map and GPS"],
      ["1", "Back to the Fort taxi"],
      ["2–4", "Travel"],
      ["P", "Take a photo"],
      ["N", "Sound on / off"],
      ["Esc", "Pause"],
    ],
  ],
];

// Rows of the graphics section: option key, label, and either the choices as
// [value, label] pairs or nothing for an on / off switch.
const GRAPHICS: [
  key: string,
  label: string,
  choices?: [value: any, label: string][],
  note?: string,
][] = [
  [
    "detail",
    "World detail",
    [
      ["low", "Low"],
      ["high", "High"],
    ],
    "Crowds, textures and how far the city is drawn",
  ],
  [
    "traffic",
    "Traffic density",
    [
      ["low", "Low"],
      ["medium", "Medium"],
      ["high", "High"],
    ],
  ],
  [
    "scale",
    "Resolution",
    [
      ["auto", "Auto"],
      [1, "100%"],
      [0.85, "85%"],
      [0.7, "70%"],
      [0.5, "50%"],
    ],
    "Auto softens the picture only when the frame rate drops",
  ],
  [
    "aa",
    "Anti-aliasing",
    [
      ["taau", "Temporal+"],
      ["taa", "Temporal"],
      ["fxaa", "FXAA"],
      ["off", "Off"],
    ],
    "Temporal+ restores full-resolution detail when the resolution is lowered",
  ],
  [
    "shadows",
    "Shadows",
    [
      ["high", "High"],
      ["low", "Low"],
      ["off", "Off"],
    ],
  ],
  ["puddles", "Puddle reflections"],
  ["ao", "Ambient occlusion"],
  ["bloom", "Bloom"],
  ["blur", "Speed blur"],
];
const graphicsRow = ([key, label, choices, note]: GraphicsRow) =>
  choices
    ? `<div class="row choice" role="radiogroup" aria-label="${label}">
        <span>${label}${note ? `<small>${note}</small>` : ""}</span>
        <div class="segments">${choices
          .map(
            ([value, text]) =>
              `<label><input type="radio" name="${key}" value="${value}" /><b>${text}</b></label>`,
          )
          .join("")}</div>
      </div>`
    : `<label class="row toggle">
        <span>${label}</span>
        <input type="checkbox" name="${key}" />
        <i></i>
      </label>`;

const ITEMS = [
  ["resume", "Resume"],
  ["map", "City map"],
  ["time", "Time & weather"],
  ["photos", "Photos"],
  ["controls", "Controls"],
  ["settings", "Settings"],
  ["restart", "Restart"],
];

/** N, in the menu and in the game. Ctrl+N and Cmd+N open a window. */
export const isSoundKey = (e: KeyboardEvent) =>
  e.code === "KeyN" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey;

const SKIES: [WeatherChoice, string][] = [
  ["random", "Random"],
  ["clear", "Clear"],
  ["cloudy", "Cloudy"],
  ["rain", "Rain"],
  ["mist", "Mist"],
];

export function createPauseMenu({
  hud,
  where,
  cityTime,
  cityWeather,
  onTime,
  onWeather,
  canRestart,
  canTravel,
  onResume,
  onMap,
  onPhotos,
  onRestart,
  onSettings,
  graphics,
  onReload,
  logo = "/loading/duniya.svg",
}: {
  /** Where the build serves it from. */
  logo?: string;
  hud: HTMLElement;
  where?: () => string | null | undefined;
  cityTime: () => number | null;
  cityWeather: Pick<ReturnType<typeof createWeather>, "air" | "choice">;
  onTime: (minutes: number) => void;
  onWeather: (choice: WeatherChoice) => void;
  canRestart: () => boolean;
  canTravel: () => boolean;
  onResume: () => void;
  onMap: () => void;
  onPhotos: () => void;
  onRestart: () => void;
  onSettings: (s: Settings) => void;
  graphics: ReturnType<typeof createGraphics>;
  onReload: () => void;
}) {
  const settings = loadSettings();
  const root = document.createElement("div");
  root.id = "pause";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Paused");
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `
    <div class="veil"></div>
    <section class="menu">
      <small class="where"></small>
      <h2>Paused</h2>
      <nav>
        ${ITEMS.map(
          ([id, label], i) =>
            `<button type="button" data-id="${id}" style="--i:${i}"><span>${label}</span></button>`,
        ).join("")}
      </nav>
      <p class="hint"><kbd>Esc</kbd>Resume<kbd>↑↓</kbd>Choose<kbd>Enter</kbd>Select</p>
    </section>
    <img class="logo" src="${logo}" alt="Duniya Mumbai" />
    <div class="corner">
      <button type="button" class="sound" data-id="sound" aria-label="Sound">
        <kbd>N</kbd>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4Z" fill="currentColor" />
          <path class="waves" d="M15 9a4.2 4.2 0 0 1 0 6M18 6a8.5 8.5 0 0 1 0 12" />
          <path class="cross" d="m15.5 9.5 5 5m0-5-5 5" />
        </svg>
      </button>
      <a class="repo" href="https://${REPO}" target="_blank" rel="noopener">
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
        </svg>
        <span>${REPO}</span>
      </a>
    </div>
    <section class="timeline" aria-label="Time and weather">
      <header>
        <output for="city-time"></output>
        <span class="forecast"></span>
        <button type="button" class="done">Done</button>
      </header>
      <input id="city-time" type="range" aria-label="Time of day" min="0" max="1439" step="1" />
      <div class="hours" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
      <div class="presets">
        <button type="button" value="390">Dawn</button>
        <button type="button" value="720">Noon</button>
        <button type="button" value="1065">Sunset</button>
        <button type="button" value="0">Midnight</button>
      </div>
      <div class="weathers" role="group" aria-label="Weather">
        ${SKIES.map(
          ([id, label]) =>
            `<button type="button" value="${id}">${label}</button>`,
        ).join("")}
      </div>
    </section>
    <section class="panel" data-panel="controls" aria-label="Controls">
      <button type="button" class="close" aria-label="Back">×</button>
      <h3>Controls</h3>
      <div class="groups">
        ${CONTROLS.map(
          ([title, rows]) =>
            `<div class="group"><h4>${title}</h4>${rows
              .map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`)
              .join("")}</div>`,
        ).join("")}
      </div>
    </section>
    <section class="panel" data-panel="settings" aria-label="Settings">
      <button type="button" class="close" aria-label="Back">×</button>
      <h3>Settings</h3>
      <label class="row">
        <span>Look sensitivity <output></output></span>
        <input type="range" name="sensitivity" min="0.25" max="2.5" step="0.05" />
      </label>
      <label class="row toggle">
        <span>Invert look up / down</span>
        <input type="checkbox" name="invertY" />
        <i></i>
      </label>
      <label class="row toggle">
        <span>Show frame rate</span>
        <input type="checkbox" name="showFps" />
        <i></i>
      </label>
      <label class="row toggle">
        <span>Potholes</span>
        <input type="checkbox" name="potholes" />
        <i></i>
      </label>
      <label class="row toggle">
        <span>Speed breakers</span>
        <input type="checkbox" name="breakers" />
        <i></i>
      </label>
      <h4>Graphics</h4>
      ${GRAPHICS.map(graphicsRow).join("")}
      <div class="reload" role="status" hidden>
        <span>World detail changes when the game reloads. You start again at Fort.</span>
        <button type="button">Reload now</button>
      </div>
      <button type="button" class="reset">Reset to defaults</button>
    </section>`;
  hud.append(root);

  const find = <E extends HTMLElement>(selector: string) =>
    root.querySelector(selector) as E;
  const buttons: HTMLButtonElement[] = Array.from(
      root.querySelectorAll("nav button"),
    ),
    repo = find(".repo"),
    restartLabel = root.querySelector('[data-id="restart"] span')!,
    sound = find(".sound"),
    slider = find('[name="sensitivity"]') as HTMLInputElement,
    sliderOut = find(".row output"),
    timeButton = find<HTMLButtonElement>('[data-id="time"]'),
    timeSlider = find<HTMLInputElement>("#city-time"),
    skies = Array.from(
      root.querySelectorAll<HTMLButtonElement>(".weathers button"),
    ),
    invert = find('[name="invertY"]') as HTMLInputElement,
    fps = find('[name="showFps"]') as HTMLInputElement,
    potholes = find('[name="potholes"]') as HTMLInputElement,
    breakers = find('[name="breakers"]') as HTMLInputElement,
    reload = find(".reload") as HTMLElement;
  /** @returns the inputs of a graphics option */
  const inputsFor = (key: string): HTMLInputElement[] =>
    Array.from(root.querySelectorAll(`[name="${key}"]`));
  let open = false,
    panel: string | null = null,
    armed = 0, // restart confirmation deadline (ms)
    lapse: ReturnType<typeof setTimeout> | undefined; // takes the question back

  function showTime(minutes: number) {
    const text = clockText(minutes);
    timeSlider.value = String(Math.floor(minutes));
    timeSlider.setAttribute("aria-valuetext", text);
    find(".timeline output").textContent = text;
    find(".forecast").textContent = describeSky(minutes, cityWeather.air);
    for (const b of skies)
      b.setAttribute("aria-pressed", String(b.value === cityWeather.choice));
    timeButton.querySelector("span")!.dataset.clock = text;
  }
  function chooseTime(minutes: number) {
    showTime(minutes);
    onTime(minutes);
  }
  timeSlider.addEventListener("input", () =>
    chooseTime(timeSlider.valueAsNumber),
  );
  for (const b of root.querySelectorAll<HTMLButtonElement>(".presets button"))
    b.addEventListener("click", () => chooseTime(Number(b.value)));
  for (const b of skies)
    b.addEventListener("click", () => {
      onWeather(b.value as WeatherChoice);
      showTime(cityTime() ?? timeSlider.valueAsNumber);
    });
  find(".done").addEventListener("click", closePanel);

  function syncInputs() {
    slider.value = String(settings.sensitivity);
    slider.style.setProperty(
      "--fill",
      ((settings.sensitivity - 0.25) / 2.25) * 100 + "%",
    );
    sliderOut.textContent = settings.sensitivity.toFixed(2) + "×";
    invert.checked = settings.invertY;
    fps.checked = settings.showFps;
    potholes.checked = settings.potholes;
    breakers.checked = settings.breakers;
    sound.setAttribute("aria-pressed", String(settings.sound));
    for (const [key, , choices] of GRAPHICS)
      for (const input of inputsFor(key))
        input.checked = choices
          ? input.value ===
            String(graphics.values[key as keyof GraphicsOptions])
          : (graphics.values[key as keyof GraphicsOptions] as boolean);
    reload.hidden = !graphics.needsReload;
  }
  function changed() {
    syncInputs();
    saveSettings(settings);
    onSettings?.(settings);
  }
  /** @returns whether the sound is on now */
  function toggleSound() {
    settings.sound = !settings.sound;
    changed();
    return settings.sound;
  }
  slider.addEventListener("input", () => {
    settings.sensitivity = Number(slider.value);
    changed();
  });
  invert.addEventListener("change", () => {
    settings.invertY = invert.checked;
    changed();
  });
  fps.addEventListener("change", () => {
    settings.showFps = fps.checked;
    changed();
  });
  potholes.addEventListener("change", () => {
    settings.potholes = potholes.checked;
    changed();
  });
  breakers.addEventListener("change", () => {
    settings.breakers = breakers.checked;
    changed();
  });
  for (const [key, , choices] of GRAPHICS)
    for (const input of inputsFor(key))
      input.addEventListener("change", () => {
        graphics.set(
          key,
          choices
            ? choices.find(([value]) => String(value) === input.value)![0]
            : input.checked,
        );
        syncInputs();
      });
  reload.querySelector("button")!.addEventListener("click", () => onReload());
  for (const b of root.querySelectorAll(".close"))
    b.addEventListener("click", closePanel);
  root.querySelector(".reset")!.addEventListener("click", () => {
    // The sound is switched in the menu, not in this panel.
    Object.assign(settings, defaults, { sound: settings.sound });
    graphics.reset();
    changed();
  });

  function disarm() {
    armed = 0;
    clearTimeout(lapse);
    restartLabel.textContent = "Restart";
    root.querySelector('[data-id="restart"]')!.classList.remove("armed");
  }
  function setPanel(next: string | null) {
    panel = next;
    root.dataset.panel = next ?? "";
    const shown = root.querySelector(`.panel[data-panel="${next}"]`);
    if (shown) shown.scrollTop = 0;
    if (next === "time") timeSlider.focus({ preventScroll: true });
    for (const b of buttons) b.classList.toggle("on", b.dataset.id === next);
  }
  function closePanel() {
    const from = panel;
    setPanel(null);
    find(`[data-id="${from}"]`)?.focus();
  }
  function pick(id?: string) {
    if (id !== "restart") disarm();
    if (id === "resume") hide(true);
    else if (id === "map") {
      hide(false);
      onMap();
    } else if (id === "photos") {
      hide(false);
      onPhotos();
    } else if (id === "controls" || id === "settings" || id === "time")
      setPanel(panel === id ? null : id);
    else if (id === "sound") toggleSound();
    else if (id === "restart") {
      if (performance.now() < armed) {
        hide(true);
        onRestart();
      } else {
        armed = performance.now() + 3000;
        lapse = setTimeout(disarm, 3000);
        restartLabel.textContent = "Press again to restart";
        root.querySelector('[data-id="restart"]')!.classList.add("armed");
      }
    }
  }
  sound.addEventListener("click", () => pick("sound"));
  for (const b of buttons) {
    b.addEventListener("click", () => pick(b.dataset.id));
    b.addEventListener("pointerenter", () => b.focus({ preventScroll: true }));
  }
  // Clicks on the veil beside the menu do nothing; they must not reach the game.
  root.addEventListener("pointerdown", (e) => e.stopPropagation());
  root.addEventListener("mousedown", (e) => e.stopPropagation());

  function show() {
    if (open) return;
    open = true;
    disarm();
    setPanel(null);
    syncInputs();
    const minutes = cityTime();
    timeButton.disabled = minutes === null;
    if (minutes !== null) showTime(minutes);
    else delete timeButton.querySelector("span")!.dataset.clock;
    root.querySelector(".where")!.textContent = where!() || "Mumbai";
    (find('[data-id="restart"]') as HTMLButtonElement).disabled = !canRestart();
    (find('[data-id="map"]') as HTMLButtonElement).disabled = !canTravel();
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    buttons[0].focus({ preventScroll: true });
  }
  function hide(resume: boolean) {
    if (!open) return;
    open = false;
    disarm();
    root.classList.remove("open");
    root.setAttribute("aria-hidden", "true");
    (document.activeElement as HTMLElement)?.blur?.();
    if (resume) onResume();
  }

  onSettings?.(settings);
  return {
    settings,
    get open() {
      return open;
    },
    show,
    hide,
    toggleSound,
    /** Keyboard while paused. */
    key(e: KeyboardEvent) {
      if (e.code === "Escape") {
        e.preventDefault();
        if (panel) closePanel();
        else hide(true);
        return;
      }
      if (panel === "time") {
        // Keep native arrow, Page, Home and End behaviour on the slider.
        if (e.code === "Enter" && document.activeElement === timeSlider) {
          e.preventDefault();
          closePanel();
        }
        return;
      }
      if (e.repeat) return;
      const usable: HTMLElement[] = buttons.filter((b) => !b.disabled);
      if (!panel) usable.push(sound, repo); // hidden behind an open panel
      const at = usable.findIndex((b) => b === document.activeElement);
      if (["ArrowDown", "KeyS", "ArrowUp", "KeyW"].includes(e.code)) {
        e.preventDefault();
        const step = e.code === "ArrowDown" || e.code === "KeyS" ? 1 : -1;
        const next = usable[(at + step + usable.length) % usable.length];
        next.focus();
      } else if ((e.code === "Enter" || e.code === "Space") && at >= 0) {
        e.preventDefault(); // no second, native click on the focused item
        if (usable[at] === repo) repo.click();
        else pick(usable[at].dataset.id);
      } else if (e.code === "KeyM" && canTravel()) {
        pick("map");
      } else if (e.code === "KeyP") {
        pick("photos");
      } else if (isSoundKey(e)) toggleSound();
    },
  };
}
