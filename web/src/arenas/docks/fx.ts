import * as T from "three";
import { haze, createSplashes, Ribbon } from "../temple/vfx.ts";
import { glowTexture } from "../temple/textures.ts";
import { rng } from "../temple/layout.ts";
import { createWater } from "../temple/water.ts";
import { YARD, RULES } from "./fight.ts";
import type { createBoss } from "./boss.ts";
import type { createFight } from "./fight.ts";

const { sin, cos, PI } = Math;
const V = T.Vector3;

// Follow each blade's actual path, including the boss's turn and recoil.
// Interpolate by timestamp so a slower frame rate doesn't lengthen the trail.
function edgeTrail(parent: T.Group, blade?: T.Group) {
  const ribbon = new Ribbon(24, 0.115, 0x965dff, 2.3);
  parent.add(ribbon.mesh);
  const samples: { time: number; tip: T.Vector3 }[] = [];
  return (t: number, active: boolean, cam: T.Vector3) => {
    if (!active || samples.at(-1)?.time! > t) samples.length = 0;
    if (active) {
      const tip = parent.worldToLocal(
        blade!.localToWorld(blade!.userData.tip.clone()),
      );
      samples.push({ time: t, tip });
      while (samples.length > 2 && samples[1].time < t - 0.21) samples.shift();
    }
    ribbon.mesh.visible = samples.length > 1;
    if (!ribbon.mesh.visible) return;
    ribbon.uniforms.time.value = t;
    let j = samples.length - 1;
    ribbon.build(
      (time, out) => {
        while (j > 1 && samples[j - 1].time > time) j--;
        const a = samples[j - 1],
          b = samples[j];
        out.lerpVectors(
          a.tip,
          b.tip,
          Math.max(0, (time - a.time) / Math.max(0.0001, b.time - a.time)),
        );
      },
      t,
      0.21,
      cam,
    );
  };
}

// The barrier is transparent at rest. Each hit sends a fault across the
// surface from the contact point. On the last seal it expands and bursts.
function barrier(group: T.Group) {
  const uniforms = {
    contact: { value: new V() },
    age: { value: 1 },
    burst: { value: 0 },
  };
  const shell = new T.Mesh(
    new T.SphereGeometry(1, 64, 48),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      vertexShader: `varying vec3 local;
    void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 contact; uniform float age,burst;
    varying vec3 local;
    void main(){
      float d=length((local-contact)*vec3(1.,2.,1.));
      vec3 p=local*vec3(11.,22.,11.);
      float n=sin(p.x+sin(p.y*3.))+cos(p.y+p.z)+sin(p.z-p.x*1.5);
      float seam=exp(-abs(n)*20.);
      float front=d-age*(2.+burst*3.);
      float mask=exp(-front*front*7.)*(1.-age);
      vec3 c=mix(vec3(.36,.13,1.),vec3(1.9,1.07,2.6),seam);
      gl_FragColor=vec4(c*(.13+seam+exp(-abs(front)*25.))*mask,1.);
    }`,
    }),
  );
  shell.position.y = 2.64;
  shell.visible = false;
  group.add(shell);
  return {
    strike(player: T.Vector3, burst: boolean) {
      uniforms.age.value = 0;
      uniforms.burst.value = burst ? 1 : 0;
      uniforms.contact.value
        .set(player.x, 0, player.z)
        .normalize()
        .setY(-0.48)
        .normalize();
    },
    update(dt: number) {
      const age = (uniforms.age.value +=
        dt * (uniforms.burst.value ? 1.3 : 2.7));
      shell.visible = age < 1;
      const r = 1.21 + age * age * uniforms.burst.value * 3.2;
      shell.scale.set(r, r * 2.21, r);
    },
  };
}

