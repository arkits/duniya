// Underground Temple: a flooded rock-cut hall where Asuri Taraka, the
// Blood-Moon Matriarch, waits. Arena descriptor for arenas/registry.ts.
//
// The module owns everything it shows: geometry, lights, fog, environment
// map, HUD overlay and the player's axe. enter() swaps the city's sun, sky,
// fog and lights out and exit() restores them exactly.
import * as T from "three";
import { blendGrades, GRADES } from "../../render/post/grades.ts";
import { buildHall } from "./environment.ts";
import { onRestored } from "../../render/restored.ts";
import { loadTextures, glowTexture } from "./textures.ts";
import { createWater } from "./water.ts";
import { createBoss } from "./boss.ts";
import { createHud, drawTempleMap } from "./hud.ts";
import { createAxe, createWielder } from "./weapon.ts";
import {
  createFlames,
  createEmbers,
  createSplashes,
  createShockRing,
  createLightShaft,
  createMist,
  createWake,
  haze,
} from "./vfx.ts";
import {
  HALL,
  PILLAR,
  BOSS,
  SPAWN,
  SKYLIGHT,
  floorHeight,
  walkable,
  waterDepth,
} from "./layout.ts";
import {
  createFight,
  stepFight,
  promptFor,
  dodgeWarning,
  objectiveFor,
  fraction,
  RULES,
} from "./fight.ts";
import type { ArenaContext, ArenaFrame, Boom } from "../../types/arenas.ts";
import type { XZ } from "../../types/vehicles.ts";

const ORIGIN = { x: 20000, z: 0 };
const BOSS_NAME = "Asuri Taraka, the Blood-Moon Matriarch";

// Keep the skylight neutral against the amber lamps, without inheriting the
// promenade's purple evening lift or outdoor atmospheric scattering.
export const templeGrade = blendGrades(
  { temple: 1 },
  {
    temple: {
      ...GRADES.night,
      exposure: 0.04,
      contrast: 1.045,
      saturation: 0.84,
      whiteTemp: 6450,
      tint: 0,
      shadowTint: 0x292f31,
      highlightTint: 0xffe4c9,
      haze: { ...GRADES.night.haze, opacity: 0 },
      bloom: 0.082,
    },
  },
);

/** Small warm environment map so gold, steel and wet stone have something to reflect. */
function templeEnvironment(renderer: T.WebGLRenderer) {
  const env = new T.Scene();
  env.background = new T.Color(0x0c0705);
  const glow = (color: T.Color, x: number, y: number, z: number, s: number) => {
    const m = new T.Mesh(
      new T.SphereGeometry(s, 12, 8),
      new T.MeshBasicMaterial({ color }),
    );
    m.position.set(x, y, z);
    env.add(m);
  };
  for (const sx of [-1, 1])
    for (const z of [-6, 0, 6])
      glow(new T.Color(4, 1.6, 0.5), sx * 6, 1, z, 0.5);
  glow(new T.Color(3, 0.25, 0.15), 0, 2, -3, 1.2);
  glow(new T.Color(1.4, 1.3, 1.15), 0, 9, -4, 1.6);
  const walls = new T.Mesh(
    new T.BoxGeometry(20, 12, 20),
    new T.MeshBasicMaterial({ color: 0x1a110c, side: T.BackSide }),
  );
  env.add(walls);
  const pm = new T.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.03);
  pm.dispose();
  return rt.texture;
}

