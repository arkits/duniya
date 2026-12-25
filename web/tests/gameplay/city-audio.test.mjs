import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { Object3D } from "three";
import { engineOf, runs } from "../../src/gameplay/engine-sound.ts";
import { LOOPS, TAKES } from "../../src/gameplay/recordings.ts";
import { onApproach } from "../../src/world/open/approaches.ts";
import { nearestOn, trainMix } from "../../src/gameplay/train-sound.ts";
import { createSurroundings } from "../../src/world/surroundings.ts";
import {
  cityAudio,
  heliMix,
  planeMix,
  honking,
  inTheWay,
  rideMix,
} from "../../src/gameplay/city-audio.ts";

const car = (userData = {}) => Object.assign(new Object3D(), { userData });

test("every recording is there", () => {
  const files = new Set(
    readdirSync(new URL("../../public/audio/", import.meta.url)),
  );
  for (const name of Object.keys(LOOPS)) assert.ok(files.has(`${name}.mp3`));
  for (const [name, count] of Object.entries(TAKES))
    for (let i = 1; i <= count; i++)
      assert.ok(files.has(`${name}-${i}.mp3`), `${name}-${i}`);
});

test("vehicles have the engine they should", () => {
  assert.equal(engineOf(car()), "car");
  assert.equal(engineOf(car({ auto: true })), "auto");
  assert.equal(engineOf(car({ bike: true, scooter: true })), "bike");
  assert.equal(engineOf(car({ bike: true, bicycle: true })), null);
  assert.equal(engineOf(car({ riderPose: "cart" })), null);
  assert.equal(engineOf(car({ riderPose: "tractor" })), "truck");
  assert.equal(engineOf(car({ model: "Punjab" })), "truck");
  assert.equal(engineOf(car({ model: "WaterTanker" })), "truck");
});

test("burnt, wrecked and drowned engines are silent", () => {
  assert.ok(runs(car()));
  assert.ok(!runs(car({ fire: { t: 1 } })));
  assert.ok(!runs(car({ parts: { engine: 1 } })));
  assert.ok(!runs(car({ soaked: 3 })));
});

test("drivers honk at whoever stands in front of them", () => {
  const van = car();
  assert.ok(inTheWay(van, { x: 0, z: -5 }));
  assert.ok(!inTheWay(van, { x: 0, z: 5 }));
  assert.ok(!inTheWay(van, { x: 3, z: -5 }));
  van.rotation.y = Math.PI / 2;
  assert.ok(inTheWay(van, { x: -5, z: 0 }));
  assert.ok(honking(3, true) > honking(3, false));
  assert.ok(honking(3, false) > honking(0, false));
});

// --- A Web Audio graph that only remembers what was started ----------------
class FakeAudio {
  static last;
  currentTime = 0;
  destination = {};
  state = "running";
  started = [];
  sources = [];
  constructor() {
    FakeAudio.last = this;
  }
  node() {
    const param = () => ({
      value: 0,
      setTargetAtTime(v) {
        this.value = v;
      },
      setValueAtTime() {},
      exponentialRampToValueAtTime() {},
      cancelScheduledValues() {},
    });
    const { started, sources } = this;
    const made = {
      gain: param(),
      Q: param(),
      frequency: param(),
      pan: param(),
      playbackRate: param(),
      threshold: param(),
      ratio: param(),
      attack: param(),
      release: param(),
      connect: (to) => {
        if (to === this.destination) this.master = made;
        made.output = to;
        return to;
      },
      disconnect() {},
      start: (_, offset) => {
        made.offset = offset;
        started.push(made);
        sources.push(made);
      },
      stop: () => void (made.stopped = true),
    };
    return made;
  }
  createDynamicsCompressor = this.node;
  createGain = this.node;
  createStereoPanner = this.node;
  createBiquadFilter = this.node;
  createBufferSource = this.node;
  sampleRate = 100;
  createOscillator = () =>
    Object.assign(this.node(), { buffer: { file: "tone" } });
  createBuffer = (_, length) => ({
    file: "noise",
    getChannelData: () => new Float32Array(length),
  });
  async decodeAudioData(file) {
    return { file, sampleRate: 48000, getChannelData: () => [1] };
  }
  files() {
    return this.started.splice(0).map((s) => s.buffer.file);
  }
  /** Names of the files started since the last call. */
  heard() {
    return this.files().map((f) => f.replace(/^\/audio\/|(-\d)?\.mp3$/g, ""));
  }
  /** Names of the loops that go on. */
  looping() {
    return this.sources
      .filter((s) => s.loop && !s.stopped)
      .map((s) => s.buffer.file.slice("/audio/".length, -".mp3".length));
  }
}
const settled = () => new Promise((done) => setTimeout(done, 5));

