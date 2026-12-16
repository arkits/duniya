// Swimming: treading water, front crawl along the top and breaststroke below.
//
//   const swim = createSwim(player.root, water);
//   swim.enter(vy)                 the player is out of their depth
//   swim.step(dt, input, look)     moves root; returns what happened
//   swim.pose(dt)                  after the animation mixer
//   swim.restore()                 before the mixer's next update
//   swim.leave()
//
// The body is moved by what would move it: its weight, the weight of the water
// it displaces, drag, and strokes. root.position stays the point between the
// feet of someone upright, however the body lies, so cameras and contacts
// need no special case.
import * as T from "three";
import { aim, at, limb, rotate } from "./limb.ts";

const G = 9.81;
const TALL = 1.75; // m of body to submerge
const FLOAT = 0.815; // density against water's with the lungs full
const SUNK = 0.985; // and for someone diving
/** Feet this far below the surface while treading: the chin is clear. */
export const DRAFT = TALL * FLOAT;
export const OUT_OF_DEPTH = 1.36; // m of water in which one starts to swim
const STANDING = 1.2; // and stops again
export const BREATH = 45; // s
const REACH = 2.3; // m above the water to which one can haul oneself out
const PIVOT = 1.12; // m above the feet about which the body tips
const SPEED = { top: 1.3, sprint: 2.2, under: 1.45, dash: 2.3 };

const V = T.Vector3,
  Q = T.Quaternion;

