// Synthesised street-fight and pursuit sounds: punches landing and the
// patrol SUVs' sirens. Nothing plays until unlock() runs from a user
// gesture, as browsers require.
//
//   const audio = streetAudio()
//   audio.unlock()                 from a click or key press
//   audio.punch(strength)          0..1, a jab is light, a hook heavy
//   audio.whiff()                  a punch that met nothing
//   audio.block()                  a blow taken on the forearms
//   audio.smash(stuff, strength, [pan, gain])   something breaks: "metal",
//                                  "wood", "plastic", "stone" or "glass",
//                                  0..1
//   audio.splash(strength, [pan, gain])   something falls in the water, 0..1
//   audio.boom([pan, gain])        an explosion; distant ones are duller
//   audio.sirens(patrol)           every frame: what each patrol SUV's siren
//                                  is doing (gameplay/siren.ts)
//   audio.mute(on)                 silence it all, before unlock() or after

import { createSirens } from "./siren.ts";

// An explosion beside three shops is a dozen sounds at once. Up to KNEE they
// pass as they are; beyond it they are rounded off below full scale, where
// the sound card would cut them flat and crackle.
const KNEE = 0.6,
  LOUDEST = 6; // times full scale, all sounds together
export const rounded = (v: number) => {
  const a = Math.abs(v),
    room = 0.98 - KNEE;
  return a <= KNEE
    ? v
    : Math.sign(v) * (KNEE + room * Math.tanh((a - KNEE) / room));
};
function limiter(ctx: AudioContext, to: AudioNode): AudioNode {
  // A shaper's curve spans -1..1: bring everything into it first.
  const into = ctx.createGain(),
    shaper = ctx.createWaveShaper(),
    curve = new Float32Array(4097);
  into.gain.value = 1 / LOUDEST;
  for (let i = 0; i < curve.length; i++)
    curve[i] = rounded(LOUDEST * ((2 * i) / (curve.length - 1) - 1));
  shaper.curve = curve;
  into.connect(shaper).connect(to);
  return into;
}

