// Boss arena: a derelict textile mill in Girangaon where the buffalo demon
// Asura Mahishasura waits under the collapsed roof. See arenas/registry.ts
// for the descriptor contract.
import { HALL, SPAWN, BOSS_START, walkable, obstacles } from "./layout.ts";
import { createFight, step, strikeIn, outsideBoss, facingTo } from "./fight.ts";
import type * as Three from "three";
import type { ArenaContext, ArenaFrame, Boom } from "../../types/arenas.ts";
import type { Human } from "../../types/people.ts";
import type { XZ } from "../../types/vehicles.ts";
import type { FightEvent } from "./fight.ts";

const ORIGIN = { x: 24000, z: 0 };
export const BOSS_NAME = "Asura Mahishasura, the Horns of the Abyss";

export default {
  key: "mill",
  digit: 7,
  name: "Girangaon Mill",
  origin: ORIGIN,
  radius: 400,
  async create(ctx: ArenaContext) {
    // three-dependent modules load only when someone travels here
    const [
      { buildHall },
      { loadBoss },
      { createVFX },
      { createHUD },
      { buildSword, createWielder },
      { createLighting, MILL_LIGHT },
    ] = await Promise.all([
      import("./environment.ts"),
      import("./boss.ts"),
      import("./vfx.ts"),
      import("./hud.ts"),
      import("./weapon.ts"),
      import("./lighting.ts"),
    ]);
    const T = ctx.THREE;
    const group = new T.Group();
    group.name = "arena-mill";
    group.position.set(ORIGIN.x, 0, ORIGIN.z);
    group.visible = false;
    ctx.scene.add(group);
    group.add(buildHall());

    const boss = await loadBoss("/arenas/mill/mahishasura.glb");
    group.add(boss.root);
    const vfx = createVFX(group, { fogColor: MILL_LIGHT.fog.color });
    const hud = createHUD({ bossName: BOSS_NAME });
    const lighting = createLighting(ctx, group);
    const sword = buildSword();
    const wielder = createWielder(sword);

    const bounds = {
      minX: HALL.minX + 3,
      maxX: HALL.maxX - 3,
      minZ: HALL.minZ + 4,
      maxZ: HALL.maxZ - 4,
    };
    const fight = createFight({ boss: BOSS_START, bounds });
    const obs = obstacles();
    const local = (p: XZ): XZ => ({ x: p.x - ORIGIN.x, z: p.z - ORIGIN.z });

    // input: click / J attack, O / Q evade (edge-triggered)
    const pressed = { attack: false, evade: false };
    let down: { x: number; y: number; t: number } | null = null;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "KeyJ") pressed.attack = true;
      if (e.code === "KeyO" || e.code === "KeyQ") pressed.evade = true;
    };
    const onDown = (e: PointerEvent) =>
      (down = { x: e.clientX, y: e.clientY, t: performance.now() });
    const onUp = (e: PointerEvent) => {
      // a click, not a camera drag
      if (
        down &&
        Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 &&
        performance.now() - down.t < 350
      )
        pressed.attack = true;
      down = null;
    };

    let lastPos: XZ | null = null,
      shake = 0,
      hitFlash = 0,
      swingTime = -1,
      ctxPlayerPos: Three.Vector3 | null = null,
      lastPlayer: Human | null = null;
    const camOffset = new T.Vector3();
    const camLocal = new T.Vector3();
    const screen = new T.Vector3();
    let camera = ctx.camera;

    // camera shake without touching main.ts: nudge the camera for this
    // render only and put it back afterwards
    const prevBefore = ctx.scene.onBeforeRender;
    ctx.scene.onBeforeRender = (
      r: Three.WebGLRenderer,
      s: Three.Scene,
      cam: Three.Camera,
      ...rest
    ) => {
      prevBefore?.call(s, r, s, cam, ...rest);
      if (!lighting.active || shake <= 0 || !cam.isPerspectiveCamera) return;
      camOffset
        .set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0)
        .applyQuaternion(cam.quaternion);
      cam.position.add(camOffset);
      cam.updateMatrixWorld();
    };
    const prevAfter = ctx.scene.onAfterRender;
    ctx.scene.onAfterRender = (...args) => {
      prevAfter?.call(args[1], ...args);
      if (camOffset.lengthSq()) {
        args[2].position.sub(camOffset);
        args[2].updateMatrixWorld();
        camOffset.set(0, 0, 0);
      }
    };

    function restart() {
      Object.assign(fight, createFight({ boss: BOSS_START, bounds }));
      boss.play("idle");
    }

    function toScreen(x: number, y: number, z: number) {
      screen.set(x + ORIGIN.x, y, z + ORIGIN.z).project(camera);
      return [
        (screen.x * 0.5 + 0.5) * innerWidth,
        (-screen.y * 0.5 + 0.5) * innerHeight,
      ];
    }

    function handle(events: FightEvent[]) {
      for (const e of events) {
        switch (e.type) {
          case "impact":
            vfx.impact(e.x, e.z, {
              radius: e.radius,
              big: e.attack === "slam",
            });
            {
              const d = lastPos
                ? Math.hypot(lastPos.x - e.x, lastPos.z - e.z)
                : 99;
              shake = Math.max(
                shake,
                (e.attack === "slam" ? 0.32 : 0.2) * Math.max(0.25, 1 - d / 18),
              );
            }
            break;
          case "playerHit":
            hud.hurt();
            shake = Math.max(shake, 0.22);
            break;
          case "bossHit": {
            hitFlash = 1;
            const [sx, sy] = toScreen(fight.boss.x, 4.2, fight.boss.z);
            hud.damage(e.damage, sx + (Math.random() - 0.5) * 80, sy, e.heavy);
            if (e.heavy) shake = Math.max(shake, 0.18);
            break;
          }
          case "swing":
            swingTime = 0;
            break;
          case "stagger":
            hud.banner("Staggered", "strike now", 1.6);
            break;
          case "perfectEvade":
            hud.banner("Perfect evade", "focus surges", 1.1);
            break;
          case "bossDefeated":
            hud.banner("The Abyss is silenced", "Asura Mahishasura falls", 5);
            break;
          case "playerDown":
            hud.banner("You have fallen", "rise again", 3.2);
            break;
          case "reset":
            ctxPlayerPos?.set(SPAWN.x + ORIGIN.x, 0, SPAWN.z + ORIGIN.z);
            boss.play("idle");
            break;
        }
      }
    }

    return {
      spawn: {
        x: ORIGIN.x + SPAWN.x,
        z: ORIGIN.z + SPAWN.z,
        yaw: SPAWN.yaw,
        pitch: SPAWN.pitch,
      },
      height: () => 0,
      frameCamera(
        cam: Three.PerspectiveCamera,
        pos: Three.Vector3,
        boom: Boom,
      ) {
        // Pull back as the bull closes so its wind-up stays in frame.
        // The mouse wheel can still override the combat composition.
        const distance = Math.hypot(
          pos.x - ORIGIN.x - fight.boss.x,
          pos.z - ORIGIN.z - fight.boss.z,
        );
        const near = 1 - T.MathUtils.smoothstep(distance, 3, 10.5);
        const zoom = T.MathUtils.smoothstep(cam.fov, 23, 49);
        const narrow = 1 - T.MathUtils.smoothstep(cam.aspect, 0.86, 1.42);
        cam.translateZ((3.84 + near * 2.72 + narrow * 1.26 - boom.dist) * zoom);
        cam.position.y += (0.478 + near * 0.91) * zoom;
        cam.rotateX((0.016 + near * 0.084) * zoom);
        // Keep the near plane inside the hall when retreating to a wall.
        cam.position.x = T.MathUtils.clamp(
          cam.position.x,
          ORIGIN.x + HALL.minX + 0.42,
          ORIGIN.x + HALL.maxX - 0.42,
        );
        cam.position.z = T.MathUtils.clamp(
          cam.position.z,
          ORIGIN.z + HALL.minZ + 0.42,
          ORIGIN.z + HALL.maxZ - 0.42,
        );
      },
      clear(pos: XZ, r: number) {
        const { x, z } = local(pos);
        return walkable(x, z, r, HALL, obs) && outsideBoss(fight, x, z, r);
      },
      get objective() {
        return fight.outcome === "victory"
          ? "The Abyss is silenced"
          : "Survive the wrath";
      },
      evening: MILL_LIGHT.evening,
      enter() {
        lighting.enter(ORIGIN);
        hud.mount();
        addEventListener("keydown", onKey);
        addEventListener("pointerdown", onDown);
        addEventListener("pointerup", onUp);
        lastPos = null;
        restart(); // every visit is a fresh fight
      },
      exit() {
        lighting.exit();
        hud.unmount();
        wielder.detach();
        removeEventListener("keydown", onKey);
        removeEventListener("pointerdown", onDown);
        removeEventListener("pointerup", onUp);
        pressed.attack = pressed.evade = false;
        shake = 0;
        swingTime = -1;
        if (lastPlayer) lastPlayer.root.rotation.x = 0;
      },
      update(
        dt: number,
        t: number,
        { pos, keys, camera: cam, player }: ArenaFrame,
      ) {
        camera = cam;
        ctxPlayerPos = pos;
        lastPlayer = player;
        if (import.meta.env?.DEV)
          window.__mill = { player, sword, T, fight, boss };
        const lp = local(pos);
        // re-travel to the arena (teleport) restarts a finished fight
        if (
          lastPos &&
          Math.hypot(lp.x - lastPos.x, lp.z - lastPos.z) > 15 &&
          fight.outcome
        )
          restart();
        // move input relative to the camera, as main.ts does
        const ax = Number(keys.has("KeyA")) - Number(keys.has("KeyD")),
          az = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
        // camera forward projected on the ground
        const fx = -camera.matrixWorld.elements[8],
          fz = -camera.matrixWorld.elements[10],
          fl = Math.hypot(fx, fz) || 1;
        const move = {
          x: (fx / fl) * az + (fz / fl) * ax,
          z: (fz / fl) * az - (fx / fl) * ax,
        };
        const events = step(fight, dt, {
          player: lp,
          move,
          attack: pressed.attack,
          evade: pressed.evade,
        });
        pressed.attack = pressed.evade = false;
        handle(events);

        // evade dash and knock-back move the player through the same collision test
        const pf = fight.player;
        const vx = pf.evadeVel.x + pf.push.x,
          vz = pf.evadeVel.z + pf.push.z;
        if (vx || vz)
          for (const [k, v] of [
            ["x", vx],
            ["z", vz],
          ] as const) {
            const next = { x: lp.x, z: lp.z };
            next[k] += v * dt;
            if (
              walkable(next.x, next.z, 0.32, HALL, obs) &&
              outsideBoss(fight, next.x, next.z)
            ) {
              lp[k] = next[k];
              pos[k] = lp[k] + ORIGIN[k];
            }
          }
        lastPos = { x: lp.x, z: lp.z };

        // boss transform and animation
        const b = fight.boss;
        boss.root.position.set(b.x, 0, b.z);
        boss.root.rotation.y = b.facing;
        boss.play(b.state);
        hitFlash = Math.max(0, hitFlash - dt * 4);
        const impactIn = strikeIn(fight);
        boss.update(dt, t, {
          state: b.state,
          timer: b.timer,
          impactIn,
          hit: hitFlash,
        });
        vfx.telegraph(
          b.target,
          impactIn == null
            ? 0
            : 1 - impactIn / fight.rules[b.state as "slam" | "stomp"].impact,
        );

        // the sword rides the active character's right hand
        if (player) {
          wielder.attach(player);
          if (swingTime >= 0) {
            swingTime += dt;
            const phase = swingTime / fight.rules.player.attackCooldown;
            if (phase >= 1) swingTime = -1;
            // square up to the boss while swinging
            const want = facingTo(lp.x, lp.z, b.x, b.z);
            const r = player.root.rotation;
            r.y +=
              Math.atan2(Math.sin(want - r.y), Math.cos(want - r.y)) *
              Math.min(1, dt * 14);
            wielder.pose(Math.min(1, phase), pf.evading > 0);
          } else wielder.pose(-1, pf.evading > 0);
          player.root.rotation.x = pf.evading > 0 ? 0.25 : 0;
          sword.userData.blade.userData.charge &&
            (sword.userData.blade.userData.charge.value =
              pf.focus >= 100 ? 1 : 0);
        }

        // effects follow the camera in arena space
        camLocal.set(
          camera.position.x - ORIGIN.x,
          camera.position.y,
          camera.position.z - ORIGIN.z,
        );
        vfx.update(dt, t, camLocal);
        shake = Math.max(0, shake - dt * 1.6);

        hud.update(dt, fight, {
          player: lp,
          playerYaw: player?.root.rotation.y ?? 0,
          cameraYaw: Math.atan2(fx, fz) + Math.PI,
          impactIn,
        });
      },
    };
  },
};
