import { Box3, Matrix4, Ray, Raycaster, Sphere, Vector3 } from "three";
import { SEA_LEVEL } from "../render/atmosphere.ts";
import { glassAt, holeAt } from "../vehicles/glass.ts";
import { ownersOf } from "../physics/props.ts";
import type { Agent } from "../types/crowd.ts";
import type { Human } from "../types/people.ts";
import type { Balloon, CityCast, Hit } from "../types/shooting.ts";
import type { TrafficEntry, Vehicle } from "../types/vehicles.ts";
import type { createProps } from "./props.ts";
import type { createWares } from "./wares.ts";
import type { InstancedMesh, Object3D } from "three";
import type { Prop } from "../physics/props.ts";
import type { Point } from "../types/vehicles.ts";

/** A solid piece of scenery, and the prop it is part of. */
interface Solid {
  box: Box3;
  prop?: Prop | null;
}
/** A hit on one kind of thing. */
type HitOn<K> = Extract<Hit, { kind: K }>;

/** Everything a shot can meet in the city. */
interface CastOptions {
  objects: Object3D[];
  ground(x: number, z: number, r?: number, feet?: number): number;
  cars: Vehicle[];
  movers: TrafficEntry[];
  walkers: Pick<Human, "root">[];
  agents: Agent[];
  /** Whoever rides the motorcycles among the movers (crowd/crowd.ts). */
  riders?: {
    cast(ray: Ray, reach: number): { point: Vector3; ref: TrafficEntry } | null;
  } | null;
  targets?: () => Iterable<Balloon>;
  props?: Pick<ReturnType<typeof createProps>, "cast"> | null;
  /** What is on the other stalls. */
  wares?: Pick<ReturnType<typeof createWares>, "cast"> | null;
  /** Distance to a building beyond the city, or Infinity. */
  /** Only what can't be broken: no street furniture. */
  fixed?: boolean;
  walls?: ((from: Vector3, dir: Vector3, reach: number) => number) | null;
  /** Height of the water, or null on dry land (gameplay/water.ts). */
  water?: ((x: number, z: number) => number | null) | null;
}

// Index solid scenery once. Query the swept envelope of a bolt instead
// of raycasting every instance in the city's render batches each frame.
const cell = (x: number) => Math.floor(x / 12);
const key = (x: number, z: number) => x * 4096 + z;
const indexed = new WeakMap<Object3D[], Map<number, Solid[]>>();
function scenery(objects: Object3D[]) {
  let cells = indexed.get(objects);
  if (!cells) indexed.set(objects, (cells = indexScenery(objects)));
  return cells;
}
function indexScenery(objects: Object3D[]) {
  const cells: Map<number, Solid[]> = new Map(),
    frame = new Matrix4();
  for (const root of objects)
    root.traverseVisible((mesh) => {
      if (!mesh.isMesh || mesh.material.transparent) return;
      if (mesh.userData.always) return; // posed every frame
      if (mesh.userData.wares) return; // wares.ts traces these
      const owners = ownersOf(mesh);
      const geo = mesh.geometry;
      if (
        !["BoxGeometry", "RoundedBoxGeometry", "CylinderGeometry"].includes(
          geo.type,
        )
      )
        return;
      mesh.updateWorldMatrix(true, false);
      if (!geo.boundingBox) geo.computeBoundingBox();
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1)!; i++) {
        if (mesh.isInstancedMesh) {
          (mesh as InstancedMesh).getMatrixAt(i, frame);
          frame.premultiply(mesh.matrixWorld);
        } else frame.copy(mesh.matrixWorld);
        const box = geo.boundingBox.clone().applyMatrix4(frame);
        const { min, max } = box;
        if (
          max.y < 0.04 ||
          min.y > 65 ||
          max.y - min.y < 0.06 ||
          Math.max(max.x - min.x, max.z - min.z) < 0.09
        )
          continue;
        // A diagonal cable's enclosing box would block the entire street.
        if (
          geo.type === "CylinderGeometry" &&
          Math.abs(frame.elements[5]) <
            0.92 * Math.hypot(...frame.elements.slice(4, 7))
        )
          continue;
        for (let x = cell(min.x); x <= cell(max.x); x++)
          for (let z = cell(min.z); z <= cell(max.z); z++) {
            const k = key(x, z);
            if (!cells.has(k)) cells.set(k, []);
            cells.get(k)!.push({ box, prop: owners?.[i] });
          }
      }
    });
  return cells;
}

