// Street furniture that gives way: lamp posts, stalls, benches, bins, trees.
//
//   const breakables = createBreakables({ space, yards, scene });
//   breakables.strike(root, next, v)   a vehicle about to stand at `next`
//                                      moving at v: breaks what it can and
//                                      returns the velocity it has left
//   breakables.blast(x, y, z, reach, power)
//   breakables.hit(point, dir, power)  a bullet; returns the prop it hit
//   breakables.spill(point, normal, speed, lumps, { wide, low, high })
//                                      brick out of a wall, stock off shelves
//                                      (gameplay/shop-goods.ts), from that
//                                      far along and above the point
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
// its foot and can land on the car, planks and crates scatter. A tree snaps
// off above its stump.
//
// Breaking goes on from there. What comes down on something weaker breaks
// that too, pieces that land hard come apart further, and a holed gas
// cylinder goes up a moment later (onBurst).

import * as T from "three";
import type {
  RigidBody as RapierBody,
  Cuboid,
} from "@dimforge/rapier3d-compat";
import RAPIER, {
  GROUND,
  FRUIT,
  PARKED,
  PART,
  FALLEN,
  VEHICLE,
  WALL,
  groups,
} from "./rapier.ts";
import { applyImpulse, inverseMassAlong, massOf } from "./rigid.ts";
import type { RigidBody } from "./rigid.ts";
import type { Space } from "./space.ts";
import type { Part, Prop, Spec, Yard } from "./props.ts";
import { isPole, isTree, specOf } from "./props.ts";
import { FLOAT } from "./buoyancy.ts";
import { createWreckage } from "../render/wreckage.ts";
import { rubble } from "../render/rubble.ts";
import type { Shape } from "../render/rubble.ts";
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
const FELLS = 12, // kg and
  SWING = 2.5, // m/s a piece needs to break what it lands on
  BITE = 0.5; // share of its mass behind one end of it
const CRACK = {
  wood: 5,
  plastic: 7,
  metal: 10,
  stone: Infinity,
  glass: Infinity,
}; // m/s lost
// at once that pulls a piece apart
const DOWN = 2; // s a tree takes to come down
const SLOW = 3; // m/s below which a post tips over rather than flies
const THUD = 60; // kg: what lands with a thud
const WICK = [0.05, 0.5]; // s from a holed cylinder to its blast
const HOLED = 6; // m/s a vehicle has to send it off at to hole it
const BULLET = 16; // N·s of wear per m/s of shot power
const BULLETPROOF = 1000; // N·s of hold that bullets make no difference to
const STILL = PART | GROUND | WALL,
  ALL = STILL | VEHICLE | FALLEN | PARKED | FRUIT;

export interface Velocity extends XZ {
  w: number; // rad/s of yaw
}
export interface Blow extends Velocity {
  loss: number; // m/s the vehicle lost
}
/** What broke it: a vehicle, a shot, a blast or something falling on it. */
export type Cause = "vehicle" | "bullet" | "blast" | "debris";
export interface Smash {
  cause: Cause;
  prop: Prop;
  spec: Spec;
  x: number;
  y: number;
  z: number;
  nx: number; // the way the blow went
  nz: number;
  speed: number; // m/s the pieces left at
}

/** A piece coming apart, or a heavy one landing. */
export interface Crack extends Point {
  stuff: Spec["stuff"];
  speed: number; // m/s lost
  mass: number;
  tree: boolean;
  pole: boolean;
}

interface Piece {
  body: RapierBody;
  reach: number;
  float: number;
  mass: number;
  spec: Spec;
  prop: Prop | null; // null for masonry
  parts: Part[]; // placed on the body
  life: number; // s
  was: T.Vector3; // its velocity a frame ago
  age: number;
  fading: number; // s left once it is on its way out
  striker: Vehicle | null;
  solid: boolean; // touches vehicles
  still: boolean; // drawn where it came to rest
  landed: boolean; // heard coming down
  foot: RapierBody | null; // what a falling trunk still hangs on to
  draw: { move(m: T.Matrix4): void; free(): void };
}

