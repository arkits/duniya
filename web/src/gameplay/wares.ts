// Everything for sale on the stalls can be shot off them: coconuts, bottles,
// pots, books, vada pav. A thing stays in the scenery's own meshes until
// something disturbs it. Then it leaves them and becomes a rigid body that
// falls, lands on the counter or the road, rolls and gets shoved by cars.
// What stood on it loses its support and follows.
//
//   const wares = createWares(scene, { space, shelves, onShatter });
//   wares.cast(ray, far)       nearest ware or part of a stall on a ray:
//                              { point, normal, kind: "ware" | "wall", ref }
//   wares.shoot(ref, point, velocity)
//                              knock it off its shelf; glass and clay
//                              shatter. Returns { stuff, color, burst } for
//                              the sound and the spray
//   wares.spill(prop, push)    the stall breaks under them: wares fly off
//   wares.restock(prop)        it stands again, fully laden
//   wares.reset()              everything back on every shelf
//   wares.update(dt)           draw them where physics.step() moved them
//
// `shelves` lists the stalls there are now (physics/shelves.ts). The Fort's
// handcarts have their own fruit in props.ts. A clay pot goes to pieces when
// shot or when it lands hard: onShatter(box, color, push) gets where it was
// and which way the pieces go, and makes them.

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
import { FLOAT } from "../physics/buoyancy.ts";
import { lift, lower } from "../render/owned.ts";
import { cut, hide, show, wholeOf } from "../render/runs.ts";
import { createWreckage } from "../render/wreckage.ts";
import type {
  Collider,
  ColliderDesc,
  RigidBody,
} from "@dimforge/rapier3d-compat";
import type { Part, Prop } from "../physics/props.ts";
import type { Piece, Shelf, Stuff, Ware } from "../physics/shelves.ts";
import type { Loose, Space } from "../physics/space.ts";
import type { XZ } from "../types/vehicles.ts";

/** A ware in its place: where its pieces are in the world. */
interface Item {
  ware: Ware;
  shelf: Display;
  probes: T.Mesh[];
  box: T.Box3;
  solid: Collider[]; // while it stands on a disturbed shelf
  there: boolean;
}
/** A shelf that has been looked at closely. */
interface Display {
  shelf: Shelf;
  items: Item[];
  fixed: { probe: T.Mesh; box: T.Box3 }[];
  /** The stall and all it holds as colliders, once something on it moves. */
  body: RigidBody | null;
}
/** A ware off its shelf. */
interface Stray extends Loose {
  item: Item;
  probes: { mesh: T.Mesh; local: T.Matrix4 }[];
  draw: ReturnType<ReturnType<typeof createWreckage>["add"]>;
  own: { mesh: T.Mesh; local: T.Matrix4 }[];
  slip: number; // s it may yet slip past what it was packed among
  was: T.Vector3; // m/s it went at the step before
  out: boolean; // clear of the walls round its stall
  still: boolean; // drawn where it came to rest
}
export type WareRef = Item | Stray;
export interface WareHit {
  point: T.Vector3;
  normal: T.Vector3;
  kind: "ware" | "wall";
  ref?: WareRef;
}

const MAX_LOOSE = 140; // bodies at once; the oldest go first
const SPILLED = 45; // wares of a broken stall that fly off by themselves
const SHOCK = 0.07; // m: wares this close to the one hit are jolted
const JOLTED = 14; // kg: what a bullet next to it can't move
const ROOM = 0.12; // m a ware needs on one side to be knocked that way
const SLIP = 0.14; // s: before it would have sunk into the counter
const BRITTLE = 2.6; // m/s lost at once that breaks a clay pot
// Stalls stand inside the walls that keep people and cars off them, so a ware
// meets walls only once it is out in the open.
const ON_STALL = FRUIT | CART | GROUND | VEHICLE | FALLEN | PARKED | PART,
  OUT = ON_STALL | WALL;

