// "Survive the Tempest": a monsoon night on the seafront crescent, where
// Asura Vritra, the Storm-Titan of the Arabian Sea, rises from the waves.
// Arena descriptor for arenas/registry.ts.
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
} from "./fight.ts";
import {
  ORIGIN,
  SPAWN,
  BOSS,
  SEA_LEVEL,
  RINGS,
  WALK,
  CRASH_SPOTS,
  toPolar,
} from "./layout.ts";
import { createEnvironment } from "./environment.ts";
import { createVfx } from "./vfx.ts";
import { createBoss } from "./boss.ts";
import { loadStormMaps } from "./materials.ts";
import { createWeapon, WEAPON } from "./weapon.ts";
import { GRADES, blendGrades } from "../../render/post/grades.ts";
import { createHud, drawCoast } from "./hud.ts";
import type { ArenaContext, ArenaFrame, Boom } from "../../types/arenas.ts";
import type { XZ } from "../../types/vehicles.ts";
import type { FightEvent } from "./fight.ts";
import type { Uniforms } from "../../types/shaders.ts";

// The city grade would cast a golden daytime haze across the open sea.
const stormGrade = blendGrades(
  { storm: 1 },
  {
    storm: {
      ...GRADES.bridge,
      exposure: -0.17,
      contrast: 1.07,
      saturation: 0.82,
      whiteTemp: 6480,
      shadowTint: 0x243138,
      highlightTint: 0xdaf3ff,
      gain: [0.99, 1, 1],
      bloom: 0.072,
      haze: {
        color: 0x627981,
        sun: 0x566873,
        density: 0.00088,
        falloff: 0.036,
        start: 62,
        sunPower: 6,
        opacity: 0.42,
      },
    },
  },
);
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
  async create(ctx: ArenaContext) {
    const { scene, sun, loader } = ctx;
    const maps = await loadStormMaps();
    const env = createEnvironment({ origin: ORIGIN, maps });
    env.group.visible = false;
    scene.add(env.group);
    const U: Uniforms = env.uniforms;
    U.bossPos.value.set(BOSS.x, SEA_LEVEL, BOSS.z);
    const vfx = createVfx({ group: env.group, uniforms: U, origin: ORIGIN });
    env.noMirror.push(vfx.rain, vfx.splashes, vfx.marker, vfx.spray.mesh);
    const boss = await createBoss(loader, {
      group: env.group,
      uniforms: U,
      position: BOSS,
      maps,
      scale: BOSS.scale,
      sea: SEA_LEVEL,
    });
    // cold electric key light on the titan from the shore side
    const bossLight = new T.SpotLight(0xe1faff, 2500, 60, 0.78, 0.75, 1.5);
    env.group.add(bossLight, bossLight.target);
    // soft warm fill on the player, standing in for the nearest lamp's bounce
    const playerFill = new T.PointLight(0xffc88a, 17, 9, 2);
    const bladeLight = new T.PointLight(0x81cfff, 1, 2.5);
    env.group.add(playerFill, bladeLight);
    const { weapon, wielder } = createWeapon(maps);
    const hud = createHud(NAME);
    const envMap = stormEnvironment();

    let fight = createFight();
    let saved: { lights: [T.Light, number][]; [detail: string]: any } | null =
      null;

    let hurt = 0;
    let banner = "";
    let storm = 1;
    let clicked = false;
    let downAt: { x: number; y: number; t: number } | null = null;
    let dashed = false;
    // key edges come from events so taps shorter than a frame still count
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || ctx.paused()) return;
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

    const onDown = (e: PointerEvent) => {
      if (e.button === 0 && !ctx.paused())
        downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const onUp = (e: PointerEvent) => {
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

    function handle(events: FightEvent[], pos: T.Vector3) {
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

          case "wave-launch":
            for (const z of CRASH_SPOTS) vfx.crash(z, 1.6);
            vfx.spray.burst(BOSS.x, SEA_LEVEL + 1, BOSS.z, 70, 12, 7, 3);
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
            vfx.marker.visible = false;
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
      height(x: number, z: number) {
        const { r } = toPolar(x - ORIGIN.x, z - ORIGIN.z);
        return r > RINGS.walk + 0.3 ? -0.12 : 0;
      },
      clear(pos: XZ, radius: number) {
        const { r, a } = toPolar(pos.x - ORIGIN.x, pos.z - ORIGIN.z);
        return (
          r > WALK.rMin + radius &&
          r < WALK.rMax - radius &&
          a > WALK.aMin &&
          a < WALK.aMax
        );
      },
      drawMap(
        c: CanvasRenderingContext2D,
        { pos, yaw }: { pos: T.Vector3; yaw: number },
      ) {
        drawCoast(c, pos.x - ORIGIN.x, pos.z - ORIGIN.z, yaw, fight);
      },
      frameCamera(cam: T.PerspectiveCamera, pos: T.Vector3, boom: Boom) {
        const zoom = T.MathUtils.smoothstep(cam.fov, 23, 49);
        const narrow = 1 - T.MathUtils.smoothstep(cam.aspect, 0.9, 1.56);
        cam.translateZ((2.34 + narrow * 1.25 - boom.dist) * zoom);
        cam.position.y += 0.291 * zoom;
        cam.rotateX(0.074 * U.surge.value);
        const impact = U.flash.value * U.flash.value * 0.004 + hurt * 0.003;
        cam.rotateZ(impact * Math.sin(fight.time * 59));
        cam.rotateX(impact * Math.cos(fight.time * 72));
        cam.setViewOffset(
          innerWidth,
          innerHeight,
          (0.09 + narrow * 0.087) * innerWidth,
          0,
          innerWidth,
          innerHeight,
        );
      },
      enter() {
        saved = {
          fog: scene.fog,
          filmGrade: scene.userData.filmGrade,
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
            saved!.lights.push([o as T.Light, (o as T.Light).intensity]);
        });
        for (const [l] of saved.lights) l.intensity = 0;
        scene.userData.filmGrade = stormGrade;
        scene.fog = new T.FogExp2(0x536975, 0.00228);
        scene.background = new T.Color(0x0a0f13);
        scene.environment = envMap;
        scene.environmentIntensity = 0.87;
        if (sun.userData.sky) sun.userData.sky.visible = false;
        if (sun.userData.sea) sun.userData.sea.visible = false;
        // moonlight through a gap in the clouds, behind the titan
        sun.color.set(0xe0f3ff);
        sun.intensity = 1.58;
        sun.userData.offset.set(49, 38, 18);
        env.group.visible = true;
        // Every visit is a fresh fight.
        fight = createFight();
        boss.reset();
        vfx.marker.visible = vfx.surge.visible = false;
        U.surge.value = hurt = 0;
        storm = 1;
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
        scene.userData.filmGrade = saved.filmGrade;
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
        wielder.detach();
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("keydown", onKey);
        clicked = dashed = false;
      },
      update(dt: number, t: number, { pos, camera, player }: ArenaFrame) {
        // weapon follows whichever character is active
        wielder.attach(player);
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
        if (events.some((e) => e.type === "bolt")) wielder.swing(0);
        wielder.update(dt, t);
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
        // A stagger interrupts his blow but not the count to it.
        boss.play(
          action,
          /slam|sweep/.test(action) ? fight.phaseTime : undefined,
        );
        boss.U.charge.value =
          fight.phase === "down"
            ? 0
            : telegraph(fight) + (enraged(fight) ? 0.4 : 0);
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
            : 216 +
              220 * Math.random() * boss.U.charge.value +
              30 * Math.random()) * storm;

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
        const hands = boss.hands();
        for (const [i, halo] of env.handLights.entries()) {
          halo.visible = fight.phase !== "down";
          halo.position.copy(hands[i]);
          halo.position.y += 0.38;
          halo.material.opacity =
            0.57 + 0.19 * Math.sin(t * 15) + 0.24 * boss.U.charge.value;
        }
        arcTimer -= dt;
        if (arcTimer <= 0 && fight.phase !== "down") {
          arcTimer = 0.064;
          const charge = boss.U.charge.value;
          const jitter = (r: number) =>
            new T.Vector3().randomDirection().multiplyScalar(r);
          for (const palm of hands) {
            const skyward = palm
              .clone()
              .add(
                new T.Vector3(
                  3 * Math.sin(t * 3 + palm.x),
                  3.7 + charge * 5,
                  -2.5,
                ),
              );
            vfx.arc(palm, skyward, 0.115, undefined, 0.157, 0.18);
            if (Math.random() < 0.39 + charge * 0.44)
              vfx.arc(
                skyward,
                palm.clone().add(jitter(5.2)),
                0.048,
                undefined,
                0.13,
                0.19,
              );
          }
          const outer = Math.sin(23 * t) > 0 ? 1 : -1;
          vfx.arc(
            boss.tridentPoint(3.2),
            boss.tridentPoint(9.79, outer * 2.21),
            0.075,
            undefined,
            0.121,
            0.15,
          );
          const base = 2 + Math.random() * 3;
          vfx.arc(
            boss.tridentPoint(base),
            boss.tridentTip(),
            0.099,
            undefined,
            0.154,
            0.139,
          );
          vfx.arc(
            boss.spearPoint(1.5 + Math.random()),
            boss.spearTip(),
            0.092,
            undefined,
            0.153,
            0.14,
          );
          const start = -13 + Math.random() * 8;
          vfx.arc(
            boss.tridentPoint(start),
            boss.tridentPoint(start + 5.7),
            0.093,
            undefined,
            0.154,
            0.119,
          );
          for (let i = 0; i < 2 + charge * 2; i++) {
            const p = boss.armPoint();
            vfx.arc(
              p,
              p.clone().add(jitter(2.27)),
              0.065,
              undefined,
              0.126,
              0.18,
            );
          }
          const mid = weapon
            .localToWorld(new T.Vector3(0, 0.16, 0))
            .sub(env.group.position);
          vfx.arc(
            mid,
            weaponTip(),
            0.013 + fight.charge * 0.005,
            undefined,
            0.152,
            0.14,
          );
        }

        bladeLight.position.copy(weaponTip());
        bladeLight.intensity =
          0.51 + fight.charge * 0.66 + fight.cooldown * 3.6;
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
