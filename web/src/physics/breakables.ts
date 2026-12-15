// Street furniture that gives way: lamp posts, stalls, benches, bins.
//
//   const breakables = createBreakables({ space, yards, scene });
//   breakables.strike(root, next, v)   a vehicle about to stand at `next`
//                                      moving at v: breaks what it can and
//                                      returns the velocity it has left
//   breakables.blast(x, y, z, reach, power)
//   breakables.hit(point, dir, power)  a bullet; returns the prop it hit
//   breakables.update(dt, focus)       draw the pieces, age them, mend what
//                                      was left far behind
//   breakables.reset()                 everything stands again
//
// A prop stands until a blow brings more momentum than its fixing holds
// (props.ts). What it takes to break the fixing and to get the pieces moving
// comes out of the vehicle, so a bin barely slows a taxi and a lamp post
// costs it 4 m/s. Blows that fall short leave it weaker.
//
// Broken, a prop stops blocking anyone (`broken`, read by every collision
// query), its instances leave the static scenery, and the same instances
// become rigid bodies in the world the vehicles crash in: a lamp topples over
// its foot and can land on the car, planks and crates scatter.

import * as T from "three";
import RAPIER, {
  GROUND,
  FRUIT,
  PARKED,
  PART,
  VEHICLE,
  WALL,
  groups,
} from "./rapier.ts";
import { applyImpulse, inverseMassAlong, massOf } from "./rigid.ts";
import type { RigidBody } from "./rigid.ts";
import type { Space } from "./space.ts";
import type { Part, Prop, Spec, Yard } from "./props.ts";
import { specOf } from "./props.ts";
import { createWreckage } from "../render/wreckage.ts";
import { damageVehicle } from "../vehicles/damage.ts";
import type { Point, Vehicle, XZ } from "../types/vehicles.ts";

const MAX_PIECES = 150; // bodies at once; the oldest go first
const LIFE = 75; // s a piece lies about
const FADE = 1.5; // s it takes to go
const CLEAR = 0.35; // s before pieces can touch vehicles: one is in the way
const BUMPER = 0.55; // m above the ground that vehicles strike at
const LAUNCHED = 0.55; // share of a prop's mass a vehicle has to shove along
const AWAY = 170, // m from the player at which broken props are put back,
  GONE = 45; // and s after they broke
const BULLET = 16; // N·s of wear per m/s of shot power
const BULLETPROOF = 1000; // N·s of hold that bullets make no difference to
const STILL = PART | GROUND | WALL,
  ALL = STILL | VEHICLE | PARKED | FRUIT;

export interface Velocity extends XZ {
  w: number; // rad/s of yaw
}
export interface Blow extends Velocity {
  loss: number; // m/s the vehicle lost
}
export interface Smash {
  prop: Prop;
  spec: Spec;
  x: number;
  y: number;
  z: number;
  nx: number; // the way the blow went
  nz: number;
  speed: number; // m/s the pieces left at
}

interface Piece {
  body: any;
  reach: number;
  prop: Prop;
  age: number;
  fading: number; // s left once it is on its way out
  striker: Vehicle | null;
  solid: boolean; // touches vehicles
  still: boolean; // drawn where it came to rest
  draw: { move(m: T.Matrix4): void; free(): void };
}

const _m = new T.Matrix4(),
  _inverse = new T.Matrix4(),
  _p = new T.Vector3(),
  _q = new T.Quaternion(),
  _s = new T.Vector3(),
  _box = new T.Box3(),
  _one = new T.Vector3(1, 1, 1),
  UP = new T.Vector3(0, 1, 0);

