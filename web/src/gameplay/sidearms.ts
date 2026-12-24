import * as T from "three";
import { kukriModel } from "../player/kukri.ts";
import { aimPose } from "../player/aim-pose.ts";
import { sidearmModel } from "../player/sidearms.ts";
import { createLash } from "../player/whip.ts";
import { shotAudio, shotEffects } from "../render/shot-effects.ts";
import { createShotMatter } from "../render/shot-matter.ts";
import { damageVehicle } from "../vehicles/damage.ts";
import { shatter } from "../vehicles/glass.ts";
import { createProps } from "./props.ts";
import { createWares } from "./wares.ts";
import { arsenal } from "./arsenal.ts";
import { advance, createLoadout, launch, loadout } from "./shooting.ts";
import { createCityCast } from "./shot-world.ts";
import type { Object3D } from "three";
import type { Agent, CrowdApi } from "../types/crowd.ts";
import type { ArsenalModels, HeldModel } from "../player/arsenal-models.ts";
import type { Lash } from "../player/whip.ts";
import type {
  Balloon,
  Blade,
  Firearm,
  Gun,
  Hit,
  Weapon,
} from "../types/shooting.ts";
import type { Human } from "../types/people.ts";
import type { TrafficEntry, Vehicle, XZ } from "../types/vehicles.ts";
import type { Prop } from "../physics/props.ts";
import type { createPhysics } from "../physics/solver.ts";
import type { createWanted } from "./police.ts";
import type { Water } from "./water.ts";
import type { Shelf } from "../physics/shelves.ts";
import type { createBreakables, Lump } from "../physics/breakables.ts";
import { hipsOf } from "../physics/knockdown.ts";

/** A blade as it is held: the claws are a pair, and the whip has its lash. */
export interface BladeModel {
  root: Object3D;
  left?: Object3D;
  tip?: Object3D;
  lash?: Lash;
}

interface SidearmOptions {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  atlas: T.Texture;
  /** The weapons modelled in Blender (player/arsenal-models.ts). */
  arms: ArsenalModels;
  /** Solid scenery. */
  objects: Object3D[];
  ground(x: number, z: number, r?: number, feet?: number): number;
  /** Called only after a round actually reaches the wall. */
  onWallHit?(point: T.Vector3): boolean;
  walls?: (from: T.Vector3, dir: T.Vector3, reach: number) => number;
  cars: Vehicle[];
  movers: TrafficEntry[];
  walkers: Human[];
  crowd: CrowdApi;
  physics: ReturnType<typeof createPhysics>;
  /** Street furniture that gives way when shot. */
  breakables?: ReturnType<typeof createBreakables> | null;
  /** The stalls that stand now (physics/shelves.ts). */
  shelves?: () => Iterable<Shelf>;
  water?: Pick<Water, "height" | "strike" | "plip"> | null;
  wanted: Pick<ReturnType<typeof createWanted>, "raise">;
  /** Somebody was shot dead. `root` is a walker's; the crowd has none. */
  onKill?(at: { x: number; z: number }, root?: Object3D): void;
  hud: HTMLElement;
  targets?: () => Iterable<Balloon>;
  onChange(): void;
  /** Puts a blade in the player's hand. */
  poseBlade(
    kind: Blade,
    model: BladeModel,
    firstPerson: number,
    dt: number,
  ): void;
  /** A rocket goes off. */
  onBlast?(point: T.Vector3): void;
  /** A puff of smoke, drifting off at `drift` m/s. */
  smoke?(point: T.Vector3, drift: T.Vector3, size: number): void;
  pop?: (balloon: Balloon["ref"]) => boolean;
}

const HEAD = 1.52; // m: above it no vest helps
/** A round on its way to the player. */
interface FoeShot {
  shot: ReturnType<typeof launch>;
  from: T.Vector3;
  reach: number; // m to where the player was
  /** The round arrives at `point` along `dir`. */
  met:
    | ((point: T.Vector3, dir: T.Vector3) => "flesh" | "metal" | "miss")
    | null;
  /** The player's own car, whose bodywork it may have to go through. */
  shell: Object3D | null;
}

