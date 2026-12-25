// The recorded sounds in public/audio (scripts/sounds.py bakes them). Loops
// are fetched when first asked for, single sounds by fetchAll().
import { DefaultLoadingManager } from "three";
import { isHandheld } from "../render/device.ts";

/** How many takes there are of each single sound. */
export const TAKES = {
  "engine-start": 2,
  "bike-start": 2,
  "scooter-start": 2,
  "heli-start": 1,
  "cessna-start": 1,
  door: 4,
  "horn-auto": 3,
  "horn-bike": 2,
  "horn-car": 2,
  "horn-truck": 3,
  "horn-bicycle": 3,
  crash: 3,
  bump: 2,
  "hit-person": 3,
  "smash-wood": 3,
  "smash-stone": 3,
  "smash-plastic": 3,
  pole: 3,
  "pole-fall": 3,
  tree: 3,
  "tree-fall": 3,
  punch: 3,
  "punch-heavy": 3,
  talwar: 2,
  "blade-hit": 3,
  whip: 4,
  claws: 3,
  "claws-hit": 3,
  draw: 2,
  "shop-bell": 2,
  "shop-buy": 2,
  "body-fall": 2,
  splash: 2,
  explosion: 3,
  glass: 3,
  "fare-paid": 1,
  whoosh: 1,
  meow: 2,
  bark: 2,
  crow: 4,
  crows: 2,
  train: 3,
  "train-horn": 3,
  passing: 8,
  "steps-pavement": 8,
  "steps-sand": 8,
  "menu-open": 1,
  "menu-close": 1,
  "map-open": 2,
  "map-close": 2,
  bite: 4,
  slurp: 4,
  gurgle: 3,
  retch: 4,
  "police-driver": 5,
  "police-anyone": 5,
};
/** The period of each loop, s. */
export const LOOPS = {
  "auto-idle": 4,
  "auto-drive": 5,
  "bike-idle": 4,
  "bike-drive": 5,
  "car-idle": 4,
  "car-drive": 5,
  "truck-idle": 4,
  "truck-drive": 5,
  "heli-rotor": 5.35,
  "heli-turbine": 8,
  "cessna-idle": 6,
  "cessna-drive": 8,
  turboprop: 8,
  "jet-idle": 8,
  "jet-roar": 8,
  skid: 1.25,
  scrape: 2.33,
  wind: 12,
  road: 8,
  "amb-street-1": 20,
  "amb-street-2": 20,
  "amb-beach": 20,
  "amb-rain": 15,
  "haji-ali": 90,
  "shop-room": 12,
  "shop-radio": 41.739,
};
export type Sound = keyof typeof TAKES;
export type Loop = keyof typeof LOOPS;

// Both ends of a loop's file repeat this much of it, s. Browsers disagree
// about the silence an MP3 starts with, so play a window inside the file.
const MARGIN = 0.1;
const RETRY = 15e3; // ms before a loop that failed to load is tried again

// Decoded at 48 kHz the recordings take some 95 MB, which counts towards the
// limit at which iOS kills the page. Phones keep half the samples.
const HANDHELD_RATE = 24e3; // Hz

// Some browsers keep the silence MP3 encoders add in front. Skip it.
function onset(buffer: AudioBuffer) {
  const first = buffer.getChannelData(0).findIndex((v) => Math.abs(v) > 0.005);
  return Math.max(0, first / buffer.sampleRate - 0.002);
}

export function createRecordings(ctx: AudioContext) {
  const takes = new Map<Sound, { buffer: AudioBuffer; start: number }[]>(),
    last = new Map<Sound, number>(),
    loops = new Map<Loop, AudioBuffer | null>(), // null while it loads
    // Sound is resampled to the rate of the context that decodes it.
    decoder = isHandheld() ? new OfflineAudioContext(1, 1, HANDHELD_RATE) : ctx;
  async function fetched(file: string) {
    const url = DefaultLoadingManager.resolveURL(`/audio/${file}.mp3`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return decoder.decodeAudioData(await response.arrayBuffer());
  }
  const missing = (file: string) => (error: unknown) =>
    console.warn(`No sound for ${file}`, error);
  return {
    fetchAll() {
      for (const [name, count] of Object.entries(TAKES) as [Sound, number][]) {
        const ready: { buffer: AudioBuffer; start: number }[] = [];
        takes.set(name, ready);
        for (let i = 1; i <= count; i++)
          fetched(`${name}-${i}`).then(
            (buffer) => void ready.push({ buffer, start: onset(buffer) }),
            missing(`${name}-${i}`),
          );
      }
    },
    /** A take to start(when, offset), not the one before; null until loaded. */
    take(name: Sound) {
      const ready = takes.get(name);
      if (!ready?.length) return null;
      let i = Math.floor(Math.random() * ready.length);
      if (i === last.get(name)) i = (i + 1) % ready.length;
      last.set(name, i);
      const source = ctx.createBufferSource();
      source.buffer = ready[i].buffer;
      return { source, offset: ready[i].start };
    },
    /** Whether loop() has something to play. Asking fetches it. */
    ready(name: Loop) {
      const buffer = loops.get(name);
      if (buffer === undefined) {
        loops.set(name, null);
        fetched(name).then(
          (b) => void loops.set(name, b),
          (error) => {
            missing(name)(error);
            setTimeout(() => loops.delete(name), RETRY);
          },
        );
      }
      return !!buffer;
    },
    /** The loop, already running; null until loaded. */
    loop(name: Loop) {
      if (!this.ready(name)) return null;
      const buffer = loops.get(name)!;
      const source = ctx.createBufferSource(),
        period = LOOPS[name];
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = MARGIN;
      source.loopEnd = MARGIN + period;
      // Let the call begin with its opening line when entering earshot.
      const offset = name === "haji-ali" ? 0 : Math.random() * period;
      source.start(0, MARGIN + offset);
      return source;
    },
  };
}