/** Where a capsule's axis comes closest to a prop's footprint, and how close. */
export function gapTo(
  prop: Prop,
  ax: number,
  az: number,
  bx: number,
  bz: number,
) {
  // Into the footprint's frame, where it is the box |u| < hw, |v| < hd.
  const c = Math.cos(prop.yaw),
    s = Math.sin(prop.yaw),
    hw = prop.w / 2,
    hd = prop.d / 2;
  const u0 = (ax - prop.x) * c - (az - prop.z) * s,
    v0 = (ax - prop.x) * s + (az - prop.z) * c,
    u1 = (bx - prop.x) * c - (bz - prop.z) * s,
    v1 = (bx - prop.x) * s + (bz - prop.z) * c;
  const at = (t: number) => {
    const u = u0 + (u1 - u0) * t,
      v = v0 + (v1 - v0) * t,
      pu = Math.max(-hw, Math.min(hw, u)),
      pv = Math.max(-hd, Math.min(hd, v));
    return { gap: Math.hypot(u - pu, v - pv), u, v, pu, pv };
  };
  // The distance to a convex shape has one minimum along a line.
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 18; i++) {
    const a = lo + (hi - lo) / 3,
      b = hi - (hi - lo) / 3;
    if (at(a).gap <= at(b).gap) hi = b;
    else lo = a;
  }
  const { gap, u, v, pu, pv } = at((lo + hi) / 2);
  // From the axis to the prop; null where the axis is inside it.
  const nu = pu - u,
    nv = pv - v,
    l = gap > 1e-4 ? gap : 0;
  return {
    gap,
    x: prop.x + pu * c + pv * s,
    z: prop.z - pu * s + pv * c,
    normal: l
      ? { x: (nu * c + nv * s) / l, z: (-nu * s + nv * c) / l }
      : (null as XZ | null),
  };
}