async function withAudio(run, ok = true) {
  const { AudioContext, fetch } = globalThis,
    { random } = Math,
    { warn } = console;
  globalThis.AudioContext = FakeAudio;
  globalThis.fetch = async (url) => ({ ok, arrayBuffer: async () => url });
  Math.random = () => 0.99; // nobody honks
  console.warn = () => {};
  const synth = [];
  const audio = cityAudio({
    unlock() {},
    mute: (on) => synth.push(on ? "muted" : "unmuted"),
    punch: () => synth.push("punch"),
    smash: (stuff) => synth.push(stuff),
    boom: () => synth.push("boom"),
    splash: () => synth.push("splash"),
  });
  const moment = {
    dt: 1 / 60,
    ear: () => [0, 1],
    pos: { x: 0, y: 0, z: 0 },
    active: null,
    speed: 0,
    gas: 0,
    brake: false,
    inside: false,
    movers: [],
    walker: null,
    sand: false,
    around: { street: 0, beach: 0, rain: 0 },
    rail: null,
    hailer: null,
    earned: 0,
  };
  try {
    audio.city(moment); // before the first gesture: nothing to play it on
    audio.unlock();
    await settled();
    await run({
      audio,
      synth,
      heard: () => FakeAudio.last.heard(),
      // Two frames, as loops are fetched on the first that wants them.
      async frame(change) {
        Object.assign(moment, change);
        audio.city(moment);
        await settled();
        audio.city(moment);
      },
    });
  } finally {
    Object.assign(globalThis, { AudioContext, fetch });
    Math.random = random;
    console.warn = warn;
  }
}

test("muting shuts the recordings and the synth, and lifts again", () =>
  withAudio(({ audio, synth }) => {
    const { master } = FakeAudio.last;
    assert.equal(master.gain.value, 1);
    audio.mute(true);
    assert.equal(master.gain.value, 0);
    audio.mute(false);
    assert.equal(master.gain.value, 1);
    assert.deepEqual(synth, ["muted", "unmuted"]);
  }));

test("sound muted before the first gesture stays muted", () => {
  const { AudioContext, fetch } = globalThis;
  globalThis.AudioContext = FakeAudio;
  globalThis.fetch = async (url) => ({
    ok: true,
    arrayBuffer: async () => url,
  });
  try {
    const audio = cityAudio({ unlock() {}, mute() {} });
    audio.mute(true);
    audio.unlock();
    assert.equal(FakeAudio.last.master.gain.value, 0);
  } finally {
    Object.assign(globalThis, { AudioContext, fetch });
  }
});

test("recordings take over from the synthesised sounds", () =>
  withAudio(({ audio, synth, heard }) => {
    audio.punch(0.3);
    audio.punch(0.9);
    audio.smash("metal", 0.9);
    audio.smash("metal", 0.2);
    audio.smash("glass", 0.5);
    audio.smash("wood", 0.9);
    audio.smash("wood", 0.2);
    audio.boom([0, 1]);
    assert.deepEqual(heard(), [
      "punch",
      "punch-heavy",
      "crash",
      "bump",
      "glass",
      "smash-wood",
      "explosion",
    ]);
    assert.deepEqual(synth, ["wood"]);
  }));

test("running into someone is a thud, and nudging them is not", () =>
  withAudio(({ audio, heard }) => {
    audio.struck(0.5);
    assert.deepEqual(heard(), []);
    audio.struck(4);
    assert.deepEqual(heard(), ["hit-person"]);
    audio.struck(8);
    assert.deepEqual(heard(), ["hit-person", "bump"]);
  }));

