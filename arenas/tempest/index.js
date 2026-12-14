// "Survive the Tempest": a monsoon night on the seafront crescent, where
// Asura Vritra, the Storm-Titan of the Arabian Sea, rises from the waves.
// Arena descriptor for arenas/registry.js.
import * as T from "three";
import {
  createFight,
  stepFight,
  bossAction,
  bossFraction,
  playerFraction,
  telegraph,
  enraged,
  CONFIG,
  COAST,
} from "./fight.js";
import {
  ORIGIN,
  SPAWN,
  BOSS,
  SEA_LEVEL,
  RINGS,
  WALK,
  CRASH_SPOTS,
  toPolar,
} from "./layout.js";
import { createEnvironment } from "./environment.js";
import { createVfx } from "./vfx.js";
import { createBoss } from "./boss.js";
import { createWeapon, attachWeapon, WEAPON } from "./weapon.js";
import { createHud } from "./hud.js";

const NAME = "Asura Vritra, the Storm-Titan of the Arabian Sea";

// Storm-night image-based light: dark slate sky, faint sodium glow low down.
function stormEnvironment() {
  const w = 64,
    h = 32,
    data = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const el = ((j + 0.5) / h - 0.5) * Math.PI;
    for (let i = 0; i < w; i++) {
      const az = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
      const up = Math.max(0, Math.sin(el));
      const k = (j * w + i) * 4;
      const glow = Math.exp(-Math.abs(el) * 6) * (0.6 + 0.4 * Math.cos(az + 1));
      data[k] = 0.03 + 0.02 * up + 0.06 * glow;
      data[k + 1] = 0.04 + 0.03 * up + 0.035 * glow;
      data[k + 2] = 0.055 + 0.035 * up + 0.02 * glow;
      if (el < 0) {
        data[k] *= 0.4;
        data[k + 1] *= 0.4;
        data[k + 2] *= 0.4;
      }
      data[k + 3] = 1;
    }
  }
  const t = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export default {
  key: "tempest",
  digit: 6,
  name: "Marine Drive · Monsoon",
  origin: ORIGIN,
  radius: 400,
  async create(ctx) {
    const { scene, camera, sun, loader } = ctx;
    const env = createEnvironment({ origin: ORIGIN });
    env.group.visible = false;
    scene.add(env.group);
    const U = env.uniforms;
    U.bossPos.value.set(BOSS.x, SEA_LEVEL, BOSS.z);
    const vfx = createVfx({ group: env.group, uniforms: U, origin: ORIGIN });
    env.noMirror.push(vfx.rain, vfx.splashes, vfx.marker, vfx.spray.mesh);
    const boss = await createBoss(loader, {
      group: env.group,
      uniforms: U,
      position: BOSS,
      scale: BOSS.scale,
      sea: SEA_LEVEL,
    });
    // electric glow around the titan, lights the water and his body
    // cold electric key light on the titan from the shore side
    const bossLight = new T.SpotLight(0x7fb6ff, 2500, 60, 0.36, 0.75, 1.2);
    env.group.add(bossLight, bossLight.target);
    // soft warm fill on the player, standing in for the nearest lamp's bounce
    const playerFill = new T.PointLight(0xffa860, 7, 9, 2);
    env.group.add(playerFill);
    const weapon = createWeapon();
    const hud = createHud(NAME);
    const envMap = stormEnvironment();

    let fight = createFight();
    let saved = null;
    let hand = null;
    let hurt = 0;
    let banner = "";
    let storm = 1;
    let clicked = false;
    let downAt = null;
    let dashed = false;
    // key edges come from events so taps shorter than a frame still count
    const onKey = (e) => {
      if (e.repeat) return;
      if (e.code === "KeyJ") clicked = true;
      else if (e.code === "KeyO" || e.code === "KeyQ") dashed = true;
    };
    let arcTimer = 0;
    const local = new T.Vector3();
    const spawnWorld = {
      x: ORIGIN.x + SPAWN.x,
      z: ORIGIN.z + SPAWN.z,
      yaw: SPAWN.yaw,
      pitch: SPAWN.pitch,
    };

    const onDown = (e) => {
      if (e.button === 0)
        downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const onUp = (e) => {
      if (
        downAt &&
        e.button === 0 &&
        Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 8 &&
        performance.now() - downAt.t < 350
      )
        clicked = true;
      downAt = null;
    };

    function weaponTip() {
      return weapon
        .localToWorld(new T.Vector3(0, WEAPON.tip, 0))
        .sub(env.group.position);
    }

    function handle(events, pos) {
      for (const e of events) {
        switch (e.type) {
          case "bolt": {
            const from = weaponTip();
            const to = e.hit
              ? boss
                  .chest()
                  .add(
                    new T.Vector3(
                      (Math.random() - 0.5) * 4,
                      Math.random() * 3,
                      0,
                    ),
                  )
              : from.clone().add(new T.Vector3(30, -2, -20));
            vfx.zap(from, to);
            if (e.heavy)
              vfx.strikeBolt(to.clone().add(new T.Vector3(0, 120, 0)), to, 1);
            break;
          }
          case "boss-hit":
            boss.U.hit.value = e.heavy ? 1.6 : 0.8;
            break;
          case "strike-telegraph":
            vfx.marker.position.set(e.x, 0.04, e.z);
            vfx.marker.visible = true;
            break;
          case "strike": {
            vfx.marker.visible = false;
            const to = new T.Vector3(e.x, 0, e.z);
            vfx.strikeBolt(to.clone().add(new T.Vector3(8, 160, -14)), to, 1.2);
            vfx.spray.burst(e.x, 0.1, e.z, 14, 5, 3, 1.2);
            break;
          }
          case "wave-telegraph":
            break;
          case "wave-launch":
            for (const z of CRASH_SPOTS) vfx.crash(z, 1.6);
            vfx.spray.burst(BOSS.x, SEA_LEVEL + 1, BOSS.z, 70, 13, 7, 5);
            break;
          case "player-hit":
            hurt = 1;
            if (e.source === "wave") {
              // knocked back inland by the water
              const { r, a } = toPolar(pos.x - ORIGIN.x, pos.z - ORIGIN.z);
              const back = Math.min(WALK.rMax - 0.5, r + 3.5);
              pos.x = ORIGIN.x + COAST.cx + back * Math.cos(a);
              pos.z = ORIGIN.z + COAST.cz + back * Math.sin(a);
            }
            break;
          case "boss-down":
            banner =
              "The tempest breaks<small>Asura Vritra sinks beneath the waves</small>";
            break;
          case "player-down":
            banner =
              "Swept away<small>The sea takes you back to the shore…</small>";
            break;
          case "reset":
            banner = "";
            boss.reset();
            pos.set(spawnWorld.x, 0, spawnWorld.z);
            break;
        }
      }
    }

    const instance = {
      spawn: spawnWorld,
      evening: 1,
      get objective() {
        return fight.phase === "down"
          ? "The tempest has passed"
          : "Survive the tempest";
      },
      height(x, z) {
        const { r } = toPolar(x - ORIGIN.x, z - ORIGIN.z);
        return r > RINGS.walk + 0.3 ? -0.12 : 0;
      },
      clear(pos, radius) {
        const { r, a } = toPolar(pos.x - ORIGIN.x, pos.z - ORIGIN.z);
        return (
          r > WALK.rMin + radius &&
          r < WALK.rMax - radius &&
          a > WALK.aMin &&
          a < WALK.aMax
        );
      },
      enter() {
        saved = {
          fog: scene.fog,
          background: scene.background,
          environment: scene.environment,
          environmentIntensity: scene.environmentIntensity,
          sky: sun.userData.sky?.visible,
          sea: sun.userData.sea?.visible,
          sunColor: sun.color.clone(),
          sunIntensity: sun.intensity,
          sunOffset: sun.userData.offset.clone(),
          lights: [],
        };
        scene.traverse((o) => {
          if (
            o.isLight &&
            o !== sun &&
            !env.group.getObjectById(o.id) &&
            o.visible
          )
            saved.lights.push([o, o.intensity]);
        });
        for (const [l] of saved.lights) l.intensity = 0;
        scene.fog = new T.FogExp2(0x1a232a, 0.003);
        scene.background = new T.Color(0x0a0f13);
        scene.environment = envMap;
        scene.environmentIntensity = 0.6;
        if (sun.userData.sky) sun.userData.sky.visible = false;
        if (sun.userData.sea) sun.userData.sea.visible = false;
        // moonlight through a gap in the clouds, behind the titan
        sun.color.set(0x7f9cc4);
        sun.intensity = 0.55;
        sun.userData.offset.set(45, 40, -30);
        env.group.visible = true;
        if (fight.phase === "down" || fight.phase === "lost") {
          fight = createFight();
          boss.reset();
        }
        banner = "";
        hud.mount();
        if (location.search.includes("tempest-calm")) fight.rest = 1e9;
        window.addEventListener("pointerdown", onDown);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("keydown", onKey);
      },
      exit() {
        if (!saved) return;
        scene.fog = saved.fog;
        scene.background = saved.background;
        scene.environment = saved.environment;
        scene.environmentIntensity = saved.environmentIntensity;
        if (sun.userData.sky) sun.userData.sky.visible = saved.sky;
        if (sun.userData.sea) sun.userData.sea.visible = saved.sea;
        sun.color.copy(saved.sunColor);
        sun.intensity = saved.sunIntensity;
        sun.userData.offset.copy(saved.sunOffset);
        for (const [l, i] of saved.lights) l.intensity = i;
        saved = null;
        env.group.visible = false;
        hud.unmount();
        weapon.removeFromParent();
        hand = null;
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("keydown", onKey);
        clicked = dashed = false;
      },
      update(dt, t, { pos, camera, player }) {
        // weapon follows whichever character is active
        if (!hand || !player.root.getObjectById(hand.id))
          hand = attachWeapon(weapon, player);
        const attack = clicked;
        const dash = dashed;
        clicked = dashed = false;
        local.set(pos.x - ORIGIN.x, pos.y, pos.z - ORIGIN.z);
        const ground = instance.height(pos.x, pos.z);
        const events = stepFight(fight, dt, {
          attack,
          dash,
          airborne: pos.y - ground > 0.25,
          x: local.x,
          z: local.z,
        });
        handle(events, pos);
        // dash: burst along the character's facing
        if (fight.dash > 0) {
          const yaw = player.root.rotation.y;
          const step = CONFIG.dashSpeed * dt;
          const next = pos.clone();
          next.x += Math.sin(yaw) * step;
          next.z += Math.cos(yaw) * step;
          if (instance.clear(next, 0.32)) pos.copy(next);
          vfx.arc(
            weaponTip(),
            weaponTip().add(
              new T.Vector3(
                Math.random() - 0.5,
                Math.random() - 0.5,
                Math.random() - 0.5,
              ),
            ),
            0.03,
          );
        }

        // boss
        const action = bossAction(fight);
        boss.play(action);
        boss.U.charge.value = telegraph(fight) + (enraged(fight) ? 0.4 : 0);
        boss.update(dt, local);
        storm = fight.phase === "down" ? Math.max(0.15, storm - dt * 0.2) : 1;
        U.rainAmount.value = 0.35 + 0.65 * storm;
        const chest = boss.chest();
        // in front of him, towards the shore, so his face and the surf light up
        bossLight.position
          .copy(chest)
          .lerp(local, 0.55)
          .setY(chest.y + 4);
        bossLight.target.position.copy(chest).setY(chest.y + 1.5);
        bossLight.intensity =
          (fight.phase === "down"
            ? 0
            : 1800 +
              1500 * Math.random() * boss.U.charge.value +
              500 * Math.random()) * storm;

        // the sea mounds up around him while a wave is telegraphed
        const tele =
          fight.phase === "wave" && !fight.wave ? telegraph(fight) : 0;
        U.surge.value +=
          ((fight.wave ? 0.2 : tele) - U.surge.value) * (1 - Math.exp(-4 * dt));
        // surge wave crossing the promenade
        if (fight.wave) {
          const k = fight.wave.t / CONFIG.waveTravel;
          vfx.surge.visible = true;
          vfx.surge.material.uniforms.front.value = fight.wave.front;
          vfx.surge.material.uniforms.amp.value = Math.max(0, 1.25 - 1.1 * k);
          const a0 = toPolar(BOSS.x, BOSS.z).a;
          vfx.surge.material.uniforms.center.value = a0;
          for (let i = 0; i < 4; i++) {
            const a = a0 + (Math.random() - 0.5) * 0.12;
            const r = COAST.r + fight.wave.front * 0.9;
            vfx.spray.emit(
              COAST.cx + r * Math.cos(a),
              1.5 + Math.random(),
              COAST.cz + r * Math.sin(a),
              -2 + Math.random() * 2,
              3 + Math.random() * 3,
              0,
              2.5,
              1.2,
            );
          }
        } else vfx.surge.visible = false;
        if (vfx.marker.visible)
          vfx.marker.material.uniforms.progress.value = telegraph(fight);

        // electric arcs: weapons, arms, upper hands to the sky
        arcTimer -= dt;
        if (arcTimer <= 0 && fight.phase !== "down") {
          arcTimer = 0.03;
          const c = 1 + 2 * boss.U.charge.value;
          const jitter = (k) =>
            new T.Vector3().randomDirection().multiplyScalar(k);
          for (let i = 0; i < Math.round(3 * c); i++) {
            const pick = Math.random();
            if (pick < 0.3) {
              // crackle running along the trident head and shaft
              const a = boss.tridentPoint();
              vfx.arc(
                a,
                boss.tridentPoint().add(jitter(1.5)),
                0.14,
                undefined,
                0.09,
                0.3,
              );
            } else if (pick < 0.5) {
              const a = boss.spearPoint();
              vfx.arc(
                a,
                boss.spearPoint().add(jitter(1.5)),
                0.14,
                undefined,
                0.09,
                0.3,
              );
            } else if (pick < 0.8) {
              const a = boss.armPoint();
              vfx.arc(a, boss.armPoint(), 0.1, undefined, 0.08, 0.3);
            } else {
              const h = boss.hands()[Math.random() < 0.5 ? 0 : 1];
              vfx.arc(
                h,
                h
                  .clone()
                  .add(
                    new T.Vector3(
                      (Math.random() - 0.5) * 8,
                      6 + Math.random() * 10,
                      (Math.random() - 0.5) * 8,
                    ),
                  ),
                0.16,
                undefined,
                0.12,
                0.22,
              );
            }
          }
          if (Math.random() < 0.5) {
            const tip = weaponTip();
            vfx.arc(
              tip,
              tip
                .clone()
                .add(
                  new T.Vector3()
                    .randomDirection()
                    .multiplyScalar(0.25 + Math.random() * 0.3),
                ),
              0.015,
              undefined,
              0.06,
              0.3,
            );
          }
        }

        playerFill.position.set(local.x - 2.5, local.y + 3.2, local.z + 1.5);
        // mist and surf boiling around the titan's waist
        if (fight.phase !== "down" || boss.root.position.y > -12)
          for (let i = 0; i < 2; i++) {
            const a = Math.random() * Math.PI * 2,
              r = 3 + Math.random() * 5;
            vfx.spray.emit(
              BOSS.x + Math.cos(a) * r,
              SEA_LEVEL + 0.3,
              BOSS.z + Math.sin(a) * r,
              Math.cos(a) * 1.5,
              2 + Math.random() * 3,
              Math.sin(a) * 1.5,
              1.6 + Math.random() * 1.6,
              1.4,
            );
          }
        env.update(dt, t);
        U.lampA.value.copy(env.lampLights[0].position);
        U.lampB.value.copy(env.lampLights[1].position);
        vfx.update(dt, t, camera, { storm });
        hurt = Math.max(0, hurt - dt * 1.6);
        let warning = "";
        if (fight.phase === "wave" && !fight.wave)
          warning = "The sea rises — jump [Space] or dash [O]";
        else if (fight.phase === "strike")
          warning = "Lightning marks you — move!";
        else if (fight.wave) warning = "Jump!";
        hud.update({
          boss: bossFraction(fight),
          life: playerFraction(fight),
          stamina: fight.stamina,
          charge: fight.charge,
          warning,
          hurt,
          banner,
        });
      },
    };
    // Tuning hook for captures: ?tempest-debug exposes the arena internals.
    if (location.search.includes("tempest-debug"))
      window.__tempest = {
        env,
        vfx,
        boss,
        weapon,
        get fight() {
          return fight;
        },
      };
    return instance;
  },
};
