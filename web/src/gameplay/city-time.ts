import { AIR, type Air } from "./weather.ts";

// One minute in Mumbai passes per second of simulation. Keep fractional
// minutes between frames, even though the menu only shows whole minutes.
export const START_TIME = 15 * 60 + 30;
export const advanceTime = (minutes: number, seconds: number) =>
  (minutes + seconds) % 1440;

export function clockText(minutes: number) {
  const digits = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return digits(minutes / 60) + ":" + digits(minutes % 60);
}

function rise(x: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (x - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/** Where the sun is, and how far the light of day has gone. */
function daylight(minutes: number) {
  const hour = minutes / 60;
  // Sunrise at 06:15 and sunset at 18:15. Let the lamps come on
  // before the last colour drains from the sky.
  const angle = ((hour - 6.25) * Math.PI) / 12;
  const height = Math.sin(angle);
  const golden = 1 - rise(height, 0.14, 0.54);
  const dusk = 1 - rise(height, -0.08, 0.08);
  const evening = 1 - rise(height, -0.22, 0.09);
  const night = 1 - rise(height, -0.44, -0.08);
  return {
    angle,
    height,
    golden,
    dusk,
    evening,
    night,
  };
}

/** The sky at an hour of the day (weather.ts has nothing to do with it). */
export const skyAt = (minutes: number, air: Readonly<Air> = AIR.clear) => ({
  ...daylight(minutes),
  ...air,
});

/** In a word or two, for the pause menu. */
export function describeSky(minutes: number, air: Readonly<Air>) {
  const w = skyAt(minutes, air);
  if (w.rain > 0.05) return "Showers";
  if (w.cloud > 0.45) return "Overcast";
  if (w.mist > 0.32) return "Mist";
  if (w.night > 0.6) return "Clear night";
  if (w.dusk > 0.6) return "Twilight";
  if (w.golden > 0.45) return "Golden hour";
  return "Clear skies";
}
