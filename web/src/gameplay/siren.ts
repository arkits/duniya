// Patrol SUV sirens. Each SUV has its own electronic siren, and its crew
// keeps changing the pattern: long wails on the open road, yelps, a piercer
// and the air horn close in, a two-tone now and then. No two cycles have
// quite the same length or pitch, and SUVs are tuned slightly apart.
//
//   const sirens = createSirens(ctx, out)
//   sirens.update([{ on, distance, pan }, ...])   every frame, one per SUV
//
// Should the updates stop (pause menu, hidden tab) the sirens fade by
// themselves.

/** A patrol siren, as the player hears it. */
interface Heard {
  on: boolean;
  distance: number; // m
  pan: number; // -1 left to 1 right
}

const between = (a: number, b: number, random: () => number) =>
  a + (b - a) * random();

/** s, Hz, and whether the pitch glides there. */
type Note = [seconds: number, hz: number, glide: boolean];

// One cycle of each pattern: [[seconds, Hz, glide], ...]. The pitch glides
// to Hz over those seconds, or steps to it and holds.
export const PATTERNS = {
  wail(random: () => number): Note[] {
    const top = between(1250, 1480, random);
    return [
      [between(1.3, 2.1, random), top, true],
      [between(0.1, 0.5, random), top, false],
      [between(1.8, 2.9, random), between(560, 680, random), true],
    ];
  },
  yelp(random: () => number): Note[] {
    return [
      [0.11, between(1320, 1480, random), true],
      [between(0.17, 0.22, random), 680, true],
    ];
  },
  piercer(): Note[] {
    return [
      [0.035, 1560, true],
      [0.045, 860, true],
    ];
  },
  hilo(): Note[] {
    return [
      [0.46, 960, false],
      [0.46, 720, false],
    ];
  },
};

// [weight far away, weight close in, shortest, longest run in seconds]
const CHOICES = {
  wail: [5, 2, 5, 9],
  yelp: [2, 4, 2.5, 5],
  hilo: [2, 1, 3.5, 5.5],
  piercer: [0, 2, 1, 1.8],
};
export const CLOSE = 45; // m

/** The next pattern, never the one just played: { name, length }. */
export function nextPattern(
  last: string | null,
  distance: number | null,
  random = Math.random,
) {
  const near = distance! < CLOSE ? 1 : 0;
  const options = Object.entries(CHOICES).filter(
    ([name, choice]) => name !== last && choice[near] > 0,
  );
  let pick = random() * options.reduce((sum, [, c]) => sum + c[near], 0);
  const [name, choice] =
    options.find(([, c]) => (pick -= c[near]) < 0) ?? options[0];
  return { name, length: between(choice[2], choice[3], random) };
}

/** Pitch shift in cents for a siren closing at v m/s. */
export function doppler(v: number) {
  const c = 343,
    held = Math.max(-45, Math.min(45, v));
  return 1200 * Math.log2(c / (c - held));
}

const LEVEL = 0.12,
  AHEAD = 0.25, // s of pitch scheduled beyond the current frame
  HORN = 0.3; // chance of the air horn at a change of pattern, close in