test("trees and lamp posts are heard breaking and coming down", () =>
  withAudio(({ audio, synth, heard }) => {
    const all = ["tree", "tree-fall", "pole", "pole-fall"];
    for (const what of all) audio.smash(what, 0.3);
    assert.deepEqual(heard(), all);
    assert.deepEqual(synth, []);
  }));

test("the whoosh plays once", () =>
  withAudio(({ audio, heard }) => {
    audio.whoosh();
    assert.deepEqual(heard(), ["whoosh"]);
  }));

test("the menu and the map are heard coming and going", () =>
  withAudio(({ audio, heard }) => {
    const all = ["menu-open", "menu-close", "map-open", "map-close"];
    for (const name of all) audio.swish(name);
    assert.deepEqual(heard(), all);
  }));

test("the police call the player out, one line at a time", () =>
  withAudio(async ({ frame, heard }) => {
    const suv = { x: 20, y: 0, z: 0 };
    await frame({ dt: 1 });
    assert.deepEqual(heard(), []);
    // Not the moment they turn up.
    await frame({ hailer: suv, dt: 0.5 });
    assert.deepEqual(heard(), []);
    await frame({ dt: 0.5 });
    assert.deepEqual(heard(), ["police-anyone"]);
    // Nothing for several seconds, longer than any line.
    for (let t = 0; t < 6; t++) await frame({ dt: 0.5 });
    assert.deepEqual(heard(), []);
    for (let t = 0; t < 9; t++) await frame({ dt: 0.5 });
    assert.deepEqual(heard(), ["police-anyone"]);
    await frame({ hailer: null });
    for (let t = 0; t < 30; t++) await frame({ dt: 1 });
    assert.deepEqual(heard(), []);
  }));

test("a driver is told to pull over", () =>
  withAudio(async ({ frame, heard }) => {
    Math.random = () => 0.3;
    const cart = car({ riderPose: "cart" });
    await frame({ active: cart, hailer: { x: 9, y: 0, z: 0 }, dt: 1 });
    assert.deepEqual(heard(), ["police-driver"]);
  }));

test("the synthesised sounds stay when the recordings do not load", () =>
  withAudio(({ audio, synth, heard }) => {
    audio.punch(0.3);
    audio.smash("metal", 0.9);
    audio.smash("tree-fall", 0.9);
    audio.boom([0, 1]);
    assert.deepEqual(heard(), []);
    assert.deepEqual(synth, ["punch", "metal", "wood", "boom"]);
  }, false));

test("getting in starts the engine and getting out stops it", () =>
  withAudio(async ({ frame, heard }) => {
    await frame();
    const taxi = car();
    await frame({ active: taxi });
    assert.deepEqual(heard(), [
      "door",
      "engine-start",
      "car-idle",
      "car-drive",
    ]);
    await frame({ active: null });
    assert.deepEqual(heard(), ["door"]);
    await frame({ active: car({ bike: true, bicycle: true }) });
    assert.deepEqual(heard(), []);
  }));

test("the player's horn is their vehicle's, and a wreck has none", () =>
  withAudio(({ audio, heard }) => {
    // How long each is leant on, so that the hand stays on it.
    assert.equal(audio.horn(car({ auto: true }), false), 0.6);
    assert.equal(audio.horn(car({ model: "Punjab" }), true), 1.8);
    assert.equal(audio.horn(car({ parts: { engine: 1 } }), false), 0);
    assert.equal(audio.horn(car({ bike: true, bicycle: true }), false), 0.3);
    assert.equal(audio.horn(car({ riderPose: "cart" }), false), 0);
    assert.deepEqual(heard(), ["horn-auto", "horn-truck", "horn-bicycle"]);
  }));

test("motorcycles and scooters have starts of their own", () =>
  withAudio(async ({ frame, heard }) => {
    for (const [scooter, name] of [
      [false, "bike-start"],
      [true, "scooter-start"],
    ]) {
      await frame({ active: car({ bike: true, scooter }) });
      const started = heard();
      assert.ok(started.includes(name) && !started.includes("engine-start"));
    }
    await frame({ active: car({ bike: true, stolen: true }) });
    assert.ok(!heard().includes("bike-start"));
  }));

