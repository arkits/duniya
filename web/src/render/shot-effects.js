import * as T from "three";

// A single bounded batch for the glowing bolts, launch flare and sparks.
export function shotEffects(scene) {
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
  const particles = [],
    dummy = new T.Object3D(),
    color = new T.Color();
  const axis = new T.Vector3(0, 0, 1),
    v = new T.Vector3();
  function streak(position, direction, width, length, tint, energy) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.copy(position);
    dummy.quaternion.setFromUnitVectors(axis, v.copy(direction).normalize());
    dummy.scale.set(width, width, length);
    dummy.updateMatrix();
    mesh.setColorAt(mesh.count, color.set(tint).multiplyScalar(energy));
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  }
  function burst(position, tint, launch = false) {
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
    trace(start, end, tint) {
      delta.subVectors(end, start);
      const half = Math.min(0.67, delta.length() / 2);
      if (!half) return;
      center.copy(end).addScaledVector(delta, -half / delta.length());
      streak(center, delta, 0.009, half, tint, 5);
      streak(center, delta, 0.032, half, tint, 0.48);
    },
    finish(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const alpha = p.life / p.max;
        streak(
          p.position,
          p.velocity,
          (p.launch ? 0.012 : 0.014) * alpha,
          (p.launch ? 0.069 : 0.057) * alpha,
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

// Synthesize short, pitched arcade sounds. Create audio only on a user gesture.
export function shotAudio() {
  let ctx, noise;
  return {
    unlock() {
      if (!window.AudioContext) return;
      if (!ctx) {
        ctx = new AudioContext();
        noise = ctx.createBuffer(
          1,
          Math.floor(ctx.sampleRate * 0.18),
          ctx.sampleRate,
        );
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === "suspended") void ctx.resume();
    },
    /** A short rubbery snap for a popped balloon. */
    pop() {
      if (!ctx) return;
      const now = ctx.currentTime,
        env = ctx.createGain(),
        hiss = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter();
      hiss.buffer = noise;
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(3200, now);
      filter.frequency.exponentialRampToValueAtTime(700, now + 0.06);
      filter.Q.value = 0.8;
      hiss.connect(filter).connect(env).connect(ctx.destination);
      env.gain.setValueAtTime(0.5, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      hiss.start(now);
      hiss.stop(now + 0.1);
    },
    play(slot) {
      if (!ctx) return;
      const now = ctx.currentTime,
        smg = slot === "smg";
      const env = ctx.createGain(),
        tone = ctx.createOscillator(),
        hiss = ctx.createBufferSource();
      tone.type = "triangle";
      tone.frequency.setValueAtTime(smg ? 540 : 345, now);
      tone.frequency.exponentialRampToValueAtTime(56, now + 0.075);
      hiss.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = smg ? 2800 : 1900;
      hiss.connect(filter).connect(env);
      tone.connect(env);
      env.connect(ctx.destination);
      env.gain.setValueAtTime(smg ? 0.21 : 0.31, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + (smg ? 0.116 : 0.19));
      hiss.start(now);
      tone.start(now);
      tone.stop(now + 0.2);
    },
  };
}
