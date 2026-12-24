// What the benchmark plays. Each scenario sets the game up and then steers it
// with the same keys a player has, one fixed 1/60 s step per frame. Together
// they cover what costs the most: crowds, traffic, streaming, wet roads,
// lamps, crashes, the sea and the arenas.
import { SEA_LINK, toMapX, toMapZ } from "../world/sites.ts";
import type { Weather } from "../gameplay/weather.ts";
import type { XZ } from "../types/vehicles.ts";

/** What main.ts lets a scenario do. */
export interface Game {
  /** Back to the start, with the city mended. */
  restart(): void;
  /** By travel key or landmark, as on the map. */
  travel(code: string): Promise<void>;
  /** On foot to the nearest free spot. */
  visit(at: XZ): Promise<void>;
  /** Into a car on the street nearest to a point. */
  ride(at: XZ, towards: XZ): Promise<void>;
  /** On foot at exactly this spot. */
  stand(at: XZ, yaw: number): void;
  /** Steers along the streets, or straight, to `at`. True once it is there. */
  driveTo(at: XZ, cap: number, dt: number, streets?: boolean): boolean;
  hold(code: string, on?: boolean): void;
  press(code: string): void;
  look(yaw: number, pitch?: number): void;
  /** Minutes past midnight, and the weather, which then stays as it is. */
  clock(minutes: number, sky?: Weather): void;
  crime(stars: number): void;
  explode(ahead: number): void;
  attack(on: boolean): void;
  readonly at: XZ & { y: number };
  readonly yaw: number;
  /** Share of the full resolution drawn. */
  readonly scale: number;
}

export interface Scenario {
  about: string;
  /** s measured, after the game has settled. */
  seconds: number;
  setup(game: Game): void | Promise<void>;
  /** Runs before each frame, `t` s in. Also while settling, with t < 0. */
  step?(game: Game, t: number, dt: number): void;
}

/** Calls back once as `t` passes each of these times. */
function cues(list: [at: number, run: (game: Game) => void][]) {
  let next = 0;
  return {
    reset: () => (next = 0),
    step(game: Game, t: number) {
      while (next < list.length && t >= list[next][0]) list[next++][1](game);
    },
  };
}

/** Drives through these points in turn, in m/s at most. */
function tour(points: XZ[], cap: number) {
  let next = 0;
  return {
    reset: () => (next = 0),
    step(game: Game, _t: number, dt: number) {
      if (game.driveTo(points[next], cap, dt))
        next = (next + 1) % points.length;
    },
  };
}

const AFTERNOON = 15 * 60 + 30,
  SHOWERS = 14 * 60,
  NIGHT = 20 * 60 + 30,
  WET_NIGHT = 22 * 60 + 9;

// Corners of the streamed city, from the names on its map.
const DADAR = { x: 510, z: -3279 },
  PAREL = { x: 232, z: -2508 },
  MATUNGA = { x: 691, z: -3568 },
  BHULESHWAR = { x: 133, z: -692 },
  BYCULLA = { x: 459, z: -1427 },
  NAGPADA = { x: 172, z: -1224 },
  ANDHERI = { x: 361, z: -6722 },
  JOGESHWARI = { x: 480, z: -7428 };

// 2 km on, in the lane the motorcycle starts in.
const bridgeEnd = {
  x: toMapX(SEA_LINK, -2170, 4.48),
  z: toMapZ(SEA_LINK, -2170, 4.48),
};

const fortRound = tour(
    [
      { x: 72, z: -120 },
      { x: 0, z: -84 },
      { x: 0, z: 40 },
      { x: 72, z: 60 },
    ],
    11,
  ),
  dadarRun = tour([MATUNGA, DADAR, PAREL], 17),
  nightRun = tour([NAGPADA, BYCULLA, BHULESHWAR], 14),
  cabinRun = tour([JOGESHWARI, ANDHERI], 15),
  chase = tour([BHULESHWAR, NAGPADA, BYCULLA], 24);

const brawl = cues([
  [0, (g) => g.crime(2)],
  [1, (g) => g.press("KeyQ")],
  [2, (g) => g.attack(true)],
  [5, (g) => g.attack(false)],
  // Whoever stands still is arrested, and the picture with them.
  [5, (g) => g.hold("ShiftLeft")],
  [5, (g) => g.hold("KeyW")],
]);
const blasts = cues([
  [0.5, (g) => g.explode(14)],
  [3, (g) => g.explode(20)],
  [5.5, (g) => g.explode(10)],
]);

