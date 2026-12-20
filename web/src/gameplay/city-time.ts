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

// A repeatable coastal forecast. Cloud banks arrive before the showers,
// then the road stays wet for a while as they clear.
export function weatherAt(minutes: number) {
  const hour = minutes / 60;
  const pulse = (centre: number, peak: number, width: number) =>
    1 - rise(Math.abs(hour - centre), peak, width);
  const mist = pulse(6, 0.4, 2.8);
  const cloud = pulse(13.8, 0.65, 1.65) + 0.9 * pulse(22, 0.5, 1.7);
  const rain = pulse(14, 0.24, 0.88) + 0.75 * pulse(22.15, 0.15, 0.75);
  const wet = Math.max(rain, pulse(14.5, 0.4, 1.4), pulse(22.6, 0.3, 1.3));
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
    cloud,
    mist,
    rain,
    wet,
  };
}

export function forecast(minutes: number) {
  const w = weatherAt(minutes);
  if (w.rain > 0.05) return "Showers";
  if (w.cloud > 0.45) return "Overcast";
  if (w.mist > 0.32) return "Morning mist";
  if (w.night > 0.6) return "Clear night";
  if (w.dusk > 0.6) return "Twilight";
  if (w.golden > 0.45) return "Golden hour";
  return "Clear skies";
}
