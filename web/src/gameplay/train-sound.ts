// What a train sounds like, made up as it goes: wheels, joints, motors, brakes,
// and the bell of a level crossing. The horn is a recording, played by
// city-audio.ts. Noise and tones only: nobody speaks in any of it.
import type { Point, XZ } from "../types/vehicles.ts";

/** What a train has to do with it. */
export interface HeardTrain {
  id: number;
  v: number; // m/s
  a: number; // m/s²
  rolled: number; // m
  horn: number; // s left
  coaches: readonly Point[];
}
/** The railway of a Moment. */
export interface HeardRailway {
  trains: readonly HeardTrain[];
  /** The one the player is on. */
  aboard: HeardTrain | null;
  /** A level crossing with its bell going. */
  bell: Point | null;
}
type Place = number[];

const JOINT = 13, // m of rail between two joints
  AXLES = 1.84, // m between those of a bogie
  TOP = 20; // m/s
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Pure: how loud each part of it is, 0 to 1, and the note of the motors. */
export function trainMix(v: number, a: number) {
  const pace = clamp(v / TOP),
    going = clamp(v / 0.6);
  return {
    roll: pace ** 0.8,
    hiss: pace ** 2,
    // They pull, and on the brakes they feed the wire. Coasting they are quiet.
    motor: going * clamp(Math.abs(a) / 0.5) * (1 - 0.5 * pace),
    note: 84 + 31 * v,
    squeal: a < -0.25 ? going * clamp((6.5 - v) / 4) * clamp(-a / 0.7) : 0,
    // The fans and the compressor, once there is nothing else to hear.
    hum: 1 - 0.8 * clamp(v / 5),
    joint: clamp(v / 9),
  };
}
/** Pure: the point of a train closest to someone. */
export function nearestOn(coaches: readonly Point[], at: XZ): Point {
  let best = coaches[0],
    least = Infinity;
  for (let i = 0; i + 1 < coaches.length; i++) {
    const p = coaches[i],
      q = coaches[i + 1],
      dx = q.x - p.x,
      dz = q.z - p.z,
      t = clamp(
        ((at.x - p.x) * dx + (at.z - p.z) * dz) / (dx * dx + dz * dz || 1),
        i ? 0 : -0.5,
        i + 2 < coaches.length ? 1 : 1.5,
      ),
      x = p.x + t * dx,
      z = p.z + t * dz,
      d = Math.hypot(x - at.x, z - at.z);
    if (d < least) [best, least] = [{ x, y: p.y + t * (q.y - p.y), z }, d];
  }
  return best;
}

