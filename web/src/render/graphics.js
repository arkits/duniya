// Graphics options from the settings menu, kept between visits. Anything the
// player has not chosen follows the device, and the URL switches used for
// testing (?quality, ?scale, ?aa) win over both.

const STORE = "duniya.graphics";

/** The values each option can take. */
/** @type {Readonly<Record<string, (string | number | boolean)[]>>} */
export const CHOICES = Object.freeze({
  detail: ["low", "high"],
  scale: ["auto", 1, 0.85, 0.7, 0.5],
  aa: ["taa", "fxaa", "off"],
  shadows: ["high", "low", "off"],
  ao: [true, false],
  bloom: [true, false],
  puddles: [true, false],
});

/** Saved choices that are still valid; options never chosen are left out. */
export function loadGraphics(storage) {
  try {
    const saved = JSON.parse(
      (storage ?? globalThis.localStorage).getItem(STORE) ?? "{}",
    );
    return Object.fromEntries(
      Object.entries(CHOICES)
        .filter(([key, values]) => values.includes(saved[key]))
        .map(([key]) => [key, saved[key]]),
    );
  } catch {
    return {}; // nothing readable is stored, or storage is blocked
  }
}

/** Pure: what the menu shows before the player chooses anything. */
export function graphicsDefaults(quality) {
  return {
    detail: quality,
    scale: "auto",
    aa: quality === "high" ? "taa" : "fxaa",
    shadows: quality,
    ao: true,
    bloom: true,
    puddles: true,
  };
}

/**
 * The options in effect.
 * @param {object} env
 * @param {"low" | "high"} env.quality what this page was loaded with
 * @param {"low" | "high"} env.device what the device gets by default
 * @param {object} [env.forced] options pinned by the URL for this visit
 * @param {Storage} [env.storage] localStorage unless testing
 */
export function createGraphics({ quality, device, forced = {}, storage }) {
  const chosen = loadGraphics(storage);
  const initial = () => ({ ...graphicsDefaults(quality), ...chosen });
  const values = { ...initial(), detail: quality, ...forced };
  const listeners = new Set();
  function changed(keys) {
    try {
      (storage ?? globalThis.localStorage).setItem(
        STORE,
        JSON.stringify(chosen),
      );
    } catch {
      // Private windows and blocked storage: choices last for this visit.
    }
    for (const listener of listeners) listener(values, keys);
  }
  return {
    values,
    /** World detail is built in while loading, so it needs a fresh page. */
    get needsReload() {
      return values.detail !== quality;
    },
    set(key, value) {
      if (!CHOICES[key]?.includes(value) || values[key] === value) return;
      values[key] = chosen[key] = value;
      changed([key]);
    },
    reset() {
      const before = { ...values };
      for (const key of Object.keys(chosen)) delete chosen[key];
      Object.assign(values, graphicsDefaults(device));
      changed(Object.keys(values).filter((k) => values[k] !== before[k]));
    },
    /** `listener(values, changedKeys)` runs after every change. */
    onChange(listener) {
      listeners.add(listener);
    },
  };
}