interface Sea {
  /** The moving surface, or null over dry land. */
  height(x: number, z: number): number | null;
}
interface Ground {
  footing(x: number, z: number): number;
  /** Can a swimmer be here? */
  clear(q: T.Vector3): boolean;
  /** Can someone stand here? */
  stand(q: T.Vector3): boolean;
}
interface Strokes {
  x: number; // right is negative, as main.ts has it
  y: number; // forward
  sprint: boolean;
  rise: boolean;
  dive: boolean;
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const near = (a: number, b: number, rate: number, dt: number) =>
  T.MathUtils.damp(a, b, rate, dt);
const turnTo = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Vertical acceleration on a body whose feet are `deep` m under water. */
export function buoyant(deep: number, density = FLOAT) {
  const share = clamp(deep / TALL, 0, 1);
  return G * (share / density - 1);
}

export function createSwim(root: T.Group, sea: Sea, land: Ground) {
  const bone = (n: string) => root.getObjectByName(n);
  const hips = bone("Hips"),
    body = root.children.find(
      (c) => c === hips || (hips && c.getObjectById(hips.id)),
    )!,
    shadow = root.children.find((c) => c !== body && c.isMesh);
  const sides = ["Left", "Right"].map((s) => ({
    sign: s === "Left" ? 1 : -1, // +x of someone facing +z is their left
    thigh: bone(s + "UpLeg"),
    shin: bone(s + "Leg"),
    foot: bone(s + "Foot"),
    toe: bone(s + "ToeBase"),
    arm: bone(s + "Arm"),
    fore: bone(s + "ForeArm"),
    hand: bone(s + "Hand"),
    knuckle: bone(s + "HandMiddle1"),
  }));
  const spine = bone("Spine1") ?? bone("Spine"),
    neck = bone("Neck"),
    head = bone("Head");
  const posed = [
    spine,
    neck,
    head,
    ...sides.flatMap((s) => [s.thigh, s.shin, s.foot, s.arm, s.fore, s.hand]),
  ].filter(Boolean) as T.Object3D[];
  const saved = posed.map(() => new Q());
  const home = body?.position.clone() ?? new V();
  const v = new V(),
    wish = new V(),
    probe = new V(),
    side = new V();
  let on = false,
    under = false, // diving rather than bobbing at the top
    held = false,
    breath = BREATH,
    spent = false, // out of breath: up, whatever the keys say
    tilt = 0.15, // from upright, rad
    lie = 0, // 0 treading .. 1 stretched out
    deepness = 0, // 0 at the top .. 1 below
    phase = 0,
    roll = 0,
    climb: { from: T.Vector3; to: T.Vector3; t: number } | null = null,
    haul = 0; // 0..1: arms up on the edge

  function slide(dx: number, dz: number) {
    const p = root.position;
    const go = (x: number, z: number) => {
      probe.set(p.x + x, p.y, p.z + z);
      const floor = land.footing(probe.x, probe.z),
        top = sea.height(probe.x, probe.z);
      // A bank to swim up to, but not through.
      if (top === null ? floor > p.y + 0.5 : floor > top - 0.25) return false;
      if (!land.clear(probe)) return false;
      p.x = probe.x;
      p.z = probe.z;
      return true;
    };
    if (go(dx, dz)) return true;
    const a = dx !== 0 && go(dx, 0),
      b = dz !== 0 && go(0, dz);
    if (!a) v.x *= 0.2;
    if (!b) v.z *= 0.2;
    return a || b;
  }
  /** Somewhere to stand just ahead, past any railing, that one can reach. */
  function landing(level: number) {
    const p = root.position,
      yaw = root.rotation.y;
    for (const reach of [0.55, 0.8, 1.05, 1.35, 1.7]) {
      const q = new V(
        p.x + Math.sin(yaw) * reach,
        0,
        p.z + Math.cos(yaw) * reach,
      );
      q.y = land.footing(q.x, q.z);
      if (q.y > level - 0.35 && q.y < level + REACH && land.stand(q)) return q;
    }
    return null;
  }

  const api = {
    get on() {
      return on;
    },
    /** The head is below the surface. */
    get submerged() {
      return on && deepness > 0.5;
    },
    get under() {
      return on && under;
    },
    /** 0..1 */
    get breath() {
      return breath / BREATH;
    },
    get climbing() {
      return !!climb;
    },
    get speed() {
      return v.length();
    },
    velocity: v,
    get tilt() {
      return tilt;
    },
    head,
    foot: sides[0].foot,
    /** `air` is what is left of the breath, for someone out of a sunk car. */
    enter(vy = 0, vx = 0, vz = 0, air = 1, deep = false) {
      if (on) return;
      on = true;
      under = held = deep;
      breath = air * BREATH;
      climb = null;
      v.set(vx, clamp(vy, -9, 3), vz);
      tilt = 0.12;
      haul = 0;
      lie = 0;
      deepness = deep ? 1 : 0;
      if (shadow) shadow.visible = false;
    },
    /** Sitting in a car that fills with water. */
    sit(dt: number, drowned: boolean) {
      breath = clamp(breath + (drowned ? -dt : 9 * dt), 0, BREATH);
    },
    leave() {
      api.restore();
      on = under = false;
      climb = null;
      v.set(0, 0, 0);
      breath = BREATH;
      spent = false;
      if (shadow) shadow.visible = true;
    },
    /**
     * One step. Returns "stand" when the feet found ground (root is on it),
     * "gasp" when the head breaks the surface after a dive, "dive" when it
     * goes below, else null.
     */
    step(
      dt: number,
      keys: Strokes,
      look: { yaw: number; pitch: number },
    ): "stand" | "gasp" | "dive" | null {
      const p = root.position;
      if (climb) {
        const rise = climb.to.y - climb.from.y;
        climb.t = Math.min(1, climb.t + dt / (0.45 + 0.24 * rise));
        const t = climb.t;
        haul = T.MathUtils.smoothstep(t, 0, 0.12);
        haul *= 1 - T.MathUtils.smoothstep(t, 0.45, 0.85);
        // Up first, then over the edge.
        p.lerpVectors(climb.from, climb.to, T.MathUtils.smoothstep(t, 0.3, 1));
        p.y =
          climb.from.y +
          (climb.to.y - climb.from.y) * T.MathUtils.smoothstep(t, 0, 0.72);
        tilt = near(tilt, 0.1, 9, dt);
        lie = near(lie, 0, 9, dt);
        return t === 1 ? "stand" : null;
      }
      const level = sea.height(p.x, p.z) ?? p.y;
      const deep = level - p.y;
      if (keys.dive && !spent) under = true;
      // Steering by the eyes below; along the top only the heading counts.
      const below = under && deep > DRAFT - 0.1;
      const pitch = below ? look.pitch : 0;
      wish
        .set(0, -Math.sin(pitch) * keys.y, -Math.cos(pitch) * keys.y)
        .add(side.set(-keys.x, 0, 0));
      if (wish.lengthSq() > 1) wish.normalize();
      wish.applyAxisAngle(side.set(0, 1, 0), look.yaw);
      const rising = keys.rise || spent;
      if (under && rising) wish.y = Math.max(wish.y, 0.85);
      if (under && keys.dive && !spent) wish.y = Math.min(wish.y, -0.85);
      const pace = below
        ? keys.sprint
          ? SPEED.dash
          : SPEED.under
        : keys.sprint
          ? SPEED.sprint
          : SPEED.top;
      const effort = wish.length();

      // Strokes against the drag of the water, which sets the pace.
      const wet = clamp(deep / TALL, 0, 1),
        pull = 1 - Math.exp(-dt * wet * (effort > 0.05 ? 2.6 : 1.5));
      v.x += (wish.x * pace - v.x) * pull;
      v.z += (wish.z * pace - v.z) * pull;
      if (below) v.y += (wish.y * pace - v.y) * pull;
      v.y += buoyant(deep, under ? SUNK : FLOAT) * dt;
      // Falling flat on water stops one within a body's length.
      const brake = wet * (below ? 0.5 : 1.7 + 0.9 * Math.abs(v.y));
      v.y *= Math.exp(-brake * dt);

      const steps = Math.max(1, Math.ceil((Math.hypot(v.x, v.z) * dt) / 0.1));
      let moved = false;
      if (v.x || v.z)
        for (let i = 0; i < steps; i++)
          moved = slide((v.x * dt) / steps, (v.z * dt) / steps) || moved;
      p.y += v.y * dt;

      // The way one swims, or looks around while treading.
      const flat = Math.hypot(wish.x, wish.z);
      if (flat > 0.1) {
        const turn = turnTo(root.rotation.y, Math.atan2(wish.x, wish.z));
        root.rotation.y += turn * (1 - Math.exp(-4.5 * dt));
        roll = near(roll, clamp(-turn * 0.5, -0.5, 0.5), 5, dt);
      } else roll = near(roll, 0, 4, dt);

      const ground = land.footing(p.x, p.z),
        top = sea.height(p.x, p.z) ?? level;
      // Lying flat the belly is the lowest part, and it hangs at the pivot.
      const lowest = ground - 0.78 * lie * (below ? 1 : 0.4);
      if (p.y < lowest) {
        p.y = lowest;
        v.y = Math.max(0, v.y);
      }
      let event: "gasp" | "dive" | null = null;
      const eyes = top - p.y - 1.6;
      const sinking = eyes > 0.06;
      if (sinking !== held) {
        if (!sinking && breath < BREATH - 3) event = "gasp";
        if (sinking && under) event = "dive";
        held = sinking;
      }
      deepness = near(deepness, clamp((eyes + 0.1) / 0.5, 0, 1), 7, dt);
      breath = clamp(breath + (sinking && under ? -dt : 9 * dt), 0, BREATH);
      if (!breath) spent = true;
      if (breath > 0.3 * BREATH && !sinking) spent = false;
      // Back at the top with nothing holding one down.
      if (under && !keys.dive && top - p.y < DRAFT + 0.06 && v.y > -0.1)
        under = false;

      // Lie along the way one moves.
      const swift = v.length();
      const stretch = T.MathUtils.smoothstep(
        Math.max(effort * 0.8, 0) * Math.min(1, swift / 0.7),
        0.1,
        0.7,
      );
      lie = near(lie, stretch, 3.4, dt);
      const slope = swift > 0.2 ? Math.asin(clamp(v.y / swift, -1, 1)) : 0;
      const want =
        (under && below ? Math.PI / 2 - slope : 1.43) * lie + 0.14 * (1 - lie);
      tilt = near(tilt, want, 5, dt);
      phase += dt * (below ? 0.62 + 0.28 * swift : 0.45 + 0.42 * swift);

      if (!under && effort > 0.5 && top - p.y < DRAFT + 0.35) {
        const to = landing(top);
        if (to && to.y > ground + 0.3 && to.y > top - STANDING + 0.5) {
          climb = { from: p.clone(), to, t: 0 };
          return event;
        }
      }
      if (
        !under &&
        sea.height(p.x, p.z) !== null &&
        top - ground < STANDING &&
        p.y < ground + 0.12
      ) {
        p.y = ground;
        return "stand";
      }
      if (sea.height(p.x, p.z) === null && p.y <= ground + 0.05) {
        p.y = ground;
        return "stand";
      }
      return event;
    },
    restore() {
      for (const [i, b] of posed.entries())
        if (saved[i].lengthSq() && api.dirty) b.quaternion.copy(saved[i]);
      if (api.dirty && body) {
        body.position.copy(home);
        body.quaternion.identity();
      }
      api.dirty = false;
    },
    dirty: false,
    pose() {
      if (!on || !body || !sides.every((s) => s.hand && s.foot)) return;
      api.restore();
      for (const [i, b] of posed.entries()) saved[i].copy(b.quaternion);
      api.dirty = true;
      const beat = phase * 2 * Math.PI,
        dive = deepness * lie;
      // Tip about the middle, so the feet trail and the head leads. Crawling
      // rolls the shoulders towards the arm that reaches.
      const sway = lie * (1 - dive) * 0.34 * Math.sin(beat);
      const turn = new Q()
        .setFromAxisAngle(side.set(1, 0, 0), tilt)
        .multiply(
          new Q().setFromAxisAngle(side.set(0, 1, 0), sway + roll * lie),
        );
      body.quaternion.copy(turn);
      const lift = lie * (1 - dive) * 0.2 + 0.03 * Math.sin(beat) * (1 - lie);
      body.position
        .copy(home)
        .sub(side.set(0, PIVOT, 0))
        .applyQuaternion(turn)
        .add(side.set(0, PIVOT + lift, 0));
      root.updateMatrixWorld(true);

      // Axes of the body: out to its left, towards its crown, out of its chest.
      const frame = root.getWorldQuaternion(new Q()).multiply(turn);
      const X = new V(1, 0, 0).applyQuaternion(frame),
        Y = new V(0, 1, 0).applyQuaternion(frame),
        Z = new V(0, 0, 1).applyQuaternion(frame);
      const point = (o: T.Vector3, x: number, y: number, z: number) =>
        o
          .clone()
          .addScaledVector(X, x)
          .addScaledVector(Y, y)
          .addScaledVector(Z, z);
      if (spine) rotate(spine, new Q().setFromAxisAngle(X, -0.12 * lie));
      for (const b of [neck, head])
        if (b) rotate(b, new Q().setFromAxisAngle(X, -0.36 * lie));

      for (const s of sides) {
        const { sign } = s;
        // Legs: an egg-beater while treading, a flutter when stretched out.
        const hip = at(s.thigh),
          leg = at(s.shin).distanceTo(hip) + at(s.foot).distanceTo(at(s.shin));
        const spin = beat * 1.6 + (sign > 0 ? 0 : Math.PI),
          kick = Math.sin(
            beat * (dive > 0.5 ? 2 : 3) + (sign > 0 ? 0 : Math.PI),
          );
        const tread = point(
            hip,
            sign * (0.14 + 0.1 * Math.cos(spin)),
            -leg * (0.82 + 0.06 * Math.sin(spin)),
            0.16 + 0.13 * Math.sin(spin),
          ),
          flutter = point(
            hip,
            sign * 0.02,
            -leg * 0.975,
            0.02 + (0.15 + 0.07 * dive) * kick,
          );
        limb(
          s.thigh,
          s.shin,
          s.foot,
          tread.lerp(flutter, lie),
          Z.clone().addScaledVector(X, sign * 0.5 * (1 - lie)),
        );
        // Toes pointed, as far as an ankle goes.
        if (s.toe)
          aim(
            s.foot,
            s.toe,
            point(at(s.foot), sign * 0.1 * (1 - lie), -1, 0.9 - 0.6 * lie),
          );

        // Arms.
        const shoulder = at(s.arm),
          arm =
            at(s.fore).distanceTo(shoulder) + at(s.hand).distanceTo(at(s.fore));
        const scull = Math.sin(beat * 1.5);
        const idle = point(
          shoulder,
          sign * arm * (0.5 + 0.17 * scull),
          -arm * 0.42,
          arm * (0.52 - 0.1 * scull),
        );
        idle.lerp(point(shoulder, sign * 0.06, arm * 0.8, arm * 0.45), haul);
        // Crawl: pull under the body, recover over the water.
        const a = beat + (sign > 0 ? 0 : Math.PI),
          under = Math.sin(a) > 0 ? 1 : 0,
          far = arm * (under ? 0.95 - 0.2 * Math.sin(a) : 0.95);
        const over = Math.max(0, -Math.sin(a));
        const crawl = point(
          shoulder,
          sign * (0.02 + 0.2 * over),
          Math.cos(a) * far,
          Math.sin(a) * far * (under ? 0.85 : 0.5),
        );
        // Breaststroke: glide, sweep out and back, gather, shoot forward.
        const c = phase % 1;
        const key = (from: number[], to: number[], t0: number, t1: number) => {
          const t = T.MathUtils.smoothstep(c, t0, t1);
          return from.map((f, i) => f + (to[i] - f) * t);
        };
        const GLIDE = [-0.12, 0.96, 0.1],
          WIDE = [0.78, 0.3, 0.12],
          GATHER = [-0.02, 0.2, 0.42];
        const b =
          c < 0.28
            ? GLIDE
            : c < 0.6
              ? key(GLIDE, WIDE, 0.28, 0.6)
              : c < 0.78
                ? key(WIDE, GATHER, 0.6, 0.78)
                : key(GATHER, GLIDE, 0.78, 1);
        const breast = point(
          shoulder,
          sign * b[0] * arm,
          b[1] * arm,
          b[2] * arm,
        );
        const goal = idle.lerp(crawl.lerp(breast, deepness), lie);
        const elbow = X.clone()
          .multiplyScalar(sign)
          .addScaledVector(Z, -1.1 * over * lie * (1 - deepness) - 0.25)
          .addScaledVector(Y, -0.35 * (1 - lie));
        limb(s.arm, s.fore, s.hand, goal, elbow);
        // Hands flat, in line with the forearm.
        if (s.knuckle) {
          const wrist = at(s.hand);
          aim(
            s.hand,
            s.knuckle,
            wrist.clone().add(wrist.clone().sub(at(s.fore))),
          );
        }
      }
    },
  };
  return api;
}
export type Swim = ReturnType<typeof createSwim>;
