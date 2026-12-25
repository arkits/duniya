// Everything recorded: engines, horns, skids, footsteps and the sound of a
// place, plus recordings that take over from the synthesised blows, crashes
// and blasts (street-audio.ts) once they have loaded.
//
//   const audio = cityAudio(streetAudio())   all of streetAudio(), and:
//   audio.city(moment)                       every frame
//   audio.fell(who, down, at, ear)           every frame, for each person
//   audio.horn(vehicle, inside)              when the player presses it
//   audio.smash(stuff, strength, place)      also "tree", "pole" and their falls
//   audio.swing("whip"), audio.cut("whip")   a blade through the air, and home
//   audio.shop("bell")                       the door of a gun store, its till
//   audio.whoosh()                           as the busted screen clears
//   audio.swish("menu-open")                 the pause menu or map comes or goes
//   audio.mute(on)                           silence all of it, synth included
//
// Nothing loads or plays until unlock() runs from a user gesture. Should the
// frames stop (pause menu, hidden tab) the loops fade by themselves.
import { createRecordings } from "./recordings.ts";
import { createTrainSound, nearestOn } from "./train-sound.ts";
import type { HeardRailway } from "./train-sound.ts";
import { engineOf, runs } from "./engine-sound.ts";
import { revs, shiftGear } from "../vehicles/gearbox.ts";
import { specFor } from "../vehicles/handling.ts";
import type { Spec } from "../vehicles/handling.ts";
import type { Engine } from "./engine-sound.ts";
import type { Loop, Sound } from "./recordings.ts";
import type {
  Flight,
  Point,
  TrafficEntry,
  Vehicle,
  XZ,
} from "../types/vehicles.ts";
import type { Blade } from "../types/shooting.ts";
import type { Object3D } from "three";

/** Where a sound is: [pan -1..1, gain 0..1]. */
type Place = number[];
type Ear = (at: Point, reach: number) => Place;

/** The sounds that recordings replace. */
interface Synth {
  unlock(): void;
  mute(on: boolean): void;
  punch(strength?: number): void;
  smash(stuff: string, strength: number, place?: Place): void;
  boom(place?: Place): void;
  splash?(strength: number, place?: Place): void;
  slash?(): void;
}

type Ambience = Record<"street" | "beach" | "rain", number>;
export type Surroundings = Ambience & { minaret?: Point };

export interface Moment {
  dt: number;
  /** Where a sound is for the camera; its gain halves `reach` metres away. */
  ear: Ear;
  /** The player, on foot or at the wheel. */
  pos: Point;
  active: Vehicle | null;
  flight?: Flight;
  /** The helicopter being flown, or one whose rotor is running down. */
  heli?: { f: Flight; flown: boolean; place: Place } | null;
  speed: number; // m/s, of the active vehicle
  gas: number; // -1..1
  brake: boolean;
  /** Seen from the driver's seat, with the windows up. */
  inside: boolean;
  movers: TrafficEntry[];
  /** The player's figure, or null when nobody is walking. */
  walker: Object3D | null;
  sand: boolean; // under the walker's feet
  around: Surroundings;
  /** The gun store close by: its radio, and how far inside it one is, 0..1. */
  shop?: { radio: Place; inside: number } | null;
  rail: HeardRailway | null;
  /** The police vehicle calling the player out, while one is after them. */
  hailer: Point | null;
  earned: number; // ₹ from fares
}

const VOICES = 5; // traffic engines heard at once, besides the player's
const EARSHOT = 55; // m to the furthest of them
const CAUGHT_UP = 1.5; // s of a chase before the police say anything
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));

// How loud each place is, and each engine.
const PLACES: Ambience = {
  street: 0.5,
  beach: 0.6,
  rain: 0.6,
};
const LOUDNESS: Record<Engine, number> = {
  car: 0.8,
  auto: 0.85,
  bike: 0.85,
  truck: 1,
};
// How loud each blade is through the air. The whip is all crack.
const SWINGS: Record<Exclude<Blade, "kukri">, number> = {
  talwar: 0.5,
  whip: 0.85,
  claws: 0.4,
};
// A place with several recordings drifts from one to another. All are noise
// (breathe() in scripts/sounds.py): a voice in a loop is all anyone hears.
const SCENES: Record<keyof Ambience, Loop[]> = {
  street: ["amb-street-1", "amb-street-2"],
  beach: ["amb-beach"],
  rain: ["amb-rain"],
};

// What a blow sounds like by what took it, and what the synthesiser calls it.
// Small bits of wood, plastic and stone are left to the synthesiser: they
// land by the dozen.
const BLOWS: Record<string, { hard: Sound; soft?: Sound; stuff?: string }> = {
  metal: { hard: "crash", soft: "bump" },
  glass: { hard: "glass", soft: "glass" },
  wood: { hard: "smash-wood" },
  plastic: { hard: "smash-plastic" },
  stone: { hard: "smash-stone" },
  pole: { hard: "pole", soft: "pole", stuff: "metal" },
  "pole-fall": { hard: "pole-fall", soft: "pole-fall", stuff: "metal" },
  tree: { hard: "tree", soft: "tree", stuff: "wood" },
  "tree-fall": { hard: "tree-fall", soft: "tree-fall", stuff: "wood" },
};