// Concentric eddies travel at different speeds, exposing bright filaments
// in the core. The same atlas feeds the ground mist and the breaking wave.
function shadowWave(map: T.Texture<HTMLImageElement>) {
  const uniforms = {
    smoke: { value: map },
    time: { value: 0 },
    fade: { value: 1 },
  };
  const mesh = new T.Mesh(
    new T.CylinderGeometry(0.96, 1, 1, 128, 1, true).translate(0, 0.5, 0),
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      depthWrite: false,
      transparent: true,
      vertexShader: `varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D smoke; uniform float time,fade; varying vec2 v;
      void main(){
        float theta=v.x*6.28318;
        vec2 p=vec2(v.x*19.,v.y*.48-time*.97+sin(theta*9.+time*3.)*.24);
        vec4 ink=texture2D(smoke,fract(p));
        float n=texture2D(smoke,fract(p*.57+vec2(.13*time,.12))).a;
        n*=.8+.25*sin(theta*38.+time*5.)+.13*sin(theta*107.-time);
        float a=smoothstep(0.,.19,(n*.4+.55*ink.a)-v.y);
        float seam=exp(-abs(v.y-.055)*21.);
        vec3 c=ink.rgb*2.+vec3(.32,.055,.8)*n+seam*vec3(1.8,1.,3.);
        gl_FragColor=vec4(c,fade*max(a,seam));
      }`,
    }),
  );
  return { mesh, uniforms };
}

function flock(parent: T.Group) {
  const rand = rng(87);
  const wings = new T.BufferGeometry();
  const outline = [
    [0, 0, 0],
    [0.28, 0.18, 0.05],
    [1, 0.56, -0.2],
    [0.78, 0.08, -0.08],
    [0.91, 0.07, -0.09],
    [0.65, -0.13, 0],
    [0.7, -0.2, 0],
    [0.32, -0.17, 0.02],
    [0, -0.53, 0.07],
  ];
  wings.setAttribute(
    "position",
    new T.Float32BufferAttribute(outline.flat(), 3),
  );
  wings.setIndex([
    0, 1, 7, 1, 2, 3, 1, 3, 7, 3, 4, 5, 3, 5, 7, 5, 6, 7, 7, 8, 0,
  ]);
  const mat = new T.MeshBasicMaterial({ color: 0x191329, side: T.DoubleSide });
  const birds = Array.from({ length: 24 }, (_, i) => {
    const g = new T.Group();
    parent.add(g);
    const size = 0.078 + rand() * 0.23;
    g.scale.setScalar(size);
    for (const s of [-1, 1]) {
      const wing = new T.Mesh(wings, mat);
      wing.scale.x = s;
      g.add(wing);
    }
    if (i % 3 === 0)
      haze(g, glowTexture(), new T.Color(2, 0.23, 3), 0.17, 0.63).position.z =
        0.16;
    return {
      g,
      phase: rand() * PI * 2,
      r: 1.9 + rand() * 2.4,
      h: 0.91 + rand() * 4.95,
    };
  });
  return (t: number, power: number, death: number) => {
    for (const [i, { g, r, phase, h }] of birds.entries()) {
      const a = t * (0.47 + i * 0.009) + phase;
      const d = r + power * 0.77 + death * 6;
      g.position.set(
        cos(a) * d,
        h + 0.42 * sin(3 * a) + death * 1.7,
        sin(a) * d * 0.56 - 1.58,
      );
      g.rotation.set(0.26 * cos(a), sin(2 * a), 0.55 * sin(a * 4));
      g.children[0].rotation.z = sin(t * 14 + i) * 0.85;
      g.children[1].rotation.z = -g.children[0].rotation.z;
      g.visible = death < 2.4;
    }
  };
}

