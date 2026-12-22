// The weather. It keeps no time of day: any of these can come at any hour.
// Left on random, one spell follows another for as long as the clock runs.

/** What the air is like, each 0 to 1. */
export interface Air {
  cloud: number;
  rain: number;
  mist: number;
  /** Of the ground. It stays wet for a while after the rain. */
  wet: number;
}

export const WEATHERS = ["clear", "cloudy", "rain", "mist"] as const;
export type Weather = (typeof WEATHERS)[number];
export type WeatherChoice = Weather | "random";

export const AIR: Readonly<Record<Weather, Readonly<Air>>> = Object.freeze({
  clear: { cloud: 0, rain: 0, mist: 0, wet: 0 },
  cloudy: { cloud: 1, rain: 0, mist: 0, wet: 0 },
  rain: { cloud: 1, rain: 1, mist: 0, wet: 1 },
  mist: { cloud: 0, rain: 0, mist: 1, wet: 0 },
});
const ODDS: Record<Weather, number> = {
  clear: 0.5,
  cloudy: 0.22,
  rain: 0.2,
  mist: 0.08,
};
// Game minutes, which pass at one per second of play.
const SPELL = [90, 300];

/** One of them by the odds, but never `last` again. */
export function drawWeather(random: () => number, last?: Weather): Weather {
  const open = WEATHERS.filter((w) => w !== last);
  let left = random() * open.reduce((sum, w) => sum + ODDS[w], 0);
  return open.find((w) => (left -= ODDS[w]) < 0) ?? open[0];
}

/** `from` moved towards `to`, the whole way from 0 to 1 in `span` minutes. */
const drift = (from: number, to: number, minutes: number, span: number) =>
  from + Math.max(-minutes / span, Math.min(minutes / span, to - from));

export function createWeather(random: () => number = Math.random) {
  const spell = () => SPELL[0] + (SPELL[1] - SPELL[0]) * random();
  let choice: WeatherChoice = "random",
    now = drawWeather(random),
    left = spell();
  const air: Air = { ...AIR[now] };
  return {
    air: air as Readonly<Air>,
    get now() {
      return now;
    },
    get choice() {
      return choice;
    },
    /** Changes it at once. Random picks something else and keeps changing. */
    choose(next: WeatherChoice) {
      choice = next;
      now = next === "random" ? drawWeather(random, now) : next;
      left = spell();
      Object.assign(air, AIR[now]);
    },
    advance(minutes: number) {
      if (choice === "random" && (left -= minutes) <= 0) {
        now = drawWeather(random, now);
        left = spell();
      }
      const to = AIR[now];
      // Clouds gather before a shower, and only part once it is over.
      const rain = air.cloud > 0.6 ? to.rain : 0;
      air.rain = drift(air.rain, rain, minutes, 20);
      air.cloud = drift(air.cloud, air.rain > 0.3 ? 1 : to.cloud, minutes, 25);
      air.mist = drift(air.mist, to.mist, minutes, 40);
      air.wet =
        air.rain > 0.1
          ? drift(air.wet, 1, minutes, 15)
          : drift(air.wet, to.wet, minutes, 70);
    },
  };
}
