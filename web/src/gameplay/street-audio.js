// Synthesised street-fight and pursuit sounds: punches landing and the
// patrol SUVs' wailing siren. Nothing plays until unlock() runs from a user
// gesture, as browsers require.
//
//   const audio = streetAudio()
//   audio.unlock()                 from a click or key press
//   audio.punch(strength)          0..1, a jab is light, a hook heavy
//   audio.whiff()                  a punch that met nothing
//   audio.block()                  a blow taken on the forearms
//   audio.siren(distance)          every frame: metres to the nearest
//                                  patrol SUV, Infinity for none

export function streetAudio() {
  let ctx, noise, siren;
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
  function startSiren() {
    // A two-oscillator wail rising and falling every couple of seconds.
    const out = ctx.createGain(),
      tone = ctx.createOscillator(),
      edge = ctx.createOscillator(),
      sweep = ctx.createOscillator(),
      depth = ctx.createGain(),
      filter = ctx.createBiquadFilter();
    tone.type = "triangle";
    edge.type = "sawtooth";
    tone.frequency.value = edge.frequency.value = 980;
    sweep.frequency.value = 0.42;
    depth.gain.value = 360;
    sweep.connect(depth);
    depth.connect(tone.frequency);
    depth.connect(edge.frequency);
    const mix = ctx.createGain();
    mix.gain.value = 0.18;
    edge.connect(mix);
    filter.type = "lowpass";
    filter.frequency.value = 2400;
    tone.connect(filter);
    mix.connect(filter);
    filter.connect(out).connect(ctx.destination);
    out.gain.value = 0;
    for (const o of [tone, edge, sweep]) o.start();
    return out;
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
    siren(distance) {
      if (!ctx) return;
      const level = Number.isFinite(distance)
        ? 0.11 * Math.min(1, 25 / Math.max(25, distance))
        : 0;
      if (!level && !siren) return;
      siren ??= startSiren();
      siren.gain.setTargetAtTime(level, ctx.currentTime, 0.25);
    },
  };
}