function cinders(parent: T.Group) {
  const rand = rng(2),
    count = 345;
  const g = new T.BufferGeometry();
  const p = new T.Float32BufferAttribute(new Float32Array(count * 3), 3);
  g.setAttribute("position", p);
  for (let i = 0; i < count; i++) p.setXYZ(i, rand(), rand(), rand());
  const uniforms = { motion: { value: new V() } };
  const sparks = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `uniform vec3 motion;varying vec3 c;varying float a;
    void main(){
      float t=motion.x;
      float k=fract(position.x+t*(.12+.11*position.y));
      float angle=position.z*6.283+t*(.46+position.x)+k*1.5;
      float r=1.+3.*position.y+motion.y*.84+motion.z*(1.+4.*position.y);
      vec3 p=vec3(cos(angle)*r,k*(2.+position.y*3.)+motion.z*1.3,sin(angle)*r*.72-.6);
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      a=sin(k*3.14159)*(.52+.48*sin(t*4.+position.x*200.));
      c=mix(vec3(.8,.23,1.8),vec3(2.,1.,.48),step(.74,position.z));
      gl_PointSize=clamp((18.+108.*position.x)*a/-mv.z,1.,18.);
    }`,
      fragmentShader: `varying vec3 c;varying float a;
    void main(){
      vec2 p=gl_PointCoord-.5;
      gl_FragColor=vec4(1.8*c*a*exp(-abs(p.x+p.y*.8)*17.-abs(p.y)*3.),1.);
    }`,
    }),
  );
  sparks.frustumCulled = false;
  parent.add(sparks);
  return (t: number, power: number, death: number) => {
    uniforms.motion.value.set(t, power, death);
    sparks.visible = death < 2.1;
  };
}

