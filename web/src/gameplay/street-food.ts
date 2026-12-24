// Eating at a stall as the player sees and hears it: the food in the hand,
// the health it gives back and, now and then, the health it takes away again,
// over the pavement. stomach.ts decides which.
//
//   const meal = createStreetFood({ scene, health, audio, ... })
//   meal.order(stall)          the player pays with their stomach
//   meal.step(dt, held)        with the simulation; held: not on their feet
//   meal.pose(rig, root)       arms and back, after the gait
//   meal.present(dt, root)     food, lines and the green edges, once a frame
//   meal.sway(camera)          after the camera has been placed
//   meal.busy, .sick           eating or worse; bent double
//   meal.steer(v)              slows and bends the way they walk
//   meal.drop(), meal.reset()

import * as T from "three";
import { FULL } from "./health.ts";
import { BITES, createStomach } from "./stomach.ts";
import type { createArmRig } from "../player/arm-rig.ts";
import type { createHealth } from "./health.ts";
import type { FoodStall } from "./food-stalls.ts";
import type { Dish, Serving } from "./stomach.ts";

type Rig = ReturnType<typeof createArmRig>;
interface Options {
  scene: T.Scene;
  health: ReturnType<typeof createHealth>;
  audio: { meal(sound: "bite" | "slurp" | "gurgle" | "retch"): void };
  /** Throws a frame's worth of it, and leaves a patch on the ground. */
  spew(from: T.Vector3, dir: T.Vector3, colour: T.Color, count: number): void;
  puddle(at: T.Vector3, size: number, colour: T.Color): void;
  /** Everybody near turns to look. */
  gawp(x: number, z: number): void;
  /** Whether the picture should keep still. */
  calm(): boolean;
  random?: () => number;
}

const SAP = 15; // health each heave takes back
const GOOD = [
  "Full health. Zero hygiene.",
  "“Ek aur, boss?”",
  "Five stars. No licence.",
  "Worth every germ.",
  "Tastes like it was cooked in a tyre. Perfect.",
  "Better than home. Do not tell your mother.",
];
const UNEASY = [
  "Your stomach has filed a complaint.",
  "Something down there is honking.",
  "Uh oh. That chutney was not meant to be green.",
  "Your lunch is looking for reverse gear.",
  "The vendor has stopped making eye contact.",
  "Was it supposed to fizz?",
];
const SICK = [
  "“Arre! No refund, boss.”",
  "“First time in Mumbai?”",
  "“It was fresh on Tuesday!”",
  "“Not in front of the customers, yaar!”",
  "“Everybody else was fine. Mostly.”",
  "“That is extra chutney. Extra charge.”",
];
const AFTER = [
  "Returned to sender.",
  "The pavement gives it two stars.",
  "Lighter. Wiser. No healthier.",
  "A crow has already found it.",
  "You would eat there again. You know you would.",
];
const BILE = new T.Color(0xa7a02c);

/** Lines in turn, never the same twice running. */
function deck(lines: readonly string[], random: () => number) {
  let last = -1;
  return () => {
    let i = Math.floor(random() * lines.length) % lines.length;
    if (i === last) i = (i + 1) % lines.length;
    return lines[(last = i)];
  };
}

/** What is held, one model for each way of serving, about the hand. */
function tableware() {
  const solid = (color: number, roughness = 0.7) =>
      new T.MeshStandardMaterial({ color, roughness }),
    filling = solid(0xffffff),
    bread = solid(0xcf9350),
    paper = solid(0xe4decb, 0.95),
    wood = solid(0xc9a26c),
    glass = new T.MeshStandardMaterial({
      color: 0xdfe9e6,
      roughness: 0.12,
      transparent: true,
      opacity: 0.38,
      side: T.DoubleSide,
    });
  const ball = new T.IcosahedronGeometry(0.5, 3),
    can = new T.CylinderGeometry(0.5, 0.42, 1, 20),
    cup = new T.CylinderGeometry(0.5, 0.42, 1, 20, 1, true);
  const root = new T.Group();
  root.visible = false;
  const servings = {} as Record<Serving, { group: T.Group; food: T.Group }>;
  function serve(
    name: Serving,
    parts: [
      T.BufferGeometry,
      T.Material,
      at: [number, number, number],
      size: [number, number, number],
      eaten?: boolean,
    ][],
  ) {
    const group = new T.Group(),
      food = new T.Group();
    group.add(food);
    for (const [geometry, material, at, size, eaten = true] of parts) {
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(...at);
      mesh.scale.set(...size);
      mesh.castShadow = material !== glass;
      (eaten ? food : group).add(mesh);
    }
    group.visible = false;
    root.add(group);
    servings[name] = { group, food };
  }
  serve("bun", [
    [ball, bread, [0, -0.022, 0], [0.125, 0.06, 0.115]],
    [ball, filling, [0, 0.004, 0.006], [0.112, 0.06, 0.108]],
    [ball, bread, [0, 0.032, 0], [0.125, 0.072, 0.115]],
    [can, paper, [0, -0.045, 0], [0.115, 0.03, 0.115], false],
  ]);
  serve("plate", [
    [can, paper, [0, -0.02, 0], [0.17, 0.028, 0.17], false],
    [ball, filling, [0, 0.004, 0], [0.135, 0.07, 0.135]],
  ]);
  serve("glass", [
    [cup, glass, [0, 0.02, 0], [0.07, 0.115, 0.07], false],
    [can, filling, [0, 0.008, 0], [0.062, 0.08, 0.062]],
  ]);
  serve("stick", [
    [can, wood, [0, 0, 0], [0.012, 0.13, 0.012], false],
    [ball, filling, [0, 0.12, 0], [0.072, 0.15, 0.072]],
  ]);
  serve("fruit", [[ball, filling, [0, 0, 0], [0.08, 0.075, 0.08]]]);
  serve("coconut", [
    [ball, filling, [0, 0, 0], [0.15, 0.16, 0.15], false],
    [can, paper, [0.02, 0.1, 0.02], [0.009, 0.13, 0.009], false],
  ]);
  return {
    root,
    show(dish: Dish) {
      filling.color.setHex(dish.colour);
      for (const [name, { group }] of Object.entries(servings))
        group.visible = name === dish.serving;
    },
    /** `left` of it, 1 to 0. A drink goes down, food gets smaller. */
    leave(dish: Dish, left: number) {
      const { food } = servings[dish.serving];
      food.visible = left > 0.01;
      if (dish.drink) food.scale.set(1, Math.max(0.01, left), 1);
      else food.scale.setScalar(Math.max(0.01, 0.45 + 0.55 * left));
    },
  };
}