export function createTrainSound(ctx: AudioContext, to: AudioNode) {
  // Four seconds of noise, leaning to the bass. Nothing repeats in it to hear.
  const noise = ctx.createBuffer(1, 4 * ctx.sampleRate, ctx.sampleRate),
    data = noise.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = 0.93 * last + 0.07 * (2 * Math.random() - 1);
    data[i] = 3.2 * last + 0.12 * (2 * Math.random() - 1);
  }
  const later = (p: AudioParam, v: number, pace = 0.08) =>
    p.setTargetAtTime(v, ctx.currentTime, pace);

  /** One train, for as long as it is near. */
  function voice(offset: number) {
    const out = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      air = ctx.createBiquadFilter();
    air.type = "lowpass";
    out.gain.value = 0;
    air.connect(out).connect(pan).connect(to);
    const rush = ctx.createBufferSource();
    rush.buffer = noise;
    rush.loop = true;
    const band = (type: BiquadFilterType, at: number, q: number) => {
      const filter = ctx.createBiquadFilter(),
        level = ctx.createGain();
      filter.type = type;
      filter.frequency.value = at;
      filter.Q.value = q;
      level.gain.value = 0;
      rush.connect(filter).connect(level).connect(air);
      return { filter, level };
    };
    const roll = band("lowpass", 200, 0.7),
      hiss = band("bandpass", 1900, 0.8),
      squeal = band("bandpass", 2750, 26),
      hum = band("lowpass", 130, 1);
    const motor = ctx.createGain(),
      dull = ctx.createBiquadFilter();
    motor.gain.value = 0;
    dull.type = "lowpass";
    dull.frequency.value = 1500;
    motor.connect(dull).connect(air);
    const notes = [1, 2.01, 3.03].map((ratio, i) => {
      const note = ctx.createOscillator(),
        level = ctx.createGain();
      note.type = i ? "sine" : "triangle";
      level.gain.value = [0.6, 0.3, 0.16][i];
      note.connect(level).connect(motor);
      note.start();
      return { note, ratio };
    });
    rush.start(ctx.currentTime, offset);
    let joints: number | null = null;

    function clack(strength: number, delay: number) {
      const at = ctx.currentTime + delay;
      const hit = ctx.createBufferSource(),
        body = ctx.createBiquadFilter(),
        level = ctx.createGain();
      hit.buffer = noise;
      body.type = "bandpass";
      body.frequency.value = 420 + 180 * Math.random();
      body.Q.value = 1.3;
      level.gain.setValueAtTime(1.5 * strength, at);
      level.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
      hit.connect(body).connect(level).connect(air);
      hit.onended = () => level.disconnect();
      hit.start(at, 3 * Math.random(), 0.1);
    }
    return {
      update(train: HeardTrain, [side, near]: Place, inside: boolean) {
        const mix = trainMix(train.v, train.a),
          pace = clamp(train.v / TOP);
        later(out.gain, near * (inside ? 0.8 : 1), 0.1);
        later(pan.pan, 0.8 * side);
        later(air.frequency, inside ? 5200 : 700 + 14000 * near, 0.15);
        later(roll.level.gain, 0.85 * mix.roll);
        later(roll.filter.frequency, 150 + 620 * pace);
        later(hiss.level.gain, (inside ? 0.5 : 1.1) * mix.hiss);
        later(squeal.level.gain, 1.1 * mix.squeal, 0.2);
        later(hum.level.gain, 0.3 * mix.hum, 0.4);
        later(motor.gain, 0.1 * mix.motor, 0.15);
        for (const { note, ratio } of notes)
          later(note.frequency, mix.note * ratio, 0.05);
        const passed = Math.floor(Math.abs(train.rolled) / JOINT);
        if (joints !== null && passed !== joints && train.v > 1) {
          const strength = 0.5 * mix.joint;
          clack(strength, 0);
          clack(0.8 * strength, AXLES / train.v);
        }
        joints = passed;
      },
      stop() {
        later(out.gain, 0, 0.12);
        const end = ctx.currentTime + 0.8;
        rush.stop(end);
        for (const { note } of notes) note.stop(end);
        rush.onended = () => pan.disconnect();
      },
    };
  }

  const voices = new Map<number, ReturnType<typeof voice>>();
  let struck = 0; // s until the bell is again
  function ring([side, near]: Place) {
    const at = ctx.currentTime,
      pan = ctx.createStereoPanner(),
      level = ctx.createGain();
    pan.pan.value = side;
    level.connect(pan).connect(to);
    level.gain.setValueAtTime(0.16 * near, at);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
    for (const pitch of [1240, 1873, 3110]) {
      const tone = ctx.createOscillator();
      tone.frequency.value = pitch;
      tone.connect(level);
      tone.start(at);
      tone.stop(at + 0.6);
      tone.onended = () => pan.disconnect();
    }
  }

  return {
    update(
      dt: number,
      rail: HeardRailway | null,
      pos: Point,
      ear: (at: Point, reach: number) => Place,
    ) {
      const near = (rail?.trains ?? [])
        .map((train) => {
          const inside = train === rail!.aboard,
            at = nearestOn(train.coaches, pos);
          return {
            train,
            inside,
            d: inside ? 0 : Math.hypot(at.x - pos.x, at.z - pos.z),
            at,
          };
        })
        .filter(({ d }) => d < 230)
        .sort((p, q) => p.d - q.d)
        .slice(0, 2);
      for (const [id, one] of voices)
        if (!near.some(({ train }) => train.id === id)) {
          one.stop();
          voices.delete(id);
        }
      for (const { train, inside, at } of near) {
        let one = voices.get(train.id);
        if (!one) voices.set(train.id, (one = voice(3 * Math.random())));
        one.update(train, inside ? [0, 1] : ear(at, 24), inside);
      }
      struck -= dt;
      if (!rail?.bell || struck > 0) return;
      struck = 0.46;
      const place = ear(rail.bell, 16);
      if (place[1] > 0.05) ring(place);
    },
  };
}