test("speed trades the street for wind and tyres", () => {
  for (const shelter of ["shut", "car", "open"]) {
    const still = rideMix(0, shelter),
      fast = rideMix(25, shelter);
    assert.equal(still.wind + still.road, 0);
    assert.ok(fast.places < 0.1 * still.places);
    assert.ok(fast.wind > 0.1 && fast.road > 0.1);
  }
  const [shut, car, open] = ["shut", "car", "open"].map((s) => rideMix(20, s));
  assert.ok(shut.wind < car.wind && car.wind < open.wind);
  assert.ok(shut.road > car.road);
  assert.ok(rideMix(0, "shut").places < rideMix(0, "car").places);
});

test("wind is heard once under way, and tyres only on wheels", () =>
  withAudio(async ({ frame, heard }) => {
    await frame({ active: car(), speed: 0 });
    assert.ok(!heard().includes("wind"));
    await frame({ speed: 12 });
    assert.deepEqual(heard(), ["wind", "road"]);
  }));

test("Haji Ali plays one call from the minaret and fades towards the mainland", () =>
  withAudio(async ({ frame }) => {
    const places = createSurroundings({ covers: () => true, dry: () => false });
    const calls = () =>
      FakeAudio.last.started.filter(
        (s) => s.buffer.file === "/audio/haji-ali.mp3",
      );
    async function walk(v, pan) {
      const pos = { ...onApproach("hajiAli", 0, v), y: 1 };
      const ear = (at, reach) => {
        const d = Math.hypot(pos.x - at.x, pos.y - at.y, pos.z - at.z);
        return [pan, 1 / (1 + (d / reach) ** 2)];
      };
      await frame({ pos, around: places.around(1, pos), ear });
    }
    await walk(170, 0);
    assert.equal(calls().length, 0);
    await walk(56, 0.3);
    const [source] = calls();
    assert.ok(source.loop);
    assert.equal(source.offset, source.loopStart);
    assert.equal(source.loopEnd - source.loopStart, 90);
    const level = source.output,
      panner = level.output;
    const approach = level.gain.value;
    assert.ok(approach > 0);
    assert.equal(panner.pan.value, 0.3);
    await walk(12, -0.6);
    assert.equal(panner.pan.value, -0.6);
    assert.ok(level.gain.value > approach);
    await walk(137, 0);
    assert.ok(level.gain.value < 0.01);
    await walk(170, 0);
    assert.ok(source.stopped);
    assert.equal(calls().length, 1);
    await walk(40, 0);
    assert.equal(calls().length, 2);
  }));

test("the street never plays the same recording twice running", () =>
  withAudio(async ({ frame }) => {
    let n = 0;
    Math.random = () => (n = (n + 0.37) % 1);
    const around = { street: 1, beach: 0, rain: 0 },
      played = [];
    for (let t = 0; t < 400; t += 1) {
      await frame({ around, dt: 0.5 });
      const files = FakeAudio.last.files();
      played.push(...files.filter((f) => f.includes("amb-street")));
    }
    assert.ok(played.length > 20 && played.length < 60, `${played.length}`);
    assert.equal(new Set(played).size, 2);
    assert.ok(played.every((f, i) => f !== played[i - 1]));
  }));

test("a wall grinds along the car only while they touch", () =>
  withAudio(async ({ frame, heard }) => {
    const taxi = car({ physics: { scrape: null } });
    await frame({ active: taxi, speed: 9 });
    assert.ok(!heard().includes("scrape"));
    taxi.userData.physics.scrape = { x: 1, z: 0, speed: 9 };
    await frame();
    assert.deepEqual(heard(), ["scrape"]);
  }));

test("a train is heard near it, its horn once, and the bell of a crossing", () =>
  withAudio(async ({ frame, heard }) => {
    const at = (x) => ({ x, y: 0, z: 30 }),
      train = {
        id: 4,
        v: 14,
        a: 0,
        rolled: 0,
        horn: 0,
        coaches: [at(0), at(-20), at(-40), at(-60)],
      },
      rail = { trains: [train], aboard: null, bell: null };
    await frame({ rail: null });
    assert.deepEqual(heard(), []);
    await frame({ rail });
    // Its own noise and three notes, and the recording of one that goes past.
    const first = heard();
    assert.equal(first.filter((f) => f === "tone").length, 3);
    assert.ok(first.includes("train"));
    train.horn = 1;
    await frame();
    await frame();
    assert.equal(heard().filter((f) => f === "train-horn").length, 1);
    train.rolled = 14;
    await frame();
    assert.deepEqual(heard(), ["noise", "noise"]);
    rail.bell = at(5);
    await frame({ dt: 0.01 });
    assert.deepEqual(heard(), ["tone", "tone", "tone"]);
    rail.trains = [];
    rail.bell = null;
    await frame();
    assert.deepEqual(heard(), []);
  }));