const _m = new T.Matrix4(),
  _inverse = new T.Matrix4(),
  _p = new T.Vector3(),
  _q = new T.Quaternion(),
  _s = new T.Vector3(),
  _box = new T.Box3(),
  _v = new T.Vector3(),
  _w = new T.Vector3(),
  _end = new T.Vector3(),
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
/** Something out of a wall or off a shelf: its size in m, its mass in kg. */
export interface Lump {
  shape: Shape;
  size: [x: number, y: number, z: number];
  mass: number;
  tint: T.Color;
  stuff: Spec["stuff"];
}
const loose = (round: boolean) => {
  const spec = (stuff: Spec["stuff"]): Spec => ({
    mass: 0,
    hold: 0,
    pieces: 1,
    stuff,
    round,
  });
  return {
    metal: spec("metal"),
    wood: spec("wood"),
    plastic: spec("plastic"),
    stone: spec("stone"),
    glass: spec("glass"),
  };
};
const LOOSE = loose(false),
  ROUND = loose(true);
const holdOf = (prop: Prop, spec: Spec) =>
  spec.hold * (1 - 0.8 * (prop.worn ?? 0));

export function createBreakables({
  space,
  yards,
  scene,
  onGive = () => {},
  onSmash = () => {},
  onMend = () => {},
  onCrack = () => {},
  onBurst = () => {},
}: {
  space: Space;
  yards: Yard[];
  scene: T.Object3D;
  /** About to come apart, at `push` m/s: what stands on it leaves first. */
  onGive?: (prop: Prop, push: XZ) => void;
  onSmash?: (smash: Smash) => void;
  onMend?: (prop: Prop) => void;
  onCrack?: (crack: Crack) => void;
  onBurst?: (at: Point) => void;
}) {
  const wreckage = createWreckage(scene),
    { lumps, stump } = rubble();
  for (const lump of Object.values(lumps))
    wreckage.stock({ ...lump, color: new T.Color() });
  wreckage.stock({ ...stump, color: null });
  const pieces: Piece[] = [];
  const broken = new Map<
    Prop,
    { yard: Yard; age: number; stump: Piece["draw"] | null }
  >();
  const wicks: { left: number; at: Point }[] = [];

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

  function unhinge(piece: Piece) {
    if (!piece.foot) return;
    space.world.removeRigidBody(piece.foot);
    piece.foot = null;
    // Its branches dig in where it lands.
    piece.body.setAngularDamping(3);
    piece.body.setLinearDamping(0.8);
  }
  function remove(piece: Piece) {
    piece.draw.free();
    unhinge(piece);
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
    cause: Cause,
  ) {
    prop.broken = true;
    onGive(prop, push);
    const parts = yard.take(prop);
    const record = { yard, age: 0, stump: null as Piece["draw"] | null };
    broken.set(prop, record);
    space.terrain.drop(prop.x, prop.z, Math.hypot(prop.w, prop.d) / 2 + 0.4);
    const speed = push.length();
    if (spec.fuel && (cause !== "vehicle" || speed > HOLED))
      wicks.push({
        left: rand(WICK[0], WICK[1]),
        at: { x: prop.x, y: prop.y + 0.4, z: prop.z },
      });
    onSmash({
      cause,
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
    if (spec.stump) {
      const high = rand(0.35, 0.6);
      record.stump = wreckage.add(
        [
          {
            ...stump,
            color: null,
            matrix: new T.Matrix4().multiplyMatrices(
              frame,
              _m
                .makeRotationY(rand(0, 6.28))
                .scale(_s.set(spec.stump, high, spec.stump)),
            ),
          },
        ],
        frame,
      );
    }
    _inverse.copy(frame).invert();
    for (const part of parts) part.matrix.premultiply(_inverse);
    const groupsOf = apart(parts, spec.pieces),
      total = groupsOf.reduce((v, g) => v + g.volume, 0),
      whole = groupsOf.length === 1;
    for (const { parts: own, box, volume } of groupsOf) {
      const piece = add(
        own,
        box,
        Math.max(0.6, (spec.mass * volume) / total),
        frame,
        spec,
        prop,
        whole,
        speed > 6,
      );
      piece.striker = striker;
      if (whole) topple(piece, push, at);
      else scatter(piece, push, at);
    }
    thin();
  }

  // Sort parts placed in one frame into at most n groups that lie together.
  function apart(parts: Part[], n: number) {
    const boxes = parts.map(({ geometry, matrix }) => {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      return geometry.boundingBox!.clone().applyMatrix4(matrix);
    });
    const of = cluster(
      boxes.map((b) => b.getCenter(new T.Vector3())),
      n,
    );
    return Array.from({ length: Math.max(...of) + 1 }, (_, k) => {
      const box = new T.Box3(),
        own = parts.filter((_, i) => of[i] === k);
      boxes.forEach((b, i) => {
        if (of[i] === k) box.union(b);
      });
      const s = box.getSize(new T.Vector3());
      return { parts: own, box, volume: Math.max(1e-4, s.x * s.y * s.z) };
    }).filter((g) => g.parts.length);
  }

  const thin = () => {
    while (pieces.length > MAX_PIECES) remove(pieces.shift()!);
  };

  // A body for some parts placed in `frame`, which they fill `box` of.
  function add(
    parts: Part[],
    box: T.Box3,
    mass: number,
    frame: T.Matrix4,
    spec: Spec,
    prop: Prop | null,
    whole: boolean,
    fast: boolean,
  ): Piece {
    const slabs = whole ? spec.slabs : undefined;
    // A long thin whole is light at the ends: model it part by part.
    const compound = whole && !slabs && parts.length > 1;
    const centre = slabs
      ? new T.Vector3(0, prop!.h * 0.52, 0)
      : box.getCenter(new T.Vector3());
    const local = parts.map((part) => ({
      ...part,
      matrix: part.matrix
        .clone()
        .premultiply(_m.makeTranslation(-centre.x, -centre.y, -centre.z)),
    }));
    _q.setFromRotationMatrix(frame);
    _p.copy(centre).applyMatrix4(frame);
    const pose = new T.Matrix4().compose(_p, _q, _one);
    const body = space.add(
      RAPIER.RigidBodyDesc.dynamic()
        .setRotation(_q)
        .setLinearDamping(0.05)
        // Branches catch the air and the ground.
        .setAngularDamping(spec.stump ? 0.6 : spec.round ? 1.1 : 0.35)
        .setCcdEnabled(fast),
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
    else if (compound)
      for (const { geometry, matrix } of local) {
        const p = new T.Vector3(),
          q = new T.Quaternion(),
          s = new T.Vector3();
        matrix.decompose(p, q, s);
        _box.copy(geometry.boundingBox!);
        const half = _box
          .getSize(new T.Vector3())
          .multiply(s)
          .multiplyScalar(0.5);
        if (Math.max(half.x, half.y, half.z) < 0.12) continue; // trim
        p.add(_box.getCenter(_s).multiply(s).applyQuaternion(q));
        shapes.push([p, half, q]);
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
        (spec.round
          ? RAPIER.ColliderDesc.ball(size(h) ** (1 / 3) / 0.9)
          : RAPIER.ColliderDesc.cuboid(
              Math.max(h.x, 0.02),
              Math.max(h.y, 0.02),
              Math.max(h.z, 0.02),
            )
        )
          .setTranslation(p.x, p.y, p.z)
          .setRotation(q)
          .setMass((mass * size(h)) / volume)
          .setFriction(spec.stuff === "metal" ? 0.45 : spec.stump ? 0.9 : 0.6)
          .setRestitution(spec.stuff === "plastic" ? 0.3 : 0.12)
          .setCollisionGroups(groups(PART, STILL)),
        body,
      );
    }
    const piece: Piece = {
      body,
      reach,
      float: spec.stump ? 0.72 : FLOAT[spec.stuff],
      mass,
      spec,
      prop,
      parts: local,
      life: LIFE,
      was: new T.Vector3(),
      age: 0,
      fading: 0,
      striker: null,
      solid: false,
      still: false,
      landed: mass < THUD,
      foot: null,
      draw: wreckage.add(
        local.map((part) => ({
          ...part,
          matrix: new T.Matrix4().multiplyMatrices(pose, part.matrix),
        })),
        pose,
      ),
    };
    pieces.push(piece);
    space.loose.add(piece);
    return piece;
  }

  // Which way a trunk goes over: ahead and to the side it was hit off centre,
  // or the nearest to that without a wall or a post to come to rest against.
  function wayDown({ x, z, h }: Prop, way: number, at: Point) {
    const off = Math.cos(way) * (z - at.z) - Math.sin(way) * (x - at.x),
      side = off < 0 ? -1 : 1;
    let best = way,
      least = Infinity;
    for (const bend of [0.9, 0.5, 1.4, -0.9, -1.4, 0]) {
      const turn = side * bend;
      let blocked = 0.1 * Math.abs(bend - 0.9);
      for (const far of [0.15, 0.3, 0.45, 0.6])
        if (
          !space.clear?.(
            x + Math.cos(way + turn) * far * h,
            z + Math.sin(way + turn) * far * h,
            0.3,
            space.ground(x, z) + 1.5,
          )
        )
          blocked++;
      if (blocked < least) [best, least] = [way + turn, blocked];
    }
    return best;
  }

  // A trunk tears through slowly and swings down about its stump. A post
  // struck hard low down is knocked off its feet and comes down behind.
  function topple(piece: Piece, push: T.Vector3, at: Point) {
    const { body, reach, mass, spec, prop } = piece;
    space.at(body, _p);
    const pace = Math.hypot(push.x, push.z),
      high = prop ? prop.h : 0;
    if (high > 2.5 && pace && (spec.stump || pace < SLOW)) {
      let way = Math.atan2(push.z, push.x);
      if (spec.stump) {
        way = wayDown(prop!, way, at);
        const foot = space.add(
          RAPIER.RigidBodyDesc.fixed(),
          prop!.x,
          prop!.y + 0.3,
          prop!.z,
        );
        space.world.createImpulseJoint(
          RAPIER.JointData.spherical(
            { x: 0, y: 0, z: 0 },
            { x: 0, y: prop!.y + 0.3 - _p.y, z: 0 },
          ),
          foot,
          body,
          true,
        );
        piece.foot = foot;
        // Nothing small stops it on its way down.
        for (let i = 0; i < body.numColliders(); i++)
          body.collider(i).setCollisionGroups(groups(PART, GROUND | WALL));
      }
      const turn = Math.min(1.6, (4.5 + 0.8 * pace) / high),
        along = turn * (_p.y - prop!.y) + (spec.stump ? 0 : 0.6) * pace,
        x = Math.cos(way),
        z = Math.sin(way);
      body.setLinvel({ x: x * along, y: 0.4, z: z * along }, true);
      body.setAngvel({ x: z * turn, y: rand(-0.3, 0.3), z: -x * turn }, true);
      return;
    }
    const rise = at.y - _p.y,
      along = Math.max(reach * reach * 0.36, 0.02),
      kick = mass / (1 + (rise * rise) / along);
    body.applyImpulseAtPoint(
      {
        x: push.x * kick,
        y: push.y * kick + mass * Math.min(1.2, push.length() * 0.08),
        z: push.z * kick,
      },
      { x: at.x - space.origin.x, y: at.y, z: at.z - space.origin.z },
      true,
    );
  }

  // What was hit leads; the rest is dragged along and thrown outward.
  function scatter({ body }: Piece, push: T.Vector3, at: Point) {
    space.at(body, _p);
    const speed = push.length(),
      dx = _p.x - at.x,
      dy = _p.y - at.y,
      dz = _p.z - at.z,
      away = Math.hypot(dx, dy, dz) || 1,
      lead = rand(0.75, 1.15) / (1 + 0.35 * away),
      out = 0.22 * speed * Math.random(),
      spin = Math.min(9, 0.6 * speed);
    body.setLinvel(
      {
        x: push.x * lead + (dx / away) * out + rand(-0.3, 0.3),
        y: push.y * lead + Math.min(4, 0.16 * speed) * Math.random() + 0.2,
        z: push.z * lead + (dz / away) * out + rand(-0.3, 0.3),
      },
      true,
    );
    body.setAngvel(
      { x: rand(-spin, spin), y: rand(-spin, spin), z: rand(-spin, spin) },
      true,
    );
  }

  function tell({ body, spec, mass, prop }: Piece, speed: number) {
    space.at(body, _p);
    onCrack({
      x: _p.x,
      y: _p.y,
      z: _p.z,
      stuff: spec.stuff,
      speed,
      mass,
      tree: !!prop && isTree(prop),
      pole: isPole(spec),
    });
  }

  // Stopped too hard, a piece comes apart along its joints.
  function split(piece: Piece, jolt: number) {
    const { body, parts, spec, prop } = piece;
    space.at(body, _p);
    _q.copy(body.rotation());
    const frame = new T.Matrix4().compose(_p, _q, _one),
      from = _p.clone(),
      v = new T.Vector3().copy(body.linvel()),
      w = new T.Vector3().copy(body.angvel());
    const groupsOf = apart(parts, jolt > 1.6 * CRACK[spec.stuff] ? 3 : 2);
    if (groupsOf.length < 2) return;
    const total = groupsOf.reduce((sum, g) => sum + g.volume, 0);
    for (const { parts: own, box, volume } of groupsOf) {
      const part = add(
        own,
        box,
        Math.max(0.4, (piece.mass * volume) / total),
        frame,
        spec,
        prop,
        false,
        false,
      );
      part.life = piece.life - piece.age;
      space.at(part.body, _p);
      _end.copy(_p).sub(from);
      const out = (0.12 * jolt) / (_end.length() || 1);
      _v.crossVectors(w, _end).add(v).addScaledVector(_end, out);
      part.body.setLinvel(_v, true);
      part.body.setAngvel(w, true);
      part.was.copy(_v);
    }
    tell(piece, jolt);
    const at = pieces.indexOf(piece);
    if (at >= 0) pieces.splice(at, 1);
    remove(piece);
  }

  // A lamp post or a tree coming down on something, a plank flung at it:
  // whatever is too weak for the blow breaks in turn.
  function crush(piece: Piece) {
    const { body, mass } = piece;
    const v = body.linvel(),
      w = body.angvel(),
      fastest =
        Math.hypot(v.x, v.y, v.z) +
        Math.hypot(w.x, w.y, w.z) * Math.max(0.3, piece.reach);
    if (fastest < SWING) return;
    space.at(body, _p);
    for (let i = 0; i < body.numColliders(); i++) {
      const collider = body.collider(i),
        half = (collider.shape as Cuboid).halfExtents,
        c = collider.translation(),
        long =
          half.y >= half.x && half.y >= half.z
            ? "y"
            : half.x > half.z
              ? "x"
              : "z",
        // A point every 80 cm along it.
        n = 1 + 2 * Math.ceil(half[long] / 0.8 - 0.5);
      _q.copy(collider.rotation());
      for (let k = 0; k < n; k++) {
        _end.set(0, 0, 0);
        if (n > 1) _end[long] = ((2 * k) / (n - 1) - 1) * 0.95 * half[long];
        _end
          .applyQuaternion(_q)
          .add(_s.set(c.x + space.origin.x, c.y, c.z + space.origin.z));
        _v.copy(_end).sub(_p);
        _v.crossVectors(_w.copy(w), _v).add(v);
        const speed = _v.length();
        if (speed < SWING) continue;
        const { x, y, z } = _end,
          thick = Math.min(half.x, half.y, half.z);
        around(x, z, thick + 0.3, (prop, spec, yard) => {
          if (prop === piece.prop) return;
          if (y > prop.y + prop.h + thick + 0.15 || y < prop.y) return;
          if (gapTo(prop, x, z, x, z).gap > thick + 0.15) return;
          const hold = holdOf(prop, spec),
            blow = BITE * mass * speed;
          if (blow <= hold) return;
          const left = (blow - hold) / (BITE * mass + spec.mass);
          const go = new T.Vector3(_v.x, 0.2 * speed, _v.z)
            .multiplyScalar(left / speed)
            .clampLength(1, 12);
          felled.push(() => {
            if (prop.broken) return;
            shatter(prop, spec, yard, go, { x, y, z }, null, "debris");
            if (!space.loose.has(piece)) return; // thinned out meanwhile
            // It took the sting out of the blow.
            const keep = 1 - Math.min(0.8, hold / blow),
              now = body.linvel();
            body.setLinvel(
              { x: now.x * keep, y: now.y * keep, z: now.z * keep },
              true,
            );
          });
        });
      }
    }
  }
  // Seen to once the round of pieces is over: both change the list.
  const felled: (() => void)[] = [],
    cracked: [Piece, number][] = [];

  // Off the vehicle that broke it loose, pieces can touch every vehicle.
  function solidify(piece: Piece) {
    const car = piece.striker;
    if (piece.age < CLEAR) return;
    const tree = piece.spec.stump ? piece.prop : null;
    // A tree may land on cars, but lets the one that felled it pass first.
    if (tree && piece.age < DOWN) {
      if (
        !car ||
        Math.hypot(car.position.x - tree.x, car.position.z - tree.z) >
          tree.h + 2
      )
        piece.body.collider(1)?.setCollisionGroups(groups(PART, ALL));
      return;
    }
    if (car && piece.age < (tree ? 8 : 2.5)) {
      space.at(piece.body, _p);
      const { half = 1.19, halfWidth = 0.94 } = car.userData;
      const dx = _p.x - car.position.x,
        dz = _p.z - car.position.z,
        s = Math.sin(car.rotation.y),
        c = Math.cos(car.rotation.y);
      const r = Math.min(piece.reach, tree ? 0.6 * tree.h : 0.6);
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
    broken.get(prop)?.stump?.free();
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
          hold = holdOf(prop, spec);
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
          "vehicle",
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
        const hold = holdOf(prop, spec);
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
            "blast",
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
          "bullet",
        );
      });
      return struck;
    },
    /**
     * Chunks of a wall fly off `point` the way its surface faces. `size` is
     * that of the largest, in metres.
     */
    spill(
      point: Point,
      normal: T.Vector3,
      speed: number,
      list: Lump[],
      { wide, low, high }: { wide: number; low: number; high: number },
    ) {
      _w.set(-normal.z, 0, normal.x);
      for (const { shape, size, mass, tint, stuff } of list) {
        const [x, y, z] = size,
          out = 0.5 * Math.max(x, y, z) + 0.05,
          along = rand(-wide, wide),
          scale = new T.Matrix4().makeScale(x, y, z);
        const frame = new T.Matrix4().compose(
          _p
            .copy(point as T.Vector3)
            .addScaledVector(normal, out)
            .addScaledVector(_w, along)
            .setY(point.y + rand(low, high)),
          // Long things come out lengthways along the wall.
          _q.setFromEuler(
            x > 0.4
              ? new T.Euler(
                  rand(-0.5, 0.5),
                  Math.atan2(normal.x, normal.z) + rand(-0.4, 0.4),
                  rand(-0.5, 0.5),
                )
              : new T.Euler(rand(0, 6.28), rand(0, 6.28), rand(0, 6.28)),
          ),
          _one,
        );
        const piece = add(
          [{ ...lumps[shape], matrix: scale, color: tint }],
          new T.Box3().setFromCenterAndSize(
            new T.Vector3(),
            new T.Vector3(x, shape === "chunk" ? 0.7 * y : y, z),
          ),
          Math.max(0.3, mass),
          frame,
          (shape === "ball" ? ROUND : LOOSE)[stuff],
          null,
          false,
          false,
        );
        piece.life = rand(26, 40);
        // Some of it only drops.
        const away = speed * 0.5 * Math.random() ** 1.6;
        piece.body.setLinvel(
          {
            x: normal.x * away + _w.x * rand(-1.5, 1.5),
            y: rand(0.3, 2.2),
            z: normal.z * away + _w.z * rand(-1.5, 1.5),
          },
          true,
        );
        const spin = x > 0.4 ? 2 : 8;
        piece.body.setAngvel(
          { x: rand(-spin, spin), y: rand(-spin, spin), z: rand(-spin, spin) },
          true,
        );
        piece.was.copy(piece.body.linvel());
      }
      thin();
    },
    update(dt: number, focus: XZ | null = null) {
      if (!(dt > 0)) return;
      for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i];
        piece.age += dt;
        if (!piece.solid) solidify(piece);
        if (piece.fading) piece.fading -= dt;
        else if (piece.age > piece.life) piece.fading = FADE;
        if (piece.fading < 0) {
          remove(piece);
          pieces.splice(i, 1);
          continue;
        }
        const asleep = piece.body.isSleeping();
        if (asleep && piece.still && !piece.fading) continue;
        piece.still = asleep;
        if (!asleep) {
          const v = piece.body.linvel(),
            jolt = piece.was.distanceTo(v as T.Vector3);
          piece.was.copy(v);
          if (piece.foot) {
            const { x, z } = piece.body.rotation();
            // cos of its tilt; it tears loose close to the ground
            if (1 - 2 * (x * x + z * z) < 0.16 || piece.age > 1.6 * DOWN)
              unhinge(piece);
          }
          if (
            piece.age > 0.15 &&
            piece.parts.length > 1 &&
            !piece.spec.stump &&
            jolt > CRACK[piece.spec.stuff]
          )
            cracked.push([piece, jolt]);
          else if (piece.mass >= FELLS) crush(piece);
          if (!piece.landed && piece.age > 0.4 && jolt > 1.6) {
            piece.landed = true;
            tell(piece, jolt);
          }
        }
        space.at(piece.body, _p);
        _q.copy(piece.body.rotation());
        _s.setScalar(piece.fading ? Math.max(0.01, piece.fading / FADE) : 1);
        piece.draw.move(_m.compose(_p, _q, _s));
      }
      for (const [piece, jolt] of cracked) split(piece, jolt);
      cracked.length = 0;
      for (const go of felled) go();
      felled.length = 0;
      thin();
      wreckage.flush();
      for (let i = wicks.length - 1; i >= 0; i--)
        if ((wicks[i].left -= dt) <= 0) onBurst(wicks.splice(i, 1)[0].at);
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
      pieces.length = wicks.length = 0;
      for (const [prop, { yard }] of broken) mend(prop, yard);
      wreckage.flush();
    },
  };
}