export default {
  key: "temple",
  digit: 5,
  name: "Underground Temple",
  origin: ORIGIN,
  radius: 400,
  async create(ctx: ArenaContext) {
    const { scene, renderer, camera, sun, loader } = ctx;
    const group = new T.Group();
    group.name = "arena-temple";
    group.position.set(ORIGIN.x, 0, ORIGIN.z);
    group.visible = false;
    scene.add(group);

    const maps = await loadTextures();
    const [hall, boss] = await Promise.all([
      buildHall(maps),
      createBoss(loader, BOSS, maps),
    ]);
    group.add(hall.group, boss.root, boss.fx);
    const water = createWater(renderer);
    group.add(water.mesh);

    // Fire: torches, braziers and small shrine offerings.
    const fires = [
      ...hall.torches.map((p) => ({ ...p, size: 0.5 })),
      ...hall.braziers.map((p) => ({ ...p, size: 1.08 })),
      ...hall.shrineFires,
    ];
    const flames = createFlames(fires, maps.fire);
    const embers = createEmbers([...hall.torches, ...hall.braziers], 12);
    const haloMap = glowTexture();
    const halos = fires
      .filter((f) => f.size > 0.3)
      .map((f) => {
        const sprite = haze(group, haloMap, 0xff8633, 3.5 * f.size, 0.15);
        sprite.position.set(f.x, f.y + 0.34 * f.size, f.z);
        return sprite;
      });
    const wakes = [...boss.feet, boss.sockets.trident_tip].map((socket) => {
      const wake = createWake();
      group.add(wake.mesh);
      return { ...wake, socket };
    });
    let spray = 0;
    const splashes = createSplashes();
    const rings = [createShockRing(), createShockRing()];
    const shaft = createLightShaft(
      SKYLIGHT.x,
      HALL.naveCeiling - 0.3,
      SKYLIGHT.z,
      SKYLIGHT.radius,
      HALL.water,
    );
    const mist = createMist(
      HALL.basinHalf * 2,
      HALL.front - HALL.back,
      HALL.water + 0.25,
      (HALL.front + HALL.back) / 2,
    );
    mist.mesh.material.uniforms.tint.value.setRGB(0.122, 0.068, 0.046);
    group.add(
      flames.mesh,
      embers.mesh,
      splashes.mesh,
      shaft.mesh,
      mist.mesh,
      ...rings.map((r) => r.mesh),
    );

    // Lights: a few flickering fire lights, a cool shaft of daylight, dim fill.
    const fireLights = [
      ...hall.torches.filter((t) => t.z > -9 && t.z < 12),
      ...hall.braziers.filter((b) => b.z < -10),
      { x: 0.2, y: 1.6, z: -15.2 },
    ].map((p, i) => {
      const l = new T.PointLight(0xffac64, 22, 7, 2);
      l.position.set(p.x, p.y + 0.2, p.z);
      l.userData = { base: p.y > 2.5 ? 9 : 15, seed: i * 3.7 };
      group.add(l);
      return l;
    });
    const key = new T.SpotLight(0xe0ecff, 610, 0, 0.7, 0.6, 2);
    key.position.set(SKYLIGHT.x + 1.5, HALL.naveCeiling - 0.85, SKYLIGHT.z - 1);
    key.target.position.set(BOSS.x, 0, BOSS.z + 2.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 40;
    // Warm torch-coloured key on the boss from the front pillars (no shadow).
    const present = new T.SpotLight(0xd8e6ff, 255, 0, 0.69, 0.8, 2);
    present.position.set(-4.5, 6.2, 7);
    present.target.position.set(BOSS.x, 3.4, BOSS.z);
    const present2 = new T.SpotLight(0xffe6cc, 88, 0, 0.62, 0.8, 2);
    present2.position.set(5, 5.5, 5);
    present2.target.position.set(BOSS.x, 2.4, BOSS.z);
    const bounce = new T.PointLight(0xffefda, 33, 8);
    bounce.position.set(0.6, 3.7, 6.5);
    group.add(bounce, present, present.target, present2, present2.target);
    const fill = new T.HemisphereLight(0xe9efff, 0xa49a80, 0.94);
    const rim = new T.DirectionalLight(0xfff8e3, 1.62);
    rim.position.set(0, 6, -20);
    rim.target.position.set(0, 0, 0);
    group.add(key, key.target, fill, rim, rim.target);

    const vaultLight = new T.PointLight(0xe6efff, 68, 10);
    vaultLight.position.set(0, 7.5, -9);
    group.add(vaultLight);
    let envMap = templeEnvironment(renderer);
    onRestored(renderer, () => {
      const lost = envMap;
      envMap = templeEnvironment(renderer);
      if (scene.environment === lost) scene.environment = envMap;
    });
    const fog = new T.FogExp2(0x573d38, 0.027);
    const hud = createHud(BOSS_NAME);
    const wielder = createWielder(createAxe(maps));

    let fight = createFight();
    let saved: { [detail: string]: any } | null = null;
    let pressed = { dodge: false, attack: false };
    let dodgeSide = 1;
    let dash: { dx: number; dz: number; t: number; speed: number } | null =
        null,
      lastStep: XZ | null = null,
      deathT = 0,
      shake = 0,
      shakeFrame = -1,
      footT = 0,
      victoryT = 0;
    const local = new T.Vector3(),
      camLocal = new T.Vector3(),
      tmp = new T.Vector3(),
      origin = new T.Vector3(ORIGIN.x, 0, ORIGIN.z);
    const toLocal = (v: T.Vector3) => v.sub(origin);
    const glow = new T.Vector4(BOSS.x, BOSS.z, 3.2, 0.5);

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || ctx.paused()) return;
      if (e.code === "KeyO" || e.code === "KeyQ") pressed.dodge = true;
      if (e.code === "KeyJ") pressed.attack = true;
    };
    const onPointer = (e: PointerEvent) => {
      if (e.button === 0 && e.target === renderer.domElement && !ctx.paused())
        pressed.attack = true;
    };
    const onResize = () => water.resize();
    // Camera shake: nudged right before the main render, once per frame.
    const sceneHook = (r: T.WebGLRenderer, s: T.Scene, cam: T.Camera) => {
      if (cam !== camera) return water.clipReflection(cam, camera);
      if (!shake || shakeFrame === r.info.render.frame) return;
      shakeFrame = r.info.render.frame;
      const a = shake * 0.08;
      cam.position.x += (Math.random() - 0.5) * a;
      cam.position.y += (Math.random() - 0.5) * a;
      cam.updateMatrixWorld();
    };

    function resetFight() {
      fight = createFight();
      boss.reset();
      deathT = victoryT = shake = spray = 0;
      dash = lastStep = null;
    }

    const instance = {
      spawn: {
        x: ORIGIN.x + SPAWN.x,
        z: ORIGIN.z + SPAWN.z,
        yaw: SPAWN.yaw,
        pitch: SPAWN.pitch,
      },
      drawMap(
        c: CanvasRenderingContext2D,
        { pos, yaw }: { pos: T.Vector3; yaw: number },
      ) {
        drawTempleMap(
          c,
          pos.x - ORIGIN.x,
          pos.z - ORIGIN.z,
          yaw,
          fight.phase !== "dead",
        );
      },
      frameCamera(cam: T.PerspectiveCamera, pos: T.Vector3, boom: Boom) {
        const distance = Math.hypot(
          pos.x - ORIGIN.x - BOSS.x,
          pos.z - ORIGIN.z - BOSS.z,
        );
        const near = 1 - T.MathUtils.smoothstep(distance, 2.6, 6.35);
        const zoom = T.MathUtils.smoothstep(cam.fov, 23, 49);
        // Keep the whole silhouette in view as the player closes to melee.
        // Work from the actual chase boom, preserving the wheel zoom.
        cam.translateZ((2.77 + near * 2.18 - boom.dist) * zoom);
        cam.position.y += (0.382 + near * 0.35) * zoom;
        cam.rotateX(0.029 + 0.058 * near);
        // Sweep the boom against temple masonry outside the city grid.
        const steps = Math.ceil(cam.position.distanceTo(pos) * 6);
        const focus = tmp.copy(pos);
        focus.y += 1.58;
        for (let i = 1; i <= steps; i++) {
          const u = i / steps,
            x = T.MathUtils.lerp(focus.x, cam.position.x, u) - ORIGIN.x,
            z = T.MathUtils.lerp(focus.z, cam.position.z, u) - ORIGIN.z;
          if (
            Math.abs(x) > HALL.halfWidth - 0.84 ||
            z < HALL.back + 1.6 ||
            z > HALL.front - 0.9 ||
            (Math.abs(Math.abs(x) - PILLAR.x) < 0.875 &&
              PILLAR.zs.some((p) => Math.abs(p - z) < 0.875))
          ) {
            cam.position.lerp(focus, 1 - Math.max(0.1, u - 0.07));
            break;
          }
        }
        cam.setViewOffset(
          innerWidth,
          innerHeight,
          0.102 * innerWidth,
          0,
          innerWidth,
          innerHeight,
        );
      },
      objective: objectiveFor(fight),
      evening: 0.85,
      height: (x: number, z: number) => floorHeight(x - ORIGIN.x, z - ORIGIN.z),
      clear: (pos: T.Vector3, r: number) =>
        walkable(pos.x - ORIGIN.x, pos.z - ORIGIN.z, r, fight.phase !== "dead"),
      enter() {
        if (saved) return;
        saved = {
          fog: scene.fog,
          grade: scene.userData.filmGrade,
          background: scene.background,
          environment: scene.environment,
          environmentIntensity: scene.environmentIntensity,
          exposure: renderer.toneMappingExposure,
          onBeforeRender: scene.onBeforeRender,
          hidden: [],
        };
        const city = new Set([sun, sun.userData?.sky, sun.userData?.sea]);
        for (const o of scene.children)
          if (o !== group && o.visible && (o.isLight || city.has(o))) {
            o.visible = false;
            saved.hidden.push(o);
          }
        scene.fog = fog;
        scene.userData.filmGrade = templeGrade;
        scene.background = new T.Color(0x050302);
        scene.environment = envMap;
        scene.environmentIntensity = 0.72;
        renderer.toneMappingExposure = 1.05;
        scene.onBeforeRender = sceneHook;
        group.visible = true;
        addEventListener("keydown", onKey);
        addEventListener("pointerdown", onPointer);
        addEventListener("resize", onResize);
        onResize(); // the window may have changed since the last visit
        hud.mount();
        resetFight();
        pressed = { dodge: false, attack: false };
      },
      exit() {
        if (!saved) return;
        for (const o of saved.hidden) o.visible = true;
        scene.fog = saved.fog;
        scene.userData.filmGrade = saved.grade;
        scene.background = saved.background;
        scene.environment = saved.environment;
        scene.environmentIntensity = saved.environmentIntensity;
        renderer.toneMappingExposure = saved.exposure;
        scene.onBeforeRender = saved.onBeforeRender;
        saved = null;
        group.visible = false;
        removeEventListener("keydown", onKey);
        removeEventListener("pointerdown", onPointer);
        removeEventListener("resize", onResize);
        hud.unmount();
        wielder.detach();
      },
      update(
        dt: number,
        t: number,
        { pos, keys, camera: cam, player }: ArenaFrame,
      ) {
        if (player) wielder.attach(player);
        local.copy(pos).sub(origin);
        camLocal.copy(cam.position).sub(origin);
        const dist = Math.hypot(local.x - BOSS.x, local.z - BOSS.z);
        const events = stepFight(fight, dt, { ...pressed, dist });
        pressed.dodge = pressed.attack = false;

        for (const e of events) {
          if (e.type === "telegraph") boss.telegraph();
          else if (e.type === "slam") boss.slam();
          else if (e.type === "impact") {
            boss.sockets.trident_tip.getWorldPosition(tmp);
            toLocal(tmp);
            const x = e.echo ? BOSS.x : tmp.x,
              z = e.echo ? BOSS.z : tmp.z;
            splashes.burst(x, HALL.water, z, e.echo ? 90 : 160, 6.5, 2.2, 1);
            water.ripple(x, z, 2.2, t);
            shake = 1;
          } else if (e.type === "swing") {
            wielder.swing(e.combo);
            // Square up to her when she is within striking distance.
            if (player && dist < RULES.reach + 1.5)
              player.root.rotation.y = Math.atan2(
                BOSS.x - local.x,
                BOSS.z - local.z,
              );
          } else if (e.type === "bossHit") {
            boss.hit();
            const a = Math.atan2(local.x - BOSS.x, local.z - BOSS.z);
            splashes.burst(
              BOSS.x + Math.sin(a) * 1.6,
              1.4,
              BOSS.z + Math.cos(a) * 1.6,
              26,
              3.2,
              0.6,
              1,
            );
          } else if (e.type === "enrage") {
            splashes.burst(BOSS.x, HALL.water, BOSS.z, 140, 4.8, 5, 1);
            water.ripple(BOSS.x, BOSS.z, 1.8, t);
          } else if (e.type === "dodge") {
            // Sidestep across the ring's path (A/D pick the side), so the
            // i-frames cover the moment the ring passes.
            const away = Math.atan2(local.x - BOSS.x, local.z - BOSS.z);
            const side = keys?.has("KeyA")
              ? -1
              : keys?.has("KeyD")
                ? 1
                : (dodgeSide = -dodgeSide);
            const dx = Math.cos(away) * side,
              dz = -Math.sin(away) * side;
            if (player) player.root.rotation.y = Math.atan2(dx, dz);
            dash = { dx, dz, t: 0.3, speed: 8.5 };
            splashes.burst(local.x, HALL.water, local.z, 30, 3, 0.8);
            water.ripple(local.x, local.z, 1.2, t);
          } else if (e.type === "playerHit") {
            hud.flash();
            const a = Math.atan2(local.x - BOSS.x, local.z - BOSS.z);
            dash = { dx: Math.sin(a), dz: Math.cos(a), t: 0.2, speed: 7 };
            splashes.burst(local.x, HALL.water, local.z, 50, 4, 1, 0.6);
          } else if (e.type === "bossDead") {
            boss.die();
            deathT = 0;
          } else if (e.type === "reset") resetFight();
        }
        if (boss.state === "slam" && fight.phase === "idle") boss.recover();
        if (player) wielder.update(dt, t);

        // Dash / knockback movement, respecting walls and pillars.
        if (dash) {
          const step = dash.speed * Math.min(dt, dash.t);
          for (const [k, d] of [
            ["x", dash.dx],
            ["z", dash.dz],
          ] as const) {
            tmp.copy(pos);
            tmp[k] += d * step;
            if (instance.clear(tmp, 0.32)) pos[k] = tmp[k];
          }
          dash.t -= dt;
          if (dash.t <= 0) dash = null;
        }

        // Footstep ripples while wading.
        footT -= dt;
        if (lastStep && waterDepth(local.x, local.z) > 0.05) {
          const moved = Math.hypot(local.x - lastStep.x, local.z - lastStep.z);
          if (moved > 0.55 || (moved > 0.05 && footT < 0)) {
            water.ripple(local.x, local.z, moved > 0.55 ? 0.9 : 0.4, t);
            splashes.burst(
              local.x,
              HALL.water,
              local.z,
              moved > 0.55 ? 8 : 3,
              1.6,
              0.4,
            );
            lastStep = { x: local.x, z: local.z };
            footT = 0.4;
          }
        } else lastStep = { x: local.x, z: local.z };
        if (!lastStep) lastStep = { x: local.x, z: local.z };

        // Boss, energy and her footing in the water.
        if (fight.phase === "dead") deathT += dt;
        const power = boss.update(
          dt,
          t,
          toLocal,
          camLocal,
          local,
          deathT,
          fight.enraged,
        );
        spray += dt;
        for (const [i, wake] of wakes.entries()) {
          wake.socket!.getWorldPosition(tmp);
          toLocal(tmp);
          const contact = tmp.y < HALL.water + 0.21 && fight.phase !== "dead";
          wake.mesh.visible = contact;
          if (!contact) continue;
          const prong = i === 2;
          wake.update(
            tmp.x,
            tmp.z,
            HALL.water,
            t + i * 1.72,
            shake,
            prong ? 0.74 : 0.09,
          );
          if (spray > 0.066) {
            splashes.burst(
              tmp.x,
              HALL.water,
              tmp.z,
              prong ? 8 : 4,
              prong ? 2.13 : 1.38,
              1.34,
              prong ? 0.63 : 0,
            );
            water.ripple(tmp.x, tmp.z, 0.24, t);
          }
        }
        if (spray > 0.066) spray = 0;
        if (Math.random() < dt * 0.8 && fight.phase !== "dead")
          water.ripple(
            BOSS.x + (Math.random() - 0.5) * 2,
            BOSS.z + (Math.random() - 0.5) * 1.5,
            0.6,
            t,
          );

        // Shockwave visuals follow the rule state.
        const waves = fight.waves
          .filter((w) => w.delay <= 0)
          .map((w) => {
            const f = 1 - w.r / RULES.waveMax;
            return new T.Vector4(BOSS.x, BOSS.z, w.r, Math.max(0, f));
          });
        rings.forEach((ring, i) => {
          const w = waves[i];
          ring.set(
            BOSS.x,
            HALL.water - 0.05,
            BOSS.z,
            w ? w.z : 0,
            w ? w.w : 0,
            t,
          );
          if (w && Math.random() < dt * 40) {
            const a = Math.random() * Math.PI * 2;
            splashes.burst(
              BOSS.x + Math.sin(a) * w.z,
              HALL.water,
              BOSS.z + Math.cos(a) * w.z,
              3,
              3.5,
              0.5,
              0.8,
            );
          }
        });
        glow.w = fight.phase === "dead" ? 0 : 0.12 + power * 0.35;
        water.update(t, camLocal, fog, waves, glow);

        // Fire flicker.
        for (const l of fireLights) {
          const s = l.userData.seed;
          l.intensity =
            l.userData.base *
            (0.82 +
              0.1 * Math.sin(t * 11 + s) +
              0.08 * Math.sin(t * 23.7 + s * 2));
        }
        halos.forEach(
          (sprite, i) =>
            (sprite.material.opacity =
              0.145 + 0.035 * Math.sin(t * 9 + i * 1.6)),
        );
        flames.update(t);
        embers.update(t);
        shaft.update(t);
        mist.update(t);
        splashes.update(dt, HALL.water - 0.02);
        shake = Math.max(0, shake - dt * 2.5);

        // HUD and objective.
        if (fight.phase === "dead") victoryT += dt;
        const prompt = promptFor(fight, dist);
        hud.update({
          boss: fraction(fight.bossHp, RULES.bossMax),
          player: fraction(fight.playerHp, RULES.playerMax),
          stamina: fraction(fight.stamina, RULES.staminaMax),
          prompt,
          warn: dodgeWarning(fight, dist),
          enraged: fight.enraged,
          power,
          banner:
            fight.phase === "dead" && victoryT > 1.5 && victoryT < 7
              ? "Taraka Falls<small>The flooded temple is quiet</small>"
              : fight.phase === "down"
                ? "You Fell<small>Rising again</small>"
                : "",
        });
        instance.objective = objectiveFor(fight);
        instance.evening = 0.8 + power * 0.2;
      },
    };
    // Debug handle for captures and profiling in the dev server only.
    if (import.meta.env?.DEV)
      globalThis.__temple = {
        group,
        water,
        boss,
        fight: () => fight,
        fireLights,
        key,
        renderer,
        local,
      };
    return instance;
  },
};