/**
 * How likely a driver is to honk in the next second. `waited` is how long
 * they have stood still, `blocked` whether the player is what is in the way.
 */
export const honking = (waited: number, blocked: boolean) =>
  blocked && waited > 1 ? 0.5 : waited > 2 ? 0.05 : 0.012;

/** A body with doors and windows, unlike a bike, an auto or a tractor. */
const closed = ({ userData: u }: Vehicle) => !u.bike && !u.auto && !u.riderPose;

/**
 * What is heard besides engines at `v` m/s: the air going past, the tyres and
 * what is left of the street. `shut` is sitting in a car with the windows up.
 */
export function rideMix(v: number, shelter: "shut" | "car" | "open") {
  const air = clamp(v / 32),
    rolling = ease(v / 20),
    // A street goes by too fast to hear much of it.
    passing = 1 - 0.95 * ease(v / 12);
  return shelter === "shut"
    ? {
        wind: 0.3 * air ** 1.6,
        windTop: 350 + 650 * air,
        road: 0.6 * rolling,
        places: 0.3 * passing,
        placesTop: 700,
      }
    : {
        wind: (shelter === "open" ? 0.9 : 0.55) * air ** 1.3,
        windTop: 900 + 6000 * air,
        road: (shelter === "open" ? 0.12 : 0.28) * rolling,
        places: passing,
        placesTop: 20000,
      };
}

/**
 * How loud and how fast the rotor and the turbine run. Both follow the power
 * as it builds up and dies away. In the air the blades keep their speed and
 * bite harder: in a climb, in a turn and as the helicopter gathers speed.
 */
export function heliMix({
  power,
  climb,
  speed,
  bank,
}: Pick<Flight, "power" | "climb" | "speed" | "bank">) {
  const bite = clamp(
    0.5 * clamp(climb / 14) +
      0.5 * clamp(Math.abs(speed) / 65) +
      0.7 * Math.abs(bank),
  );
  return {
    rotor: power ** 1.4 * (0.95 + 0.4 * bite),
    chop: 0.28 + 0.72 * power + 0.05 * bite,
    turbine: power ** 1.2 * (0.2 + 0.08 * bite),
    whine: 0.4 + 0.6 * power + 0.05 * bite,
  };
}

type Plane = Exclude<Flight["id"], "helicopter">;
/** How long a plane's engines take to start and to run down, s, and how high
 * they sound. */
const PLANES: Record<Plane, { up: number; down: number; pitch: number }> = {
  cessna: { up: 1.6, down: 0.9, pitch: 1 },
  turboprop: { up: 2.6, down: 2.2, pitch: 1 },
  jet: { up: 3.2, down: 3, pitch: 1 },
  widebody: { up: 3.6, down: 3.4, pitch: 0.84 },
};
/**
 * How loud and how fast each recording of a plane's engines plays. `spool` is
 * how far they have started, `power` the thrust, both 0..1. A piston engine
 * goes from chugging to a drone. A turboprop's blades keep their speed and bite
 * harder. A jet whines when idle and roars under thrust.
 */
export function planeMix(
  id: Plane,
  power: number,
  spool: number,
): Partial<Record<Loop, [gain: number, rate: number]>> {
  const { pitch } = PLANES[id];
  if (id === "cessna") {
    const pull = ease(power / 0.5);
    return {
      "cessna-idle": [
        0.85 * spool * Math.sqrt(1 - pull),
        (0.5 + 0.5 * spool) * (1 + 0.8 * power),
      ],
      "cessna-drive": [
        spool * Math.sqrt(pull) * (0.6 + 0.45 * power),
        (0.5 + 0.5 * spool) * (0.6 + 0.42 * power),
      ],
    };
  }
  const turning = 0.5 + 0.5 * spool,
    heard = spool ** 0.7;
  if (id === "turboprop")
    return {
      turboprop: [heard * (0.68 + 0.36 * power), turning * (0.8 + 0.1 * power)],
      "jet-roar": [heard * (0.14 + 0.26 * power), turning * 1.1],
    };
  return {
    "jet-idle": [
      heard * (0.75 - 0.3 * power),
      pitch * turning * (0.85 + 0.3 * power),
    ],
    "jet-roar": [
      heard * (0.12 + 0.88 * power ** 1.4),
      pitch * turning * (0.8 + 0.25 * power),
    ],
  };
}

/** Is `at` on the road just ahead of `car`? */
export function inTheWay(car: Vehicle, at: XZ) {
  const dx = at.x - car.position.x,
    dz = at.z - car.position.z,
    sin = -Math.sin(car.rotation.y),
    cos = -Math.cos(car.rotation.y),
    ahead = dx * sin + dz * cos;
  return ahead > 0 && ahead < 10 && Math.abs(dx * cos - dz * sin) < 1.8;
}

