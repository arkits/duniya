// Getting on and off a two-wheeler: step up beside it, put the helmet on,
// swing a leg over the saddle and take the bars. Getting off is the same
// backwards, without the helmet.
//
//   const mounting = createMounting();
//   mounting.on(player.root, rider, bike)      the rider is already seated
//   const seat = mounting.seat(rider, bike);   before the rider is taken away
//   mounting.off(player.root, seat);
//   mounting.restore()      before anything else poses the figure again
//   mounting.update(dt)     last thing before drawing
import { MathUtils, Quaternion, Vector3 } from "three";
import type { Object3D } from "three";
import { at, limb } from "./limb.ts";

const V = Vector3,
  Q = Quaternion;
const { smoothstep, lerp, clamp } = MathUtils;

const PACE = 2.7; // m/s up to the bike
const STRIDE = 0.62; // m
const SWING = 0.64; // s to get a leg over
const DON = 0.4; // s until the helmet is on
const BESIDE = 0.46; // m from the middle of the bike to the hips next to it
const UP = new V(0, 1, 0);
const sides = [
  ["Left", -1],
  ["Right", 1],
] as const; // where each is on the bike, which faces -Z

interface Limb {
  at: Vector3;
  turn: Quaternion;
}
/** A pose, as seen from the bike. */
interface Pose {
  hips: Vector3;
  yaw: number;
  /** Of the hips, when facing straight ahead. */
  upright: Quaternion;
  joints: Map<string, Quaternion>;
  ends: Record<string, Limb>;
}
export interface Seat {
  bike: Object3D;
  pose: Pose;
}

