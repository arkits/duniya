// Synthesised street-fight and pursuit sounds: punches landing and the
// patrol SUVs' sirens. Nothing plays until unlock() runs from a user
// gesture, as browsers require.
//
//   const audio = streetAudio()
//   audio.unlock()                 from a click or key press
//   audio.punch(strength)          0..1, a jab is light, a hook heavy
//   audio.whiff()                  a punch that met nothing
//   audio.block()                  a blow taken on the forearms
//   audio.sirens(patrol)           every frame: what each patrol SUV's siren
//                                  is doing (gameplay/siren.js)

import { createSirens } from "./siren.js";

export function streetAudio() {
  let ctx, noise, sirens;
  function burst(now, { gain, from, to, length, type = "lowpass", q = 0.7 }) {
    const env = ctx.createGain(),
      hiss = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    hiss.buffer = noise;
    filter.type = type;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + length);
    filter.Q.value = q;
    hiss.connect(filter).connect(env).connect(ctx.destination);
    env.gain.setValueAtTime(gain, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + length);
    hiss.start(now);
    hiss.stop(now + length + 0.02);
  }
  return {
    unlock() {
      if (!globalThis.AudioContext) return;
      if (!ctx) {
        ctx = new AudioContext();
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
      thump.connect(env).connect(ctx.destination);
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
    sirens(patrol) {
      if (!ctx) return;
      sirens ??= createSirens(ctx, ctx.destination);
      sirens.update(patrol);
    },
  };
}
