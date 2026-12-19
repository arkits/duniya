// Small loose things you can shoot: the fruit stacked on the market carts.
// Each piece sits in the city's static instanced batch until something
// disturbs it; then it leaves the batch and becomes a ball in the physics
// world that falls, bounces off the cart and the road, rolls and gets shoved
// by cars. Pieces resting on one that leaves the pile lose their support and
// follow.
//
//   const props = createProps(scene, { space });   space: physics/space.ts
//   props.cast(ray, far)      nearest piece on a ray within far metres:
//                             { point, normal, ref, kind: "fruit" } or null
//   props.shoot(ref, point, velocity)
//                             burst the piece hit, knock its neighbours loose
//   props.spill(prop, push)   the cart under a pile is broken: some of it
//                             flies off along push {x, z}, the rest is lost
//   props.restock(prop)       the cart stands again, fully laden
//   props.reset()             every pile as it was, nothing on the ground
//   props.update(dt)          draw them where physics.step() moved them

import * as T from "three";
import RAPIER, {
  CART,
  FRUIT,
  GROUND,
  PARKED,
  PART,
  FALLEN,
  VEHICLE,
  WALL,
  groups,
} from "../physics/rapier.ts";
import type {
  CartBed,
  Collider,
  Fruit,
  LooseFruit,
} from "../types/shooting.ts";
import type { ColliderDesc, RigidBody } from "@dimforge/rapier3d-compat";
import { FLOAT } from "../physics/buoyancy.ts";
import type { Space } from "../physics/space.ts";
import type { Prop } from "../physics/props.ts";
import type { Point, XZ } from "../types/vehicles.ts";

interface PropsOptions {
  space: Space;
  /** A piece burst: where, which way it went and its colour. */
  onBurst?: ((point: T.Vector3, dir: T.Vector3, color: T.Color) => void) | null;
}

const CELL = 2;
const MAX_LOOSE = 160;
const SPILLED = 60; // pieces of a broken cart's pile that roll away
const key = (x: number, z: number) =>
  Math.floor(x / CELL) * 8192 + Math.floor(z / CELL);

// The carts stand inside the walls that keep people and cars off them, so a
// piece meets walls only once it is out in the open.
const ON_CART = FRUIT | CART | GROUND | VEHICLE | FALLEN | PARKED | PART,
  OUT = ON_CART | WALL;
const BED = 0.05; // m: half the thickness of a cart bed

