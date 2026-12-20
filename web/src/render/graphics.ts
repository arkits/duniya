// Graphics options from the settings menu, kept between visits. Anything the
// player has not chosen follows the device, and the URL switches used for
// testing (?quality, ?scale, ?aa) win over both.

const STORE = "duniya.graphics";

/** How much world detail is built, also the general quality level. */
export type Detail = "low" | "high";
/** How many vehicles are about (vehicles/street-traffic.ts). */
export type Density = "low" | "medium" | "high";
export interface GraphicsOptions {
  detail: Detail;
  traffic: Density;
  scale: "auto" | number;
  aa: "taa" | "taau" | "fxaa" | "off";
  shadows: "high" | "low" | "off";
  ao: boolean;
  bloom: boolean;
  puddles: boolean;
  blur: boolean; // streaks at the edges of the frame at speed
}

/** The values each option can take. */
export const CHOICES: Readonly<Record<string, (string | number | boolean)[]>> =
  Object.freeze({
    detail: ["low", "high"],
    traffic: ["low", "medium", "high"],
    scale: ["auto", 1, 0.85, 0.7, 0.5],
    aa: ["taa", "taau", "fxaa", "off"],
    shadows: ["high", "low", "off"],
    ao: [true, false],
    bloom: [true, false],
    puddles: [true, false],
    blur: [true, false],
  });

/** Saved choices that are still valid; options never chosen are left out. */
export function loadGraphics(storage?: Storage): Partial<GraphicsOptions> {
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
export function graphicsDefaults(quality: Detail): GraphicsOptions {
  return {
    detail: quality,
    traffic: "medium",
    scale: "auto",
    aa: quality === "high" ? "taa" : "fxaa",
    shadows: quality,
    ao: true,
    bloom: true,
    puddles: true,
    blur: quality === "high",
  };
}

type Loose = Record<string, any>;
type Listener = (values: GraphicsOptions, changed: string[]) => void;

/** The options in effect. */
export function createGraphics({
  quality,
  device,
  forced = {},
  storage,
}: {
  /** What this page was loaded with. */
  quality: Detail;
  /** What the device gets by default. */
  device: Detail;
  /** Options pinned by the URL for this visit. */
  forced?: Partial<GraphicsOptions>;
  /** localStorage unless testing. */
  storage?: Storage;
}) {
  const chosen = loadGraphics(storage);
  const initial = () => ({ ...graphicsDefaults(quality), ...chosen });
  const values: GraphicsOptions = {
    ...initial(),
    detail: quality,
    ...forced,
  };
  const listeners = new Set<Listener>();
  function changed(keys: string[]) {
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
    set(key: string, value: string | number | boolean) {
      if (!CHOICES[key]?.includes(value) || (values as Loose)[key] === value)
        return;
      (values as Loose)[key] = (chosen as Loose)[key] = value;
      changed([key]);
    },
    reset() {
      const before = { ...values };
      for (const key of Object.keys(chosen)) delete (chosen as Loose)[key];
      Object.assign(values, graphicsDefaults(device));
      changed(
        Object.keys(values).filter(
          (k) => (values as Loose)[k] !== (before as Loose)[k],
        ),
      );
    },
    /** `listener(values, changedKeys)` runs after every change. */
    onChange(listener: Listener) {
      listeners.add(listener);
    },
  };
}