/** The pieces of a clay pot `across` metres wide. */
function sherds(across: number, color: T.Color): Lump[] {
  const n = Math.round(6 + 14 * across),
    hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  return Array.from({ length: n }, (_, i) => {
    // A few big curved pieces of the belly, and a lot of little ones.
    const big = i < 3,
      s =
        across *
        (big ? 0.35 + 0.15 * Math.random() : 0.1 + 0.15 * Math.random());
    return {
      shape: "sherd" as const,
      size: [s, s * 0.45, s * (0.7 + 0.3 * Math.random())],
      mass: 1.6 * s * s,
      tint: new T.Color().setHSL(
        hsl.h,
        hsl.s,
        hsl.l * (0.85 + 0.3 * Math.random()),
      ),
      stuff: "stone",
    };
  });
}

export function createSidearms({
  scene,
  camera,
  atlas,
  arms,
  objects,
  ground,
  walls,
  onWallHit,
  cars,
  movers,
  walkers,
  crowd,
  physics,
  breakables = null,
  shelves = () => [],
  water = null,
  wanted,
  onKill,
  hud,
  targets,
  onChange,
  poseBlade,
  onBlast,
  smoke,
  pop = (_balloon) => false,
}: SidearmOptions) {
  const surface = (x: number, z: number, feet?: number) =>
    ground(x, z, 0, feet);
  const matter = createShotMatter(scene, {
    ground: surface,
    water: water?.height,
  });
  const props = createProps(scene, {
    space: physics.space,
    onBurst(point: T.Vector3, dir: T.Vector3, color: T.Color) {
      matter.spray(point, dir, "juice", { count: 22, speed: 3, color });
      matter.spray(point, dir.clone().negate(), "juice", {
        count: 8,
        speed: 1.4,
        color,
      });
    },
  });
  const wares = createWares(scene, {
    space: physics.space,
    shelves,
    // A clay pot in pieces: curved sherds, a puff of dust and the crack.
    onShatter(box, color, push) {
      const middle = box.getCenter(new T.Vector3()),
        size = box.getSize(new T.Vector3()),
        across = Math.max(size.x, size.z),
        away = push.clone().setY(0);
      if (away.lengthSq() < 1e-6) away.set(Math.random() - 0.5, 0, 0.5);
      away.normalize();
      breakables?.spill(middle, away, 3.5, sherds(across, color), {
        wide: 0.3 * across,
        low: -0.35 * size.y,
        high: 0.3 * size.y,
      });
      matter.spray(middle, away.clone().setY(0.6), "chips", {
        count: Math.round(10 + 20 * across),
        speed: 2.6,
        cone: 0.9,
        color,
      });
      const [pan, gain] = heard(middle);
      audio.impact("pottery", pan, gain);
    },
  });
  const cast = createCityCast({
    objects,
    ground,
    walls,
    cars,
    movers,
    walkers,
    agents: crowd.agents!,
    riders: crowd.riders,
    targets,
    props,
    wares,
    water: water?.height,
  });
  // Rounds fired at the player go past everybody else.
  const foeCast = createCityCast({
    objects,
    ground,
    walls,
    cars,
    movers: [],
    walkers: [],
    agents: [],
    props,
    wares,
    water: water?.height,
  });
  const foes: FoeShot[] = [];
  const fx = shotEffects(scene),
    audio = shotAudio();
  // Things that happen a moment after a hit (blood pooling under a body).
  const later: { t: number; run: () => void }[] = [];
  // Where a sound sits relative to the camera: [pan, gain].
  const toSound = new T.Vector3(),
    earRight = new T.Vector3();
  function heard(point: T.Vector3) {
    toSound.subVectors(point, camera.position);
    const d = toSound.length() || 1;
    earRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    return [
      (0.8 * toSound.dot(earRight)) / d,
      Math.min(1, 1 / (1 + Math.max(0, d - 3) / 9)),
    ];
  }
  matter.onPlip = (x, z, speed) => water?.plip(x, z, speed);
  matter.onLand = (kind, point: T.Vector3, speed: number) => {
    if (kind !== "casing") return;
    const [pan, gain] = heard(point);
    audio.impact("casing", pan, gain * Math.min(1, speed / 3) * 0.6);
  };
  const poses: WeakMap<Object3D, ReturnType<typeof aimPose>> = new WeakMap(),
    models = {} as Record<Firearm, HeldModel>,
    shots: ReturnType<typeof launch>[] = [];
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  for (const slot of Object.keys(loadout) as Firearm[]) {
    const model = arms.copy(slot) ?? sidearmModel(slot, atlas);
    models[slot] = model;
    model.root.visible = false;
    scene.add(model.root);
  }
  const claws = [arms.copy("claws")!.root, arms.copy("claws")!.root];
  claws[1].scale.x = -1;
  const blades: Record<Blade, BladeModel> = {
    kukri: { root: kukriModel(atlas) },
    talwar: arms.copy("talwar")!,
    whip: {
      ...arms.copy("whip")!,
      lash: createLash((x, z, feet) => ground(x, z, 0, feet)),
    },
    claws: { root: claws[0], left: claws[1] },
  };
  function drawBlade(kind: Weapon | null) {
    for (const [key, { root, left, lash }] of Object.entries(blades)) {
      const on = key === kind;
      if (lash && !on) lash.drop();
      root.visible = on;
      if (left) left.visible = on;
      if (lash) lash.mesh.visible = on;
    }
  }
  for (const { root, left, lash } of Object.values(blades))
    for (const part of [root, left, lash?.mesh]) if (part) scene.add(part);
  drawBlade(null);
  // The round in the launcher's mouth, and those on their way.
  const loaded = arms.copy("rocket_round")!.root,
    rounds = new Map<ReturnType<typeof launch>, Object3D>();
  loaded.position.copy(arms.at("rocket_seat"));
  models.rocket.root.add(loaded);
  function fly(shot: ReturnType<typeof launch>) {
    const round = arms.copy("rocket_round")!.root;
    round.position.copy(shot.position);
    rounds.set(shot, round);
    scene.add(round);
  }
  function land(shot: ReturnType<typeof launch>) {
    const round = rounds.get(shot);
    if (round) scene.remove(round);
    rounds.delete(shot);
  }
  const panel = document.createElement("div");
  panel.id = "sidearms";
  panel.hidden = true;
  panel.innerHTML =
    '<div id="reticle"><i></i><i></i><i></i><i></i></div><div id="ammo"><div class="silhouette"></div><div><strong></strong><small></small></div><b></b><div class="charge"></div></div>';
  hud.append(panel);
  const label = panel.querySelector("strong"),
    status = panel.querySelector("small"),
    count = panel.querySelector("b"),
    silhouette = panel.querySelector(".silhouette")!;
  let pose: ReturnType<typeof aimPose> | null,
    focus = 0,
    kick = 0,
    marker = 0,
    heat = 0,
    alarm = 0,
    aiming = false,
    reloading: Weapon | null = null;
  const gear = createLoadout(() => {
    aiming = false;
    focus = kick = heat = marker = 0;
    onChange();
  });
  const center = new T.Vector2(),
    sight = new T.Raycaster(),
    view = new T.Quaternion();
  const basis = new T.Matrix4(),
    zero = new T.Vector3();
  function setText(el: HTMLElement | null, text: string) {
    if (el!.textContent !== text) el!.textContent = text;
  }
  function cancel() {
    gear.cancel();
    aiming = false;
  }
  function holster() {
    cancel();
    gear.holster();
    focus = kick = heat = marker = 0;
    panel.hidden = true;
    drawBlade(null);
    for (const model of Object.values(models)) model.root.visible = false;
  }
  function clear() {
    holster();
    for (const shot of shots) land(shot);
    shots.length = foes.length = later.length = 0;
    alarm = 0;
    fx.clear();
    matter.clear();
  }
  /** One frame of somebody being sick (street-food.ts). */
  function spew(
    from: T.Vector3,
    dir: T.Vector3,
    colour: T.ColorRepresentation,
    count: number,
  ) {
    matter.spray(from, dir, "juice", {
      count,
      speed: 3.1,
      cone: 0.24,
      color: colour,
      size: 1.7,
    });
    // There is always carrot.
    if (Math.random() < 0.3)
      matter.spray(from, dir, "chips", {
        count: 1,
        speed: 2.8,
        cone: 0.3,
        color: Math.random() < 0.6 ? 0xd9701c : 0x5d7d2a,
        size: 0.8,
      });
  }
  /** What is left on the pavement in front of them. */
  function puddle(at: T.Vector3, size: number, colour: T.ColorRepresentation) {
    const point = at.clone();
    point.y = surface(at.x, at.z, at.y);
    matter.mark(point, new T.Vector3(0, 1, 0), "blood", size, colour);
  }
  // A wound: blood thrown on with the bullet, a fine mist back towards the
  // shooter, and spatter on whatever stands just behind the victim.
  const behind = new T.Vector3();
  function bleed(point: T.Vector3, dir: T.Vector3, heavy: boolean) {
    matter.spray(point, dir, "blood", {
      count: heavy ? 26 : 16,
      speed: heavy ? 5.2 : 4,
      cone: 0.38,
    });
    matter.spray(point, dir.clone().negate().setY(0.3), "mist", {
      count: 14,
      speed: 1.7,
    });
    matter.spray(point, new T.Vector3(0, -1, 0), "blood", {
      count: 6,
      speed: 0.8,
      cone: 0.5,
    });
    const back = cast(
      behind.copy(point).addScaledVector(dir, 0.38),
      point.clone().addScaledVector(dir, 3),
    );
    if (back && (back.kind === "wall" || back.kind === "ground") && back.normal)
      matter.mark(
        back.point,
        back.normal,
        "blood",
        0.55 + 0.4 * Math.random() - 0.08 * back.point.distanceTo(point),
      );
  }
  /** Blood spreading under a body, once it has come down. */
  function pool(body: () => T.Vector3) {
    later.push({
      t: 1.4,
      run: () => matter.pool(body(), 0.42 + Math.random() * 0.25, 0),
    });
  }
  function outrage() {
    if (alarm > 0) return;
    wanted.raise();
    alarm = 2;
  }
  function blast(point: T.Vector3) {
    onBlast?.(point);
    outrage();
  }
  function impact(hit: Hit, shot: ReturnType<typeof launch>, mine = true) {
    const spec = loadout[shot.slot];
    const { kind, ref, point } = hit;
    if (spec.rocket) {
      if (kind === "balloon") pop(ref);
      return blast(point);
    }
    const [pan, gain] = heard(point);
    if (kind === "balloon") {
      if (pop(ref)) {
        fx.burst(point, hit.target.color);
        fx.burst(point, hit.target.color);
        audio.pop();
        marker = 0.16;
      }
      return;
    }
    const travel = shot.velocity.clone().normalize();
    const normal = hit.normal ?? travel.clone().negate();
    const dir = shot.velocity.clone().setY(0).normalize();
    // Momentum the ragdoll takes where the bullet lands (m/s at the joint).
    const { power } = spec;
    if (kind === "water") {
      water!.strike(point, travel, power > 4 ? 1 : 0.82);
      return;
    }
    if (kind === "wall" || kind === "ground") {
      if (kind === "wall" && onWallHit?.(point)) return;
      fx.burst(point, spec.color);
      // No hole in what may fall over and leave it hanging in the air.
      if (kind === "ground" || !breakables?.hit(point, travel, power))
        matter.mark(point, normal, "hole", kind === "wall" ? 0.075 : 0.065);
      matter.spray(point, normal.clone().lerp(travel, -0.25), "chips", {
        count: 7,
        speed: 3.2,
        cone: 0.6,
        color: kind === "wall" ? 0x9b958a : 0x55524d,
      });
      audio.impact(kind, pan, gain);
      return;
    }
    if (kind === "glass") {
      const result = shatter(
        ref,
        hit.mesh,
        hit.index,
        hit.local,
        hit.localNormal,
      );
      const big = result === "break";
      matter.spray(point, travel, "glass", {
        count: big ? 36 : 10,
        speed: big ? 2.6 : 2,
        cone: 0.7,
        color: 0xcfe2ea,
      });
      matter.spray(point, normal, "glass", {
        count: big ? 10 : 3,
        speed: 1.2,
        cone: 0.8,
        color: 0xcfe2ea,
      });
      audio.impact(big ? "break" : "glass", pan, gain);
    } else if (kind === "fruit") {
      props.shoot(ref, point, shot.velocity);
      audio.impact("fruit", pan, gain);
    } else if (kind === "ware") {
      const { stuff, color, burst } = wares.shoot(ref, point, shot.velocity);
      const juicy = stuff === "fruit",
        spray = juicy ? "juice" : burst ? "glass" : "chips";
      // Clay has its own pieces and sound (onShatter, above).
      if (stuff !== "clay") {
        matter.spray(point, travel, spray, {
          count: burst ? 26 : juicy ? 16 : 7,
          speed: 2.8,
          cone: 0.6,
          color,
        });
        matter.spray(point, normal, spray, { count: 5, speed: 1.4, color });
        audio.impact(
          juicy || stuff === "cloth"
            ? "fruit"
            : burst
              ? "break"
              : stuff === "metal"
                ? "metal"
                : "wall",
          pan,
          gain,
        );
      }
    } else if (kind === "vehicle") {
      fx.burst(point, spec.color);
      // A magazine into the player's car leaves it running.
      const dent = mine ? power + 2.1 : 2.4;
      damageVehicle(ref, dent, dir.x, dir.z, point.x, point.z);
      audio.impact("car", pan, gain);
      // A parked two-wheeler goes over when shot (traffic ones have riders).
      if (ref.userData.bike && !movers.some((m) => m.root === ref)) {
        const yaw = ref.rotation.y;
        physics.topple?.(ref, dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw), 3);
      }
    } else if (kind === "agent") {
      const fresh = crowd.shoot(ref, point, dir, power);
      bleed(point, travel, fresh);
      audio.impact("flesh", pan, gain);
      if (fresh) onKill?.(ref);
      if (fresh)
        pool(() => crowd.bodyOf(ref) ?? new T.Vector3(ref.x, ref.y, ref.z));
    } else if (kind === "rider") {
      // The bike goes down under them at the speed it was going.
      const { root, v = 0 } = ref,
        yaw = root.rotation.y;
      physics.topple(root, dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw), 3);
      const { tip } = root.userData;
      if (tip) {
        tip.vx ??= -Math.sin(yaw) * v;
        tip.vz ??= -Math.cos(yaw) * v;
      }
      const body: Agent | null = crowd.riders.shoot(ref, point, dir, power);
      bleed(point, travel, !!body);
      audio.impact("flesh", pan, gain);
      if (body) {
        onKill?.(body);
        pool(() => crowd.bodyOf(body) ?? new T.Vector3(body.x, body.y, body.z));
      }
    } else if (kind === "walker") {
      const { armour } = ref.userData,
        vest = armour > 0 && point.y - ref.position.y < HEAD;
      if (vest) ref.userData.armour = armour - 1;
      const fresh = !vest && !physics.knocks.dead(ref);
      physics.knocks.hit(
        ref,
        dir.x,
        dir.z,
        1.2,
        true,
        vest ? undefined : { point, power },
      );
      bleed(point, travel, fresh);
      audio.impact("flesh", pan, gain);
      if (fresh) {
        onKill?.(ref.position, ref);
        pool(() => hipsOf(ref));
      }
    } else fx.burst(point, spec.color);
    if (!ref || !mine) return;
    marker = 0.16;
    outrage();
  }
  /** Spent cases out of the gun's right-hand side, and up. */
  function eject(model: HeldModel, cases = 1) {
    const grip = model.root.getWorldQuaternion(new T.Quaternion());
    const right = new T.Vector3(1, 0, 0).applyQuaternion(grip),
      upward = new T.Vector3(0, 1, 0).applyQuaternion(grip);
    for (let i = 0; i < cases; i++)
      matter.casing(
        model.root
          .getWorldPosition(new T.Vector3())
          .addScaledVector(right, 0.03)
          .addScaledVector(upward, 0.06),
        right,
        upward,
      );
  }
  /** The launch charge goes out of the back of the tube. */
  function backblast(origin: T.Vector3, travel: T.Vector3) {
    const rear = origin.clone().addScaledVector(travel, -0.98);
    // Down and to the sides, clear of a camera behind the shoulder.
    const side = new T.Vector3(-travel.z, 0, travel.x).normalize();
    for (let i = 0; i < 6; i++)
      smoke?.(
        rear
          .clone()
          .addScaledVector(side, 0.1 * (i - 2.5))
          .setY(rear.y - 0.3),
        side
          .clone()
          .multiplyScalar(1.1 * (i - 2.5))
          .addScaledVector(travel, -0.6)
          .setY(-0.6),
        0.13,
      );
    fx.burst(rear, loadout.rocket.color, true);
  }
  function fire(model: HeldModel, shoulder: T.Vector3, spec: Gun) {
    // Aim through the displayed pixel (the chase view is off-axis). Test
    // shoulder to emitter separately so a close wall cannot be bypassed.
    const origin = model.tip.getWorldPosition(new T.Vector3());
    const ray = sight.ray;
    const start = ray.at(
      Math.max(0, shoulder.clone().sub(ray.origin).dot(ray.direction)),
      new T.Vector3(),
    );
    const far = ray.at(145, new T.Vector3());
    const target = cast(start, far)?.point ?? far;
    const spread = (spec.spread + heat * 0.016) * (1 - 0.55 * focus);
    const shot = launch(gear.slot as Firearm, origin, target, spread);
    const block = cast(shoulder, origin);
    if (block) impact(block, shot);
    else {
      shots.push(shot);
      if (spec.rocket) fly(shot);
      fx.burst(origin, spec.color, true);
    }
    kick = spec.kick;
    heat = Math.min(1, heat + 0.27);
    audio.play(gear.slot);
    if (spec.rocket) backblast(origin, shot.velocity.clone().normalize());
    // The others keep theirs until they are opened.
    else if (spec.capacity > 6) eject(model);
  }
  /** The round along its path, with smoke and flame behind it. */
  const nose = new T.Vector3(0, 0, -1),
    drift = new T.Vector3();
  function trail(
    shot: ReturnType<typeof launch>,
    round: Object3D,
    start: T.Vector3,
  ) {
    const travel = shot.velocity.clone().normalize();
    round.position.copy(shot.position);
    round.quaternion
      .setFromUnitVectors(nose, travel)
      .multiply(new T.Quaternion().setFromAxisAngle(nose, 14 * shot.life));
    const gone = shot.position.distanceTo(start);
    for (let d = shot.life > 3.35 ? 1.2 : 0; d < gone; d += 0.45)
      smoke?.(
        start.clone().addScaledVector(travel, d - 0.35),
        drift.randomDirection().multiplyScalar(0.35),
        0.2,
      );
    fx.burst(
      shot.position.clone().addScaledVector(travel, -0.34),
      loadout[shot.slot].color,
      true,
    );
  }
  function update(
    dt: number,
    root: Object3D,
    blocked: boolean,
    firstPerson: number,
  ) {
    alarm -= dt;
    marker -= dt;
    heat = Math.max(0, heat - dt * 1.6);
    kick *= Math.exp(-dt * 15);
    if (blocked) cancel();
    // Debris, blood and loose fruit keep moving whatever the gun does.
    matter.update(dt);
    props.update(dt);
    wares.update(dt);
    for (let i = later.length - 1; i >= 0; i--)
      if ((later[i].t -= dt) <= 0) later.splice(i, 1)[0].run();
    const firing = gear.step(dt);
    const slot = gear.slot;
    if (gear.reloadLeft && !reloading) {
      audio.reload((reloading = slot));
      const { capacity, reload, rocket } = loadout[slot!]!,
        spent = capacity - gear.rounds;
      if (capacity <= 6 && !rocket)
        later.push({
          t: 0.3 * reload,
          run: () =>
            gear.slot === slot && eject(models[slot as Firearm], spent),
        });
    } else if (reloading && (!gear.reloadLeft || slot !== reloading)) {
      // Putting the gun away cuts it short. A finished reload rings out.
      if (slot !== reloading) audio.reload(null);
      reloading = null;
    }
    if (!slot && !shots.length && !foes.length && !fx.active) return;
    if (panel.hidden !== (!slot || blocked)) panel.hidden = !slot || blocked;
    if (slot && panel.dataset.slot !== slot) {
      panel.dataset.slot = slot;
      panel.style.setProperty("--accent", arsenal[slot].accent);
      panel.classList.toggle("melee", !loadout[slot]);
      silhouette.className = "silhouette " + slot;
    }
    for (const [key, model] of Object.entries(models))
      model.root.visible = key === slot && !blocked;
    const blade = slot && !loadout[slot] && !blocked ? (slot as Blade) : null;
    drawBlade(blade);
    if (blade) {
      poseBlade(blade, blades[blade], firstPerson, dt);
      setText(label, arsenal[blade].name);
      setText(status, "Melee");
      setText(count, "");
    } else if (slot && !blocked) {
      const spec = loadout[slot]!,
        model = models[slot as Firearm];
      // The next rocket goes in halfway through the reload.
      if (spec.rocket)
        loaded.visible = gear.reloadLeft
          ? gear.reloadLeft < 0.55 * spec.reload
          : !!gear.rounds;
      focus = T.MathUtils.damp(focus, aiming ? 1 : 0, 16, dt);
      camera.zoom *= 1 + 0.32 * focus;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      sight.setFromCamera(center, camera);
      view.setFromRotationMatrix(
        basis.lookAt(zero, sight.ray.direction, camera.up),
      );
      if (!poses.has(root)) poses.set(root, aimPose(root));
      pose = poses.get(root)!;
      const progress = gear.reloadLeft / spec.reload;
      const shoulder = pose!.apply(
        model.root,
        slot as Firearm,
        view,
        kick,
        Math.sin(Math.PI * progress),
        focus,
        camera.position,
        firstPerson,
      );
      if (firing) fire(model, shoulder, spec);
      panel.classList.toggle("sights", focus * firstPerson > 0.6);
      panel.style.setProperty(
        "--gap",
        (6 + 8 * heat + kick * 4 - 2 * focus).toFixed(2) + "px",
      );
      panel.style.setProperty(
        "--charge",
        100 * (progress ? 1 - progress : gear.rounds / spec.capacity) + "%",
      );
      setText(label, slot === "katta" ? spec.name : spec.name + " · " + slot);
      setText(
        status,
        progress
          ? "Reloading"
          : !gear.rounds
            ? "R · Reload"
            : spec.auto
              ? "Auto"
              : "Single",
      );
      setText(count, String(gear.rounds).padStart(2, "0"));
    }
    panel.classList.toggle("hit", marker > 0);
    if (!shots.length && !foes.length && !fx.active) return;
    fx.begin();
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i],
        start = shot.position.clone();
      const hit = advance(shot, dt, cast),
        round = rounds.get(shot);
      if (round) trail(shot, round, start);
      else fx.trace(start, shot.position, loadout[shot.slot].color);
      if (hit) impact(hit, shot);
      if (shot.life) continue;
      // Its motor burnt out, it goes off where it is.
      if (round && !hit) blast(shot.position);
      land(shot);
      shots.splice(i, 1);
    }
    for (let i = foes.length - 1; i >= 0; i--) {
      const { shot, reach, from, met, shell } = foes[i],
        start = shot.position.clone();
      const hit = advance(shot, dt, foeCast);
      fx.trace(start, shot.position, loadout[shot.slot].color);
      // It comes to the player before whatever is behind them.
      const gone = from.distanceTo(hit?.point ?? shot.position),
        car = !!hit && /vehicle|glass/.test(hit.kind),
        // At the wheel, the bodywork is in the way.
        own = car && hit!.ref === shell;
      if (car) impact(hit, shot, false);
      if (met && gone > reach - (own ? 3 : 0.6)) {
        const dir = shot.velocity.clone().normalize(),
          at = from.clone().addScaledVector(dir, reach);
        const struck = met(at, dir);
        if (struck === "flesh") {
          bleed(at, dir, false);
          // The player's own body: as close as it gets.
          audio.impact("flesh", 0, 1);
        } else if (struck === "metal" && !car) audio.impact("car", 0, 0.8);
        shot.life = 0;
      } else if (hit && !car) impact(hit, shot, false);
      if (!shot.life) foes.splice(i, 1);
    }
    fx.finish(dt);
  }
  /**
   * One round at the player from somebody else's rifle: it leaves `from` for
   * `to`. `met` is told once it gets that far and nothing solid was in the
   * way; null for a miss. `shell` is the vehicle the player is in.
   */
  function incoming(
    from: T.Vector3,
    to: T.Vector3,
    met: FoeShot["met"],
    shell: FoeShot["shell"] = null,
  ) {
    foes.push({
      shot: launch("smg", from, to, 0),
      from: from.clone(),
      reach: from.distanceTo(to),
      met,
      shell,
    });
    fx.burst(from, loadout.smg.color, true);
    const [pan, gain] = heard(from);
    audio.unlock();
    audio.rifle(pan, gain);
  }
  return {
    incoming,
    /** Get ready to be heard: from a click or a key press, or after one. */
    unlock: () => audio.unlock(),
    spew,
    puddle,
    /** A stall is about to come apart under what is on it. */
    spill(prop: Prop, push: XZ) {
      props.spill(prop, push);
      wares.spill(prop, push);
    },
    /** It stands again. */
    restock(prop: Prop) {
      props.restock(prop);
      wares.restock(prop);
    },
    get equipped() {
      return !!gear.slot;
    },
    get firearm() {
      return !!loadout[gear.slot!];
    },
    get blade() {
      return gear.slot && !loadout[gear.slot] ? (gear.slot as Blade) : null;
    },
    owns: gear.owns,
    grant: gear.grant,
    get slot() {
      return gear.slot;
    },
    ammo: gear.ammo,
    /** Weapon wheel pick: a slot name, or null to holster. */
    equip(slot: Weapon | null) {
      if (slot === gear.slot) return;
      if (!slot) return holster();
      gear.equip(slot);
    },
    get focusing() {
      return aiming;
    },
    switch: gear.switch,
    focus(on: boolean) {
      aiming = on && !!loadout[gear.slot!];
    },
    press() {
      if (loadout[gear.slot!]) {
        audio.unlock();
        gear.press();
      }
    },
    release: gear.release,
    reload: gear.reload,
    /** A blade lands at `point`; `body` is where its victim lies, if dead. */
    cut(point: T.Vector3, dir: T.Vector3, body?: (() => T.Vector3) | null) {
      bleed(point, dir, !!body);
      if (body) pool(body);
    },
    clear,
    holster,
    cancel,
    update,
    reset() {
      clear();
      gear.reset();
      props.reset();
      wares.reset();
    },
    restore() {
      pose?.restore();
      pose = null;
    },
  };
}