test("motors sing as they pull, brakes squeal at the last", () => {
  const pull = trainMix(5, 0.8),
    coast = trainMix(5, 0),
    stop = trainMix(3, -0.8);
  assert.ok(pull.motor > 0.5 && !coast.motor && !pull.squeal);
  assert.ok(stop.squeal > 0.5 && !trainMix(15, -0.8).squeal);
  assert.ok(trainMix(15, 0).roll > coast.roll);
  assert.deepEqual([trainMix(0, 0).roll, trainMix(0, 0).hum], [0, 1]);
  const line = [0, 20, 40].map((x) => ({ x, y: 2, z: 0 }));
  assert.deepEqual(nearestOn(line, { x: 27, z: 9 }), { x: 27, y: 2, z: 0 });
  assert.equal(nearestOn(line, { x: 90, z: 0 }).x, 50);
});

test("crows call and traffic passes over the streets, not in the hills", () =>
  withAudio(async ({ frame, heard }) => {
    const places = { street: 0, beach: 0, rain: 0 };
    for (let t = 0; t < 80; t++) await frame({ dt: 0.5, around: places });
    assert.deepEqual(heard(), []);
    const around = { ...places, street: 1 };
    for (let t = 0; t < 80; t++) await frame({ dt: 0.5, around });
    const city = heard();
    for (const sound of ["crow", "passing", "horn-bike"])
      assert.ok(city.includes(sound), sound);
  }));

test("only the nearest traffic is heard", () =>
  withAudio(async ({ frame, heard }) => {
    const movers = Array.from({ length: 9 }, (_, i) => {
      const root = car();
      root.position.x = 4 * i;
      return { root, v: 5 };
    });
    movers.push({ root: car(), v: 5, live: false });
    movers[8].root.position.x = 900;
    await frame({ movers });
    assert.equal(heard().length, 10); // five, idling and pulling
  }));

test("a foot coming down is one step", () =>
  withAudio(async ({ frame, heard }) => {
    const walker = new Object3D(),
      [left, right, head] = ["LeftToeBase", "RightToeBase", "Head"].map(
        (name) => {
          const bone = new Object3D();
          bone.name = name;
          walker.add(bone);
          return bone;
        },
      );
    head.position.y = 1.6;
    const tread = async (y, sand = false) => {
      left.position.y = y;
      walker.position.x += 0.025;
      await frame({ walker, sand });
      walker.position.x += 0.025;
    };
    right.position.y = 0.05;
    for (const y of [0.05, 0.2, 0.05, 0.05]) await tread(y);
    // frame() draws twice at one spot: only a moving figure is heard.
    assert.ok(heard().length <= 1);
    await tread(0.2, true);
    await tread(0.05, true);
    assert.deepEqual(heard(), ["steps-sand"]);
    head.position.y = 0.3; // swimming
    await tread(0.2);
    await tread(0.05);
    assert.deepEqual(heard(), []);
  }));

test("a fare is heard once and a body once per fall", () =>
  withAudio(async ({ audio, frame, heard }) => {
    await frame({ earned: 40 });
    assert.deepEqual(heard(), []);
    await frame({ earned: 120 });
    assert.deepEqual(heard(), ["fare-paid"]);
    const who = {},
      at = { x: 0, z: 0 },
      ear = () => [0, 1];
    for (const down of [false, true, true, false, true])
      audio.fell(who, down, at, ear);
    assert.deepEqual(heard(), ["body-fall", "body-fall"]);
  }));