function createVoice(
  ctx: AudioContext,
  out: AudioDestinationNode,
  index: number,
) {
  const tune = [1, 0.94, 1.05][index % 3];
  const tone = ctx.createOscillator(),
    edge = ctx.createOscillator(),
    edgeMix = ctx.createGain(),
    gate = ctx.createGain(), // silences the siren under the horn
    horn = ctx.createGain(),
    filter = ctx.createBiquadFilter(),
    level = ctx.createGain(),
    pan = ctx.createStereoPanner();
  tone.type = "triangle";
  edge.type = "sawtooth";
  edgeMix.gain.value = 0.22;
  tone.connect(gate);
  edge.connect(edgeMix).connect(gate);
  gate.connect(filter);
  horn.gain.value = 0;
  for (const hz of [370, 466]) {
    const reed = ctx.createOscillator();
    reed.type = "sawtooth";
    reed.frequency.value = hz * tune;
    reed.connect(horn);
    reed.start();
  }
  horn.connect(filter);
  filter.type = "lowpass";
  filter.Q.value = 0.8;
  level.gain.value = 0;
  filter.connect(level).connect(pan).connect(out);
  for (const o of [tone, edge]) {
    o.frequency.value = 600 * tune;
    o.start();
  }
  let pattern: keyof typeof PATTERNS | null = null,
    until = 0, // when this pattern ends
    cursor = 0, // pitch is scheduled up to here
    distance: number | null = null,
    heardAt = 0,
    closing = 0;

  function blast(at: number) {
    const length = 0.22 + 0.2 * Math.random();
    for (const start of [at, at + length + 0.09]) {
      gate.gain.setTargetAtTime(0, start, 0.008);
      horn.gain.setTargetAtTime(0.4, start, 0.012);
      horn.gain.setTargetAtTime(0, start + length, 0.02);
    }
    const end = at + 2 * length + 0.14;
    gate.gain.setTargetAtTime(1, end, 0.015);
    return end;
  }
  function schedule(now: number) {
    if (cursor < now) {
      // Starting up, or back after a pause.
      cursor = now + 0.02;
      for (const o of [tone, edge]) {
        o.frequency.cancelScheduledValues(now);
        o.frequency.setValueAtTime(600 * tune, cursor);
      }
    }
    while (cursor < now + AHEAD) {
      if (!pattern || cursor >= until) {
        const next = nextPattern(pattern, distance);
        if (pattern && distance! < CLOSE && Math.random() < HORN) {
          const end = blast(cursor);
          for (const o of [tone, edge])
            o.frequency.setValueAtTime(600 * tune, end);
          cursor = end;
        }
        pattern = next.name as keyof typeof PATTERNS;
        until = cursor + next.length;
      }
      for (const [seconds, hz, glide] of PATTERNS[pattern!](Math.random)) {
        const end = cursor + seconds;
        for (const { frequency } of [tone, edge])
          if (glide) frequency.exponentialRampToValueAtTime(hz * tune, end);
          else {
            frequency.setValueAtTime(hz * tune, cursor);
            // Holds the note, so a glide that follows starts from here.
            frequency.setValueAtTime(hz * tune, end);
          }
        cursor = end;
      }
    }
  }
  return {
    update(heard: Heard, share: number) {
      const now = ctx.currentTime,
        dt = now - heardAt;
      if (heard.on) {
        // Closing speed for the Doppler shift, ignoring respawn jumps.
        if (distance != null && dt > 0 && dt < 0.2) {
          const v = (distance - heard.distance) / dt;
          if (Math.abs(v) < 90)
            closing += (v - closing) * (1 - Math.exp(-5 * dt));
        } else if (dt >= 0.2) closing = 0;
        if (dt > 0 || distance == null) {
          distance = heard.distance;
          heardAt = now;
        }
        schedule(now);
      }
      // Switched off, the pitch sags as the siren dies.
      const bend = heard.on ? doppler(closing) : -1100;
      for (const o of [tone, edge])
        o.detune.setTargetAtTime(bend, now, heard.on ? 0.06 : 0.5);
      // Walls and distance take the top off.
      filter.frequency.setTargetAtTime(
        700 + 2300 * Math.exp(-heard.distance / 70),
        now,
        0.1,
      );
      pan.pan.setTargetAtTime(0.8 * heard.pan, now, 0.06);
      const gain = heard.on
        ? (LEVEL * share * 25) / Math.max(25, heard.distance)
        : 0;
      level.gain.cancelScheduledValues(now);
      level.gain.setTargetAtTime(gain, now, heard.on ? 0.15 : 0.3);
      level.gain.setTargetAtTime(0, now + 0.4, 0.15);
    },
  };
}

export function createSirens(ctx: AudioContext, out: AudioDestinationNode) {
  const voices: (ReturnType<typeof createVoice> | undefined)[] = [];
  return {
    update(patrol: Heard[]) {
      let nearest: Heard | null = null;
      for (const s of patrol)
        if (s.on && (!nearest || s.distance < nearest.distance)) nearest = s;
      for (const [i, s] of patrol.entries()) {
        if (!s.on && !voices[i]) continue;
        voices[i] ??= createVoice(ctx, out, i);
        // The nearest leads; the rest sit behind it.
        voices[i].update(s, s === nearest ? 1 : 0.5);
      }
    },
  };
}