export function streetAudio() {
  let ctx: AudioContext,
    master: GainNode, // shut while muted
    muted = false,
    bus: AudioNode,
    noise: AudioBuffer,
    sirens;
  function burst(
    now: number,
    {
      gain,
      from,
      to,
      length,
      type = "lowpass",
      q = 0.7,
      out = null,
    }: {
      gain: number;
      from: number;
      to: number;
      length: number;
      type?: BiquadFilterType;
      q?: number;
      out?: StereoPannerNode | null;
    },
  ) {
    const env = ctx.createGain(),
      hiss = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    hiss.buffer = noise;
    filter.type = type;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + length);
    filter.Q.value = q;
    hiss.loop = length > 0.3;
    hiss
      .connect(filter)
      .connect(env)
      .connect(out ?? bus);
    env.gain.setValueAtTime(gain, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + length);
    hiss.start(now);
    hiss.stop(now + length + 0.02);
  }
  function ring(
    now: number,
    {
      type = "sine",
      from,
      to,
      length,
      gain,
      out,
    }: {
      type?: OscillatorType;
      from: number;
      to: number;
      length: number;
      gain: number;
      out: StereoPannerNode;
    },
  ) {
    const tone = ctx.createOscillator(),
      env = ctx.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + length);
    tone.connect(env).connect(out);
    env.gain.setValueAtTime(gain, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + length);
    tone.start(now);
    tone.stop(now + length + 0.02);
  }
  // Where a sound comes from: freed once it has rung out.
  function from([pan, gain]: number[], length: number) {
    const side = ctx.createStereoPanner(),
      level = ctx.createGain();
    side.pan.value = pan;
    level.gain.value = gain;
    side.connect(level).connect(bus);
    setTimeout(() => level.disconnect(), 1000 * length + 200);
    return side;
  }
  return {
    unlock() {
      if (!globalThis.AudioContext) return;
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(ctx.destination);
        bus = limiter(ctx, master);
        noise = ctx.createBuffer(
          1,
          Math.floor(ctx.sampleRate * 0.3),
          ctx.sampleRate,
        );
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === "suspended") void ctx.resume();
    },
    mute(on: boolean) {
      muted = on;
      master?.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, 0.02);
    },
    punch(strength = 0.5) {
      if (!ctx) return;
      const now = ctx.currentTime;
      // Cloth slap, then the body thump under it.
      burst(now, {
        gain: 0.25 + 0.2 * strength,
        from: 2600,
        to: 500,
        length: 0.05,
        type: "bandpass",
        q: 0.9,
      });
      const thump = ctx.createOscillator(),
        env = ctx.createGain();
      thump.type = "sine";
      thump.frequency.setValueAtTime(120 + 40 * strength, now);
      thump.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      thump.connect(env).connect(bus);
      env.gain.setValueAtTime(0.5 + 0.45 * strength, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      thump.start(now);
      thump.stop(now + 0.18);
    },
    slash() {
      if (!ctx) return;
      burst(ctx.currentTime, {
        gain: 0.18,
        from: 5200,
        to: 650,
        length: 0.19,
        type: "bandpass",
        q: 1.6,
      });
    },
    whiff() {
      if (!ctx) return;
      burst(ctx.currentTime, {
        gain: 0.07,
        from: 1800,
        to: 700,
        length: 0.12,
        type: "bandpass",
        q: 0.6,
      });
    },
    block() {
      if (!ctx) return;
      burst(ctx.currentTime, {
        gain: 0.4,
        from: 900,
        to: 140,
        length: 0.09,
      });
    },
    smash(stuff: string, strength: number, place = [0, 1]) {
      if (!ctx || place[1] < 0.02) return;
      const now = ctx.currentTime,
        s = Math.min(1, strength),
        out = from(place, 1.2);
      // The knock, then what it is made of.
      ring(now, {
        from: stuff === "metal" ? 130 : 190,
        to: 45,
        length: 0.12 + 0.1 * s,
        // A pane has little weight behind it.
        gain: (0.3 + 0.4 * s) * (stuff === "glass" ? 0.3 : 1),
        out,
      });
      if (stuff === "metal") {
        burst(now, {
          gain: 0.22 + 0.4 * s,
          from: 3800,
          to: 420,
          length: 0.16 + 0.25 * s,
          out,
        });
        // Sheet metal and pipe ring at unrelated pitches.
        for (const f of [318, 547, 871])
          ring(now, {
            type: "triangle",
            from: f * (0.85 + 0.3 * Math.random()),
            to: f * 0.8,
            length: 0.25 + 0.6 * s * Math.random(),
            gain: 0.045 + 0.06 * s,
            out,
          });
      } else if (stuff === "glass") {
        // The pane goes, then the pieces come down.
        burst(now, {
          gain: 0.4 + 0.5 * s,
          from: 8200,
          to: 3400,
          length: 0.14 + 0.16 * s,
          type: "bandpass",
          q: 0.7,
          out,
        });
        for (let i = 0; i < 5 + 8 * s; i++) {
          const f = 2300 + 4200 * Math.random();
          ring(now + 0.03 + 0.6 * Math.random() ** 1.5, {
            type: "triangle",
            from: f,
            to: 0.94 * f,
            length: 0.06 + 0.14 * Math.random(),
            gain: 0.03 + 0.07 * s * Math.random(),
            out,
          });
        }
      } else if (stuff === "stone") {
        // A dull blow, then rubble pattering down.
        burst(now, { gain: 0.6 * s, from: 900, to: 90, length: 0.3, out });
        for (let i = 0; i < 3 + 7 * s; i++)
          burst(now + 0.12 + 0.7 * Math.random(), {
            gain: 0.05 + 0.11 * s * Math.random(),
            from: 1500 + 1400 * Math.random(),
            to: 300,
            length: 0.04 + 0.05 * Math.random(),
            type: "bandpass",
            q: 1.3,
            out,
          });
      } else
        for (let i = 0; i < 4; i++)
          burst(now + i * (0.02 + 0.05 * Math.random()), {
            gain: (0.3 + 0.35 * s) / (1 + 0.5 * i),
            from: stuff === "wood" ? 2400 : 3300,
            to: stuff === "wood" ? 260 : 800,
            length: 0.05 + 0.06 * Math.random(),
            type: "bandpass",
            q: stuff === "wood" ? 1.6 : 0.9,
            out,
          });
    },
    splash(strength: number, place = [0, 1]) {
      if (!ctx || place[1] * strength < 0.006) return;
      const now = ctx.currentTime,
        s = Math.min(1, strength),
        out = from(place, 1.8);
      // The slap, the hole closing with a gulp, then drops raining back.
      burst(now, {
        gain: 0.12 + 0.6 * s,
        from: 2600 + 2200 * s,
        to: 380,
        length: 0.1 + 0.3 * s,
        type: "bandpass",
        q: 0.5,
        out,
      });
      ring(now + 0.05 + 0.1 * s, {
        from: 420 - 260 * s,
        to: 820 - 480 * s,
        length: 0.07 + 0.12 * s,
        gain: 0.05 + 0.3 * s,
        out,
      });
      if (s < 0.1) return;
      burst(now + 0.1, {
        gain: 0.05 + 0.2 * s,
        from: 6200,
        to: 2400,
        length: 0.4 + 0.9 * s,
        type: "bandpass",
        q: 0.6,
        out,
      });
      for (let i = 0; i < 3 + 9 * s; i++)
        ring(now + 0.2 + (0.3 + 0.7 * s) * Math.random(), {
          from: 700 + 900 * Math.random(),
          to: 1500 + 900 * Math.random(),
          length: 0.03 + 0.03 * Math.random(),
          gain: 0.015 + 0.03 * Math.random(),
          out,
        });
    },
    boom(place = [0, 1]) {
      if (!ctx || place[1] < 0.01) return;
      const now = ctx.currentTime,
        near = place[1],
        out = from([place[0], Math.min(1, 1.6 * near)], 2.6);
      ring(now, { from: 95, to: 24, length: 0.9, gain: 1, out });
      burst(now, {
        gain: 0.9,
        from: 900 + 4200 * near,
        to: 90,
        length: 0.75,
        out,
      });
      // It rolls off the buildings.
      burst(now + 0.16, { gain: 0.32, from: 420, to: 50, length: 2.2, out });
    },
    sirens(patrol: { on: boolean; distance: number; pan: number }[]) {
      if (!ctx) return;
      sirens ??= createSirens(ctx, bus);
      sirens.update(patrol);
    },
  };
}