export function createStreetFood({
  scene,
  health,
  audio,
  spew,
  puddle,
  gawp,
  calm,
  random = Math.random,
}: Options) {
  const stomach = createStomach(random);
  const good = deck(GOOD, random),
    uneasy = deck(UNEASY, random),
    sick = deck(SICK, random),
    after = deck(AFTER, random);
  const food = tableware();
  scene.add(food.root);
  const line = document.getElementById("meal")!,
    edges = document.getElementById("queasy")!;
  let showing = 0, // s the line stays up
    queasy = 0, // 0..1, eased
    shown = "",
    heaved = false,
    weight = 0, // of the pose
    clock = 0,
    body: T.Object3D | null = null; // who the limbs below belong to
  let head: T.Object3D | undefined,
    wrist: T.Object3D | undefined,
    elbow: T.Object3D | undefined,
    knees: (T.Object3D | undefined)[] = [];
  const mouth = new T.Vector3(),
    ahead = new T.Vector3(),
    colour = new T.Color(),
    a = new T.Vector3(),
    b = new T.Vector3();

  function say(text: string, tone: "good" | "bad" | "" = "", time = 3) {
    line.textContent = text;
    line.className = "on " + tone;
    showing = time;
  }
  function meet(root: T.Object3D) {
    if (body === root) return;
    body = root;
    head = root.getObjectByName("Head");
    wrist = root.getObjectByName("RightHand");
    elbow = root.getObjectByName("RightForeArm");
    knees = ["LeftLeg", "RightLeg"].map((n) => root.getObjectByName(n));
  }
  /** Where the lips are and which way they point, as the head is now. */
  function findMouth(root: T.Object3D, stoop: number) {
    const yaw = root.rotation.y;
    ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    if (head) head.getWorldPosition(mouth);
    else mouth.copy(root.position).setY(root.position.y + 1.5);
    mouth.addScaledVector(ahead, 0.11);
    mouth.y += 0.035 - 0.07 * stoop;
  }
  /** Out it comes for as long as the stomach is clenched. */
  function letGo(root: T.Object3D) {
    const force = stomach.spasm;
    if (!stomach.heaves || force < 0.45) return;
    findMouth(root, 1);
    if (heaved) {
      heaved = false;
      gawp(mouth.x, mouth.z);
      a.copy(mouth).addScaledVector(ahead, 0.45 + 0.12 * stomach.heaves);
      a.x += 0.24 * (Math.random() - 0.5);
      a.z += 0.24 * (Math.random() - 0.5);
      puddle(a, 0.42 + 0.16 * stomach.heaves, tint());
    }
    a.copy(ahead).setY(-0.5 + 0.25 * force);
    spew(mouth, a, tint(), Math.ceil(9 * force));
  }
  const tint = () =>
    colour
      .set(stomach.dish?.colour ?? 0xffffff)
      .lerp(BILE, 0.35 + 0.5 * Math.random());

  return {
    /** Eating, about to be sick, or being sick. */
    get busy() {
      return stomach.phase !== "idle";
    },
    /** Can do nothing else. */
    get sick() {
      return stomach.phase === "sick";
    },
    get phase() {
      return stomach.phase;
    },
    order(stall: FoodStall) {
      const { dish } = stall;
      if (!stomach.eat(dish)) {
        if (stomach.phase === "queasy")
          say("You could not possibly.", "bad", 1.6);
        return false;
      }
      food.show(dish);
      return true;
    },
    step(dt: number, held: boolean) {
      const event = stomach.step(dt, held);
      const { dish } = stomach;
      if (event === "bite") {
        health.feed(FULL / BITES + 0.1);
        audio.meal(dish!.drink ? "slurp" : "bite");
      } else if (event === "done") say(good(), "good");
      else if (event === "gurgle") {
        audio.meal("gurgle");
        say(uneasy(), "bad", 3.4);
      } else if (event === "heave") {
        health.sap(SAP);
        audio.meal("retch");
        heaved = true;
        if (stomach.heaves === 1) say(sick(), "", 3.4);
      } else if (event === "relief") say(after(), "bad");
    },
    steer(v: T.Vector3) {
      if (stomach.phase === "eating") v.multiplyScalar(0.6);
      else if (stomach.phase === "sick" || stomach.phase === "relief")
        v.set(0, 0, 0);
      else if (stomach.phase === "queasy") {
        const t = stomach.t;
        // Three steps to the left, two to the right.
        const drift = 0.75 * Math.sin(2.6 * t) + 0.35 * Math.sin(5.3 * t + 1);
        v.multiplyScalar(0.62).applyAxisAngle(T.Object3D.DEFAULT_UP, drift);
      }
    },
    pose(rig: Rig, root: T.Object3D, dt: number) {
      meet(root);
      const { phase, t } = stomach;
      const want =
        phase === "eating"
          ? 1
          : phase === "sick"
            ? 1
            : phase === "queasy"
              ? 0.75
              : 0;
      weight = T.MathUtils.damp(weight, want, phase === "relief" ? 4 : 9, dt);
      if (weight < 0.01) return;
      rig.begin();
      if (phase === "eating" || phase === "idle") {
        // From the chest to the mouth and back.
        const lift = T.MathUtils.smoothstep(stomach.lift, 0, 1);
        findMouth(root, 0);
        const hold = rig.shoulder("Right").add(rig.local(-0.08, -0.27, 0.32));
        a.copy(mouth).add(rig.local(0.035, -0.09, 0.075));
        rig.lean(-0.05 * lift);
        rig.reach("Right", hold.lerp(a, lift), rig.local(0.75, -1, -0.1), {
          palm: rig.local(-0.5, 0.8, -0.3),
        });
      } else {
        // Hands to the belly, then to the knees as it all comes up.
        const stoop =
          phase === "queasy"
            ? 0.16 + 0.07 * Math.sin(5 * t)
            : 0.62 + 0.3 * stomach.spasm;
        const squat = phase === "queasy" ? 0.02 : 0.1;
        rig.stance(rig.local(0, -squat, -1.5 * squat), 0, 1);
        rig.lean(-1.25 * stoop);
        for (const [i, side] of (["Left", "Right"] as const).entries()) {
          const out = i ? 1 : -1;
          if (phase === "queasy" || !knees[i]) {
            const belly = rig
              .hip("Left")
              .add(rig.hip("Right"))
              .multiplyScalar(0.5);
            b.copy(belly).add(rig.local(0.07 * out, 0.17 + 0.05 * i, 0.2));
          } else {
            knees[i]!.getWorldPosition(b);
            b.add(rig.local(0.03 * out, 0.1, 0.07));
          }
          rig.reach(side, b, rig.local(out, -0.25, -0.5));
        }
      }
      rig.end(weight);
      if (phase === "sick") letGo(root);
    },
    present(dt: number, root: T.Object3D, visible: boolean) {
      clock += dt;
      if (showing > 0 && (showing -= dt) <= 0) line.className = "";
      const { phase, dish } = stomach;
      food.root.visible = visible && phase === "eating" && weight > 0.35;
      if (food.root.visible && wrist && elbow && dish) {
        wrist.getWorldPosition(a);
        elbow.getWorldPosition(b);
        b.subVectors(a, b).normalize();
        food.root.position.copy(a).addScaledVector(b, 0.115);
        food.root.position.y += 0.03;
        food.root.rotation.set(0, root.rotation.y, 0);
        // A glass tips towards the mouth.
        if (dish.drink) food.root.rotateX(-0.75 * stomach.lift ** 2);
        food.leave(dish, 1 - stomach.bites / BITES);
      }
      const ill =
        phase === "queasy"
          ? 0.55 + 0.3 * Math.sin(4.2 * stomach.t)
          : phase === "sick"
            ? 0.7 + 0.3 * stomach.spasm
            : 0;
      queasy = T.MathUtils.damp(queasy, ill, 5, dt);
      const next = queasy.toFixed(2);
      if (next !== shown) edges.style.setProperty("--queasy", (shown = next));
    },
    sway(camera: T.Camera, firstPerson: boolean) {
      if (queasy < 0.01 || calm()) return;
      camera.rotateZ(queasy * (0.05 * Math.sin(1.9 * clock) + 0.02));
      camera.rotateX(
        queasy * 0.018 * Math.sin(2.7 * clock + 1) -
          (firstPerson ? 0.55 : 0.02) * stomach.spasm,
      );
    },
    /** Stop eating: something came up. */
    drop() {
      stomach.drop();
    },
    reset() {
      stomach.reset();
      weight = showing = queasy = 0;
      heaved = false;
      line.className = "";
      edges.style.setProperty("--queasy", (shown = "0"));
      food.root.visible = false;
    },
  };
}
