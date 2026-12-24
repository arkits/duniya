import * as T from "three";

/** One spark, flash or fading trace. */
interface Spark {
  position: T.Vector3;
  velocity: T.Vector3;
  tint: T.ColorRepresentation;
  life: number;
  max: number;
  launch: boolean;
}

// A single bounded batch for fleeting traces, flashes and impact sparks.
export function shotEffects(scene: T.Scene) {
  const glow = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      varying vec3 tint;
      varying float intensity;
      void main(){
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        vec3 n=normalize(mat3(modelViewMatrix*instanceMatrix)*normal);
        intensity=max(0.,dot(n,-normalize(p.xyz)));
        tint=instanceColor;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float intensity;
      void main(){gl_FragColor=vec4(tint,intensity*intensity);}`,
  });
  const mesh = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), glow, 140);
  mesh.setColorAt(0, new T.Color());
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const particles: Spark[] = [],
    dummy = new T.Object3D(),
    color = new T.Color();
  const axis = new T.Vector3(0, 0, 1),
    v = new T.Vector3();
  function streak(
    position: T.Vector3,
    direction: T.Vector3,
    width: number,
    length: number,
    tint: T.ColorRepresentation,
    energy: number,
  ) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.copy(position);
    dummy.quaternion.setFromUnitVectors(axis, v.copy(direction).normalize());
    dummy.scale.set(width, width, length);
    dummy.updateMatrix();
    mesh.setColorAt(mesh.count, color.set(tint).multiplyScalar(energy));
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  }
  function burst(
    position: T.Vector3,
    tint: T.ColorRepresentation,
    launch = false,
  ) {
    for (let i = 0; i < (launch ? 6 : 12); i++) {
      const velocity = new T.Vector3()
        .randomDirection()
        .multiplyScalar(launch ? 1.6 : 2 + Math.random() * 4);
      const life = launch ? 0.055 : 0.11 + Math.random() * 0.17;
      particles.push({
        position: position.clone(),
        velocity,
        tint,
        life,
        max: life,
        launch,
      });
    }
  }
  const center = new T.Vector3(),
    delta = new T.Vector3();
  return {
    burst,
    get active() {
      return particles.length > 0 || mesh.count > 0;
    },
    clear() {
      particles.length = mesh.count = 0;
    },
    begin() {
      mesh.count = 0;
    },
    trace(start: T.Vector3, end: T.Vector3, tint: T.ColorRepresentation) {
      delta.subVectors(end, start);
      const half = Math.min(0.23, delta.length() / 2);
      if (!half) return;
      center.copy(end).addScaledVector(delta, -half / delta.length());
      streak(center, delta, 0.004, half, tint, 1.2);
    },
    finish(dt: number) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const alpha = p.life / p.max;
        streak(
          p.position,
          p.velocity,
          (p.launch ? 0.011 : 0.004) * alpha,
          (p.launch ? 0.046 : 0.034) * alpha,
          p.tint,
          3 * alpha,
        );
        p.position.addScaledVector(p.velocity, dt);
        p.velocity.y -= dt * 10;
        if ((p.life -= dt) <= 0) particles.splice(i, 1);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

// Recorded takes of a .45 pistol and a 9 mm submachine gun, with their
// reloads (scripts/gunfire.py bakes them), and of the other guns and bullets
// going into people and cars (scripts/sounds.py).
const recordings = {
  pistol: ["pistol-1", "pistol-2", "pistol-3", "pistol-4"],
  smg: ["smg-1", "smg-2", "smg-3", "smg-4", "smg-5"],
  ak: ["ak-1", "ak-2", "ak-3", "ak-4"],
  m4: ["m4-1", "m4-2", "m4-3"],
  katta: ["katta-1", "katta-2", "katta-3"],
  revolver: ["revolver-1", "revolver-2", "revolver-3"],
  rocket: ["rocket-1", "rocket-2", "rocket-3"],
  "ak-reload": ["ak-reload"],
  "m4-reload": ["m4-reload"],
  "katta-reload": ["katta-reload"],
  "revolver-reload": ["revolver-reload"],
  "rocket-reload": ["rocket-reload"],
  "pistol-reload": ["pistol-reload"],
  "smg-reload": ["smg-reload"],
  flesh: ["bullet-body-1", "bullet-body-2", "bullet-body-3", "bullet-body-4"],
  car: ["bullet-car-1", "bullet-car-2", "bullet-car-3", "bullet-car-4"],
};
// Automatic fire, which is quieter and drier. How loud.
const BURSTS: Record<string, number> = { smg: 0.8, ak: 0.92, m4: 0.85 };
const HITS: Record<string, number> = { flesh: 0.9, car: 0.75 }; // how loud

// Decode ahead of the first click: an offline context needs no gesture.
function loadRecordings() {
  const takes: Record<string, { buffer: AudioBuffer; start: number }[]> = {};
  if (!globalThis.OfflineAudioContext) return takes;
  const decoder = new OfflineAudioContext(1, 1, 48000),
    loader = new T.FileLoader().setResponseType("arraybuffer");
  for (const [name, files] of Object.entries(recordings)) {
    takes[name] = [];
    for (const file of files)
      loader
        .loadAsync(`/audio/${file}.mp3`)
        .then((data) => decoder.decodeAudioData(data as ArrayBuffer))
        .then((buffer) => takes[name].push({ buffer, start: onset(buffer) }))
        .catch((error) => console.warn(`No sound for ${file}`, error));
  }
  return takes;
}

// Some browsers keep the silence MP3 encoders add in front. Skip it, or the
// report trails the flash.
export function onset(buffer: AudioBuffer) {
  const samples = buffer.getChannelData(0);
  const first = samples.findIndex((v) => Math.abs(v) > 0.02);
  return Math.max(0, first / buffer.sampleRate - 0.001);
}

// Recorded gunfire, synthesized bullet impacts and a short street reverb
// (slap-back off the shopfronts). Create audio only on a user gesture.
export function shotAudio() {
  let ctx: AudioContext,
    noise: AudioBuffer,
    bus: GainNode,
    verb: ConvolverNode,
    voice: GainNode | null,
    handling: GainNode | null;
  const takes = loadRecordings(),
    last: Record<string, number> = {};
  const jitter = (k: number) => 1 + (Math.random() - 0.5) * k;
  function impulse(seconds: number) {
    const rate = ctx.sampleRate,
      length = Math.floor(rate * seconds);
    const buffer = ctx.createBuffer(2, length, rate);
    // Discrete early reflections off nearby walls, then a diffuse tail.
    const taps = [
      [0.019, 0.55],
      [0.037, 0.42],
      [0.061, 0.33],
      [0.094, 0.26],
      [0.142, 0.2],
      [0.21, 0.12],
    ];
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 5.2) * 0.35;
      }
      for (const [t, g] of taps) {
        const at = Math.floor((t * jitter(0.25) + c * 0.004) * rate);
        for (let k = 0; k < 90 && at + k < length; k++)
          data[at + k] += (Math.random() * 2 - 1) * g * Math.exp(-k / 25);
      }
    }
    return buffer;
  }
  // One enveloped layer: a source through a filter chain into `out`.
  function layer(
    source: AudioBufferSourceNode | OscillatorNode,
    out: GainNode,
    now: number,
    {
      gain,
      attack = 0.0008,
      decay,
      filters = [],
    }: {
      gain: number;
      attack?: number;
      decay: number;
      filters?: BiquadFilterNode[];
    },
  ) {
    const env = ctx.createGain();
    let node: AudioNode = source;
    for (const f of filters) node = node.connect(f);
    node.connect(env).connect(out);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gain, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + attack + decay);
    source.start(now);
    source.stop(now + attack + decay + 0.02);
    return env;
  }
  function hiss(rate = 1) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = rate;
    src.loop = true;
    src.loopStart = Math.random() * 0.5;
    return src;
  }
  function filter(type: BiquadFilterType, frequency: number, Q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  }
  function tone(
    type: OscillatorType,
    from: number,
    to: number,
    now: number,
    time: number,
  ) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, now);
    if (to !== from)
      o.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + time);
    return o;
  }
  // Placement for impacts: pan -1..1, gain 0..1 by distance.
  function placed(pan = 0, gain = 1, wet = 0.25) {
    const out = ctx.createGain();
    out.gain.value = gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(panner).connect(bus);
    const w = ctx.createGain();
    w.gain.value = wet;
    out.connect(w).connect(verb);
    return out;
  }
  // Start one take of a recording, never the same one twice running.
  function recorded(
    name: string,
    gain: number,
    detune: number,
    to: AudioNode = bus,
    rate = 1,
  ) {
    const all = takes[name];
    if (!all?.length) return null;
    let pick = Math.floor(Math.random() * all.length);
    if (pick === last[name]) pick = (pick + 1) % all.length;
    last[name] = pick;
    const source = ctx.createBufferSource(),
      out = ctx.createGain();
    source.buffer = all[pick].buffer;
    source.playbackRate.value = rate * jitter(detune);
    out.gain.value = gain;
    source.connect(out).connect(to);
    source.start(0, all[pick].start);
    return out;
  }
  return {
    unlock() {
      if (!window.AudioContext) return;
      if (!ctx) {
        ctx = new AudioContext();
        noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.knee.value = 6;
        limiter.ratio.value = 8;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.12;
        limiter.connect(ctx.destination);
        bus = ctx.createGain();
        bus.gain.value = 0.9;
        bus.connect(limiter);
        verb = ctx.createConvolver();
        verb.buffer = impulse(1.6);
        const back = ctx.createGain();
        back.gain.value = 0.55;
        // Street echoes lose their treble over distance.
        verb
          .connect(filter("lowpass", 3400, 0.5))
          .connect(back)
          .connect(limiter);
      }
      if (ctx.state === "suspended") void ctx.resume();
    },
    /** A short rubbery snap for a popped balloon. */
    pop() {
      if (!ctx) return;
      const now = ctx.currentTime;
      const f = filter("bandpass", 3200, 0.8);
      f.frequency.setValueAtTime(3200, now);
      f.frequency.exponentialRampToValueAtTime(700, now + 0.06);
      layer(hiss(), placed(0, 1, 0.1), now, {
        gain: 0.5,
        decay: 0.08,
        filters: [f],
      });
    },
    play(slot: string | null) {
      if (!ctx) return;
      const now = ctx.currentTime;
      // Automatic fire: duck the previous round's tail under the new one, so
      // a long burst stays a string of shots and does not smear into a roar.
      const burst = BURSTS[slot!];
      if (burst) voice?.gain.setTargetAtTime(0.3, now, 0.02);
      voice = recorded(slot!, (burst ?? 1) * jitter(0.12), 0.06);
      if (!voice) return;
      const wet = ctx.createGain();
      wet.gain.value = burst ? 0.1 : 0.16;
      voice.connect(wet).connect(verb);
    },
    /** Somebody else's rifle: the same takes, deeper and more of the street. */
    rifle(pan = 0, gain = 1) {
      if (!ctx || gain < 0.02) return;
      recorded("smg", jitter(0.12), 0.05, placed(pan, gain, 0.3), 0.76);
    },
    /** Work the magazine and slide, or stop short with null. */
    reload(slot: string | null) {
      if (!ctx) return;
      handling?.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      handling = (slot &&
        recorded(slot + "-reload", 0.32, 0.03)) as GainNode | null;
    },
    /**
     * A bullet striking something. kind: "flesh" | "car" | "glass" |
     * "break" | "metal" | "wall" | "ground" | "pottery" | "fruit" | "casing".
     */
    impact(kind: string, pan = 0, gain = 1) {
      if (!ctx || gain < 0.02) return;
      const now = ctx.currentTime + 0.001;
      const out = placed(pan, gain, kind === "casing" ? 0.08 : 0.3);
      const p = jitter(0.15);
      if (HITS[kind] && recorded(kind, HITS[kind], 0.12, out)) return;
      if (kind === "flesh") {
        layer(hiss(0.6), out, now, {
          gain: 0.7,
          attack: 0.002,
          decay: 0.07,
          filters: [filter("lowpass", 520 * p, 1.4)],
        });
        layer(tone("sine", 120 * p, 55, now, 0.06), out, now, {
          gain: 0.5,
          decay: 0.08,
        });
        layer(hiss(0.8), out, now + 0.01, {
          gain: 0.18,
          decay: 0.05,
          filters: [filter("bandpass", 1300 * p, 3)],
        });
      } else if (kind === "glass" || kind === "break") {
        const big = kind === "break";
        layer(hiss(1.4), out, now, {
          gain: big ? 0.8 : 0.6,
          attack: 0.0004,
          decay: big ? 0.09 : 0.04,
          filters: [filter("highpass", 2600 * p)],
        });
        // Shards: a scatter of tiny glassy pings, falling and settling.
        for (let i = 0; i < (big ? 22 : 7); i++) {
          const t = now + Math.random() ** 1.6 * (big ? 0.6 : 0.25);
          const f = 2800 + Math.random() * 6200;
          layer(
            tone(
              Math.random() < 0.5 ? "sine" : "triangle",
              f,
              f * 0.97,
              t,
              0.05,
            ),
            out,
            t,
            {
              gain: 0.05 + Math.random() * (big ? 0.12 : 0.08),
              attack: 0.0005,
              decay: 0.03 + Math.random() * 0.08,
            },
          );
        }
        if (big)
          layer(hiss(1), out, now + 0.02, {
            gain: 0.3,
            decay: 0.35,
            filters: [filter("bandpass", 5200, 1.2)],
          });
      } else if (kind === "metal" || kind === "car") {
        layer(hiss(1.2), out, now, {
          gain: 0.5,
          attack: 0.0004,
          decay: 0.025,
          filters: [filter("highpass", 2000)],
        });
        // Inharmonic partials of struck sheet steel.
        for (const [f, g, d] of [
          [1180, 0.22, 0.28],
          [2710, 0.14, 0.2],
          [4390, 0.08, 0.13],
          [610, 0.18, 0.16],
        ])
          layer(tone("sine", f * p, f * p * 0.995, now, 0.2), out, now, {
            gain: g,
            attack: 0.0008,
            decay: d,
          });
      } else if (kind === "wall" || kind === "ground") {
        layer(hiss(kind === "wall" ? 1 : 0.7), out, now, {
          gain: 0.55,
          attack: 0.0005,
          decay: kind === "wall" ? 0.05 : 0.07,
          filters: [
            filter("bandpass", (kind === "wall" ? 1700 : 900) * p, 1.1),
          ],
        });
        // Now and then the bullet skips off whining.
        if (kind === "wall" && Math.random() < 0.3) {
          const t = now + 0.01;
          const whine = tone("sine", 3600 * p, 1300 * p, t, 0.38);
          const wob = ctx.createOscillator(),
            depth = ctx.createGain();
          wob.frequency.value = 24 + Math.random() * 14;
          depth.gain.value = 90;
          wob.connect(depth).connect(whine.frequency);
          wob.start(t);
          wob.stop(t + 0.42);
          layer(whine, out, t, { gain: 0.09, attack: 0.01, decay: 0.38 });
        }
      } else if (kind === "pottery") {
        // A dry crack, the hollow belly's thump, then sherds on the ground.
        layer(hiss(0.9), out, now, {
          gain: 0.75,
          attack: 0.0004,
          decay: 0.05,
          filters: [filter("bandpass", 1500 * p, 1.4)],
        });
        layer(tone("sine", 260 * p, 150 * p, now, 0.12), out, now, {
          gain: 0.4,
          attack: 0.001,
          decay: 0.1,
        });
        for (let i = 0; i < 14; i++) {
          const t = now + 0.05 + Math.random() ** 1.4 * 0.5,
            f = 900 + Math.random() * 2600;
          layer(tone("triangle", f, f * 0.9, t, 0.04), out, t, {
            gain: 0.04 + Math.random() * 0.1,
            attack: 0.0006,
            decay: 0.015 + Math.random() * 0.035,
          });
        }
      } else if (kind === "fruit") {
        layer(hiss(0.5), out, now, {
          gain: 0.6,
          attack: 0.002,
          decay: 0.1,
          filters: [filter("bandpass", 700 * p, 1.8)],
        });
        layer(hiss(0.9), out, now + 0.015, {
          gain: 0.2,
          decay: 0.12,
          filters: [filter("bandpass", 2400 * p, 4)],
        });
      } else if (kind === "casing") {
        for (const [f, g] of [
          [4100, 0.25],
          [6900, 0.14],
          [9800, 0.07],
        ])
          layer(tone("triangle", f * p, f * p, now, 0.05), out, now, {
            gain: g,
            attack: 0.0004,
            decay: 0.045 + Math.random() * 0.04,
          });
      }
    },
  };
}