test("the radio plays in a gun store and stops down the road", () =>
  withAudio(async ({ audio, synth, frame }) => {
    const live = () =>
      FakeAudio.last.started
        .filter((s) => !s.stopped)
        .map((s) => s.buffer.file)
        .filter((f) => f.includes("shop-"));
    await frame({ shop: { radio: [0, 0.4], inside: 0 } });
    assert.ok(live().includes("/audio/shop-radio.mp3"));
    await frame({ shop: { radio: [0, 0.9], inside: 1 } });
    assert.ok(live().includes("/audio/shop-room.mp3"));
    await frame({ shop: null });
    assert.deepEqual(live(), []);
    audio.shop("bell", [0, 1]);
    audio.shop("buy", [0, 1]);
    assert.deepEqual(synth, []);
  }));

test("a helicopter spools up, works harder in the air and winds down", () => {
  const still = { power: 1, climb: 0, speed: 0, bank: 0 },
    hover = heliMix(still);
  assert.equal(heliMix({ ...still, power: 0 }).rotor, 0);
  assert.equal(heliMix({ ...still, power: 0 }).turbine, 0);
  assert.ok(heliMix({ ...still, power: 0.4 }).chop < 0.6 * hover.chop);
  for (const more of [{ climb: 12 }, { speed: 60 }, { bank: 0.5 }])
    assert.ok(heliMix({ ...still, ...more }).rotor > hover.rotor);
  assert.equal(heliMix({ ...still, climb: -9 }).rotor, hover.rotor);
});

test("a helicopter plays its recordings until the rotor stands still", () =>
  withAudio(async ({ heard, frame }) => {
    const f = { id: "helicopter", power: 0, climb: 0, speed: 0, bank: 0 };
    const heli = { f, flown: true, place: [0, 1] };
    await frame({ flight: f, heli });
    assert.deepEqual(heard().sort(), [
      "heli-rotor",
      "heli-start",
      "heli-turbine",
    ]);
    f.power = 1;
    await frame({});
    // Out of it, and back in before it has run down.
    await frame({ flight: undefined, heli: { ...heli, flown: false } });
    await frame({ flight: f, heli });
    assert.deepEqual(heard(), []);
    await frame({ flight: undefined, heli: null });
    f.power = 0;
    await frame({ flight: f, heli });
    assert.ok(heard().includes("heli-start"));
  }));

test("a plane's engines go from idling to pulling, and stand still in between", () => {
  const loud = (mix) => Object.values(mix).reduce((sum, [g]) => sum + g, 0);
  for (const id of ["cessna", "turboprop", "jet", "widebody"]) {
    assert.equal(loud(planeMix(id, 0.7, 0)), 0);
    assert.ok(loud(planeMix(id, 1, 1)) > 1.2 * loud(planeMix(id, 0, 1)), id);
    for (const [name, [, rate]] of Object.entries(planeMix(id, 0, 1))) {
      assert.ok(planeMix(id, 0, 0.3)[name][1] < 0.8 * rate, "spools up");
      assert.ok(planeMix(id, 1, 1)[name][1] >= rate, "revs up");
    }
  }
  const idle = planeMix("jet", 0, 1),
    full = planeMix("jet", 1, 1);
  assert.ok(idle["jet-idle"][0] > 3 * idle["jet-roar"][0]);
  assert.ok(full["jet-roar"][0] > 2 * full["jet-idle"][0]);
  assert.ok(planeMix("widebody", 1, 1)["jet-roar"][1] < full["jet-roar"][1]);
});

test("a plane starts, flies on its recordings and runs down once left", () =>
  withAudio(async ({ heard, frame }) => {
    const plane = (id) => ({ id, x: 0, y: 0, z: 0, power: 0, speed: 0 });
    const jet = plane("jet"),
      cessna = plane("cessna"),
      loops = () => FakeAudio.last.looping().sort();
    await frame({ flight: jet, dt: 0.1 });
    assert.deepEqual(loops(), ["jet-idle", "jet-roar"]);
    for (let i = 0; i < 20; i++) await frame({});
    await frame({ flight: undefined });
    assert.deepEqual(loops(), ["jet-idle", "jet-roar"], "runs down");
    for (let i = 0; i < 20; i++) await frame({});
    assert.deepEqual(loops(), []);
    // From one straight into another.
    await frame({ flight: jet });
    await frame({ flight: cessna });
    assert.deepEqual(loops(), ["cessna-drive", "cessna-idle"]);
    assert.ok(heard().includes("cessna-start"));
    await frame({});
    assert.ok(!heard().includes("cessna-start"), "started once");
  }));
