// Hit reactions for people drawn as their own Object3D (the player on foot and
// the market walkers in main.ts). Crowd residents react inside crowd.ts
// through people.impact(). Walkers with a supported skeleton use articulated
// falls. A rider launches from the bike pose and recovers on hands and feet.
//
//   const knocks = createKnockdown();
//   knocks.hit(root, nx, nz, speed, articulated?, shot?)
//                                     push away along unit (nx, nz) at speed
//                                     m/s. shot: { point (world), power }
//                                     is a bullet or a deadly blow: down for
//                                     good, the ragdoll taking it at point
//   knocks.update(dt, clear?)         slide, stagger or fall, then get up;
//                                     clear(root, {x, z}) => boolean vets moves
//   knocks.ground(root)               take back the lift a lying body is drawn
//                                     with; call before anything that reads
//                                     root.position.y as the soles' height
//   knocks.busy(root)                 true while the person has no footing
//                                     (callers pause walking / input)
//   knocks.state(root)                current reaction or undefined
//   knocks.reset(root?)               stand up immediately
//
// Light shoves (< STAGGER m/s) give a short lean and a step; harder hits
// stagger; FALL m/s and above knocks the person flat, sliding on the ground
// before they lie still and get back up. Pass true for a commuter skeleton
// or the mounted joints and bind model for a rider. Both can turn as they fall
// and regain their footing facing a different direction.

import { riderFall } from "../player/rider-fall.ts";
import type { Joints } from "./ragdoll.ts";
import { fallRig } from "./ragdoll.ts";
import { Quaternion, Vector3 } from "three";
import type { Object3D } from "three";
import type { XZ } from "../types/vehicles.ts";

export const STAGGER = 1.4; // m/s
export const FALL = 4.6; // m/s
const FRICTION = { stand: 9, down: 6.5 }; // m/s² ground friction
const FLAT = Math.PI / 2 - 0.06;
const MAX_SPEED = 14; // m/s cap for a thrown body

const _axis = new Vector3(),
  _tilt = new Quaternion(),
  _yaw = new Quaternion(),
  _up = new Vector3(0, 1, 0),
  _next = { x: 0, z: 0 };

/** One person's reaction, from the hit until they stand again. */
export interface Knock {
  yaw: number;
  vx: number;
  vz: number;
  tilt: number; // current lean, rad
  peak: number; // lean the reaction is heading for
  dirX: number;
  dirZ: number;
  down: boolean;
  lie: number; // seconds left lying down
  t: number;
  lift: number;
  lastY: number;
  dead?: boolean;
  rig?: ReturnType<typeof fallRig> | ReturnType<typeof riderFall>;
}

/** World position of a skinned person's hips, wherever a fall has put them. */
export function hipsOf(root: Object3D) {
  const hips = root.getObjectByName("Hips");
  return hips ? hips.getWorldPosition(new Vector3()) : root.position.clone();
}

