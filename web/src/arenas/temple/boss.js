// Asuri Taraka: loads the rigged model built by blender/taraka.py, adds the
// glowing skin markings, drives her animation states and the crimson energy
// (palm orbs, swirling ribbons, red light).
import * as T from "three";
import { Ribbon, createOrb } from "./vfx.js";
import { glowTexture } from "./textures.js";

const SOCKETS = [
  "orb_l.L",
  "orb_u.L",
  "orb_u.R",
  "trident_tip",
  "eyes",
  "chest_fx",
];

function skinMarkings(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBind;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBind = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vBind; uniform float veinPower; uniform float time;
        float vh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(vh(i), vh(i+vec2(1,0)), f.x), mix(vh(i+vec2(0,1)), vh(i+vec2(1,1)), f.x), f.y); }
        float lines(vec2 p){
          vec2 w = p + vec2(vn(p * 0.7), vn(p * 0.7 + 7.3)) * 2.2;
          float n = vn(w) * 0.6 + vn(w * 2.3) * 0.4;
          return 1.0 - smoothstep(0.0, 0.028, abs(n - 0.5));
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          vec3 b = vBind * 9.0;
          vec3 an = abs(normalize(cross(dFdx(vBind), dFdy(vBind))));
          an /= (an.x + an.y + an.z);
          float m = lines(b.zy) * an.x + lines(b.xz + 3.1) * an.y + lines(b.xy + 5.7) * an.z;
          float pulse = 0.75 + 0.25 * sin(time * 3.0 + vBind.y * 6.0);
          totalEmissiveRadiance += vec3(1.6, 0.05, 0.03) * m * veinPower * pulse;
        }`,
      );
  };
  material.customProgramCacheKey = () => "taraka-skin";
}

/** Folds, an embroidered gold band and a grimy wet hem on the skirt cloth. */
function clothPattern(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBind;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBind = position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBind;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          float ang = atan(vBind.x, vBind.z);
          float fold = 0.72 + 0.28 * sin(ang * 22.0 + vBind.y * 4.0) * sin(ang * 9.0 - 1.3);
          diffuseColor.rgb *= fold;
          float y = vBind.y;
          float band = smoothstep(0.012, 0.0, abs(y - 0.62)) + smoothstep(0.008, 0.0, abs(y - 0.585));
          float motif = step(0.5, fract(ang * 6.0 + y * 20.0)) * smoothstep(0.03, 0.0, abs(y - 0.6));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.5, 0.18), clamp(band + motif * 0.8, 0.0, 1.0));
          diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.3, 0.5, y));
        }`,
      );
  };
  material.customProgramCacheKey = () => "taraka-cloth";
}