export function createProps(
  scene: T.Scene,
  { space, onBurst = null }: PropsOptions,
) {
  const cells: Map<number, Fruit[]> = new Map(),
    beds: CartBed[] = [];
  let loose: T.InstancedMesh | null = null,
    looseMesh: T.InstancedMesh<any, any> | null = null;
  const m = new T.Matrix4(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    s = new T.Vector3(),
    at = { x: 0, y: 0, z: 0 },
    sphere = new T.Sphere(),
    hidden = new T.Matrix4().makeScale(0, 0, 0);
  const bodies: LooseFruit[] = []; // { body, reach, r, color, out }
  const carts: Map<CartBed, RigidBody> = new Map(); // bed -> colliders of the cart and its pile
  const piled: Map<Fruit, Collider> = new Map(); // stacked piece -> its collider
  scene.traverse((o) => {
    if (!o.isInstancedMesh || o.userData.prop !== "fruit") return;
    if (!looseMesh) {
      looseMesh = new T.InstancedMesh(o.geometry, o.material, MAX_LOOSE);
      looseMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      looseMesh.setColorAt(0, new T.Color());
      looseMesh.count = 0;
      looseMesh.frustumCulled = false;
      looseMesh.castShadow = looseMesh.receiveShadow = true;
      scene.add(looseMesh);
      beds.push(...(o.geometry.userData.beds ?? []));
    }
    for (let i = 0; i < o.count!; i++) {
      (o as T.InstancedMesh).getMatrixAt(i, m);
      m.decompose(p, q, s);
      const c = new T.Color();
      (o as T.InstancedMesh).getColorAt(i, c);
      const item = {
        mesh: o as T.InstancedMesh,
        index: i,
        x: p.x,
        y: p.y,
        z: p.z,
        r: 0.5 * Math.max(s.x, s.z),
        color: c,
        alive: true,
      };
      const k = key(item.x, item.z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k)!.push(item);
    }
  });
  loose = looseMesh;
  function around(x: number, z: number, r: number, fn: (it: Fruit) => void) {
    for (
      let i = Math.floor((x - r) / CELL);
      i <= Math.floor((x + r) / CELL);
      i++
    )
      for (
        let j = Math.floor((z - r) / CELL);
        j <= Math.floor((z + r) / CELL);
        j++
      )
        for (const it of cells.get(i * 8192 + j) ?? []) if (it.alive) fn(it);
  }
  // Once a pile is disturbed its cart and every piece on it turn solid.
  const lies = (it: Fruit, bed: CartBed) =>
    Math.abs(it.x - bed.x) < bed.hx + 0.1 &&
    Math.abs(it.z - bed.z) < bed.hz + 0.1;
  // Every piece on a bed, taken or not.
  function* stock(bed: CartBed) {
    const r = Math.max(bed.hx, bed.hz) + 0.1;
    for (
      let i = Math.floor((bed.x - r) / CELL);
      i <= Math.floor((bed.x + r) / CELL);
      i++
    )
      for (
        let j = Math.floor((bed.z - r) / CELL);
        j <= Math.floor((bed.z + r) / CELL);
        j++
      )
        for (const it of cells.get(i * 8192 + j) ?? [])
          if (lies(it, bed)) yield it;
  }
  function solidify(it: Fruit) {
    const bed = beds.find((b) => lies(it, b));
    if (!bed || bed.prop?.broken || carts.has(bed)) return;
    const body = space.add(RAPIER.RigidBodyDesc.fixed(), bed.x, 0, bed.z);
    carts.set(bed, body);
    const fix = (desc: ColliderDesc) =>
      space.world.createCollider(
        desc
          .setFriction(0.6)
          .setCollisionGroups(groups(CART, FRUIT | PART | VEHICLE | FALLEN)),
        body,
      );
    fix(
      RAPIER.ColliderDesc.cuboid(bed.hx, BED, bed.hz).setTranslation(
        0,
        bed.top - BED,
        0,
      ),
    );
    around(bed.x, bed.z, Math.max(bed.hx, bed.hz) + 0.1, (o) => {
      if (Math.abs(o.x - bed.x) > bed.hx + 0.1) return;
      piled.set(
        o,
        fix(
          RAPIER.ColliderDesc.ball(o.r).setTranslation(
            o.x - bed.x,
            o.y,
            o.z - bed.z,
          ),
        ),
      );
    });
  }
  function toss(it: Fruit, r: number, velocity: Vec3, spin: Point) {
    if (bodies.length >= MAX_LOOSE) space.remove(bodies.shift()!);
    const body = space.add(
      RAPIER.RigidBodyDesc.dynamic()
        .setLinvel(...velocity)
        .setAngvel(spin)
        .setLinearDamping(0.1)
        // Not quite round, so it rolls to a stop.
        .setAngularDamping(3)
        .setCcdEnabled(true),
      it.x,
      it.y,
      it.z,
    );
    space.world.createCollider(
      RAPIER.ColliderDesc.ball(r)
        .setDensity(950)
        .setFriction(0.6)
        .setRestitution(0.3)
        .setCollisionGroups(groups(FRUIT, ON_CART)),
      body,
    );
    const b = {
      body,
      reach: r,
      float: FLOAT.fruit,
      r,
      color: it.color,
      out: false,
    };
    bodies.push(b);
    space.loose.add(b);
  }
  function hide(it: Fruit) {
    it.alive = false;
    it.mesh.getMatrixAt(it.index, (it.was = new T.Matrix4()));
    it.mesh.setMatrixAt(it.index, hidden);
    it.mesh.instanceMatrix.needsUpdate = true;
  }
  function show(it: Fruit) {
    if (it.alive) return;
    it.alive = true;
    it.mesh.setMatrixAt(it.index, it.was!);
    it.mesh.instanceMatrix.needsUpdate = true;
  }
  // Leave the static pile and become a loose body.
  function release(it: Fruit, vx: number, vy: number, vz: number, scale = 1) {
    if (!it.alive) return;
    solidify(it);
    hide(it);
    const fixed = piled.get(it);
    if (fixed) {
      space.world.removeCollider(fixed, true);
      piled.delete(it);
    }
    toss(it, it.r * scale, [vx, vy, vz], {
      x: (Math.random() - 0.5) * 20,
      y: 0,
      z: (Math.random() - 0.5) * 20,
    });
  }
  // Pieces resting on a removed one topple off towards the gap, and so on
  // up the pile.
  function unsettle(x: number, y: number, z: number, r: number) {
    const queue = [[x, y, z, r]];
    while (queue.length) {
      const [qx, qy, qz, qr] = queue.shift()!;
      around(qx, qz, 0.3, (it) => {
        const dy = it.y - qy,
          dh = Math.hypot(it.x - qx, it.z - qz);
        if (dy > 0.03 && dy < (qr + it.r) * 1.05 && dh < (qr + it.r) * 0.95) {
          const l = dh || 1;
          release(
            it,
            ((qx - it.x) / l) * 0.35 + (Math.random() - 0.5) * 0.25,
            0,
            ((qz - it.z) / l) * 0.35 + (Math.random() - 0.5) * 0.25,
          );
          queue.push([it.x, it.y, it.z, it.r]);
        }
      });
    }
  }
  const api = {
    get count() {
      return bodies.length;
    },
    cast(ray: T.Ray, far: number) {
      if (!cells.size) return null;
      let best = null,
        nearest = far;
      const end = ray.at(far, new T.Vector3());
      const x0 = Math.min(ray.origin.x, end.x),
        x1 = Math.max(ray.origin.x, end.x),
        z0 = Math.min(ray.origin.z, end.z),
        z1 = Math.max(ray.origin.z, end.z);
      // Long horizontal rays sweep a lot of cells: bail out early for
      // rays far above the carts.
      if (Math.min(ray.origin.y, end.y) > 3) return null;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++)
          for (const it of cells.get(i * 8192 + j) ?? []) {
            if (!it.alive) continue;
            sphere.center.set(it.x, it.y, it.z);
            sphere.radius = it.r;
            if (!ray.intersectSphere(sphere, p)) continue;
            const d = ray.origin.distanceTo(p);
            if (d < nearest) {
              nearest = d;
              best = {
                point: p.clone(),
                normal: p.clone().sub(sphere.center).normalize(),
                ref: it,
                kind: "fruit" as const,
              };
            }
          }
      return best;
    },
    shoot(it: Fruit, point: T.Vector3, velocity: T.Vector3) {
      if (!it?.alive) return;
      const dir = velocity.clone().normalize();
      // The piece hit bursts: two halves thrown on with the bullet.
      release(it, dir.x * 3.2, 1.2 + dir.y * 2, dir.z * 3.2, 0.62);
      toss(
        it,
        it.r * 0.62,
        [
          dir.x * 2 + (Math.random() - 0.5) * 2,
          1.6,
          dir.z * 2 + (Math.random() - 0.5) * 2,
        ],
        { x: Math.random() * 10, y: 0, z: -Math.random() * 10 },
      );
      onBurst?.(point, dir, it.color);
      // The shock shoves the pieces packed around it.
      around(it.x, it.z, 0.3, (n) => {
        const d = Math.hypot(n.x - it.x, n.y - it.y, n.z - it.z);
        if (d > 0.2) return;
        const k = (1 - d / 0.2) * 1.6;
        release(
          n,
          dir.x * k + (n.x - it.x) * 4,
          0.4 * k,
          dir.z * k + (n.z - it.z) * 4,
        );
        unsettle(n.x, n.y, n.z, n.r);
      });
      unsettle(it.x, it.y, it.z, it.r);
    },
    spill(prop: Prop, push: XZ) {
      const bed = beds.find((b) => b.prop === prop);
      if (!bed) return;
      const body = carts.get(bed);
      if (body) {
        space.world.removeRigidBody(body);
        carts.delete(bed);
      }
      const pile = [...stock(bed)].filter((it) => it.alive);
      for (const it of pile) piled.delete(it);
      const share = SPILLED / Math.max(1, pile.length);
      for (const it of pile)
        if (Math.random() < share) {
          const k = 0.3 + 0.7 * Math.random();
          release(
            it,
            push.x * k + (Math.random() - 0.5) * 2.5,
            0.8 + Math.random() * 2.6,
            push.z * k + (Math.random() - 0.5) * 2.5,
          );
        } else hide(it);
    },
    restock(prop: Prop) {
      const bed = beds.find((b) => b.prop === prop);
      if (!bed) return;
      for (const it of stock(bed)) show(it);
    },
    reset() {
      if (bodies.length) loose!.count = 0;
      for (const b of bodies.splice(0)) space.remove(b);
      for (const body of carts.values()) space.world.removeRigidBody(body);
      carts.clear();
      piled.clear();
      for (const list of cells.values()) for (const it of list) show(it);
    },
    update(dt: number) {
      if (!bodies.length || !(dt > 0)) return;
      for (const [i, b] of bodies.entries()) {
        p.copy(space.at(b.body, at));
        if (!b.out && (space.clear?.(p.x, p.z, b.r, p.y) ?? true)) {
          b.out = true;
          b.body.collider(0).setCollisionGroups(groups(FRUIT, OUT));
        }
        q.copy(b.body.rotation());
        s.setScalar(b.r * 2);
        loose!.setMatrixAt(i, m.compose(p, q, s));
        loose!.setColorAt(i, b.color);
      }
      loose!.count = bodies.length;
      loose!.instanceMatrix.needsUpdate = true;
      loose!.instanceColor!.needsUpdate = true;
    },
  };
  return api;
}