/** kg per m3 of the space it takes up, hollows and air included. */
const DENSITY: Record<Stuff, number> = {
  fruit: 420,
  wood: 250,
  plastic: 160,
  metal: 200,
  glass: 800,
  stone: 500,
  clay: 500,
  cloth: 150,
};
const BOUNCE: Partial<Record<Stuff, number>> = {
  fruit: 0.3,
  plastic: 0.35,
  metal: 0.22,
};

// Only ever traced against, so every probe can share one.
const solid = new T.MeshBasicMaterial({ side: T.DoubleSide });
/** A contact shadow under something, not a thing itself. */
const painted = (mesh: T.Mesh) => {
  const m = mesh.material as T.MeshBasicMaterial;
  return m.isMeshBasicMaterial && m.transparent;
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function shown(o: T.Object3D | null) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Where a clay ware broke, its colour and which way the pieces fly. */
export type Shatter = (box: T.Box3, color: T.Color, push: T.Vector3) => void;
const breaks = (stuff: Stuff) => stuff === "glass" || stuff === "clay";

export function createWares(
  scene: T.Object3D,
  {
    space,
    shelves,
    onShatter,
  }: {
    space: Space;
    shelves: () => Iterable<Shelf>;
    onShatter?: Shatter;
  },
) {
  const wreckage = createWreckage(scene),
    displays = new Map<Shelf, Display>(),
    strays: Stray[] = [];
  const _m = new T.Matrix4(),
    _pose = new T.Matrix4(),
    _p = new T.Vector3(),
    _q = new T.Quaternion(),
    _one = new T.Vector3(1, 1, 1),
    _sphere = new T.Sphere(),
    _near = new T.Box3(),
    at = { x: 0, y: 0, z: 0 };
  const caster = new T.Raycaster();

  // --- Looking -------------------------------------------------------------
  /** Something to trace rays against where a piece is drawn. */
  function probeOf(piece: Piece): T.Mesh {
    const { mesh } = piece;
    mesh.updateWorldMatrix(true, false);
    const probe = new T.Mesh(
      piece.run ? cut(wholeOf(mesh), piece.run) : mesh.geometry,
      solid,
    );
    probe.matrixAutoUpdate = false;
    probe.userData.round =
      piece.run?.round ?? mesh.geometry.type === "SphereGeometry";
    if (piece.run) probe.matrixWorld.copy(mesh.matrixWorld);
    else {
      piece.mesh.getMatrixAt(piece.index, _m);
      probe.matrixWorld.multiplyMatrices(mesh.matrixWorld, _m);
    }
    if (!probe.geometry.boundingBox) probe.geometry.computeBoundingBox();
    return probe;
  }
  const boxOf = (probe: T.Mesh) =>
    probe.geometry.boundingBox!.clone().applyMatrix4(probe.matrixWorld);

  function display(shelf: Shelf): Display {
    let d = displays.get(shelf);
    if (d) return d;
    d = { shelf, items: [], fixed: [], body: null };
    for (const ware of shelf.wares) {
      const probes = ware.pieces.filter((p) => !painted(p.mesh)).map(probeOf),
        box = new T.Box3();
      for (const p of probes) box.union(boxOf(p));
      d.items.push({ ware, shelf: d, probes, box, solid: [], there: true });
    }
    for (const piece of shelf.fixed)
      if (!painted(piece.mesh)) {
        const probe = probeOf(piece);
        d.fixed.push({ probe, box: boxOf(probe) });
      }
    displays.set(shelf, d);
    return d;
  }

  const drawn = ({ wares, gone }: Shelf) =>
    !gone && shown(wares[0].pieces[0].mesh);

  function cast(ray: T.Ray, far: number): WareHit | null {
    let best: WareHit | null = null;
    caster.ray.copy(ray);
    caster.near = 0;
    caster.far = far;
    const hits: T.Intersection[] = [];
    function trace(probes: T.Mesh[], ref?: WareRef) {
      hits.length = 0;
      for (const probe of probes) probe.raycast(caster, hits);
      for (const { distance, point, face, object } of hits) {
        if (distance > caster.far) continue;
        caster.far = distance;
        const normal = face!.normal
          .clone()
          .transformDirection(object.matrixWorld);
        if (normal.dot(ray.direction) > 0) normal.negate();
        best = {
          point: point.clone(),
          normal,
          ref,
          kind: ref ? "ware" : "wall",
        };
      }
    }
    for (const shelf of shelves()) {
      _sphere.copy(shelf.sphere);
      const along = _p
        .subVectors(_sphere.center, ray.origin)
        .dot(ray.direction);
      if (along < -_sphere.radius || along > caster.far + _sphere.radius)
        continue;
      if (!ray.intersectsSphere(_sphere)) continue;
      if (shelf.prop?.broken || !drawn(shelf)) continue;
      const d = display(shelf);
      for (const item of d.items)
        if (item.there && ray.intersectsBox(item.box)) trace(item.probes, item);
      for (const { probe, box } of d.fixed)
        if (ray.intersectsBox(box)) trace([probe]);
    }
    for (const stray of strays) {
      space.at(stray.body, at);
      _sphere.center.set(at.x, at.y, at.z);
      _sphere.radius = stray.reach;
      if (!ray.intersectsSphere(_sphere)) continue;
      pose(stray);
      for (const { mesh, local } of stray.probes)
        mesh.matrixWorld.multiplyMatrices(_pose, local);
      trace(
        stray.probes.map((p) => p.mesh),
        stray,
      );
    }
    return best;
  }

  // --- Colliders -----------------------------------------------------------
  /**
   * A piece's shape, placed `about` a body's centre. What stands still can be
   * `hollow`: a tray then holds its sweets instead of being a block round them.
   */
  function shape(
    probe: T.Mesh,
    about: T.Vector3,
    hollow = false,
  ): ColliderDesc | null {
    const { geometry, matrixWorld } = probe,
      box = boxOf(probe),
      size = box.getSize(new T.Vector3()),
      mid = box.getCenter(new T.Vector3()).sub(about);
    const least = Math.min(size.x, size.y, size.z),
      most = Math.max(size.x, size.y, size.z);
    if (probe.userData.round && least > 0.75 * most)
      return RAPIER.ColliderDesc.ball((least + most) / 4).setTranslation(
        mid.x,
        mid.y,
        mid.z,
      );
    const { position } = geometry.attributes,
      { index } = geometry,
      { start, count } = geometry.drawRange,
      n = Math.min(count, (index ?? position).count - start),
      // A hull has no use for every corner of a fine lathe.
      step = hollow ? 1 : Math.max(1, Math.floor(n / 240)),
      points: number[] = [];
    for (let i = start; i < start + n; i += step)
      points.push(
        ..._p
          .fromBufferAttribute(position, index ? index.getX(i) : i)
          .applyMatrix4(matrixWorld)
          .sub(about),
      );
    if (hollow)
      return RAPIER.ColliderDesc.trimesh(
        new Float32Array(points),
        Uint32Array.from({ length: points.length / 3 }, (_, i) => i),
      );
    return least > 0.004
      ? RAPIER.ColliderDesc.convexHull(new Float32Array(points))
      : RAPIER.ColliderDesc.cuboid(
          Math.max(0.005, size.x / 2),
          Math.max(0.005, size.y / 2),
          Math.max(0.005, size.z / 2),
        ).setTranslation(mid.x, mid.y, mid.z);
  }
  /** The stall and everything still on it turn solid. */
  function solidify(d: Display) {
    if (d.body || d.shelf.prop?.broken) return;
    const { center } = d.shelf.sphere;
    d.body = space.add(
      RAPIER.RigidBodyDesc.fixed(),
      center.x,
      center.y,
      center.z,
    );
    const fix = (desc: ColliderDesc | null) =>
      desc &&
      space.world.createCollider(
        desc.setFriction(0.6).setCollisionGroups(groups(CART, FRUIT | PART)),
        d.body!,
      );
    for (const { probe, box } of d.fixed) {
      const size = box.getSize(_p);
      // Skip screws and trims: the boards behind them do.
      if (Math.max(size.x, size.y, size.z) > 0.1)
        fix(shape(probe, center, true));
    }
    for (const bed of d.shelf.beds ?? []) {
      const p = new T.Vector3(),
        s = new T.Vector3();
      bed.decompose(p, _q, s);
      p.sub(center);
      fix(
        RAPIER.ColliderDesc.cuboid(s.x / 2, s.y / 2, s.z / 2)
          .setTranslation(p.x, p.y, p.z)
          .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }),
      );
    }
    for (const item of d.items)
      if (item.there)
        for (const probe of mainProbes(item)) {
          const collider = fix(shape(probe, center, true));
          if (collider) item.solid.push(collider);
        }
  }
  /** Its few largest pieces give a ware its shape; the rest are trimmings. */
  function mainProbes({ probes }: Item) {
    if (probes.length < 4) return probes;
    const size = (p: T.Mesh) => boxOf(p).getSize(_p).length();
    return probes
      .map((p) => ({ p, size: size(p) }))
      .sort((a, b) => b.size - a.size)
      .slice(0, 4)
      .map(({ p }) => p);
  }

  // --- Leaving the shelf -----------------------------------------------------
  /** Take a ware out of the scenery. Returns what instances it was drawn as. */
  function remove(item: Item): Part[] {
    item.there = false;
    for (const c of item.solid) space.world.removeCollider(c, true);
    item.solid.length = 0;
    const parts: Part[] = [];
    for (const { mesh, run, index } of item.ware.pieces)
      if (run) hide(mesh, run);
      else {
        const part = lift(mesh as T.InstancedMesh, index!);
        if (part) parts.push(part);
      }
    return parts;
  }
  function put(item: Item) {
    if (item.there) return;
    item.there = true;
    for (const { mesh, run, index } of item.ware.pieces)
      if (run) show(mesh, run);
      else lower(mesh as T.InstancedMesh, index!);
  }
  function drop(stray: Stray) {
    stray.draw.free();
    for (const { mesh } of stray.own) mesh.removeFromParent();
    space.remove(stray);
  }
  /** Where a stray is now, in _pose. */
  function pose(stray: Stray) {
    space.at(stray.body, at);
    const r = stray.body.rotation();
    return _pose.compose(
      _p.set(at.x, at.y, at.z),
      _q.set(r.x, r.y, r.z, r.w),
      _one,
    );
  }

  function release(item: Item, velocity: T.Vector3): Stray | null {
    if (!item.there) return null;
    solidify(item.shelf);
    const { stuff } = item.ware,
      middle = item.box.getCenter(new T.Vector3()),
      parts = remove(item);
    if (strays.length >= MAX_LOOSE) drop(strays.shift()!);
    const body = space.add(
      RAPIER.RigidBodyDesc.dynamic()
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setLinearDamping(stuff === "cloth" ? 0.9 : 0.1)
        // Nothing here is quite round, so it rolls to a stop.
        .setAngularDamping(2)
        .setCcdEnabled(true),
      middle.x,
      middle.y,
      middle.z,
    );
    for (const probe of mainProbes(item)) {
      const desc = shape(probe, middle);
      if (desc)
        space.world.createCollider(
          desc
            .setDensity(DENSITY[stuff])
            .setFriction(0.6)
            .setRestitution(BOUNCE[stuff] ?? 0.12)
            .setCollisionGroups(groups(FRUIT, ON_STALL)),
          body,
        );
    }
    _pose.makeTranslation(middle);
    const back = _pose.clone().invert(),
      draw = wreckage.add(parts, _pose),
      own: Stray["own"] = [];
    // A run of a merged mesh goes along as a mesh of its own, in the same
    // shader as before.
    for (const { mesh, run } of item.ware.pieces) {
      if (!run || painted(mesh)) continue;
      const copy = new T.Mesh(cut(wholeOf(mesh), run), mesh.material);
      copy.name = "Loose ware";
      copy.castShadow = mesh.castShadow;
      copy.receiveShadow = mesh.receiveShadow;
      copy.userData.always = true;
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(mesh.matrixWorld);
      copy.matrixWorldNeedsUpdate = true;
      scene.add(copy);
      own.push({
        mesh: copy,
        local: new T.Matrix4().multiplyMatrices(back, mesh.matrixWorld),
      });
    }
    const stray: Stray = {
      body,
      reach: item.box.getSize(_p).length() / 2,
      float: FLOAT[stuff] ?? 0.6,
      item,
      probes: item.probes.map((probe) => {
        const mesh = new T.Mesh(probe.geometry, solid);
        mesh.matrixAutoUpdate = false;
        return {
          mesh,
          local: new T.Matrix4().multiplyMatrices(back, probe.matrixWorld),
        };
      }),
      draw,
      own,
      slip: 0,
      was: velocity.clone(),
      out: false,
      still: false,
    };
    strays.push(stray);
    space.loose.add(stray);
    return stray;
  }

  /** What stood on something that is gone comes down, and so on up the pile. */
  function unsettle(gone: Item) {
    const queue = [gone];
    while (queue.length) {
      const { box, shelf, ware } = queue.shift()!,
        low = (box.min.y + box.max.y) / 2;
      for (const item of shelf.items) {
        if (!item.there) continue;
        const b = item.box,
          middle = (b.min.y + b.max.y) / 2;
        if (item.ware.string !== undefined) {
          // It hangs: only its own string holds it.
          if (item.ware.string !== ware.string || middle > low + 0.02) continue;
        } else if (
          middle < low + 0.02 ||
          b.min.y > box.max.y + 0.03 ||
          b.min.x > box.max.x ||
          b.max.x < box.min.x ||
          b.min.z > box.max.z ||
          b.max.z < box.min.z
        )
          continue;
        release(item, new T.Vector3(rand(-0.15, 0.15), 0, rand(-0.15, 0.15)));
        queue.push(item);
      }
    }
  }

  /** The colour a ware is painted, for its juice or its splinters. */
  function colorOf({ ware }: Item) {
    const color = new T.Color();
    for (const { mesh, run, index } of ware.pieces) {
      if (painted(mesh)) continue;
      if (!run) {
        const batch = mesh as T.InstancedMesh;
        if (!batch.instanceColor) continue;
        batch.getColorAt(index!, color);
        // The streamed stalls keep a finish above the red (details.ts).
        color.r %= 2;
      } else {
        const g = wholeOf(mesh),
          i = g.index ? g.index.getX(run.start) : run.start;
        if (!g.attributes.color) continue;
        color.fromBufferAttribute(g.attributes.color as T.BufferAttribute, i);
      }
      break;
    }
    return color;
  }

  function regroup({ body }: Stray, hits: number) {
    for (let i = 0; i < body.numColliders(); i++)
      body.collider(i).setCollisionGroups(groups(FRUIT, hits));
  }
  /** Is there room beside a ware for it to go that way? */
  function free({ box, shelf }: Item, x: number, z: number) {
    // Clear of the board it stands on, and of what it only brushes past.
    _near.copy(box);
    _near.min.y += 0.03;
    if (_near.isEmpty()) return true;
    box.getSize(_p).multiplyScalar(-0.2).setY(0);
    _near.expandByVector(_p);
    const stands = [
      ...shelf.fixed,
      ...shelf.items.filter((item) => item.there),
    ];
    const around = new Set(stands.filter((o) => _near.intersectsBox(o.box)));
    _near.translate(_p.set(x, 0, z).setLength(ROOM));
    return !stands.some((o) => !around.has(o) && _near.intersectsBox(o.box));
  }

  /** Has it left what it was packed among? `at` is where it is. */
  function apart({ item: { box, shelf } }: Stray) {
    box.getSize(_p).multiplyScalar(0.9);
    _near.setFromCenterAndSize(at as T.Vector3, _p);
    return !(
      shelf.fixed.some((o) => _near.intersectsBox(o.box)) ||
      shelf.items.some((o) => o.there && _near.intersectsBox(o.box))
    );
  }

  function knock(
    stray: Stray,
    point: T.Vector3,
    dir: T.Vector3,
    fresh = false,
  ) {
    const { body } = stray,
      mass = Math.max(0.03, body.mass());
    // A 9 mm round would barely rock a coconut. Make it worth shooting. Out of
    // a pile, or off the board behind it, it goes whichever way is free.
    const speed = Math.max(2.4, Math.min(6, 7 / Math.sqrt(mass)));
    if (fresh) {
      // Touching all its neighbours, it would go nowhere.
      stray.slip = SLIP;
      regroup(stray, GROUND);
    }
    let on = 1,
      up = Math.max(1.6, 0.7 * Math.sqrt(speed));
    if (fresh && !free(stray.item, dir.x, dir.z)) {
      on = free(stray.item, -dir.x, -dir.z) ? -0.6 : 0.15;
      up = on < 0 ? 1.6 : 2.6;
    }
    body.setLinvel(
      {
        x: dir.x * speed * on,
        y: Math.max(dir.y, 0) * speed + up,
        z: dir.z * speed * on,
      },
      true,
    );
    const v = body.linvel();
    stray.was.set(v.x, v.y, v.z);
    // It turns about its centre by how far off that the bullet struck.
    space.at(body, at);
    const spin = new T.Vector3(point.x - at.x, point.y - at.y, point.z - at.z)
      .cross(dir)
      .multiplyScalar((1.6 * speed) / Math.max(0.03, stray.reach) ** 2)
      .clampLength(0, 16);
    body.setAngvel(
      { x: spin.x + rand(-2, 2), y: spin.y, z: spin.z + rand(-2, 2) },
      true,
    );
  }

  function shoot(ref: WareRef, point: T.Vector3, velocity: T.Vector3) {
    const dir = velocity.clone().normalize(),
      loose = "body" in ref,
      item = loose ? ref.item : ref,
      { stuff } = item.ware,
      told = { stuff, color: colorOf(item), burst: breaks(stuff) };
    if (loose) {
      const i = strays.indexOf(ref);
      if (i < 0) return told;
      if (told.burst) shatter(strays.splice(i, 1)[0], dir);
      else knock(ref, point, dir);
      return told;
    }
    if (!item.there) return told;
    solidify(item.shelf);
    if (told.burst) {
      remove(item);
      if (stuff === "clay") onShatter?.(item.box.clone(), told.color, dir);
    } else knock(release(item, new T.Vector3())!, point, dir, true);
    // The shock shoves what is packed around it.
    _near.copy(item.box).expandByScalar(SHOCK);
    const middle = item.box.getCenter(new T.Vector3());
    for (const other of item.shelf.items) {
      if (!other.there || !_near.intersectsBox(other.box)) continue;
      if (other.ware.string !== undefined) continue;
      const size = other.box.getSize(_p),
        mass = 0.5 * size.x * size.y * size.z * DENSITY[other.ware.stuff];
      if (mass > JOLTED) continue;
      const away = other.box.getCenter(new T.Vector3()).sub(middle).setY(0);
      away.setLength(rand(0.5, 1.1)).addScaledVector(dir, rand(0.3, 0.9));
      away.y = rand(0.3, 0.9);
      release(other, away);
      unsettle(other);
    }
    unsettle(item);
    return told;
  }

  /** A loose ware goes to pieces where it is. */
  function shatter(stray: Stray, push: T.Vector3) {
    const { item } = stray;
    space.at(stray.body, at);
    drop(stray);
    if (item.ware.stuff !== "clay") return;
    const box = item.box.clone(),
      middle = box.getCenter(_p);
    box.translate(
      middle.set(at.x - middle.x, at.y - middle.y, at.z - middle.z),
    );
    onShatter?.(box, colorOf(item), push);
  }

  function clear(d: Display) {
    if (d.body) space.world.removeRigidBody(d.body);
    d.body = null;
    for (const item of d.items) item.solid.length = 0;
  }
  function gather(d: Display) {
    for (let i = strays.length - 1; i >= 0; i--)
      if (strays[i].item.shelf === d) drop(strays.splice(i, 1)[0]);
  }
  const shelfOf = (prop: Prop) => {
    for (const shelf of shelves()) if (shelf.prop === prop) return shelf;
    return null;
  };

  return {
    get count() {
      return strays.length;
    },
    cast,
    shoot,
    spill(prop: Prop, push: XZ) {
      const shelf = shelfOf(prop);
      // Out of sight: the wreck takes whatever is drawn.
      if (!shelf || !drawn(shelf)) return;
      const d = display(shelf);
      // Nothing is left to land on but the road.
      clear(d);
      const here = d.items.filter((item) => item.there),
        share = SPILLED / Math.max(1, here.length);
      for (const item of here) {
        if (Math.random() > share) continue;
        const k = rand(0.3, 1);
        release(
          item,
          new T.Vector3(
            push.x * k + rand(-1.2, 1.2),
            rand(0.6, 2.8),
            push.z * k + rand(-1.2, 1.2),
          ),
        )!.body.setAngvel(
          { x: rand(-8, 8), y: rand(-4, 4), z: rand(-8, 8) },
          true,
        );
      }
    },
    restock(prop: Prop) {
      const shelf = shelfOf(prop),
        d = shelf && displays.get(shelf);
      if (!d) return;
      gather(d);
      clear(d);
      d.items.forEach(put);
    },
    reset() {
      for (const stray of strays.splice(0)) drop(stray);
      for (const d of displays.values()) {
        clear(d);
        d.items.forEach(put);
      }
      wreckage.flush();
    },
    update(dt: number) {
      for (const [shelf, d] of displays)
        if (shelf.gone) {
          // Its tile was let go, and the meshes with it.
          gather(d);
          clear(d);
          displays.delete(shelf);
        }
      if (dt > 0)
        for (let i = strays.length - 1; i >= 0; i--) {
          const stray = strays[i];
          if (stray.item.ware.stuff === "clay" && !stray.body.isSleeping()) {
            const v = stray.body.linvel(),
              lost = _p.set(v.x, v.y, v.z).distanceTo(stray.was);
            if (lost > BRITTLE) {
              // Gone to pieces on whatever it came down on.
              const push = stray.was.clone().setY(0);
              shatter(strays.splice(i, 1)[0], push);
              continue;
            }
            stray.was.copy(_p);
          }
          const still = stray.body.isSleeping();
          if (still && stray.still) continue;
          stray.still = still;
          const matrix = pose(stray);
          stray.draw.move(matrix);
          for (const { mesh, local } of stray.own) {
            mesh.matrix.multiplyMatrices(matrix, local);
            mesh.matrixWorldNeedsUpdate = true;
          }
          if (stray.slip > 0) {
            stray.slip -= dt;
            if (stray.slip > 0 && !apart(stray)) continue;
            stray.slip = 0;
            regroup(stray, ON_STALL);
          }
          if (
            !stray.out &&
            (space.clear?.(at.x, at.z, stray.reach, at.y) ?? true)
          ) {
            stray.out = true;
            regroup(stray, OUT);
          }
        }
      wreckage.flush();
    },
  };
}