const turnBy = (from: number, to: number, t: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t;

function read(figure: Object3D, bike: Object3D): Pose {
  figure.updateWorldMatrix(true, true);
  const inverse = bike.getWorldQuaternion(new Q()).invert(),
    local = (o: Object3D): Limb => ({
      at: bike.worldToLocal(at(o)),
      turn: inverse.clone().multiply(o.getWorldQuaternion(new Q())),
    });
  const ahead = new V(0, 0, 1)
      .applyQuaternion(figure.getWorldQuaternion(new Q()))
      .applyQuaternion(inverse),
    yaw = Math.atan2(ahead.x, ahead.z),
    hips = local(figure.getObjectByName("Hips")!);
  const joints = new Map<string, Quaternion>(),
    ends: Pose["ends"] = {};
  figure.traverse((o) => {
    if ((o as Object3D & { isBone?: boolean }).isBone && o.name !== "Hips")
      joints.set(o.name, o.quaternion.clone());
  });
  for (const [side] of sides)
    for (const end of ["Foot", "Hand"])
      ends[side + end] = local(figure.getObjectByName(side + end)!);
  return {
    hips: hips.at,
    yaw,
    upright: new Q().setFromAxisAngle(UP, -yaw).multiply(hips.turn),
    joints,
    ends,
  };
}

/** How far along each foot is, in steps, at `step` of the way. */
function tread(step: number, second: boolean) {
  const whole = Math.floor(step),
    part = step - whole,
    swing = second ? clamp(part * 2 - 1, 0, 1) : clamp(part * 2, 0, 1);
  return {
    done: whole + smoothstep(swing, 0, 1),
    lift: 0.09 * Math.sin(Math.PI * swing),
  };
}

export function createMounting() {
  let now: {
    figure: Object3D;
    bike: Object3D;
    /** The pose that does not change by itself; the other is the figure's. */
    kept: Pose;
    on: boolean;
    time: number;
    length: number;
    walk: number;
    swing: number;
    side: number;
    helmet: Object3D | undefined;
  } | null = null;
  // What the figure looked like before update() moved it.
  let natural: [Object3D, Quaternion][] | null = null,
    stance: Vector3 | null = null;

  const hipsOf = (figure: Object3D) => figure.getObjectByName("Hips")!;

  function restore() {
    if (!now || !natural) return;
    for (const [bone, q] of natural) bone.quaternion.copy(q);
    hipsOf(now.figure).position.copy(stance!);
    natural = stance = null;
  }
  function showHair(on: boolean) {
    const strands = now?.helmet && now.figure.userData.strands;
    if (strands) strands.visible = on;
  }
  function stop() {
    restore();
    showHair(false);
    if (now?.helmet) now.helmet.visible = true;
    now = null;
  }

  function begin(
    figure: Object3D,
    bike: Object3D,
    kept: Pose,
    standing: Pose,
    on: boolean,
  ) {
    const side = standing.hips.x < 0 ? -1 : 1,
      far = Math.hypot(standing.hips.x - side * BESIDE, standing.hips.z),
      walk = clamp((far - 0.1) / PACE, 0, 0.95),
      helmet = on
        ? (figure.userData.helmet as Object3D | undefined)
        : undefined,
      swing = Math.max(walk, helmet ? DON * 0.9 : 0.08);
    now = {
      figure,
      bike,
      kept,
      on,
      time: 0,
      length: swing + SWING,
      walk: Math.max(0.1, walk),
      swing,
      side,
      helmet,
    };
  }

  /** Put the figure where it is `t` seconds after it set off for the bike. */
  function pose(t: number) {
    const { figure, bike, kept, on, side, walk, helmet } = now!;
    const live = read(figure, bike),
      [stand, seat] = on ? [kept, live] : [live, kept];
    const w = smoothstep(t, 0, walk),
      k = clamp((t - now!.swing) / SWING, 0, 1);
    const frame = bike.getWorldQuaternion(new Q()),
      world = (p: Vector3) => bike.localToWorld(p.clone());

    // The hips: up to the bike, then over and down onto the saddle.
    const beside = new V(side * BESIDE, stand.hips.y, seat.hips.z - 0.04),
      path = beside.clone().sub(stand.hips),
      far = Math.hypot(path.x, path.z),
      steps = Math.max(1, Math.round(far / STRIDE));
    const hips = stand.hips.clone().lerp(beside, w);
    hips.y -= 0.025 * Math.abs(Math.sin(Math.PI * steps * w));
    const over = smoothstep(k, 0.16, 0.86);
    hips.x = lerp(hips.x, seat.hips.x, over);
    hips.z = lerp(hips.z, seat.hips.z, over);
    hips.y =
      lerp(hips.y, seat.hips.y, smoothstep(k, 0.5, 1)) +
      0.06 * Math.sin(Math.PI * Math.min(1, k * 1.25));
    // Look where one is going on the way there.
    const heading = turnBy(
        stand.yaw,
        on ? Math.atan2(path.x, path.z) : Math.atan2(-path.x, -path.z),
        smoothstep(w, 0, 0.6) * smoothstep(far, 0.5, 1.6),
      ),
      yaw = turnBy(heading, seat.yaw, smoothstep(w, 0.4, 1)),
      // Lean away from the leg that goes over.
      lean = 0.2 * Math.sin(Math.PI * clamp(k / 0.9, 0, 1)) * side;
    const facing = frame
      .clone()
      .multiply(new Q().setFromAxisAngle(new V(0, 0, 1), -lean))
      .multiply(new Q().setFromAxisAngle(UP, yaw));

    // Of the limbs, only what the targets below do not decide.
    natural = [];
    const ease = smoothstep(k, 0.05, 0.95);
    figure.traverse((bone) => {
      const a = stand.joints.get(bone.name),
        b = seat.joints.get(bone.name);
      if (!a || !b) return;
      natural!.push([bone, bone.quaternion.clone()]);
      bone.quaternion.copy(a).slerp(b, ease);
    });
    const pelvis = hipsOf(figure);
    natural.push([pelvis, pelvis.quaternion.clone()]);
    stance = pelvis.position.clone();
    pelvis.position.copy(pelvis.parent!.worldToLocal(world(hips)));
    pelvis.quaternion
      .copy(pelvis.parent!.getWorldQuaternion(new Q()).invert())
      .multiply(facing)
      .multiply(stand.upright.clone().slerp(seat.upright, ease));

    const bone = (name: string) => figure.getObjectByName(name)!,
      place = (end: Object3D, turn: Quaternion) =>
        end.quaternion
          .copy(end.parent!.getWorldQuaternion(new Q()).invert())
          .multiply(turn);
    const ahead = new V(0, 0, 1).applyQuaternion(facing);
    for (const [name, sign] of sides) {
      const from = stand.ends[name + "Foot"],
        to = seat.ends[name + "Foot"],
        swings = sign !== side,
        ground = new V(
          side * (BESIDE + (swings ? -0.1 : 0.1)),
          from.at.y,
          beside.z + (swings ? 0.06 : -0.02),
        );
      const { done, lift } = tread(steps * w, !swings),
        foot = from.at.clone().lerp(ground, Math.min(1, done / steps));
      if (w < 1 && far > 0.12) foot.y += lift;
      let turn = smoothstep(k, 0.55, 1);
      if (swings) {
        // Back, over the saddle and down to the far peg.
        const u = smoothstep(k, 0.04, 0.9),
          top = new V(side * 0.05, seat.hips.y + 0.1, seat.hips.z + 0.46),
          bend = top
            .multiplyScalar(2)
            .addScaledVector(ground, -0.5)
            .addScaledVector(to.at, -0.5);
        foot
          .multiplyScalar((1 - u) ** 2)
          .addScaledVector(bend, 2 * u * (1 - u))
          .addScaledVector(to.at, u * u);
        turn = u;
      } else {
        const u = smoothstep(k, 0.66, 1);
        foot.lerp(to.at, u).y += 0.07 * Math.sin(Math.PI * u);
      }
      const out = new V(-sign, 0, 0).applyQuaternion(facing);
      limb(
        bone(name + "UpLeg"),
        bone(name + "Leg"),
        bone(name + "Foot"),
        world(foot),
        ahead
          .clone()
          .addScaledVector(
            out,
            swings ? 0.15 + 0.9 * Math.sin(Math.PI * k) : 0.15,
          ),
      );
      // Feet turn with the body on the ground, and rest on the pegs after.
      place(
        bone(name + "Foot"),
        frame.clone().multiply(
          new Q()
            .setFromAxisAngle(UP, yaw - stand.yaw)
            .multiply(from.turn)
            .slerp(to.turn, turn),
        ),
      );
    }

    // The helmet goes from in front of the chest onto the head.
    const dress = helmet ? smoothstep(t, 0.06, DON) : 1,
      held = helmet
        ? smoothstep(t, 0, 0.15) * (1 - smoothstep(t, DON, DON + 0.16))
        : 0;
    const head = bone("Head");
    // Not before the hands have come up to it.
    if (helmet) helmet.visible = t > 0.1;
    let shell: Vector3 | null = null;
    showHair(dress < 0.6);
    if (helmet) {
      const down = new V(0, 0.075, 0.03).applyQuaternion(facing).add(at(head));
      shell = at(bone("Spine2"))
        .addScaledVector(ahead, 0.36)
        .lerp(down, dress)
        .addScaledVector(ahead, 0.1 * Math.sin(Math.PI * dress));
      shell.y += 0.16 * Math.sin(Math.PI * dress);
      natural.push([helmet, helmet.quaternion.clone()]);
      helmet.position.copy(helmet.parent!.worldToLocal(shell.clone()));
      place(helmet, facing);
    }
    const reach = smoothstep(k, 0.15, 0.6);
    for (const [name, sign] of sides) {
      const hand = bone(name + "Hand"),
        goal = at(hand).lerp(world(seat.ends[name + "Hand"].at), reach),
        turn = hand
          .getWorldQuaternion(new Q())
          .slerp(
            frame.clone().multiply(seat.ends[name + "Hand"].turn),
            smoothstep(reach, 0.3, 1),
          );
      if (shell)
        goal.lerp(
          shell
            .clone()
            .add(new V(-sign * 0.15, -0.07, -0.02).applyQuaternion(facing)),
          held,
        );
      if (!held && !reach) continue;
      limb(
        bone(name + "Arm"),
        bone(name + "ForeArm"),
        hand,
        goal,
        new V(-sign * 0.6, -1, -0.3).applyQuaternion(facing),
      );
      if (reach) place(hand, turn);
    }
  }

  return {
    on(standing: Object3D, rider: Object3D, bike: Object3D) {
      stop();
      const kept = read(standing, bike);
      begin(rider, bike, kept, kept, true);
    },
    seat: (rider: Object3D, bike: Object3D): Seat => {
      stop();
      return { bike, pose: read(rider, bike) };
    },
    off(standing: Object3D, seat: Seat) {
      stop();
      begin(standing, seat.bike, seat.pose, read(standing, seat.bike), false);
    },
    restore,
    stop,
    update(dt: number) {
      if (!now) return;
      restore();
      now.time += dt;
      if (now.time >= now.length) return stop();
      pose(now.on ? now.time : now.length - now.time);
    },
    /** Whether somebody is still getting on, with no hand on the throttle. */
    get boarding() {
      return !!now?.on && now.time < now.length - 0.12;
    },
  };
}