export async function createBoss(loader, spot) {
  const gltf = await loader.loadAsync("/arenas/temple/taraka.glb");
  const root = new T.Group();
  root.name = "taraka";
  root.position.set(spot.x, 0, spot.z);
  root.scale.setScalar(spot.scale);
  const model = gltf.scene;
  root.add(model);
  const uniforms = { veinPower: { value: 0.6 }, time: { value: 0 } };
  const skinMats = new Set();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    const m = o.material;
    if (m.name === "Skin" && !skinMats.has(m)) {
      skinMats.add(m);
      m.roughness = 0.48;
      skinMarkings(m, uniforms);
    }
    if (m.name === "Cloth" && !m.userData.patterned) {
      m.userData.patterned = true;
      m.color.setRGB(0.26, 0.02, 0.025);
      clothPattern(m);
    }
    if (m.name === "Eye") m.emissiveIntensity = 14;
    if (m.name === "Gem") m.emissiveIntensity = 4;
    if (m.name === "Gold" || m.name === "DarkGold") m.envMapIntensity = 1.6;
    if (m.name === "Steel") {
      m.envMapIntensity = 3;
      m.metalness = 0.8;
      m.roughness = 0.28;
      m.color.setRGB(0.85, 0.83, 0.82);
    }
    if (m.name === "Hair") {
      m.side = T.DoubleSide;
      m.roughness = 0.5;
    }
  });
  const sockets = Object.fromEntries(
    SOCKETS.map((n) => [n, model.getObjectByName(n.replace(".", ""))]),
  );

  // Glowing eyes: two soft sprites riding on the head socket.
  const eyeMat = new T.SpriteMaterial({
    map: glowTexture(),
    color: new T.Color(4, 0.25, 0.1),
    blending: T.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  for (const sx of [-1, 1]) {
    const e = new T.Sprite(eyeMat);
    e.position.set(sx * 0.032, -0.002, 0.012);
    e.scale.setScalar(0.07);
    sockets.eyes.add(e);
  }

  const mixer = new T.AnimationMixer(model);
  const clip = (n) =>
    mixer.clipAction(T.AnimationClip.findByName(gltf.animations, n));
  const act = {
    idle: clip("idle"),
    telegraph: clip("telegraph"),
    slam: clip("slam"),
    hit: clip("hit"),
    death: clip("death"),
  };
  for (const k of ["telegraph", "slam", "death", "hit"]) {
    act[k].setLoop(T.LoopOnce);
    act[k].clampWhenFinished = true;
  }
  act.idle.play();
  let current = act.idle,
    hitT = 0;
  function to(name, fade) {
    const next = act[name];
    if (next === current) return;
    next.reset().setEffectiveWeight(1).play();
    current.crossFadeTo(next, fade, false);
    current = next;
  }

  // Energy: palm orbs, swirls around them and long ribbons around her body.
  const fx = new T.Group();
  const orbs = ["orb_l.L", "orb_u.L", "orb_u.R"].map((s) => ({
    socket: sockets[s],
    orb: createOrb(s === "orb_l.L" ? 0.42 : 0.3),
    pos: new T.Vector3(),
  }));
  for (const o of orbs) fx.add(o.orb.group);
  const swirls = orbs.flatMap((o, i) =>
    [0, 1, 2].map((k) => ({
      owner: o,
      ribbon: new Ribbon(26, 0.05, 0xff1a10, 2.2),
      speed: 5 + k * 1.3,
      phase: k * 2.1 + i,
      radius: 0.45 + k * 0.15,
      tilt: k * 0.9 + i,
    })),
  );
  const bands = Array.from({ length: 7 }, (_, i) => ({
    ribbon: new Ribbon(70, 0.09 + (i % 3) * 0.03, 0xff1208, 1.6),
    w: 0.55 + i * 0.09,
    phase: i * 0.9,
    radius: 2.4 + (i % 3) * 0.9,
    low: 0.4 + (i % 2) * 0.8,
    high: 3.5 + (i % 4) * 0.8,
  }));
  for (const s of [...swirls, ...bands]) fx.add(s.ribbon.mesh);
  const light = new T.PointLight(0xff2a14, 30, 0, 2);
  const palm = new T.PointLight(0xff1a0c, 12, 0, 2);
  fx.add(light, palm);

  const tmp = new T.Vector3(),
    head = new T.Vector3(),
    axis = new T.Vector3();
  let power = 0;

  return {
    root,
    fx,
    sockets,
    act,
    state: "idle",
    telegraph() {
      this.state = "telegraph";
      to("telegraph", 0.3);
    },
    slam() {
      this.state = "slam";
      to("slam", 0.08);
    },
    recover() {
      if (this.state === "dead") return;
      this.state = "idle";
      to("idle", 0.6);
    },
    hit() {
      if (this.state !== "idle") return;
      hitT = 0.32;
      act.hit.reset().setEffectiveWeight(0.85).fadeIn(0.05).play();
    },
    die() {
      this.state = "dead";
      act.hit.stop();
      to("death", 0.25);
    },
    reset() {
      this.state = "idle";
      mixer.stopAllAction();
      act.idle.reset().play();
      current = act.idle;
      root.visible = true;
      fx.visible = true;
      root.position.y = 0;
    },
    /** world -> arena-local converter, local camera, local player position */
    update(dt, t, toLocal, camLocal, target, deathT) {
      if (hitT > 0) {
        hitT -= dt;
        if (hitT <= 0) act.hit.fadeOut(0.2);
      }
      // Turn to face the player (slowly; locked while slamming or dead).
      if (this.state === "idle" || this.state === "telegraph") {
        const want = Math.atan2(
          target.x - root.position.x,
          target.z - root.position.z,
        );
        const d = Math.atan2(
          Math.sin(want - root.rotation.y),
          Math.cos(want - root.rotation.y),
        );
        root.rotation.y +=
          d * (1 - Math.exp(-(this.state === "idle" ? 1.2 : 2.5) * dt));
      }
      mixer.update(dt);
      uniforms.time.value = t;
      const goal =
        this.state === "telegraph"
          ? 1
          : this.state === "slam"
            ? 0.7
            : this.state === "dead"
              ? 0
              : 0.15;
      power += (goal - power) * (1 - Math.exp(-4 * dt));
      uniforms.veinPower.value =
        this.state === "dead"
          ? Math.max(0, 0.6 - deathT * 0.3)
          : 0.3 + power * 1.0;
      if (this.state === "dead" && deathT > 2.2) {
        root.position.y = -Math.min(6, (deathT - 2.2) * 1.4);
        root.visible = root.position.y > -5.9;
        fx.visible = deathT < 2.5;
      }
      root.updateMatrixWorld(true);
      for (const o of orbs) {
        o.socket.getWorldPosition(tmp);
        o.pos.copy(toLocal(tmp));
        o.orb.group.position.copy(o.pos);
        o.orb.update(t, power);
      }
      for (const s of swirls) {
        const c = s.owner.pos,
          r = s.radius * (1 + power * 0.5);
        axis.set(Math.sin(s.tilt), Math.cos(s.tilt), 0.3).normalize();
        s.ribbon.uniforms.time.value = t;
        s.ribbon.build(
          (tau, out) => {
            const a = tau * s.speed + s.phase;
            const rr = r * (1 + 0.25 * Math.sin(tau * 2.3 + s.phase));
            return out
              .set(
                Math.cos(a) * rr,
                Math.sin(tau * 3 + s.phase) * 0.15,
                Math.sin(a) * rr,
              )
              .applyAxisAngle(axis, s.tilt)
              .add(c);
          },
          t,
          0.55,
          camLocal,
        );
      }
      const bx = root.position.x,
        bz = root.position.z;
      for (const b of bands) {
        b.ribbon.uniforms.time.value = t;
        b.ribbon.uniforms.fade.value = 0.5 + power * 0.6;
        b.ribbon.build(
          (tau, out) => {
            const a = tau * b.w + b.phase;
            const r =
              b.radius *
              (1 + 0.18 * Math.sin(tau * 0.7 + b.phase)) *
              (1 + power * 0.25);
            return out.set(
              bx + Math.cos(a) * r,
              b.low +
                (b.high - b.low) * (0.5 + 0.5 * Math.sin(a * 1.7 + b.phase)),
              bz + Math.sin(a) * r * 0.8,
            );
          },
          t,
          2.4,
          camLocal,
        );
      }
      sockets.chest_fx.getWorldPosition(tmp);
      light.position.copy(toLocal(tmp)).add(new T.Vector3(0, -1.5, 2.6));
      light.intensity =
        this.state === "dead" ? 0 : 2 + power * 7 + Math.sin(t * 9) * 0.5;
      palm.position.copy(orbs[0].pos);
      palm.intensity = this.state === "dead" ? 0 : 1.5 + power * 3;
      return power;
    },
  };
}