export function createKnockdown() {
  const states = new Map<Object3D, Knock>();
  let felt: ((root: Object3D, speed: number) => void) | null = null;

  function hit(
    root: Object3D,
    nx: number,
    nz: number,
    speed: number,
    articulated: boolean | { start: Joints; bind: Object3D } = false,
    shot: { point: Vector3; power: number } | null = null,
  ) {
    if (!(speed > 0.05) || !root) return null;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    felt?.(root, speed);
    speed = Math.min(MAX_SPEED, speed);
    let st = states.get(root);
    if (!st) {
      st = {
        yaw: root.rotation.y,
        vx: 0,
        vz: 0,
        tilt: 0,
        peak: 0,
        dirX: nx,
        dirZ: nz,
        down: false,
        lie: 0,
        t: 0,
        lift: 0,
        lastY: NaN,
      };
      states.set(root, st);
    }
    // Momentum adds up: a second shove while staggering compounds.
    st.vx += nx * speed;
    st.vz += nz * speed;
    const total = Math.hypot(st.vx, st.vz);
    if (total > MAX_SPEED) {
      st.vx *= MAX_SPEED / total;
      st.vz *= MAX_SPEED / total;
    }
    const capped = Math.min(total, MAX_SPEED);
    if (capped > 0) {
      st.dirX = st.vx / capped;
      st.dirZ = st.vz / capped;
    }
    st.t = 0;
    if (shot && !st.dead) {
      // A bullet drops them where they stand; a fall already under way
      // is taken over by the shot.
      st.dead = true;
      st.vx = nx * Math.min(speed, 1.2);
      st.vz = nz * Math.min(speed, 1.2);
      st.dirX = nx;
      st.dirZ = nz;
      // Somebody lying down already stays as they lie, and somebody on the
      // way up goes down from there.
      if (articulated && !(st.rig && st.tilt > 1 && st.peak !== 0)) {
        const from = st.rig && "points" in st.rig ? st.rig.points : null;
        st.rig?.restore();
        st.rig?.dispose();
        st.rig = fallRig(
          root,
          nx,
          nz,
          Math.min(speed, 1.2),
          { point: shot.point, dx: nx, dz: nz, power: shot.power },
          from,
        );
      }
    }
    if (st.dead) {
      st.down = true;
      st.peak = FLAT;
      return st;
    }
    if (st.rig) {
      // A follow-up contact adds momentum without restarting the get-up.
      if (st.peak !== 0) st.lie = Math.max(st.lie, 0.35);
      return st;
    }
    if (total >= FALL || st.down) {
      if (articulated)
        st.rig =
          typeof articulated === "object"
            ? riderFall(
                root,
                articulated.bind,
                articulated.start,
                nx,
                nz,
                capped,
              )
            : fallRig(root, nx, nz, capped);
      st.down = true;
      st.peak = FLAT;
      // Nobody lies there for exactly as long as the next person.
      st.lie = !st.rig
        ? Math.max(st.lie, 1.4 + Math.min(2.2, total * 0.16))
        : typeof articulated === "object"
          ? 0.42
          : 0.6 + 0.8 * Math.random();
    } else {
      st.peak = Math.min(0.55, 0.12 + total * 0.1);
    }
    return st;
  }

  function pose(root: Object3D, st: Knock) {
    _axis.set(st.dirZ, 0, -st.dirX); // falls toward (dirX, dirZ)
    _tilt.setFromAxisAngle(_axis, st.tilt);
    _yaw.setFromAxisAngle(_up, st.yaw);
    root.quaternion.copy(_tilt.multiply(_yaw));
    // Lying on the ground: keep the torso above the surface.
    // Others (jump, walker grounding) rewrite y every frame; when nobody did
    // since our last pose, strip the lift we added ourselves first.
    const base =
      root.position.y === st.lastY
        ? root.position.y - st.lift
        : root.position.y;
    st.lift = Math.sin(st.tilt) * 0.13;
    root.position.y = st.lastY = base + st.lift;
  }

  function update(dt: number, clear?: (root: Object3D, next: XZ) => boolean) {
    if (!(dt > 0)) return;
    for (const [root, st] of states) {
      st.t += dt;
      const { rig } = st;
      rig?.travel(dt, st);
      // Slide with ground friction, vetted against the world.
      const speed = Math.hypot(st.vx, st.vz);
      if (speed > 0) {
        const loss =
          rig && !rig.settled
            ? 0
            : (st.down ? FRICTION.down : FRICTION.stand) * dt;
        const k = speed > loss ? (speed - loss) / speed : 0;
        st.vx *= k;
        st.vz *= k;
        const n = Math.max(1, Math.ceil((speed * dt) / 0.15));
        const h = dt / n;
        for (let i = 0; i < n; i++) {
          const p = root.position;
          _next.x = p.x + st.vx * h;
          _next.z = p.z + st.vz * h;
          if (!clear || clear(root, _next)) {
            p.x = _next.x;
            p.z = _next.z;
            continue;
          }
          // Slide along whatever stopped us: try each axis on its own.
          _next.x = p.x + st.vx * h;
          _next.z = p.z;
          if (clear(root, _next)) {
            p.x = _next.x;
            st.vz *= -0.2;
            continue;
          }
          _next.x = p.x;
          _next.z = p.z + st.vz * h;
          if (clear(root, _next)) {
            p.z = _next.z;
            st.vx *= -0.2;
            continue;
          }
          st.vx *= -0.2;
          st.vz *= -0.2;
          break;
        }
      }
      // Lean in quickly, then recover; a fall lies still before getting up.
      const moving = Math.hypot(st.vx, st.vz);
      if (st.down) {
        if (st.tilt < st.peak) st.tilt = Math.min(st.peak, st.tilt + dt * 5.5);
        else if (moving < 0.3 && !st.dead && (!rig || rig.settled)) {
          st.lie -= dt;
          if (st.lie <= 0) st.peak = 0;
        }
        if (st.peak === 0) {
          st.tilt = Math.max(
            0,
            st.tilt - dt * (rig ? FLAT / rig.riseTime : 2.1),
          );
          if (st.tilt === 0) st.down = false;
        }
      } else if (st.t < 0.12) {
        st.tilt += (st.peak - st.tilt) * Math.min(1, dt * 22);
      } else {
        st.tilt = Math.max(0, st.tilt - dt * 1.4);
      }
      if (rig) {
        rig.update(dt, st.peak === 0 ? st.tilt / FLAT : 1);
        st.yaw = root.rotation.y;
      } else pose(root, st);
      if (!st.down && st.tilt === 0 && moving < 0.05) {
        root.position.y -= st.lift; // 0 once upright
        st.rig?.restore();
        st.rig?.dispose();
        root.rotation.set(0, st.yaw, 0);
        states.delete(root);
      }
    }
  }

  return {
    hit,
    /** Told of every hit and its full speed, before anyone moves. */
    onHit(listener: typeof felt) {
      felt = listener;
    },
    update,
    state: (root: Object3D) => states.get(root),
    ground(root: Object3D) {
      const st = states.get(root);
      if (!st) return;
      if (root.position.y === st.lastY) root.position.y -= st.lift;
      st.lift = 0;
    },
    busy(root: Object3D) {
      const st = states.get(root);
      return !!st && (st.down || Math.hypot(st.vx, st.vz) > 1.1);
    },
    /** True once shot: they stay down until reset(). */
    dead: (root: Object3D) => !!states.get(root)?.dead,
    reset(root?: Object3D) {
      for (const [r, st] of states) {
        if (root && r !== root) continue;
        if (r.position.y === st.lastY) r.position.y -= st.lift;
        st.rig?.restore();
        st.rig?.dispose();
        r.rotation.set(0, st.yaw, 0);
        states.delete(r);
      }
    },
    get size() {
      return states.size;
    },
  };
}