export function createCityCast({
  objects,
  ground,
  cars,
  movers,
  walkers,
  agents,
  riders = null,
  targets = () => [],
  props = null,
  wares = null,
  fixed = false,
  walls = null, // (origin, direction, reach) => distance, beyond the city
  water = null,
}: CastOptions): CityCast {
  let cells: Map<number, Solid[]> | undefined;
  const ray = new Ray(),
    local = new Ray(),
    scratch = new Box3(),
    point = new Vector3(),
    inverse = new Matrix4(),
    ball = new Sphere(),
    caster = new Raycaster(),
    parts: Object3D[] = [];
  // A vehicle's visible meshes, minus its ground shadow and anyone riding.
  function collect(o: Object3D) {
    if (!o.visible || o.name === "Rider") return;
    if (o.isMesh && !o.userData.groundShadow) parts.push(o);
    for (const c of o.children) collect(c);
  }
  return (from, to) => {
    cells ??= scenery(objects);
    ray.origin.copy(from);
    ray.direction.subVectors(to, from);
    let nearest = ray.direction.length();
    if (!nearest) return null;
    ray.direction.normalize();
    let hit = null as Hit | null;
    function accept<K extends Hit["kind"]>(
      position: Vector3,
      kind: K,
      ref?: HitOn<K>["ref"],
      normal: Vector3 | null = null,
    ): HitOn<K> | null {
      const distance = from.distanceTo(position);
      if (distance > nearest) return null;
      nearest = distance;
      hit = { point: position.clone(), kind, ref, normal } as HitOn<K>;
      return hit as HitOn<K>;
    }
    // The face of an axis-aligned box a point lies on.
    function faceOf(box: Box3, p: Vector3) {
      const n = new Vector3();
      let best = Infinity;
      for (const axis of ["x", "y", "z"] as const)
        for (const [edge, sign] of [
          [box.min[axis], -1],
          [box.max[axis], 1],
        ]) {
          const d = Math.abs(p[axis] - edge);
          if (d < best) {
            best = d;
            n.set(0, 0, 0)[axis] = sign;
          }
        }
      return n;
    }
    const x0 = Math.min(from.x, to.x),
      x1 = Math.max(from.x, to.x),
      z0 = Math.min(from.z, to.z),
      z1 = Math.max(from.z, to.z);
    for (let x = cell(x0); x <= cell(x1); x++)
      for (let z = cell(z0); z <= cell(z1); z++)
        for (const { box, prop } of cells.get(key(x, z)) ?? []) {
          if (prop && (fixed || prop.broken)) continue;
          if (box.containsPoint(from))
            accept(from, "wall", undefined, ray.direction.clone().negate());
          else if (ray.intersectBox(box, point))
            accept(point, "wall", undefined, faceOf(box, point));
        }
    const wall = walls?.(ray.origin, ray.direction, nearest) ?? Infinity;
    if (wall < nearest)
      accept(
        ray.at(wall, point),
        "wall",
        undefined,
        ray.direction.clone().negate(),
      );
    function vehicle(root: Vehicle) {
      const p = root.position,
        data = root.userData;
      const width = data.halfWidth ?? (data.bike ? 0.37 : 0.94);
      const length = (data.half ?? 1.19) + width;
      const range = length + width;
      if (
        !root.visible ||
        p.x < x0 - range ||
        p.x > x1 + range ||
        p.z < z0 - range ||
        p.z > z1 + range
      )
        return;
      // With its parts, which keep old matrices while it is out of sight.
      root.updateWorldMatrix(true, true);
      local.copy(ray).applyMatrix4(inverse.copy(root.matrixWorld).invert());
      scratch.min.set(-width, 0, -length);
      scratch.max.set(width, data.height ?? 1.65, length);
      // From inside the box (just through a window) the box test gives
      // the exit point, which says nothing about what lies in between.
      const inside = scratch.containsPoint(local.origin);
      if (!inside && !local.intersectBox(scratch, point)) return;
      if (inside) point.copy(local.origin);
      point.applyMatrix4(root.matrixWorld);
      if (from.distanceTo(point) > nearest) return;
      parts.length = 0;
      collect(root);
      // A bare stand-in (tests, placeholders) is solid to its box.
      if (!parts.length) return void accept(point, "vehicle", root);
      // Otherwise trace the real bodywork, so shots pass through open
      // frames and shot-out windows and break the glass they meet.
      caster.ray.copy(ray);
      caster.near = 0;
      caster.far = nearest;
      for (const h of caster.intersectObjects(parts, false)) {
        const mesh = h.object,
          index = h.face?.materialIndex ?? 0;
        const normal = h.face
          ? h.face.normal.clone().transformDirection(mesh.matrixWorld)
          : ray.direction.clone().negate();
        if (normal.dot(ray.direction) > 0) normal.negate();
        if (glassAt(mesh, index)) {
          const at = mesh.worldToLocal(h.point.clone());
          if (holeAt(root, mesh, at)) continue;
          const glass = accept(h.point, "glass", root, normal);
          if (glass)
            Object.assign(glass, {
              pass: true,
              mesh,
              index,
              local: at,
              localNormal: h.face?.normal.clone() ?? new Vector3(0, 0, 1),
            });
          return;
        }
        const body = accept(h.point, "vehicle", root, normal);
        if (body) body.mesh = mesh;
        return;
      }
    }
    for (const car of cars) vehicle(car);
    for (const entry of movers) if (entry.live !== false) vehicle(entry.root);
    function person(
      p: Point,
      kind: Hit["kind"],
      ref: Agent | Object3D,
      h: number,
    ) {
      if (p.x < x0 - 0.3 || p.x > x1 + 0.3 || p.z < z0 - 0.3 || p.z > z1 + 0.3)
        return;
      scratch.min.set(p.x - 0.25, p.y, p.z - 0.25);
      scratch.max.set(p.x + 0.25, p.y + h, p.z + 0.25);
      if (ray.intersectBox(scratch, point))
        accept(point, kind, ref, ray.direction.clone().negate());
    }
    for (const { root } of walkers)
      if (root.visible) person(root.position, "walker", root, 1.73);
    for (const a of agents)
      person(
        a,
        "agent",
        a,
        a.mode === "fallen" ? 0.38 : a.seated ? 1.1 : (a.height ?? 1.7),
      );
    const rider = riders?.cast(ray, nearest);
    if (rider)
      accept(rider.point, "rider", rider.ref, ray.direction.clone().negate());
    // Small breakables such as balloons: { kind, center, radius, ref }.
    for (const t of targets()) {
      const { center: c, radius: r } = t;
      if (c.x < x0 - r || c.x > x1 + r || c.z < z0 - r || c.z > z1 + r)
        continue;
      ball.set(c, r);
      if (ray.intersectSphere(ball, point)) {
        const before: Hit | null = hit;
        accept(point, t.kind, t.ref);
        if (hit !== before) (hit as HitOn<"balloon">).target = t;
      }
    }
    // Shootable props (fruit on the market carts, ...).
    const prop = props?.cast(ray, nearest);
    if (prop) {
      const h = accept(prop.point, prop.kind ?? "prop", prop.ref, prop.normal);
      if (h) h.prop = prop;
    }
    const ware = wares?.cast(ray, nearest);
    if (ware) accept(ware.point, ware.kind, ware.ref, ware.normal);
    // Follow the same sloped bridge and beach surfaces as player movement.
    let wet = false;
    const above = (t: number) => {
      ray.at(t, point);
      const land = ground(point.x, point.z, 0, point.y),
        sea = water ? water(point.x, point.z) : SEA_LEVEL;
      wet = !!water && sea !== null && sea > land;
      return point.y - (sea === null ? land : Math.max(sea, land));
    };
    if (above(nearest) <= 0) {
      let lo = 0,
        hi = nearest;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (above(mid) > 0) lo = mid;
        else hi = mid;
      }
      above(hi);
      accept(point, wet ? "water" : "ground", undefined, new Vector3(0, 1, 0));
    }
    return hit;
  };
}