export const scenarios: Record<string, Scenario> = {
  "fort-stand": {
    about: "The start of the game, looking round the market in Fort",
    seconds: 10,
    setup(g) {
      g.restart();
      g.clock(AFTERNOON);
    },
    step: (g, t) => g.look(0.518 + Math.max(0, t) * 0.63, 0.099),
  },
  "fort-run": {
    about: "Running up the market street through the crowd",
    seconds: 12,
    setup(g) {
      g.restart();
      g.clock(AFTERNOON);
      g.stand({ x: 72, z: 60 }, 0);
    },
    step(g, t) {
      g.hold("ShiftLeft", t > 0);
      g.hold("KeyW", t > 0);
      // Down the middle of the road.
      g.look(Math.atan2(g.at.x - 72, 8), 0.099);
    },
  },
  "fort-drive": {
    about: "A taxi round the blocks of Fort in traffic",
    seconds: 20,
    async setup(g) {
      fortRound.reset();
      g.clock(AFTERNOON);
      await g.ride({ x: 72, z: 20 }, { x: 72, z: -120 });
    },
    step: fortRound.step,
  },
  "city-drive": {
    about: "Across Dadar, Matunga and Parel at speed, streaming tiles",
    seconds: 30,
    async setup(g) {
      dadarRun.reset();
      g.clock(AFTERNOON);
      await g.ride(DADAR, MATUNGA);
    },
    step: dadarRun.step,
  },
  "wet-night-drive": {
    about: "Byculla in a shower after dark: lamps, headlights and reflections",
    seconds: 20,
    async setup(g) {
      nightRun.reset();
      g.clock(WET_NIGHT, "rain");
      await g.ride(BHULESHWAR, NAGPADA);
    },
    step: nightRun.step,
  },
  "cabin-drive": {
    about: "From the driver's seat in Andheri, with working mirrors",
    seconds: 20,
    async setup(g) {
      cabinRun.reset();
      g.clock(AFTERNOON);
      await g.ride(ANDHERI, JOGESHWARI);
      g.press("KeyV");
    },
    step: cabinRun.step,
  },
  "police-chase": {
    about: "Five stars in the lanes of Bhuleshwar",
    seconds: 20,
    async setup(g) {
      chase.reset();
      g.clock(NIGHT);
      await g.ride(BYCULLA, NAGPADA);
      g.crime(5);
    },
    step: chase.step,
  },
  shootout: {
    about: "Shooting in the market in Fort, then running from the police",
    seconds: 12,
    setup(g) {
      brawl.reset();
      g.restart();
      g.clock(AFTERNOON);
      g.look(0, 0.05);
    },
    step: brawl.step,
  },
  explosions: {
    about: "Three blasts among the stalls, traffic and people of Fort",
    seconds: 10,
    setup(g) {
      blasts.reset();
      g.restart();
      g.clock(AFTERNOON);
      g.look(0, 0.12);
    },
    step: blasts.step,
  },
  chowpatty: {
    about: "The beach in a shower, crowd and surf",
    seconds: 12,
    async setup(g) {
      g.clock(SHOWERS, "rain");
      await g.travel("Digit2");
    },
    step: (g, t) => g.look(g.yaw + (t > 0 ? 0.5 / 60 : 0), 0.146),
  },
  gateway: {
    about: "Running across Apollo Bunder through the pigeons",
    seconds: 12,
    async setup(g) {
      g.clock(AFTERNOON);
      await g.travel("Digit4");
    },
    step(g, t) {
      g.hold("ShiftLeft", t > 2);
      g.hold("KeyW", t > 2);
    },
  },
  sealink: {
    about: "The Sea Link on a motorcycle, with its traffic",
    seconds: 15,
    async setup(g) {
      g.clock(AFTERNOON);
      await g.travel("Digit3");
    },
    step(g, t, dt) {
      if (t > -1) g.driveTo(bridgeEnd, 19, dt, false);
    },
  },
  helicopter: {
    about: "Vertical departure from the west hangar",
    seconds: 25,
    async setup(g) {
      g.clock(AFTERNOON);
      await g.travel("Digit0");
      g.press("KeyE");
    },
    step(g, t) {
      g.hold("Space", t < 12);
      g.hold("KeyW", t > 6);
    },
  },
  flight: {
    about: "Off the runway in a Cessna and over the suburbs",
    seconds: 35,
    async setup(g) {
      g.clock(AFTERNOON);
      await g.travel("Digit9");
      g.press("KeyE");
    },
    step(g, t) {
      g.hold("KeyW", t > -1);
      g.hold("ArrowDown", t > 10 && t < 18);
    },
  },
  travel: {
    about: "Jumping between five parts of the city",
    seconds: 20,
    setup: (g) => {
      g.restart();
      g.clock(AFTERNOON);
      hops.reset();
    },
    step: (g, t) => hops.step(g, t),
  },
  temple: arena("The underground temple", "Digit5"),
  docks: arena("The docks arena", "Digit8"),
  mill: arena("The mill arena", "Digit7"),
  tempest: arena("The tempest arena", "Digit6"),
};
const hops = cues([
  [0, (g) => void g.visit(DADAR)],
  [4, (g) => void g.travel("Sight2")],
  [8, (g) => void g.travel("Digit4")],
  [12, (g) => void g.visit(ANDHERI)],
  [16, (g) => void g.travel("Sight0")],
]);

function arena(about: string, code: string): Scenario {
  return {
    about,
    seconds: 12,
    setup: (g) => g.travel(code),
    step(g, t) {
      g.hold("KeyW", t > 0 && t < 2);
      g.look(g.yaw + (t > 4 ? 0.4 / 60 : 0));
    },
  };
}