/** Split a prop's parts into at most n groups that lie close together. */
export function cluster(centres: T.Vector3[], n: number): number[] {
  if (n <= 1 || centres.length <= 1) return centres.map(() => 0);
  // Start from parts far from each other, then settle on their middles.
  const seeds = [centres[0].clone()];
  while (seeds.length < Math.min(n, centres.length)) {
    let best = 0,
      far = -1;
    centres.forEach((c, i) => {
      const d = Math.min(...seeds.map((s) => s.distanceToSquared(c)));
      if (d > far) [best, far] = [i, d];
    });
    if (far < 1e-4) break;
    seeds.push(centres[best].clone());
  }
  let of: number[] = [];
  for (let round = 0; round < 4; round++) {
    of = centres.map((c) => {
      let k = 0;
      for (let i = 1; i < seeds.length; i++)
        if (seeds[i].distanceToSquared(c) < seeds[k].distanceToSquared(c))
          k = i;
      return k;
    });
    seeds.forEach((s, k) => {
      const own = centres.filter((_, i) => of[i] === k);
      if (!own.length) return;
      s.set(0, 0, 0);
      for (const c of own) s.add(c);
      s.divideScalar(own.length);
    });
  }
  return of;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function createBreakables({
  space,
  yards,
  scene,
  onSmash = () => {},
  onMend = () => {},
}: {
  space: Space;
  yards: Yard[];
  scene: T.Object3D;
  onSmash?: (smash: Smash) => void;
  onMend?: (prop: Prop) => void;
}) {
  const wreckage = createWreckage(scene);
  const pieces: Piece[] = [];
  const broken = new Map<Prop, { yard: Yard; age: number }>();

  function around(
    x: number,
    z: number,
    r: number,
    fn: (prop: Prop, spec: Spec, yard: Yard) => void,
  ) {
    for (const yard of yards)
      yard.near(x - r, z - r, x + r, z + r, (prop) => {
        if (prop.broken) return;
        const spec = specOf(prop);
        if (spec) fn(prop, spec, yard);
      });
  }

  function remove(piece: Piece) {
    piece.draw.free();
    space.remove(piece);
  }

  // Take a prop out of the scenery and send its pieces off along `push`
  // (m/s at the point struck, y metres above its foot).
  function shatter(
    prop: Prop,
    spec: Spec,
    yard: Yard,
    push: T.Vector3,
    at: Point,
    striker: Vehicle | null,
  ) {
    const parts = yard.take(prop);
    prop.broken = true;
    broken.set(prop, { yard, age: 0 });
    space.terrain.drop(prop.x, prop.z, Math.hypot(prop.w, prop.d) / 2 + 0.4);
    const speed = push.length();
    onSmash({
      prop,
      spec,
      x: at.x,
      y: at.y,
      z: at.z,
      nx: speed ? push.x / speed : 0,
      nz: speed ? push.z / speed : 0,
      speed,
    });
    if (!parts.length) return; // out of sight: nothing was drawn
    // Work in the prop's own frame, where its boxes are straight.
    _q.setFromAxisAngle(UP, prop.yaw);
    const frame = new T.Matrix4().compose(
      _p.set(prop.x, prop.y, prop.z),
      _q,
      _one,
    );
    _inverse.copy(frame).invert();
    const boxes = parts.map(({ geometry, matrix }) => {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      return geometry
        .boundingBox!.clone()
        .applyMatrix4(_m.multiplyMatrices(_inverse, matrix));
    });
    const of = cluster(
      boxes.map((b) => b.getCenter(new T.Vector3())),
      spec.pieces,
    );
    const count = Math.max(...of) + 1;
    const groupsOf = Array.from({ length: count }, (_, k) =>
      parts.map((_, i) => i).filter((i) => of[i] === k),
    ).filter((g) => g.length);
    const sizes = groupsOf.map((g) => {
      const box = new T.Box3();
      for (const i of g) box.union(boxes[i]);
      const s = box.getSize(new T.Vector3());
      return { box, volume: Math.max(1e-4, s.x * s.y * s.z) };
    });
    const total = sizes.reduce((v, s) => v + s.volume, 0);
    groupsOf.forEach((g, k) =>
      launch(
        g.map((i) => parts[i]),
        sizes[k].box,
        Math.max(0.6, (spec.mass * sizes[k].volume) / total),
        frame,
        prop,
        spec,
        push,
        at,
        striker,
        groupsOf.length === 1,
      ),
    );
    while (pieces.length > MAX_PIECES) remove(pieces.shift()!);
  }

  function launch(
    parts: Part[],
    box: T.Box3,
    mass: number,
    frame: T.Matrix4,
    prop: Prop,
    spec: Spec,
    push: T.Vector3,
    at: Point,
    striker: Vehicle | null,
    whole: boolean,
  ) {
    const slabs = whole ? spec.slabs : undefined;
    // A long thin whole is light at the ends: model it part by part.
    const compound = whole && !slabs && parts.length > 1;
    const centre = slabs
      ? new T.Vector3(0, prop.h * 0.52, 0)
      : box.getCenter(new T.Vector3());
    const pose = new T.Matrix4().copy(frame).setPosition(0, 0, 0);
    _q.setFromRotationMatrix(pose);
    _p.copy(centre).applyMatrix4(frame);
    pose.copy(frame).setPosition(_p);
    const speed = push.length();
    const body = space.add(
      RAPIER.RigidBodyDesc.dynamic()
        .setRotation(_q)
        .setLinearDamping(0.05)
        .setAngularDamping(0.35)
        .setCcdEnabled(speed > 6),
      _p.x,
      _p.y,
      _p.z,
    );
    const shapes: [T.Vector3, T.Vector3, T.Quaternion][] = [];
    if (slabs)
      for (const [x, y, z, hx, hy, hz] of slabs)
        shapes.push([
          new T.Vector3(x, y, z).sub(centre),
          new T.Vector3(hx, hy, hz),
          new T.Quaternion(),
        ]);
    else if (compound) {
      _inverse.copy(pose).invert();
      for (const { geometry, matrix } of parts) {
        const p = new T.Vector3(),
          q = new T.Quaternion(),
          s = new T.Vector3();
        _m.multiplyMatrices(_inverse, matrix).decompose(p, q, s);
        _box.copy(geometry.boundingBox!);
        const half = _box
          .getSize(new T.Vector3())
          .multiply(s)
          .multiplyScalar(0.5);
        if (Math.max(half.x, half.y, half.z) < 0.12) continue; // trim
        p.add(_box.getCenter(_s).multiply(s).applyQuaternion(q));
        shapes.push([p, half, q]);
      }
    }
    if (!shapes.length)
      // Drawn in, so neighbours don't start out wedged into each other.
      shapes.push([
        new T.Vector3(),
        box.getSize(new T.Vector3()).multiplyScalar(0.45),
        new T.Quaternion(),
      ]);
    let reach = 0;
    const size = (h: T.Vector3) =>
      Math.max(h.x, 0.02) * Math.max(h.y, 0.02) * Math.max(h.z, 0.02);
    const volume = shapes.reduce((v, [, h]) => v + size(h), 0);
    for (const [p, h, q] of shapes) {
      reach = Math.max(reach, p.length() + h.length());
      space.world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          Math.max(h.x, 0.02),
          Math.max(h.y, 0.02),
          Math.max(h.z, 0.02),
        )
          .setTranslation(p.x, p.y, p.z)
          .setRotation(q)
          .setMass((mass * size(h)) / volume)
          .setFriction(spec.stuff === "metal" ? 0.45 : 0.6)
          .setRestitution(spec.stuff === "plastic" ? 0.3 : 0.12)
          .setCollisionGroups(groups(PART, STILL)),
        body,
      );
    }
    if (whole) {
      // Struck low down, it is knocked off its feet and comes down behind.
      const rise = at.y - (prop.y + centre.y),
        along = Math.max(reach * reach * 0.36, 0.02),
        kick = mass / (1 + (rise * rise) / along);
      body.applyImpulseAtPoint(
        {
          x: push.x * kick,
          y: push.y * kick + mass * Math.min(1.2, speed * 0.08),
          z: push.z * kick,
        },
        {
          x: at.x - space.origin.x,
          y: at.y,
          z: at.z - space.origin.z,
        },
        true,
      );
    } else {
      // What was hit leads; the rest is dragged along and thrown outward.
      const dx = _p.x - at.x,
        dy = _p.y - at.y,
        dz = _p.z - at.z,
        away = Math.hypot(dx, dy, dz) || 1,
        lead = rand(0.75, 1.15) / (1 + 0.35 * away),
        out = 0.22 * speed * Math.random();
      body.setLinvel(
        {
          x: push.x * lead + (dx / away) * out + rand(-0.3, 0.3),
          y: push.y * lead + Math.min(4, 0.16 * speed) * Math.random() + 0.2,
          z: push.z * lead + (dz / away) * out + rand(-0.3, 0.3),
        },
        true,
      );
      const spin = Math.min(9, 0.6 * speed);
      body.setAngvel(
        { x: rand(-spin, spin), y: rand(-spin, spin), z: rand(-spin, spin) },
        true,
      );
    }
    const piece: Piece = {
      body,
      reach,
      prop,
      age: 0,
      fading: 0,
      striker,
      solid: false,
      still: false,
      draw: wreckage.add(parts, pose),
    };
    pieces.push(piece);
    space.loose.add(piece);
  }

  // Off the vehicle that broke it loose, pieces can touch every vehicle.
  function solidify(piece: Piece) {
    const car = piece.striker;
    if (piece.age < CLEAR) return;
    if (car && piece.age < 2.5) {
      space.at(piece.body, _p);
      const { half = 1.19, halfWidth = 0.94 } = car.userData;
      const dx = _p.x - car.position.x,
        dz = _p.z - car.position.z,
        s = Math.sin(car.rotation.y),
        c = Math.cos(car.rotation.y);
      const r = Math.min(piece.reach, 0.6);
      if (
        Math.abs(dx * c - dz * s) < halfWidth + r &&
        Math.abs(dx * s + dz * c) < half + halfWidth + r &&
        _p.y < car.position.y + (car.userData.height ?? 1.6) + 0.1
      )
        return;
    }
    piece.solid = true;
    piece.striker = null;
    for (let i = 0; i < piece.body.numColliders(); i++)
      piece.body.collider(i).setCollisionGroups(groups(PART, ALL));
  }

  function mend(prop: Prop, yard: Yard) {
    broken.delete(prop);
    prop.broken = false;
    prop.worn = 0;
    space.terrain.drop(prop.x, prop.z, Math.hypot(prop.w, prop.d) / 2 + 0.4);
    yard.mend(prop);
    onMend(prop);
  }

  const self: RigidBody = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    w: 0,
    invMass: 0,
    invInertia: 0,
  };

  return {
    pieces,
    /** Props lying in pieces now. */
    get broken() {
      return broken.size;
    },
    /**
     * `root` is about to stand at `next`, turned as it is now and moving at
     * `v`. Break what stands in its way, if it hits hard enough. Returns the
     * velocity it goes on with, or null when nothing gave.
     */
    strike(root: Vehicle, next: Point, v: Velocity): Blow | null {
      const m = massOf(root),
        yaw = root.rotation.y,
        fx = -Math.sin(yaw) * m.half,
        fz = -Math.cos(yaw) * m.half;
      const before = { x: v.x, z: v.z };
      let gave = false;
      self.x = next.x;
      self.z = next.z;
      self.vx = v.x;
      self.vz = v.z;
      self.w = v.w;
      self.invMass = 1 / m.mass;
      self.invInertia = 1 / m.inertia;
      around(next.x, next.z, m.half + m.radius + 0.1, (prop, spec, yard) => {
        if (next.y > prop.y + prop.h || next.y < prop.y - 1.5) return;
        const at = gapTo(
          prop,
          next.x - fx,
          next.z - fz,
          next.x + fx,
          next.z + fz,
        );
        if (at.gap > m.radius + 0.06) return;
        const pace = Math.hypot(self.vx, self.vz);
        const n =
          at.normal ?? (pace ? { x: self.vx / pace, z: self.vz / pace } : null);
        if (!n) return;
        const rx = at.x - self.x,
          rz = at.z - self.z;
        const closing =
          (self.vx + self.w * rz) * n.x + (self.vz - self.w * rx) * n.z;
        if (closing < 0.5) return;
        const heft = 1 / inverseMassAlong(self, rx, rz, n.x, n.z),
          momentum = heft * closing,
          hold = spec.hold * (1 - 0.8 * (prop.worn ?? 0));
        if (momentum <= hold) {
          if (momentum > 0.3 * spec.hold)
            prop.worn = Math.min(
              1,
              (prop.worn ?? 0) + 0.4 * (momentum / spec.hold) ** 2,
            );
          return;
        }
        // The fixing takes its share, then the prop is shoved up to speed.
        const left = closing - hold / heft,
          load = spec.mass * LAUNCHED,
          shove = (left * heft * load) / (heft + load),
          impulse = hold + shove;
        applyImpulse(self, -n.x * impulse, -n.z * impulse, rx, rz);
        const speed = (shove / load) * 1.08,
          y = Math.min(
            Math.max(next.y, prop.y) + BUMPER,
            prop.y + prop.h * 0.8,
          );
        // Half along the blow, half along the way the vehicle is going.
        const go = new T.Vector3(n.x, 0, n.z);
        if (pace)
          go.add(_s.set(before.x / pace, 0, before.z / pace)).normalize();
        shatter(
          prop,
          spec,
          yard,
          go.multiplyScalar(speed),
          { x: at.x, y, z: at.z },
          root,
        );
        gave = true;
        // A post bites into the bodywork deeper than a crate does.
        const narrow = Math.max(prop.w, prop.d) < 0.5 ? 1.5 : 1;
        damageVehicle(
          root,
          (impulse / m.mass) * narrow,
          -n.x,
          -n.z,
          at.x,
          at.z,
        );
      });
      if (!gave) return null;
      return {
        x: self.vx,
        z: self.vz,
        w: self.w,
        loss: Math.hypot(self.vx - before.x, self.vz - before.z),
      };
    },
    /** An explosion: `power` in N·s on a square metre close by. */
    blast(x: number, y: number, z: number, reach: number, power: number) {
      const hit: (() => void)[] = [];
      around(x, z, reach, (prop, spec, yard) => {
        const at = gapTo(prop, x, z, x, z);
        if (at.gap >= reach || Math.abs(prop.y - y) > reach) return;
        const face = Math.min(
            3,
            Math.max(0.35, prop.w * Math.min(2.4, prop.h)),
          ),
          impulse = power * (1 - at.gap / reach) ** 2 * face;
        const hold = spec.hold * (1 - 0.8 * (prop.worn ?? 0));
        if (impulse <= hold) return;
        const n = at.normal ?? { x: rand(-1, 1), z: rand(-1, 1) };
        const speed = Math.min(16, 2 + (impulse - hold) / spec.mass);
        hit.push(() =>
          shatter(
            prop,
            spec,
            yard,
            new T.Vector3(n.x * speed, speed * 0.45, n.z * speed),
            { x: at.x, y: prop.y + Math.min(1, prop.h / 2), z: at.z },
            null,
          ),
        );
      });
      for (const go of hit) go();
      return hit.length;
    },
    /** A bullet landed at `point`. Returns the prop it hit, if any. */
    hit(point: Point, dir: T.Vector3, power: number): Prop | null {
      let struck: Prop | null = null;
      around(point.x, point.z, 0.4, (prop, spec, yard) => {
        if (struck) return;
        if (point.y < prop.y - 0.1 || point.y > prop.y + prop.h + 0.2) return;
        if (gapTo(prop, point.x, point.z, point.x, point.z).gap > 0.25) return;
        struck = prop;
        if (spec.hold > BULLETPROOF) return;
        prop.worn = Math.min(
          1,
          (prop.worn ?? 0) + (BULLET * power) / spec.hold,
        );
        if (prop.worn < 1) return;
        shatter(
          prop,
          spec,
          yard,
          dir.clone().setLength(1.5 + 60 / (spec.mass + 20)),
          point,
          null,
        );
      });
      return struck;
    },
    update(dt: number, focus: XZ | null = null) {
      if (!(dt > 0)) return;
      for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i];
        piece.age += dt;
        if (!piece.solid) solidify(piece);
        if (piece.fading) piece.fading -= dt;
        else if (piece.age > LIFE) piece.fading = FADE;
        if (piece.fading < 0) {
          remove(piece);
          pieces.splice(i, 1);
          continue;
        }
        const asleep = piece.body.isSleeping();
        if (asleep && piece.still && !piece.fading) continue;
        piece.still = asleep;
        space.at(piece.body, _p);
        _q.copy(piece.body.rotation());
        _s.setScalar(piece.fading ? Math.max(0.01, piece.fading / FADE) : 1);
        piece.draw.move(_m.compose(_p, _q, _s));
      }
      wreckage.flush();
      for (const [prop, record] of broken) {
        record.age += dt;
        if (
          !focus ||
          record.age < GONE ||
          Math.hypot(prop.x - focus.x, prop.z - focus.z) < AWAY
        )
          continue;
        mend(prop, record.yard);
      }
    },
    reset() {
      for (const piece of pieces) remove(piece);
      pieces.length = 0;
      wreckage.flush();
      for (const [prop, { yard }] of broken) mend(prop, yard);
    },
  };
}
