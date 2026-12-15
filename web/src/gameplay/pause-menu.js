// Pause menu (Esc). The city freezes behind a dimmed, blurred veil. Items:
// resume, the city map, a controls card, settings, and a guarded restart.
// Arrow keys or W/S move, Enter picks, Esc steps back out.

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
function saveSettings(settings) {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    // Private windows and blocked storage: settings last for this visit.
  }
}

const CONTROLS = [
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
      <button type="button" class="reset">Reset to defaults</button>
    </section>`;
  hud.append(root);

  const buttons = [...root.querySelectorAll("nav button")],
    restartLabel = root.querySelector('[data-id="restart"] span'),
    slider = root.querySelector('[name="sensitivity"]'),
    sliderOut = root.querySelector("output"),
    invert = root.querySelector('[name="invertY"]'),
    fps = root.querySelector('[name="showFps"]');
  let open = false,
    panel = null,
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
  root.querySelector(".reset").addEventListener("click", () => {
    Object.assign(settings, defaults);
    changed();
  });

  function disarm() {
    armed = 0;
    restartLabel.textContent = "Restart at Fort";
    root.querySelector('[data-id="restart"]').classList.remove("armed");
  }
  function setPanel(next) {
    panel = next;
    root.dataset.panel = next ?? "";
    for (const b of buttons) b.classList.toggle("on", b.dataset.id === next);
  }
  function pick(id) {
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
        root.querySelector('[data-id="restart"]').classList.add("armed");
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
    root.querySelector(".where").textContent = where() || "Mumbai";
    root.querySelector(".earned b").textContent = earned();
    root.querySelector('[data-id="restart"]').disabled = !canRestart();
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    buttons[0].focus({ preventScroll: true });
  }
  function hide(resume) {
    if (!open) return;
    open = false;
    root.classList.remove("open");
    root.setAttribute("aria-hidden", "true");
    document.activeElement?.blur?.();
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
    key(e) {
      if (e.code === "Escape") {
        e.preventDefault();
        if (panel) {
          const from = panel;
          setPanel(null);
          root.querySelector(`[data-id="${from}"]`)?.focus();
        } else hide(true);
        return;
      }
      if (e.repeat) return;
      const usable = buttons.filter((b) => !b.disabled);
      const at = usable.indexOf(document.activeElement);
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
