import * as T from "three";
import { createBoss } from "./boss.ts";
import { playerBlade } from "./blade.ts";
import { createWielder } from "../temple/weapon.ts";
import { environment, textures } from "./environment.ts";
import { createEffects } from "./fx.ts";
import { SPAWN, clear, createFight, stepFight, objective } from "./fight.ts";
import { createHud, drawMap } from "./hud.ts";
import type { ArenaContext, ArenaFrame, Boom } from "../../types/arenas.ts";

const origin = new T.Vector3(26000, 0, 0);
export default {
  key: "docks",
  digit: 8,
  name: "Mumbai Port · Shadow Basin",
  origin,
  radius: 180,
  async create({ scene, renderer, camera, sun, paused }: ArenaContext) {
    const group = new T.Group();
    group.name = "arena-docks";
    group.position.copy(origin);
    group.visible = false;
    const maps = await textures();
    const boss = createBoss(maps);
    const port = environment(group, maps);
    const fx = createEffects(group, renderer, boss, maps);
    const wielder = createWielder(playerBlade(maps.metal, boss.clock));
    const hud = createHud();
    group.add(boss.root);
    scene.add(group);
    const fog = new T.FogExp2(0x797e9b, 0.016);
    let fight = createFight(),
      saved: {
        background: T.Scene["background"];
        fog: T.Scene["fog"];
        [detail: string]: any;
      } | null,
      dash: { x: number; z: number; time: number } | null,
      dodgeSide = 1,
      shake = 0;
    const local = new T.Vector3(),
      camLocal = new T.Vector3(),
      tmp = new T.Vector3();
    const input = { attack: false, dodge: false };
    const key = (e: KeyboardEvent) => {
      if (e.repeat || paused()) return;
      if (e.code === "KeyJ") input.attack = true;
      if (e.code === "KeyQ" || e.code === "KeyO") input.dodge = true;
    };
    const pointer = (e: PointerEvent) => {
      if (e.button === 0 && e.target === renderer.domElement && !paused())
        input.attack = true;
    };
    const instance = {
      spawn: { ...SPAWN, x: origin.x + SPAWN.x },
      height: () => 0,
      evening: 0.85,
      objective: objective(fight),
      clear: (p: T.Vector3, r: number) =>
        clear(p.x - origin.x, p.z, r, fight.hp > 0),
      drawMap: (
        c: CanvasRenderingContext2D,
        { pos, yaw }: { pos: T.Vector3; yaw: number },
      ) => drawMap(c, pos.x - origin.x, pos.z, yaw, fight.hp > 0),
      enter() {
        if (saved) return;
        const hidden = scene.children.filter(
          (o) =>
            o.visible &&
            (o.isLight || o === sun.userData.sky || o === sun.userData.sea),
        );
        saved = {
          hidden,
          fog: scene.fog,
          background: scene.background,
          environment: scene.environment,
          environmentIntensity: scene.environmentIntensity,
          onBeforeRender: scene.onBeforeRender,
          exposure: renderer.toneMappingExposure,
        };
        hidden.forEach((o) => (o.visible = false));
        group.visible = true;
        scene.background = new T.Color(0x625e7a);
        scene.fog = fog;
        scene.environment = port.env;
        scene.environmentIntensity = 0.74;
        renderer.toneMappingExposure = 0.95;
        scene.onBeforeRender = (
          renderer: T.WebGLRenderer,
          scene: T.Scene,
          cam,
        ) => fx.water.clipReflection(cam, camera);
        fx.water.resize();
        addEventListener("resize", fx.water.resize);
        addEventListener("keydown", key);
        addEventListener("pointerdown", pointer);
        fight = createFight();
        shake = boss.root.rotation.y = 0;
        input.attack = input.dodge = false;
        dash = null;
        hud.mount();
      },
      exit() {
        if (!saved) return;
        const { hidden, exposure, ...restore } = saved;
        Object.assign(scene, restore);
        renderer.toneMappingExposure = exposure;
        hidden.forEach((o: T.Object3D) => (o.visible = true));
        saved = null;
        group.visible = false;
        removeEventListener("resize", fx.water.resize);
        removeEventListener("keydown", key);
        removeEventListener("pointerdown", pointer);
        wielder.detach();
        hud.unmount();
      },
      frameCamera(cam: T.PerspectiveCamera, pos: T.Vector3, boom: Boom) {
        const near =
          1 - T.MathUtils.smoothstep(Math.hypot(local.x, local.z), 1.55, 6.55);
        const wide = T.MathUtils.smoothstep(cam.fov, 22, 49);
        // Offset the boom itself so the harbour's vanishing point stays
        // behind Simhika. Ease backwards as the player comes into reach.
        cam.setViewOffset(
          innerWidth,
          innerHeight,
          0,
          0,
          innerWidth,
          innerHeight,
        );
        cam.translateZ((2.96 + near * 4.86 - boom.dist) * wide);
        cam.translateX((0.53 + near * 0.63) * wide);
        cam.position.y += (0.506 + 0.83 * near) * wide;
        cam.rotateX((0.022 + 0.039 * near) * wide);
        cam.position.y += shake * 0.037 * Math.sin(fight.elapsed * 74);
        cam.rotateZ(shake * 0.006 * Math.cos(fight.elapsed * 67));
        tmp.copy(pos);
        tmp.y += 1.52;
        for (let i = 1; i <= 40; i++) {
          const a = i / 40;
          if (
            !clear(
              T.MathUtils.lerp(tmp.x, cam.position.x, a) - origin.x,
              T.MathUtils.lerp(tmp.z, cam.position.z, a),
              0.23,
              false,
            )
          ) {
            cam.position.lerp(tmp, 1 - (i - 1) / 40);
            break;
          }
        }
      },
      update(dt: number, t: number, { pos, player, keys }: ArenaFrame) {
        if (player) wielder.attach(player);
        local.copy(pos).sub(origin);
        const dist = Math.hypot(local.x, local.z);
        const events = stepFight(fight, dt, { ...input, dist });
        input.attack = input.dodge = false;
        for (const event of events) {
          if (event === "swing") {
            wielder.swing(fight.combo);
            if (player) player.root.rotation.y = Math.atan2(-local.x, -local.z);
          } else if (event === "dodge" || event === "hurt") {
            const hit = event === "hurt";
            dodgeSide = keys.has("KeyA")
              ? -1
              : keys.has("KeyD")
                ? 1
                : -dodgeSide;
            const dir =
              Math.atan2(local.x, local.z) +
              (hit ? 0 : (dodgeSide * Math.PI) / 2);
            dash = {
              x: Math.sin(dir),
              z: Math.cos(dir),
              time: hit ? 0.17 : 0.28,
            };
            fx.spray.burst(local.x, 0.06, local.z, 45, 2.7);
            if (hit) {
              shake = 1;
              hud.flash();
            }
          } else if (["crack", "break", "hit"].includes(event)) {
            if (event !== "hit") fx.shield.strike(local, event === "break");
            fx.spray.burst(local.x * 0.5, 1.28, local.z * 0.5, 55, 2.6, 0.84);
            shake = 0.28;
          } else if (
            event === "impact" ||
            event === "death" ||
            event === "reset"
          ) {
            shake = 1;
            fx.water.ripple(0, 0, 2.6, fight.elapsed);
            fx.spray.burst(0, 0.08, 0, 230, 5.4, 3);
          }
        }
        if (dash) {
          for (const axis of ["x", "z"] as const) {
            tmp.copy(pos);
            tmp[axis] += dash[axis] * Math.min(dash.time, dt) * 8;
            if (instance.clear(tmp, 0.32)) pos[axis] = tmp[axis];
          }
          dash.time -= dt;
          if (dash.time <= 0) dash = null;
        }
        if (player) wielder.update(dt, t);
        local.copy(pos).sub(origin);
        camLocal.copy(camera.position).sub(origin);
        const state = boss.update(dt, fight, local);
        port.update(fight.elapsed);
        fx.update(dt, fight, state, local, camLocal, fog);
        hud.update(fight, dist);
        instance.objective = objective(fight);
        shake = Math.max(0, shake - dt * 2.7);
      },
    };
    return instance;
  },
};