export function createEffects(
  group: T.Group,
  renderer: T.WebGLRenderer,
  boss: ReturnType<typeof createBoss>,
  maps: Record<string, T.Texture<HTMLImageElement>>,
) {
  const water = createWater(renderer, YARD);
  const u = (water.mesh.material as T.ShaderMaterial).uniforms;
  u.torchLight.value = 0;
  u.color.value.set(0xeaefff);
  u.deep.value.set(0x090b15);
  u.bounce.value.setRGB(0.165, 0.082, 0.375);
  u.crest.value.setRGB(1.21, 0.42, 2.8);
  const spray = createSplashes();
  const shield = barrier(group);
  const trails = boss.blades.map((blade) => edgeTrail(group, blade));
  const glow = new T.Vector4(0, 0, 3, 0.75);
  const ripples = [new T.Vector4(), new T.Vector4()];
  const rings = ripples.map(() => shadowWave(maps.vortex));
  group.add(water.mesh, spray.mesh, ...rings.map((r) => r.mesh));
  const birds = flock(group),
    embers = cinders(group);
  const aura = haze(group, glowTexture(), 0xa279e2, 10, 0.25);
  aura.position.set(0, 3.45, -1.5);
  const bounce = new T.PointLight(0xaf59ff, 6, 6);
  bounce.position.set(0, 0.6, 1);
  group.add(bounce);
  const orbs = boss.palms.map((socket) => {
    const g = new T.Group();
    group.add(g);
    const layers = [1, 0.7, 0.38].map((size, i) => {
      const sprite = new T.Sprite(
        new T.SpriteMaterial({
          map: maps.vortex,
          color: i === 2 ? 0xf6dfff : 0x9987fb,
          transparent: true,
          depthWrite: false,
          opacity: i === 1 ? 0.65 : 1,
          blending: i === 2 ? T.AdditiveBlending : T.NormalBlending,
        }),
      );
      sprite.renderOrder = 4 + i;
      sprite.scale.setScalar(size);
      g.add(sprite);
      return sprite;
    });
    const core = haze(
      g,
      glowTexture(),
      new T.Color(0.68, 0.12, 2.7),
      0.32,
      0.8,
    );
    core.renderOrder = 8;
    const light = new T.PointLight(0xb15aff, 1.2, 2.2);
    g.add(light);
    const stream = new Ribbon(52, 0.17, 0x934bff, 3.1);
    group.add(stream.mesh);
    return { socket, g, layers, light, stream };
  });
  const curls = Array.from({ length: 12 }, (_, j) => {
    const mat = new T.SpriteMaterial({
      map: maps.vortex,
      depthWrite: false,
      transparent: true,
      color: 0x39264e,
    });
    const s = new T.Sprite(mat);
    group.add(s);
    s.scale.setScalar(0.8 + (j % 4) * 0.33);
    return s;
  });
  const last = new V();
  let pulse = 0;
  return {
    water,
    shield,
    spray,
    update(
      dt: number,
      f: ReturnType<typeof createFight>,
      state: { lift: number; slam: number; death: number; power: number },
      player: T.Vector3,
      camera: T.Vector3,
      fog: T.FogExp2,
    ) {
      const t = f.elapsed,
        { power, death, slam } = state;
      const fade = 1 - T.MathUtils.smoothstep(death, 0, 1.7);
      shield.update(dt);
      birds(t, power, death);
      embers(t, power, death);
      boss.root.updateWorldMatrix(true, true);
      for (const trail of trails)
        trail(t, f.phase === "release" || slam > 0.52, camera);
      for (const [i, { socket, g, layers, light, stream }] of orbs.entries()) {
        group.worldToLocal(socket!.getWorldPosition(g.position));
        // Discharge down to the waterline on the same frame the wave spawns.
        const progress =
          f.phase === "release" ? 1 - f.timer / RULES.release : 1;
        stream.mesh.visible = f.phase === "release" || slam > 0.48;
        if (stream.mesh.visible) {
          stream.uniforms.time.value = t;
          stream.uniforms.fade.value =
            f.phase === "release" ? progress : Math.max(0, 2 * slam - 1);
          stream.build(
            (time, out) => {
              const k = Math.max(0, progress - (t - time) * 1.35);
              const a = k * 8 + t * 17 + i * PI;
              out.copy(g.position).multiplyScalar(1 - k);
              out.x += sin(a) * 0.31 * sin(k * PI);
              out.z += sin(k * PI) * (0.53 + cos(a) * 0.31);
            },
            t,
            0.75,
            camera,
          );
        }
        g.scale.setScalar(
          (1.68 + power * 0.61 + 0.05 * sin(t * 6)) * (1 - 0.73 * slam) * fade,
        );
        g.visible = fade > 0;
        light.intensity = (0.095 + power * 0.48) * fade;
        layers.forEach(
          (s, j) =>
            (s.material.rotation =
              (j === 1 ? 1 : -1) * (i ? 1 : -1) * (1.2 + j * 0.85) * t),
        );
      }
      curls.forEach((s, i) => {
        const a = i * 2.4 + t * 0.78,
          k = (i / 12 + t * 0.27) % 1;
        s.position.set(
          cos(a) * (1.3 + 0.93 * k),
          0.4 + 2.14 * k,
          sin(a) * 0.94 - 0.45,
        );
        s.material.rotation = a - t * 1.68;
        s.material.opacity = sin(k * PI) * 0.43 * fade;
      });
      bounce.intensity = (0.38 + f.impact * 19 + power * 2) * fade;
      aura.material.opacity = (0.125 + 0.18 * power + f.impact * 0.45) * fade;
      if (t > pulse || pulse > t + 0.5) {
        pulse = t + 0.4;
        if (!death) water.ripple(0, 0, 0.43 + power * 0.6, t);
      }
      if (last.distanceToSquared(player) > 0.15) {
        if (player.y < 0.18) {
          water.ripple(player.x, player.z, 0.62, t);
          spray.burst(player.x, 0.06, player.z, 13, 1.38, 0.74);
        }
        last.copy(player);
      }
      for (const [i, { mesh, uniforms }] of rings.entries()) {
        const r = f.waves[i]?.radius ?? 0;
        mesh.visible = r > 0;
        mesh.scale.set(r, 1.2, r);
        uniforms.time.value = t;
        uniforms.fade.value = 1 - T.MathUtils.smoothstep(r, 13, 21);
        ripples[i].set(0, 0, r, r > 0 ? uniforms.fade.value : 0);
      }
      glow.w = (0.55 + 0.15 * sin(4 * t) + power * 0.54 + f.impact * 2) * fade;
      water.update(t, camera, fog, ripples, glow);
      spray.update(dt, 0);
    },
  };
}