export function cityAudio<S extends Synth>(synth: S) {
  let ctx: AudioContext | undefined,
    master: GainNode | undefined, // shut while muted
    muted = false,
    out: AudioNode,
    running: GainNode, // all loops; closes when the frames stop
    outdoors: BiquadFilterNode, // what the places come through
    breeze: BiquadFilterNode,
    recordings: ReturnType<typeof createRecordings>;

  function unlock() {
    synth.unlock();
    if (!globalThis.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      // Keeps a pile-up below full scale.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      limiter.connect(master).connect(ctx.destination);
      out = limiter;
      running = ctx.createGain();
      running.gain.value = 0;
      running.connect(out);
      [outdoors, breeze] = [0, 0].map(() => {
        const filter = ctx!.createBiquadFilter();
        filter.type = "lowpass";
        filter.connect(running);
        return filter;
      });
      recordings = createRecordings(ctx);
      recordings.fetchAll();
    }
    if (ctx.state === "suspended") void ctx.resume();
  }
  function mute(on: boolean) {
    synth.mute(on);
    muted = on;
    master?.gain.setTargetAtTime(on ? 0 : 1, ctx!.currentTime, 0.02);
  }

  /** Play a take. False while it has not loaded: use the synthesised one. */
  function play(
    name: Sound,
    {
      gain = 1,
      rate = 1,
      delay = 0,
      place = [0, 1],
      top = 20000,
    }: {
      gain?: number;
      rate?: number;
      delay?: number; // s
      place?: Place;
      top?: number; // Hz that get through
    } = {},
  ) {
    const take = ctx && recordings.take(name);
    if (!ctx || !take) return false;
    const { source, offset } = take;
    if (gain * place[1] < 0.004) return true;
    const level = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = top;
    level.gain.value = gain * place[1];
    pan.pan.value = place[0];
    source.playbackRate.value = rate * (0.96 + 0.08 * Math.random());
    source.connect(filter).connect(level).connect(pan).connect(out);
    source.onended = () => pan.disconnect();
    source.start(ctx.currentTime + delay, offset);
    return true;
  }

  // --- Loops ---------------------------------------------------------------
  /** A loop at its own level, silent until set. Null while it loads. */
  function strand(name: Loop, to: AudioNode) {
    const source = recordings.loop(name);
    if (!source) return null;
    const level = ctx!.createGain();
    level.gain.value = 0;
    source.connect(level).connect(to);
    return {
      set(gain: number, rate = 1, pace = 0.08) {
        level.gain.setTargetAtTime(gain, ctx!.currentTime, pace);
        source.playbackRate.setTargetAtTime(rate, ctx!.currentTime, 0.04);
      },
      stop() {
        level.gain.setTargetAtTime(0, ctx!.currentTime, 0.08);
        source.stop(ctx!.currentTime + 0.5);
        source.onended = () => level.disconnect();
      },
    };
  }

  // Ticking over and pulling, mixed and pitched by the revs.
  function engineVoice(engine: Engine, spec: Spec) {
    // Both, or no nodes at all: this is asked every frame while they load.
    const loops = [`${engine}-idle`, `${engine}-drive`] as const;
    if (!loops.map(recordings.ready).every(Boolean)) return null;
    const filter = ctx!.createBiquadFilter(),
      pan = ctx!.createStereoPanner();
    filter.type = "lowpass";
    const idle = strand(loops[0], filter)!,
      pull = strand(loops[1], filter)!;
    filter.connect(pan).connect(running);
    let gear = 0,
      rev = 0,
      load = 0;
    return {
      engine,
      update(
        dt: number,
        speed: number,
        throttle: number,
        place: Place,
        top: number,
      ) {
        const v = Math.abs(speed);
        gear = shiftGear(spec, gear, v);
        // Blipped at a standstill, it revs against the clutch.
        const want = Math.max(revs(spec, gear, v), 0.35 * throttle);
        rev += (want - rev) * (1 - Math.exp(-9 * dt));
        load += (throttle - load) * (1 - Math.exp(-7 * dt));
        const pulling = ease((rev - 0.08) / 0.3),
          pitch = spec.voice,
          gain = LOUDNESS[engine] * place[1];
        idle.set(gain * 0.75 * (1 - pulling), pitch * (1 + 0.7 * rev));
        pull.set(
          gain * pulling * (0.5 + 0.2 * rev + 0.3 * load),
          pitch * (0.62 + 0.8 * rev),
        );
        filter.frequency.setTargetAtTime(top, ctx!.currentTime, 0.1);
        pan.pan.setTargetAtTime(0.8 * place[0], ctx!.currentTime, 0.06);
      },
      stop() {
        idle.stop();
        pull.stop();
        setTimeout(() => pan.disconnect(), 700);
      },
    };
  }
  const engines = new Map<
    Vehicle,
    NonNullable<ReturnType<typeof engineVoice>>
  >();
  let cranking = 0; // s until the player's engine catches
  function hum(m: Moment) {
    cranking -= m.dt;
    const wanted = new Map<Vehicle, { speed: number; place: Place }>();
    const near = m.movers
      .filter(
        ({ root, live }) =>
          live !== false &&
          root !== m.active &&
          Math.abs(root.position.x - m.pos.x) < EARSHOT &&
          Math.abs(root.position.z - m.pos.z) < EARSHOT,
      )
      .map(({ root, v = 0 }) => ({
        root,
        speed: v,
        place: m.ear(root.position, 9),
      }))
      .sort((a, b) => b.place[1] - a.place[1]);
    for (const { root, ...rest } of near) {
      if (wanted.size === VOICES) break;
      if (engineOf(root) && runs(root)) wanted.set(root, rest);
    }
    if (m.active && engineOf(m.active) && runs(m.active))
      wanted.set(m.active, {
        speed: m.speed,
        place: [0, cranking > 0 ? 0 : 1],
      });
    for (const [root, voice] of engines)
      if (!wanted.has(root)) {
        voice.stop();
        engines.delete(root);
      }
    for (const [root, { speed, place }] of wanted) {
      let voice = engines.get(root);
      if (!voice) {
        const made = engineVoice(engineOf(root)!, specFor(root));
        if (!made) continue;
        engines.set(root, (voice = made));
      }
      const mine = root === m.active,
        // Reversing takes the throttle too, and a gear change lets go of it.
        throttle = !mine
          ? 0.45
          : m.brake || root.userData.physics?.shift
            ? 0
            : Math.abs(m.gas);
      voice.update(
        m.dt,
        speed,
        throttle,
        mine ? place : [place[0], (m.inside ? 0.35 : 0.6) * place[1]],
        // Walls and distance take the top off, as the cabin does.
        (m.inside ? 1500 : 9000) * (mine ? 1 : 0.15 + 0.85 * place[1]),
      );
    }
  }

  // --- Horns ---------------------------------------------------------------
  const waits = new WeakMap<Vehicle, number>();
  let quiet = 2; // s before anyone may honk again
  function beep(root: Vehicle, place: Place, top: number, delay = 0) {
    const engine = root.userData.bicycle ? "bicycle" : engineOf(root);
    // A bullock cart has nothing to sound.
    if (!engine) return 0;
    play(`horn-${engine}`, {
      gain: 0.5,
      rate: root.userData.scooter ? 1.12 : 1,
      place,
      top,
      delay,
    });
    // A bell rings on after the thumb has left it.
    return engine === "truck" ? 1.8 : engine === "bicycle" ? 0.3 : 0.6;
  }
  function horns(m: Moment) {
    quiet -= m.dt;
    for (const { root, v = 0, live, knocked } of m.movers) {
      if (live === false || knocked) continue;
      const { x, z } = root.position;
      if (Math.abs(x - m.pos.x) > 60 || Math.abs(z - m.pos.z) > 60) continue;
      const waited = v < 0.6 ? (waits.get(root) ?? 0) + m.dt : 0;
      waits.set(root, waited);
      if (quiet > 0 || !runs(root)) continue;
      const blocked = waited > 0 && inTheWay(root, m.pos);
      if (Math.random() > honking(waited, blocked) * m.dt) continue;
      quiet = blocked ? 1 : 1.5 + 2.5 * Math.random();
      const [pan, near] = m.ear(root.position, 16),
        place = [pan, m.inside ? 0.5 * near : near],
        top = m.inside ? 1800 : 2500 + 12000 * near;
      beep(root, place, top);
      // Most people lean on it more than once.
      if (engineOf(root) !== "truck" && Math.random() < 0.55)
        beep(root, place, top, 0.3);
    }
  }

  // --- The player's vehicle ------------------------------------------------
  let boarded: Vehicle | null = null;
  function doors({ active, pos }: Moment) {
    if (active === boarded) return;
    const left = boarded;
    boarded = active;
    // Travelling away from a vehicle shuts no door.
    if (left && closed(left) && !active) {
      if (left.position.distanceToSquared(pos as Vehicle["position"]) < 36)
        play("door", { gain: 0.45 });
    }
    if (!active) return;
    if (closed(active)) play("door", { gain: 0.45 });
    // One taken from traffic is running already.
    const engine = engineOf(active);
    if (!engine || !runs(active) || active.userData.stolen) return;
    if (engine === "bike") {
      const name = active.userData.scooter ? "scooter-start" : "bike-start";
      // Its engine takes over as the recording settles.
      if (play(name, { gain: 0.6 })) cranking = 1.2;
    } else
      play("engine-start", {
        gain: 0.4,
        delay: closed(active) ? 0.25 : 0,
        rate: engine === "truck" ? 0.8 : 1,
      });
  }
  let squeal: ReturnType<typeof strand> = null;
  function skid({ active, inside }: Moment) {
    const u = active?.userData;
    const slide =
      !u || u.afloat || u.roll || u.riderPose === "tractor"
        ? 0
        : (u.physics?.skid ?? 0);
    if (slide) squeal ??= strand("skid", running);
    squeal?.set((inside ? 0.3 : 0.5) * slide, 0.9 + 0.2 * slide, 0.05);
  }

  let grind: ReturnType<typeof strand> = null;
  function scrape({ active, inside }: Moment) {
    const { speed = 0 } = active?.userData.physics?.scrape ?? {},
      s = clamp((speed - 1.5) / 14);
    if (s) grind ??= strand("scrape", running);
    grind?.set(
      s && (inside ? 0.35 : 0.6) * (0.35 + 0.65 * s),
      0.85 + 0.3 * s,
      s ? 0.03 : 0.09,
    );
  }

  // --- On foot -------------------------------------------------------------
  let figure: Object3D | null = null,
    bones: (Object3D | undefined)[] = [];
  const planted = [true, true],
    before = { x: 0, z: 0 };
  function footsteps({ walker, sand, dt }: Moment) {
    if (!walker) {
      planted.fill(true);
      return;
    }
    const { x, y, z } = walker.position;
    const pace = Math.hypot(x - before.x, z - before.z) / Math.max(dt, 1e-3);
    before.x = x;
    before.z = z;
    if (figure !== walker) {
      figure = walker;
      bones = ["LeftToeBase", "RightToeBase", "Head"].map((name) =>
        walker.getObjectByName(name),
      );
    }
    for (const bone of bones) bone?.updateWorldMatrix(true, false);
    const height = (bone?: Object3D) => bone!.matrixWorld.elements[13] - y;
    // Swimming, or flat on the ground.
    if (bones.some((b) => !b) || height(bones[2]) < 1) return;
    for (const side of [0, 1]) {
      const h = height(bones[side]);
      if (h > 0.1) planted[side] = false;
      else if (h < 0.075 && !planted[side]) {
        planted[side] = true;
        // Not for shuffling on the spot, nor when set down elsewhere.
        if (pace < 0.4 || pace > 14) continue;
        const run = clamp((pace - 1.8) / 3.5);
        play(sand ? "steps-sand" : "steps-pavement", {
          gain: 0.16 + 0.2 * run,
          rate: 1 + 0.08 * run,
          place: [side ? 0.08 : -0.08, 1],
        });
      }
    }
  }
  const down = new WeakSet<object>();

  // --- Places --------------------------------------------------------------
  type Strand = NonNullable<ReturnType<typeof strand>>;
  /** Loops played in no particular order, each fading into the next. */
  function medley(loops: Loop[]) {
    let on: Strand | null = null,
      name: Loop | null = null,
      left = 0; // s until the next
    const leaving: { voice: Strand; left: number }[] = [];
    return (level: number, dt: number) => {
      left -= dt;
      const others = loops.filter((l) => l !== name);
      if (left <= 0 && others.length) {
        const next = others[Math.floor(Math.random() * others.length)],
          voice = strand(next, outdoors);
        // Until it has loaded, the old one plays on.
        if (voice) {
          if (on) leaving.push({ voice: on, left: 5 });
          on = voice;
          name = next;
          left = 8 + 9 * Math.random();
        }
      }
      on?.set(level, 1, leaving.length ? 1 : 0.5);
      for (let i = leaving.length - 1; i >= 0; i--) {
        const old = leaving[i];
        old.voice.set(0, 1, 1);
        if ((old.left -= dt) > 0) continue;
        old.voice.stop();
        leaving.splice(i, 1);
      }
    };
  }
  const places: Partial<Record<keyof Ambience, ReturnType<typeof medley>>> = {};
  // All four horns carry one signal. Pan it once from the minaret, through
  // the same cabin filter and pause envelope as the sea and street.
  let speaker: StereoPannerNode | undefined,
    call: Strand | null = null;
  function adhan(at: Point | undefined, ear: Ear, volume: number) {
    if (!at) {
      call?.stop();
      call = null;
      return;
    }
    if (!speaker) {
      speaker = ctx!.createStereoPanner();
      speaker.connect(outdoors);
    }
    call ??= strand("haji-ali", speaker);
    if (!call) return;
    const [side, near] = ear(at, 55);
    speaker.pan.setTargetAtTime(side, ctx!.currentTime, 0.08);
    // Ease to silence at the mainland end of the causeway.
    call.set(0.85 * volume * near * ease((near - 0.13) / 0.13), 1, 0.2);
  }
  // The shop floor's own hum and the radio on its counter.
  let room: Strand | null = null,
    radio: Strand | null = null,
    counter: StereoPannerNode | undefined,
    tinny: BiquadFilterNode | undefined;
  function shopFloor({ shop }: Moment) {
    if (!shop) {
      room?.stop();
      radio?.stop();
      room = radio = null;
      return;
    }
    if (!counter || !tinny) {
      counter = ctx!.createStereoPanner();
      tinny = ctx!.createBiquadFilter();
      tinny.type = "lowpass";
      tinny.connect(counter).connect(running);
    }
    room ??= strand("shop-room", running);
    radio ??= strand("shop-radio", tinny);
    room?.set(0.4 * shop.inside, 1, 0.2);
    const [side, near] = shop.radio;
    radio?.set(near * (0.14 + 0.3 * shop.inside), 1, 0.2);
    counter.pan.setTargetAtTime(0.7 * side, ctx!.currentTime, 0.1);
    // From the street it comes through the door.
    tinny.frequency.setTargetAtTime(
      1100 + 9000 * shop.inside,
      ctx!.currentTime,
      0.15,
    );
  }
  let wind: ReturnType<typeof strand> = null,
    road: ReturnType<typeof strand> = null;
  /** Where an aircraft's engines are heard from: duller further off. */
  function overhead() {
    const filter = ctx!.createBiquadFilter(),
      pan = ctx!.createStereoPanner();
    filter.type = "lowpass";
    filter.connect(pan).connect(running);
    return {
      filter,
      at([side, near]: Place) {
        const now = ctx!.currentTime;
        pan.pan.setTargetAtTime(0.8 * side, now, 0.08);
        filter.frequency.setTargetAtTime(1500 + 16500 * near, now, 0.1);
      },
    };
  }
  // The helicopter.
  let blades: Strand | null = null,
    turbine: Strand | null = null,
    airframe: ReturnType<typeof overhead> | undefined,
    flown = false;
  function helicopter({ heli }: Moment) {
    const starting = !!heli?.flown && !flown && heli.f.power < 0.3;
    flown = !!heli?.flown;
    if (starting) play("heli-start", { gain: 0.5 });
    if (!heli) {
      blades?.stop();
      turbine?.stop();
      blades = turbine = null;
      return;
    }
    airframe ??= overhead();
    const { filter } = airframe,
      near = heli.place[1],
      mix = heliMix(heli.f);
    blades ??= strand("heli-rotor", filter);
    turbine ??= strand("heli-turbine", filter);
    blades?.set(near * mix.rotor, mix.chop, 0.12);
    turbine?.set(near * mix.turbine, mix.whine, 0.12);
    airframe.at(heli.place);
  }
  // The plane being flown, or the last one until its engines stand still.
  let plane: { f: Flight; id: Plane; spool: number; power: number } | undefined,
    cowling: ReturnType<typeof overhead> | undefined;
  const planeLoops = new Map<Loop, Strand>();
  function planes({ dt, ear, flight }: Moment) {
    const flying = flight && flight.id !== "helicopter" ? flight : null;
    if (flying && plane?.f !== flying) {
      const { id } = flying as { id: Plane };
      plane = { f: flying, id, spool: 0, power: 0 };
      // A turbine's whine rises by itself. Pistons are cranked and cough.
      if (id === "cessna") play("cessna-start", { gain: 0.6 });
    }
    if (!plane) return;
    const { up, down } = PLANES[plane.id];
    plane.spool = clamp(plane.spool + (flying ? dt / up : -dt / down));
    // Parked, a plane loses its power at once. Its engines do not.
    plane.power += (plane.f.power - plane.power) * (1 - Math.exp(-6 * dt));
    const on = plane.spool > 0,
      mix = on ? planeMix(plane.id, plane.power, plane.spool) : {},
      place: Place = flying ? [0, 1] : ear(plane.f, 25);
    for (const [name, engine] of planeLoops)
      if (!(name in mix)) {
        engine.stop();
        planeLoops.delete(name);
      }
    if (!on) {
      plane = undefined;
      return;
    }
    cowling ??= overhead();
    cowling.at(place);
    for (const name of Object.keys(mix) as Loop[]) {
      const engine = planeLoops.get(name) ?? strand(name, cowling.filter),
        [gain, rate] = mix[name]!;
      if (!engine) continue;
      planeLoops.set(name, engine);
      engine.set(place[1] * gain, rate, 0.12);
    }
  }
  function ambience({
    around,
    ear,
    inside,
    active,
    speed,
    dt,
    flight,
    heli,
    shop,
  }: Moment) {
    const v = flight ? Math.abs(flight.speed) : active ? Math.abs(speed) : 0,
      mix = rideMix(
        v,
        active && !closed(active) ? "open" : inside ? "shut" : "car",
      ),
      now = ctx!.currentTime;
    // Behind the shop's walls and glass.
    if (shop?.inside) {
      mix.places *= 1 - 0.6 * shop.inside;
      mix.placesTop += (1300 - mix.placesTop) * shop.inside;
    }
    // Little of the street gets through the rotor.
    if (heli?.flown) mix.places *= 1 - 0.8 * heli.f.power;
    // Nor over a plane's engines, and the wind has to stay below them.
    if (flight && plane) {
      mix.places *= 1 - plane.spool * (0.5 + 0.35 * plane.power);
      mix.wind *= 0.25;
    }
    if (v > 1) {
      wind ??= strand("wind", breeze);
      road ??= strand("road", running);
    }
    wind?.set(mix.wind, 0.85 + 0.3 * clamp(v / 32), 0.3);
    // Afloat or on a bullock cart there are no tyres to hear.
    const tyres = active && engineOf(active) && !active.userData.afloat;
    road?.set(tyres ? mix.road : 0, 0.75 + 0.4 * clamp(v / 32), 0.15);
    breeze.frequency.setTargetAtTime(mix.windTop, now, 0.3);
    outdoors.frequency.setTargetAtTime(mix.placesTop, now, 0.15);
    adhan(around.minaret, ear, mix.places);
    for (const name of Object.keys(PLACES) as (keyof Ambience)[]) {
      const level =
        around[name] * PLACES[name] * (name === "rain" ? 1 : mix.places);
      if (level > 0.01) places[name] ??= medley(SCENES[name]);
      places[name]?.(level, dt);
    }
  }

  // --- Trains, and out of sight: traffic and crows ----------------------------
  interface Far {
    at: Point;
    reach: number;
    gain: number;
    /** A loudspeaker: the rush of the street does not drown it. */
    loud: boolean;
    level: GainNode;
    pan: StereoPannerNode;
    filter: BiquadFilterNode;
  }
  const far = new Set<Far>();
  /** Play a take at a spot that stays put while the player moves, or that
   * moves itself. */
  function beyond(
    name: Sound,
    at: Point,
    {
      reach,
      gain,
      delay = 0,
      loud = false,
    }: { reach: number; gain: number; delay?: number; loud?: boolean },
  ) {
    const take = recordings.take(name);
    if (!take) return;
    const level = ctx!.createGain(),
      pan = ctx!.createStereoPanner(),
      filter = ctx!.createBiquadFilter(),
      one = { at, reach, gain, loud, level, pan, filter };
    filter.type = "lowpass";
    level.gain.value = 0;
    take.source
      .connect(filter)
      .connect(level)
      .connect(pan)
      .connect(loud ? running : outdoors);
    take.source.playbackRate.value = between(0.94, 1.06);
    take.source.onended = () => {
      pan.disconnect();
      far.delete(one);
    };
    take.source.start(ctx!.currentTime + delay, take.offset);
    far.add(one);
  }
  const between = (a: number, b: number) => a + (b - a) * Math.random();
  let caw = between(4, 12),
    pass = between(1, 4),
    honk = between(3, 10),
    hail = CAUGHT_UP;
  /** The police call the player out over the loudspeaker, now and then. */
  function hails({ hailer, active, dt }: Moment) {
    hail -= dt;
    if (!hailer) hail = Math.max(hail, CAUGHT_UP);
    if (!hailer || hail > 0) return;
    hail = between(7, 14);
    // "Pull over" is no use to somebody on foot.
    const name =
      active && Math.random() < 0.6 ? "police-driver" : "police-anyone";
    beyond(name, hailer, { reach: 45, gain: 0.9, loud: true });
  }
  /** Somewhere a to b metres from the player. */
  function about({ x, y, z }: Point, a: number, b: number, up = 0) {
    const turn = 2 * Math.PI * Math.random(),
      r = between(a, b);
    return { x: x + r * Math.cos(turn), y: y + up, z: z + r * Math.sin(turn) };
  }
  let rolling: ReturnType<typeof createTrainSound> | null = null;
  const sounded = new Set<number>(),
    roared = new Set<number>();
  function railway({ rail, pos, ear, dt }: Moment) {
    if (rail?.trains.length) rolling ??= createTrainSound(ctx!, running);
    rolling?.update(dt, rail, pos, ear);
    for (const train of rail?.trains ?? []) {
      const { id, coaches, horn, v } = train,
        at = nearestOn(coaches, pos),
        d = Math.hypot(at.x - pos.x, at.z - pos.z);
      if (!horn) sounded.delete(id);
      else if (!sounded.has(id) && d < 450) {
        sounded.add(id);
        const front =
          coaches.find((c) => "leads" in c && c.leads) ?? coaches[0];
        beyond("train-horn", front, { reach: 90, gain: 0.6, loud: true });
      }
      // One that comes past at speed.
      if (d > 120) roared.delete(id);
      else if (d < 60 && v > 8 && train !== rail!.aboard && !roared.has(id)) {
        roared.add(id);
        beyond("train", coaches[1], { reach: 26, gain: 0.55 });
      }
    }
  }
  function distance(m: Moment) {
    const { pos, around, active, speed, dt } = m,
      now = ctx!.currentTime,
      // As with the rest of the street, speed drowns them.
      passing = active ? 1 - 0.8 * ease(Math.abs(speed) / 16) : 1;
    // Less of a city by the sea, and none of it in the hills.
    const city = around.street > 0.2 ? dt * around.street : 0;
    pass -= city;
    if (pass <= 0) {
      pass = between(3, 9);
      beyond("passing", about(pos, 25, 60), { reach: 30, gain: 0.4 });
    }
    honk -= city;
    if (honk <= 0) {
      honk = between(5, 18);
      const horns: Sound[] = ["horn-car", "horn-auto", "horn-bike"],
        horn = horns[Math.floor(Math.random() * horns.length)],
        at = about(pos, 70, 150);
      beyond(horn, at, { reach: 40, gain: 0.35 });
      if (Math.random() < 0.4)
        beyond(horn, at, { reach: 40, gain: 0.35, delay: 0.4 });
    }
    caw -= city;
    if (caw <= 0) {
      caw = between(7, 26);
      beyond(
        Math.random() < 0.2 ? "crows" : "crow",
        about(pos, 12, 40, between(5, 12)),
        { reach: 18, gain: 0.35 },
      );
    }
    hails(m);
    for (const { at, reach, gain, loud, level, pan, filter } of far) {
      const [side, near] = m.ear(at, reach),
        windows = loud && m.inside;
      level.gain.setTargetAtTime(
        gain * near * (windows ? 0.7 : loud ? 1 : passing),
        now,
        0.1,
      );
      pan.pan.setTargetAtTime(side, now, 0.1);
      filter.frequency.setTargetAtTime(
        windows ? 2200 : 900 + 13000 * near,
        now,
        0.1,
      );
    }
  }

  let paid: number | null = null;
  return {
    ...synth,
    unlock,
    mute,
    stray(call: "meow" | "bark", place: Place) {
      play(call, {
        gain: call === "meow" ? 0.29 : 0.38,
        rate: 0.92 + 0.16 * Math.random(),
        place,
      });
    },
    punch(strength = 0.5) {
      const heavy = strength > 0.6;
      if (
        !play(heavy ? "punch-heavy" : "punch", { gain: 0.5 + 0.4 * strength })
      )
        synth.punch(strength);
    },
    /** A blade goes through the air. */
    swing(blade: Blade) {
      if (blade === "kukri" || !play(blade, { gain: SWINGS[blade] }))
        synth.slash?.();
    },
    /** And into somebody. */
    cut(blade: Blade, strength = 0.5) {
      const s = 0.5 + 0.4 * strength;
      // The whip and the kukri land like a blow.
      if (blade === "whip" || blade === "kukri") return this.punch(strength);
      if (!play(blade === "claws" ? "claws-hit" : "blade-hit", { gain: s }))
        synth.punch(strength);
    },
    draw(blade: Blade) {
      if (blade === "talwar") play("draw", { gain: 0.4 });
    },
    /** In a gun store: the door's bell, and the till. */
    shop(what: "bell" | "buy", place: Place = [0, 1]) {
      play(`shop-${what}`, { gain: what === "bell" ? 0.45 : 0.6, place });
    },
    smash(stuff: string, strength: number, place: Place = [0, 1]) {
      const s = Math.min(1, strength),
        blow = BLOWS[stuff],
        name = s > 0.45 ? blow?.hard : blow?.soft;
      if (
        !name ||
        !play(name, {
          gain: 0.35 + 0.65 * s,
          place,
          top: 3000 + 17000 * place[1],
        })
      )
        synth.smash(blow?.stuff ?? stuff, strength, place);
    },
    /** A vehicle ran into someone, who leaves at `speed` m/s. */
    struck(speed: number, place: Place = [0, 1]) {
      const s = clamp(speed / 10);
      if (s < 0.1) return;
      play("hit-person", { gain: 0.35 + 0.65 * s, place });
      // Harder, the panel gives as well.
      if (s > 0.5) play("bump", { gain: 0.4 * s, rate: 0.8, place, top: 5000 });
    },
    /** A wheel drops into a pothole or bangs over a speed breaker, 0..1. */
    jolt(strength: number) {
      const s = clamp(strength);
      play("bump", { gain: 0.15 + 0.5 * s, rate: 0.7 + 0.2 * s, top: 2600 });
    },
    splash(strength: number, place: Place = [0, 1]) {
      const s = Math.min(1, strength);
      if (s < 0.35 || !play("splash", { gain: 0.3 + 0.6 * s, place }))
        synth.splash?.(strength, place);
    },
    boom(place: Place = [0, 1]) {
      const near = place[1];
      if (
        !play("explosion", {
          gain: 1.1,
          place: [place[0], Math.min(1, 1.6 * near)],
          top: 500 + 14000 * near,
        })
      )
        synth.boom(place);
    },
    /** At a food stall, and what may come of it. */
    meal(sound: "bite" | "slurp" | "gurgle" | "retch") {
      play(sound, {
        gain: { bite: 0.42, slurp: 0.4, gurgle: 0.6, retch: 0.75 }[sound],
      });
    },
    whoosh() {
      play("whoosh", { gain: 0.7 });
    },
    /** A screen comes up or goes away. */
    swish(name: "menu-open" | "menu-close" | "map-open" | "map-close") {
      // One held back by the browser would come out with the next.
      if (ctx?.state === "running") play(name, { gain: 0.4 });
    },
    /**
     * The player's own horn. `inside` is as in Moment.
     * @returns how many seconds it is leant on, 0 if there is none to sound
     */
    horn(root: Vehicle, inside: boolean) {
      return runs(root) ? beep(root, [0, 1], inside ? 5000 : 20000) : 0;
    },
    /** Someone is down or not. Heard when they hit the ground. */
    fell(
      who: object,
      fallen: boolean,
      { x, y, z }: XZ & { y?: number | null },
      ear: Ear,
    ) {
      if (!fallen) down.delete(who);
      else if (!down.has(who)) {
        down.add(who);
        play("body-fall", {
          gain: 0.6,
          delay: 0.35,
          place: ear({ x, y: y ?? 0, z }, 8),
        });
      }
    },
    city(m: Moment) {
      if (!ctx) return;
      const now = ctx.currentTime;
      running.gain.cancelScheduledValues(now);
      running.gain.setTargetAtTime(1, now, 0.1);
      running.gain.setTargetAtTime(0, now + 0.4, 0.15);
      doors(m);
      hum(m);
      horns(m);
      skid(m);
      scrape(m);
      footsteps(m);
      planes(m);
      ambience(m);
      helicopter(m);
      shopFloor(m);
      railway(m);
      distance(m);
      if (paid !== null && m.earned > paid) play("fare-paid", { gain: 0.5 });
      paid = m.earned;
    },
  };
}
