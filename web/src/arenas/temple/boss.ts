// Asuri Taraka: loads the rigged model built by blender/taraka.py, adds the
// glowing skin markings, drives her animation states and the crimson energy
// (palm orbs, swirling ribbons, red light).
import * as T from "three";
import { Ribbon, createOrb, haze, spellCinders } from "./vfx.ts";
import { glowTexture } from "./textures.ts";

import { dressMatriarch } from "./regalia.ts";
import { armMatriarch } from "./arms.ts";
import { metalwork } from "./sculpt.ts";
import { RULES } from "./fight.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Sockets } from "./arms.ts";

function skinMarkings(
  material: T.MeshStandardMaterial,
  uniforms: { veinPower: { value: number }; time: { value: number } },
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = patchShader(
      shader.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vBind;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvBind = position;"],
    );
    shader.fragmentShader = patchShader(
      shader.fragmentShader,
      [
        "#include <common>",
        `#include <common>
        varying vec3 vBind; uniform float veinPower; uniform float time;
        float vh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(vh(i), vh(i+vec2(1,0)), f.x), mix(vh(i+vec2(0,1)), vh(i+vec2(1,1)), f.x), f.y); }
        float lines(vec2 p){
          vec2 w = p + vec2(vn(p * 0.7), vn(p * 0.7 + 7.3)) * 2.2;
          float n = vn(w) * 0.6 + vn(w * 2.3) * 0.4;
          return 1.0 - smoothstep(0.0, 0.019, abs(n - 0.5));
        }`,
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          vec3 b = vBind * 8.4;
          diffuseColor.rgb *= .76+.36*vn(b.xy*26.)+.09*vn(b.xy*58.);
          vec3 an = abs(normalize(cross(dFdx(vBind), dFdy(vBind))));
          an /= (an.x + an.y + an.z);
          float m = lines(b.zy) * an.x + lines(b.xz + 3.1) * an.y + lines(b.xy + 5.7) * an.z;
          float pulse = 0.75 + 0.25 * sin(time * 3.0 + vBind.y * 6.0);
          totalEmissiveRadiance += vec3(0.9, 0.008, 0.017) * m * veinPower * pulse;
        }`,
      ],
    );
  };
  material.customProgramCacheKey = () => "taraka-skin";
}

// The source skin uses proximity weights. At the waist these pick up
// the lower arms during the overhead cast. Blend through the spine instead.
function fitBody(body: T.SkinnedMesh) {
  const { position: p, skinWeight, skinIndex } = body.geometry.attributes;
  const joint = (name: string) =>
    body.skeleton.bones.findIndex((b) => b.name === name);
  const hips = joint("hips"),
    spine = joint("spine"),
    chest = joint("chest");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (
      y > 0.96 &&
      y < 1.43 &&
      Math.abs(x) < Math.max(0.158, Math.min(0.24, 1.43 - y))
    ) {
      const h = T.MathUtils.smoothstep(y, 0.99, 1.17);
      const c = T.MathUtils.smoothstep(y, 1.17, 1.35);
      skinIndex.setXYZW(i, hips, spine, chest, 0);
      skinWeight.setXYZW(i, 1 - h, h - c, c, 0);
      const pinch = Math.exp(-(((y - 1.116) / 0.105) ** 2));
      p.setXYZ(i, x * (1 - 0.13 * pinch), y, z * (1 - 0.09 * pinch));
    }
    if (y < 0.81) {
      const shin = Math.exp(-(((y - 0.31) / 0.105) ** 2));
      const knee = Math.exp(-(((y - 0.524) / 0.095) ** 2));
      const r =
        1 +
        0.085 * shin -
        0.17 * knee -
        0.21 * (1 - T.MathUtils.smoothstep(y, 0.09, 0.28));
      const cx = Math.sign(x) * (0.2 + (0.53 - y) * 0.18);
      p.setXYZ(i, cx + (x - cx) * r, y, z * r);
    }
  }
  body.geometry.computeVertexNormals();
}

// Repose the baked rotations in bind space. Open the silhouette around the
// face and keep the blades clear of the spellcasting hands during the lift.
function fitActions(model: T.Object3D, clips: T.AnimationClip[]) {
  const q = new T.Quaternion(),
    base = new T.Quaternion();
  for (const clip of clips)
    for (const track of clip.tracks) {
      if (!track.name.endsWith(".quaternion")) continue;
      const name = track.name.split(".")[0];
      if (!/^(upperarm_|forearm_|hand_|head$)/.test(name)) continue;
      const bone = model.getObjectByName(name)!;
      const parent = bone.parent!.getWorldQuaternion(new T.Quaternion());
      const side = name.endsWith("L") ? 1 : -1;
      const offset =
        name === "head"
          ? new T.Euler(0.204, 0, 0)
          : new T.Euler(
              0,
              0,
              side *
                (name.startsWith("upperarm_u")
                  ? -0.345
                  : name.startsWith("upperarm_l")
                    ? 0.252
                    : name.startsWith("hand_l")
                      ? -0.31
                      : 0),
            );
      const change = parent
        .clone()
        .invert()
        .multiply(q.setFromEuler(offset))
        .multiply(parent);
      base.copy(bone.quaternion);
      const weight =
        clip.name === "death"
          ? 1
          : name.includes("_l") && clip.name === "telegraph"
            ? 0.23
            : name === "head"
              ? 0.52
              : clip.name === "idle"
                ? 0.76
                : clip.name === "telegraph"
                  ? 0.51
                  : 0.68;
      for (let i = 0; i < track.values.length; i += 4) {
        q.fromArray(track.values, i)
          .slerp(base, 1 - weight)
          .premultiply(change)
          .toArray(track.values, i);
      }
    }
}

export async function createBoss(
  loader: GLTFLoader,
  spot: Readonly<{ x: number; z: number; scale: number; radius: number }>,
  maps: Record<string, T.Texture>,
) {
  const gltf = await loader.loadAsync("/arenas/temple/taraka.glb");
  const model = gltf.scene;
  // Keep the authored skin, armature and action tracks. Replace the rigid
  // proxy pieces with articulated geometry in the same bind space.
  const body = model.getObjectByName("Body") as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >;
  const proxies: T.Object3D[] = [];
  model.traverse((o) => {
    if (o.isMesh && o !== body) proxies.push(o);
  });
  for (const o of proxies) o.removeFromParent();
  const uniforms = { veinPower: { value: 0.2 }, time: { value: 0 } };
  fitBody(body);
  fitActions(model, gltf.animations);
  const skin = body.material;
  skin.color.set(0x464959);
  skin.roughness = 0.49;
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  skinMarkings(skin, uniforms);
  const sockets: Sockets = { chest_fx: model.getObjectByName("chest_fx")! };
  function bind(name: string) {
    const group = new T.Group();
    model.getObjectByName(name)!.attach(group);
    return group;
  }
  const metals = metalwork(maps.metal);
  const expression = dressMatriarch(bind, maps, metals, uniforms);
  const pose = armMatriarch(model, bind, skin, metals, sockets);
  const root = new T.Group();
  root.name = "taraka";
  root.position.set(spot.x, 0, spot.z);
  root.scale.setScalar(spot.scale);
  root.add(model);

  const mixer = new T.AnimationMixer(model);
  const clip = (n: string) =>
    mixer.clipAction(T.AnimationClip.findByName(gltf.animations, n)!);
  const act: Record<string, T.AnimationAction> = {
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
  function to(name: string, fade: number) {
    const next = act[name];
    if (next === current) return;
    next.reset().setEffectiveWeight(1).play();
    current.crossFadeTo(next, fade, false);
    current = next;
  }

  // Energy: palm orbs, swirls around them and long ribbons around her body.
  const fx = new T.Group();
  const cinders = spellCinders();
  cinders.points.position.copy(root.position);
  fx.add(cinders.points);
  const aura = haze(fx, glowTexture(), 0xff192e, 8, 0.29);
  aura.position.set(spot.x, 2.66, spot.z - 1.3);
  const tipGlow = haze(fx, glowTexture(), 0xff1632, 2.4, 0.36);
  const vortex = [0, 1, 2].map(
    (i) => new Ribbon(64, 0.068 + i * 0.052, 0xff173e, 1),
  );
  for (const curl of vortex) fx.add(curl.mesh);
  const orbs = ["orb_u.L", "orb_u.R"].map((s) => ({
    socket: sockets[s],
    orb: createOrb(0.175),
    pos: new T.Vector3(),
  }));
  for (const o of orbs) fx.add(o.orb.group);
  const swirls = orbs.flatMap((o, i) =>
    [0, 1, 2].map((k) => ({
      owner: o,
      ribbon: new Ribbon(26, 0.075, 0xf60928, 1.05),
      speed: 5 + k * 1.3,
      phase: k * 2.1 + i,
      radius: 0.29 + k * 0.083,
      tilt: k * 0.9 + i,
    })),
  );
  const bands = Array.from({ length: 4 }, (_, i) => ({
    ribbon: new Ribbon(70, 0.156 + (i % 3) * 0.065, 0xff0a32, 1.25),
    w: 0.55 + i * 0.09,
    phase: i * 0.9,
    radius: 2.1 + (i % 3) * 0.54,
    low: 0.4 + (i % 2) * 0.8,
    high: 2.4 + (i % 4) * 0.65,
  }));
  for (const s of [...swirls, ...bands]) fx.add(s.ribbon.mesh);
  const light = new T.PointLight(0xff2a14, 30, 0, 2);
  const palm = new T.PointLight(0xff1a0c, 12, 0, 2);
  fx.add(light, palm);

  const tmp = new T.Vector3(),
    axis = new T.Vector3();
  let power = 0;

  return {
    root,
    fx,
    sockets,
    feet: [model.getObjectByName("footL"), model.getObjectByName("footR")],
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
      hitT = power = root.rotation.y = 0;
      mixer.stopAllAction();
      act.idle.reset().play();
      current = act.idle;
      root.visible = true;
      fx.visible = true;
      root.position.y = 0;
    },
    /** world -> arena-local converter, local camera, local player position */
    update(
      dt: number,
      t: number,
      toLocal: (v: T.Vector3) => T.Vector3,
      camLocal: T.Vector3,
      target: T.Vector3,
      deathT: number,
      enraged: boolean,
    ) {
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
              : enraged
                ? 0.46
                : 0.15;
      power += (goal - power) * (1 - Math.exp(-4 * dt));
      uniforms.veinPower.value =
        this.state === "dead"
          ? Math.max(0, 0.6 - deathT * 0.3)
          : 0.18 + power * 0.52;
      if (this.state === "dead" && deathT > 2.2) {
        root.position.y = -Math.min(6, (deathT - 2.2) * 1.4);
        root.visible = root.position.y > -5.9;
      }
      const slamT =
        this.state === "slam" ? act.slam.time / RULES.impactDelay : 0;
      const lift =
        this.state === "telegraph"
          ? T.MathUtils.smootherstep(act.telegraph.time, 0, 0.98)
          : this.state === "slam"
            ? 1 - T.MathUtils.smootherstep(slamT, 0, 1)
            : 0;
      pose(
        t,
        lift,
        T.MathUtils.smoothstep(slamT, 0.6, 1) *
          (1 - T.MathUtils.smoothstep(slamT, 1.3, 3.4)),
        T.MathUtils.smoothstep(deathT, 0.35, 1.3),
      );
      fx.visible = deathT < 0.56;
      const alive = Math.max(0, 1 - deathT * 2);
      expression(
        (power + 0.6 * Math.max(0, hitT / 0.32)) * alive,
        (0.62 + power * 0.94) * alive,
      );
      root.updateMatrixWorld(true);
      if (!fx.visible) return power;
      cinders.update(
        t,
        power + deathT,
        T.MathUtils.smoothstep(slamT, 0.8, 1.7) *
          (1 - T.MathUtils.smoothstep(slamT, 1.7, 3.3)) +
          deathT * 1.8,
      );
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
      aura.material.opacity = 0.145 + power * 0.26 + 0.023 * Math.sin(t * 3);
      sockets.trident_tip.getWorldPosition(tmp);
      tipGlow.position.copy(toLocal(tmp));
      tipGlow.material.opacity = 0.23 + power * 0.43;
      const base = tipGlow.position;
      for (const [i, curl] of vortex.entries()) {
        curl.uniforms.time.value = t;
        curl.uniforms.fade.value = 0.53 + power * 0.68;
        curl.build(
          (tau, out) => {
            const u = (t - tau) / 1.22,
              a = 6.5 * tau + i * 1.83 + 1.1 * Math.sin(tau * 3 + i);
            const r = 0.055 + (0.71 + 0.16 * i) * u + 0.085 * Math.sin(a * 3);
            out.set(
              base.x + r * Math.cos(a),
              base.y + 0.09 + u * 2.64 + 0.18 * Math.sin(a * 0.57),
              base.z + r * Math.sin(a),
            );
          },
          t,
          1.22,
          camLocal,
        );
      }
      for (const b of bands) {
        b.ribbon.uniforms.time.value = t;
        b.ribbon.uniforms.fade.value = 0.285 + power * 0.52;
        b.ribbon.build(
          (tau, out) => {
            const a = tau * b.w + b.phase;
            const r =
              b.radius *
              (1 +
                0.11 * Math.sin(tau * 4 + b.phase) +
                0.05 * Math.sin(tau * 8)) *
              (1 + power * 0.25);
            return out.set(
              bx + Math.cos(a) * r,
              b.low +
                (b.high - b.low) *
                  (0.5 +
                    0.4 * Math.sin(a * 1.7 + b.phase) +
                    0.06 * Math.cos(7 * a)),
              bz + Math.sin(a) * r * 0.8,
            );
          },
          t,
          3.25,
          camLocal,
        );
      }
      sockets.chest_fx.getWorldPosition(tmp);
      light.position.copy(toLocal(tmp)).add(new T.Vector3(0, -1.5, 2.6));
      light.intensity =
        this.state === "dead" ? 0 : 1.1 + power * 4 + Math.sin(t * 9) * 0.5;
      palm.position.copy(orbs[0].pos);
      palm.intensity = this.state === "dead" ? 0 : 0.3 + power * 1.2;
      return power;
    },
  };
}
