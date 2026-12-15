// Pause menu (Esc). The city freezes behind a dimmed, blurred veil. Items:
// resume, the city map, a controls card, settings, and a guarded restart.
// Arrow keys or W/S move, Enter picks, Esc steps back out.

/** Setting, label, its choices (a switch without) and a note. */
import type { createGraphics } from "../render/graphics.ts";
import type { GraphicsOptions } from "../render/graphics.ts";

type GraphicsRow = [
  key: string,
  label: string,
  choices?: [value: string, text: string][],
  note?: string,
];

const STORE = "duniya.settings";
export const defaults = { sensitivity: 1, invertY: false, showFps: true };

/** Settings from storage, falling back to defaults for anything missing. */
export function loadSettings(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(STORE) ?? "{}");
    const out = { ...defaults };
    if (Number.isFinite(saved.sensitivity))
      out.sensitivity = Math.min(2.5, Math.max(0.25, saved.sensitivity));
    if (typeof saved.invertY === "boolean") out.invertY = saved.invertY;
    if (typeof saved.showFps === "boolean") out.showFps = saved.showFps;
    return out;
  } catch {
    return { ...defaults };
  }
}
function saveSettings(settings: {
  sensitivity: number;
  invertY: boolean;
  showFps: boolean;
}) {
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
      ["E", "Enter vehicle"],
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
      ["F", "Find a fare"],
      ["E", "Get out"],
    ],
  ],
  [
    "City",
    [
      ["M", "Map"],
      ["1", "Back to the Fort taxi"],
      ["2–4", "Travel"],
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
    "Traffic, crowds, textures and how far the city is drawn",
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
      ["taa", "Temporal"],
      ["fxaa", "FXAA"],
      ["off", "Off"],
    ],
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
  ["controls", "Controls"],
  ["settings", "Settings"],
  ["restart", "Restart at Fort"],
];

export function createPauseMenu({
  hud,
  where,
  earned,
  canRestart,
  onResume,
  onMap,
  onRestart,
  onSettings,
  graphics,
  onReload,
}: {
  hud: HTMLElement;
  where?: () => string | null | undefined;
  earned: () => string;
  canRestart: () => boolean;
  onResume: () => void;
  onMap: () => void;
  onRestart: () => void;
  onSettings: (s: {
    sensitivity: number;
    invertY: boolean;
    showFps: boolean;
  }) => void;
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
      <div class="earned"><span>Fares earned</span><b></b></div>
      <nav>
        ${ITEMS.map(
          ([id, label], i) =>
            `<button type="button" data-id="${id}" style="--i:${i}"><span>${label}</span></button>`,
        ).join("")}
      </nav>
      <p class="hint"><kbd>Esc</kbd>Resume<kbd>↑↓</kbd>Choose<kbd>Enter</kbd>Select</p>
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
    restartLabel = root.querySelector('[data-id="restart"] span')!,
    slider = find('[name="sensitivity"]') as HTMLInputElement,
    sliderOut = root.querySelector("output")!,
    invert = find('[name="invertY"]') as HTMLInputElement,
    fps = find('[name="showFps"]') as HTMLInputElement,
    reload = find(".reload") as HTMLElement;
  /** @returns the inputs of a graphics option */
  const inputsFor = (key: string): HTMLInputElement[] =>
    Array.from(root.querySelectorAll(`[name="${key}"]`));
  let open = false,
    panel: string | null = null,
    armed = 0; // restart confirmation deadline (ms)

  function syncInputs() {
    slider.value = String(settings.sensitivity);
    slider.style.setProperty(
      "--fill",
      ((settings.sensitivity - 0.25) / 2.25) * 100 + "%",
    );
    sliderOut.textContent = settings.sensitivity.toFixed(2) + "×";
    invert.checked = settings.invertY;
    fps.checked = settings.showFps;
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
    Object.assign(settings, defaults);
    graphics.reset();
    changed();
  });

  function disarm() {
    armed = 0;
    restartLabel.textContent = "Restart at Fort";
    root.querySelector('[data-id="restart"]')!.classList.remove("armed");
  }
  function setPanel(next: string | null) {
    panel = next;
    root.dataset.panel = next ?? "";
    const shown = root.querySelector(`.panel[data-panel="${next}"]`);
    if (shown) shown.scrollTop = 0;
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
    } else if (id === "controls" || id === "settings")
      setPanel(panel === id ? null : id);
    else if (id === "restart") {
      if (performance.now() < armed) {
        hide(true);
        onRestart();
      } else {
        armed = performance.now() + 3000;
        restartLabel.textContent = "Press again to restart";
        root.querySelector('[data-id="restart"]')!.classList.add("armed");
      }
    }
  }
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
    root.querySelector(".where")!.textContent = where!() || "Mumbai";
    root.querySelector(".earned b")!.textContent = earned();
    (find('[data-id="restart"]') as HTMLButtonElement).disabled = !canRestart();
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    buttons[0].focus({ preventScroll: true });
  }
  function hide(resume: boolean) {
    if (!open) return;
    open = false;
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
    /** Keyboard while paused. */
    key(e: KeyboardEvent) {
      if (e.code === "Escape") {
        e.preventDefault();
        if (panel) closePanel();
        else hide(true);
        return;
      }
      if (e.repeat) return;
      const usable = buttons.filter((b) => !b.disabled);
      const at = usable.findIndex((b) => b === document.activeElement);
      if (["ArrowDown", "KeyS", "ArrowUp", "KeyW"].includes(e.code)) {
        e.preventDefault();
        const step = e.code === "ArrowDown" || e.code === "KeyS" ? 1 : -1;
        const next = usable[(at + step + usable.length) % usable.length];
        next.focus();
      } else if ((e.code === "Enter" || e.code === "Space") && at >= 0) {
        e.preventDefault(); // no second, native click on the focused button
        pick(usable[at].dataset.id);
      } else if (e.code === "KeyM") {
        pick("map");
      }
    },
  };
}
