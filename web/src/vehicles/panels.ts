// Bumpers and doors that hang loose and fall off.
//
// The vehicle models are single shells, so a panel is cut out of them at
// runtime: every triangle of the body meshes whose centre lies in the
// panel's region (body space, from the body's bounding box and wheel
// positions) moves into a new mesh, and a dark inset copy stays behind as
// the recess it leaves. Two stages:
//
//   loose  the panel hangs on one mount: a bumper droops from its far end,
//          a door swings ajar on its front hinge and flaps as the car moves
//   off    it tears away and tumbles onto the road as debris
//
//   panelsOf(root)                 { [key]: { key, wear, state, centre... } }
//                                  keys: bumperF, bumperR, doorFL, doorFR,
//                                  doorRL, doorRR (what the vehicle has)
//   wearPanels(root, amount, x, z, nx, nz, save)
//                                  charge a hit at body-space (x, z) with
//                                  normal (nx, nz) into the body; save(mesh)
//                                  is called before a mesh's geometry is
//                                  first changed (damage.ts keeps originals)
//   stepPanels(dt, space?)         swing hanging panels, draw and age debris.
//                                  space (physics/space.ts) is where fallen
//                                  parts tumble, off walls and vehicles;
//                                  physics.step() moves them
//   blowPanels(root, save)         an explosion takes the doors and bumpers
//                                  off all at once
//   shedWheel(root, wheel, push)   a wheel comes off its hub and rolls away;
//                                  wheel is one of damage.ts's parts.wheels
//   clearPanels(root)              drop hanging panels and recesses, put the
//                                  wheels back (repair)

import * as T from "three";
import RAPIER, {
  FRUIT,
  GROUND,
  PARKED,
  PART,
  VEHICLE,
  WALL,
  groups,
} from "../physics/rapier.ts";
import type { Vehicle } from "../types/vehicles.ts";
import { FLOAT } from "../physics/buoyancy.ts";
import type { Space } from "../physics/space.ts";
import type { RigidBody, Collider } from "@dimforge/rapier3d-compat";
import type { Wheel, XZ } from "../types/vehicles.ts";

type Region = (x: number, y: number, z: number) => boolean;
/** Called before a body mesh loses triangles, so repair() can restore it. */
type Save = (mesh: T.Mesh) => void;
/** A bumper or door, and how far gone it is. */
export interface Panel {
  key: string;
  kind: "bumper" | "door";
  region: Region;
  centre: number[];
  reach: number[]; // how far from its centre a hit counts, m
  bounds: Pick<T.Box3, "min" | "max">;
  // Doors only:
  hinge: Vec3;
  side: number;
  length?: number;
  state: "on" | "loose" | "off";
  wear: number;
  piece?: T.Group;
  recess?: T.Group;
  // While it hangs loose:
  root: Vehicle;
  axis: "y" | "z";
  target: number;
  angle: number;
  rate: number;
  last: { x: number; z: number; fwd?: number } | null;
}
/** A part lying on the road, or on its way there. */
interface Debris {
  group: T.Group;
  velocity: { x: number; y: number; z: number };
  spin: { x: number; y: number; z: number };
  life: number;
  age: number;
  scale: T.Vector3;
  space: Space | null;
  body: RigidBody;
  collider: Collider | null;
  reach: number;
  float?: number;
  wheel?: { radius: number; width: number };
}

const LOOSE = 0.45, // panel wear at which it hangs
  OFF = 0.85; // and at which it tears away
const DEBRIS_LIFE = 40; // s a fallen panel stays on the road
const MAX_DEBRIS = 24;
const FREE = 0.4; // s before a part can touch vehicles: it starts inside one
const STILL = PART | GROUND | WALL,
  ALL = STILL | VEHICLE | PARKED | FRUIT;

const hanging: Set<Panel> = new Set(); // panel records swinging on a car
const debris: Debris[] = []; // { group, velocity, spin, life, age, scale, body, reach }

const recessMaterial = new T.MeshStandardMaterial({
  color: 0x121212,
  roughness: 0.95,
  side: T.DoubleSide,
});

const isBody = (o: T.Object3D) =>
  o.isMesh &&
  !o.isSkinnedMesh &&
  o.material?.isMeshStandardMaterial &&
  !o.userData.panel &&
  !o.userData.groundShadow &&
  !Array.isArray(o.material);
const skip = (o: T.Object3D) =>
  o.name.startsWith("Wheel") ||
  o.name === "Rider" ||
  o.name === "RoofRack" ||
  o.userData.panel ||
  o.userData.groundShadow;

function frameOf(root: Vehicle): T.Object3D {
  return root.userData.rollBody ?? root;
}

// Body meshes (not wheels, rider, racks, shadows or our own pieces).
function bodyMeshes(
  root: Vehicle,
): T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] {
  const out: ReturnType<typeof bodyMeshes> = [];
  (function walk(o: T.Object3D) {
    if (o !== root && skip(o)) return;
    if (isBody(o)) out.push(o as (typeof out)[number]);
    for (const c of o.children) walk(c);
  })(root);
  return out;
}

function layout(root: Vehicle): Panel[] {
  const data = root.userData;
  if (data.riderPose || data.bike || data.parkedBus || (data.half ?? 1.19) > 3)
    return [];
  const frame = frameOf(root);
  root.updateWorldMatrix(true, true);
  const toBody = frame.matrixWorld.clone().invert(),
    m = new T.Matrix4(),
    box = new T.Box3(),
    piece = new T.Box3();
  for (const mesh of bodyMeshes(root)) {
    mesh.geometry.computeBoundingBox();
    piece.copy(mesh.geometry.boundingBox!);
    box.union(piece.applyMatrix4(m.multiplyMatrices(toBody, mesh.matrixWorld)));
  }
  if (box.isEmpty()) return [];
  const { min, max } = box;
  const wheels = data.parts?.wheels ?? [];
  const wf = Math.min(
      min.z + 0.9,
      ...wheels.filter((w) => w.z < 0).map((w) => w.z),
    ),
    wr = Math.max(
      max.z - 0.9,
      ...wheels.filter((w) => w.z > 0).map((w) => w.z),
    );
  const low = min.y + 0.1,
    bumperTop = Math.min(min.y + 0.62, min.y + (max.y - min.y) * 0.42);
  const panels = [
    {
      key: "bumperF",
      kind: "bumper",
      region: (x: number, y: number, z: number) =>
        z < min.z + 0.3 && y > low && y < bumperTop,
      centre: [0, min.z],
      reach: [1.15, 0.65],
    },
    {
      key: "bumperR",
      kind: "bumper",
      region: (x: number, y: number, z: number) =>
        z > max.z - 0.28 && y > low && y < bumperTop,
      centre: [0, max.z],
      reach: [1.15, 0.65],
    },
  ] as Panel[];
  // Doors: sedans and vans have four hung on the front edge; an auto
  // rickshaw is open-sided and a tempo's load bed has no doors.
  const tempo = (data.height ?? 0) > 2.4;
  if (!data.auto && (data.model || (data.half ?? 1.19) >= 0.9)) {
    const mid = (wf + wr) / 2 - 0.05;
    const cuts = data.doorCuts;
    const spans = cuts
      ? cuts.slice(1).map((z, i) => [i === 0 ? "F" : "R", cuts[i], z])
      : data.truck
        ? [["F", data.doorZ - 0.42, data.doorZ + 0.42]]
        : tempo
          ? [["F", wf + 0.35, wf + 1.15]]
          : [
              ["F", wf + 0.62, mid],
              ["R", mid, wr - 0.32],
            ];
    const top = min.y + (max.y - min.y) * (tempo ? 0.62 : 0.86);
    for (const [end, z0, z1] of spans)
      for (const [side, s] of [
        ["L", -1],
        ["R", 1],
      ] as const) {
        const edge = s > 0 ? max.x : min.x;
        panels.push({
          key: "door" + end + side,
          kind: "door",
          side: s,
          region: (x: number, y: number, z: number) =>
            s * x > s * edge - 0.24 &&
            y > min.y + 0.22 &&
            y < top &&
            z > z0 &&
            z < z1,
          centre: [edge, (z0 + z1) / 2],
          reach: [0.55, 0.55],
          hinge: [edge, (min.y + top) / 2, z0],
          length: z1 - z0,
        } as Panel);
      }
  }
  for (const p of panels) {
    p.wear = 0;
    p.state = "on";
    p.bounds = { min: min.clone(), max: max.clone() };
  }
  return panels;
}

export function panelsOf(root: Vehicle): Record<string, Panel> {
  const data = root.userData;
  if (!data.panels) {
    data.panels = {};
    for (const p of layout(root)) data.panels[p.key] = p;
  }
  return data.panels;
}

// Move the triangles of `region` out of every body mesh into a new group of
// meshes in body space, leaving an inset dark copy behind.
function carve(root: Vehicle, region: Region, save: Save) {
  const frame = frameOf(root);
  root.updateWorldMatrix(true, true);
  const toFrame = frame.matrixWorld.clone().invert();
  const piece = new T.Group(),
    recess = new T.Group();
  piece.userData.panel = recess.userData.panel = true;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3();
  for (const mesh of bodyMeshes(root)) {
    const toBody = new T.Matrix4().multiplyMatrices(toFrame, mesh.matrixWorld);
    let g = mesh.geometry;
    const pos = g.attributes.position,
      index = g.index;
    const count = index ? index.count / 3 : pos.count / 3;
    const vertex = (t: number, k: number) =>
      index ? index.getX(t * 3 + k) : t * 3 + k;
    const taken: number[] = [];
    for (let t = 0; t < count; t++) {
      a.fromBufferAttribute(pos, vertex(t, 0)).applyMatrix4(toBody);
      b.fromBufferAttribute(pos, vertex(t, 1)).applyMatrix4(toBody);
      c.fromBufferAttribute(pos, vertex(t, 2)).applyMatrix4(toBody);
      if (
        region(
          (a.x + b.x + c.x) / 3,
          (a.y + b.y + c.y) / 3,
          (a.z + b.z + c.z) / 3,
        )
      )
        taken.push(t);
    }
    if (!taken.length) continue;
    // The piece: taken triangles, unindexed, in body space.
    const names = Object.keys(g.attributes);
    const out = new T.BufferGeometry();
    for (const name of names) {
      const src = g.attributes[name],
        size = src.itemSize,
        arr = new Float32Array(taken.length * 3 * size);
      for (let i = 0; i < taken.length; i++)
        for (let k = 0; k < 3; k++) {
          const v = vertex(taken[i], k);
          for (let j = 0; j < size; j++)
            arr[(i * 3 + k) * size + j] = src.getComponent(v, j);
        }
      out.setAttribute(name, new T.BufferAttribute(arr, size, src.normalized));
    }
    out.applyMatrix4(toBody);
    if (!out.attributes.normal) out.computeVertexNormals();
    const part = new T.Mesh(out, mesh.material);
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    part.userData.panel = true;
    piece.add(part);
    // The recess: the same surface pushed 6 cm inward, in black.
    const inner = out.clone();
    const p = inner.attributes.position,
      nn = inner.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      n.fromBufferAttribute(nn, i);
      p.setXYZ(
        i,
        p.getX(i) - n.x * 0.06,
        p.getY(i) - n.y * 0.06,
        p.getZ(i) - n.z * 0.06,
      );
    }
    for (const name of Object.keys(inner.attributes))
      if (name !== "position" && name !== "normal") inner.deleteAttribute(name);
    const hole = new T.Mesh(inner, recessMaterial);
    hole.userData.panel = true;
    recess.add(hole);
    // Remove the taken triangles from the shell.
    save(mesh);
    g = mesh.geometry;
    const drop = new Set(taken);
    if (g.index) {
      const keep = [];
      for (let t = 0; t < count; t++)
        if (!drop.has(t))
          keep.push(
            g.index.getX(t * 3),
            g.index.getX(t * 3 + 1),
            g.index.getX(t * 3 + 2),
          );
      g.setIndex(keep);
      g.clearGroups(); // single material: groups only clip the draw
    } else {
      // Collapse removed triangles to a point; they draw nothing.
      const p2 = g.attributes.position;
      for (const t of drop) {
        const x = p2.getX(t * 3),
          y = p2.getY(t * 3),
          z = p2.getZ(t * 3);
        p2.setXYZ(t * 3 + 1, x, y, z);
        p2.setXYZ(t * 3 + 2, x, y, z);
      }
      p2.needsUpdate = true;
    }
    g.computeBoundingSphere();
  }
  if (!piece.children.length) return null;
  frame.add(recess);
  frame.add(piece);
  return { piece, recess };
}

// Re-centre a body-space piece on a pivot so it can turn about it.
function pivot(piece: T.Object3D, [x, y, z]: Vec3) {
  piece.position.set(x, y, z);
  for (const m of piece.children) m.position.set(-x, -y, -z);
}

function hang(root: Vehicle, p: Panel, nx: number) {
  const { min, max } = p.bounds;
  if (p.kind === "bumper") {
    // Torn off at the end that was hit, hanging from the other mount.
    const end =
      nx > 0
        ? min.x + 0.05
        : nx < 0
          ? max.x - 0.05
          : Math.random() < 0.5
            ? min.x
            : max.x;
    const z = p.key === "bumperF" ? min.z + 0.12 : max.z - 0.12;
    pivot(p.piece!, [end, min.y + 0.45, z]);
    p.axis = "z";
    p.target = (end < 0 ? 1 : -1) * 0.22;
  } else {
    pivot(p.piece!, p.hinge);
    p.axis = "y";
    // Rear edge swings outward.
    p.target = p.side * 0.38;
  }
  p.angle = 0;
  p.rate = p.target * 6;
  p.root = root;
  p.last = null;
  hanging.add(p);
}

function tearOff(root: Vehicle, p: Panel, nx: number, nz: number, blast = 0) {
  hanging.delete(p);
  const piece = p.piece;
  if (!piece) return;
  piece.updateWorldMatrix(true, true);
  const scene = root.parent;
  if (!scene) {
    piece.removeFromParent();
    return;
  }
  // Keep the world pose while moving it to the scene.
  scene.attach(piece);
  const yaw = root.rotation.y,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  // Outward from the body (the normal points in), plus the car's motion.
  const ox = -(c * nx + s * nz),
    oz = -(-s * nx + c * nz);
  const st = root.userData.physics;
  const fwd = Number.isFinite(st?.speed) ? st!.speed : 0;
  debris.push({
    group: piece,
    velocity: {
      x: ox * (1 + Math.random() * 2 + blast) - Math.sin(yaw) * fwd * 0.6,
      y: 1.2 + Math.random() * 2 + 0.6 * blast,
      z: oz * (1 + Math.random() * 2 + blast) - Math.cos(yaw) * fwd * 0.6,
    },
    spin: {
      x: (Math.random() - 0.5) * 8,
      y: (Math.random() - 0.5) * 6,
      z: (Math.random() - 0.5) * 8,
    },
    life: DEBRIS_LIFE,
    age: 0,
    scale: piece.scale.clone(),
    space: null,
    collider: null,
    body: null!, // made by stepPanels, once it knows the space
    reach: 1,
  });
  while (debris.length > MAX_DEBRIS) drop(debris.shift()!);
  p.piece = null!;
}

export function wearPanels(
  root: Vehicle,
  amount: number,
  x: number,
  z: number,
  nx: number,
  nz: number,
  save: Save,
) {
  if (!(amount > 0) || !root.traverse) return;
  const panels = panelsOf(root);
  const c = Math.cos(root.rotation.y),
    s = Math.sin(root.rotation.y);
  const lx = c * nx - s * nz; // body-space normal, x
  for (const p of Object.values(panels)) {
    if (p.state === "off") continue;
    const [px, pz] = p.centre,
      [rx, rz] = p.reach;
    const d = ((x - px) / rx) ** 2 + ((z - pz) / rz) ** 2;
    if (d >= 1) continue;
    const hit = 2.6 * amount * (1 - d);
    p.wear = Math.min(1, p.wear + hit);
    if (p.state === "on" && p.wear >= LOOSE) {
      const cut = carve(root, p.region, save);
      if (!cut) {
        p.state = "off"; // nothing to cut (no such panel on this body)
        continue;
      }
      p.piece = cut.piece;
      p.recess = cut.recess;
      p.state = "loose";
      hang(root, p, lx);
    } else if (p.state === "loose") p.rate += (p.target > 0 ? 1 : -1) * hit * 8;
    if (p.state === "loose" && (p.wear >= OFF || hit > 0.8)) {
      p.state = "off";
      tearOff(root, p, nx, nz);
    }
  }
}

export function blowPanels(root: Vehicle, save: Save) {
  if (!root.traverse || !root.parent) return;
  const c = Math.cos(root.rotation.y),
    s = Math.sin(root.rotation.y);
  for (const p of Object.values(panelsOf(root))) {
    if (p.state === "off") continue;
    if (p.state === "on") {
      const cut = carve(root, p.region, save);
      if (cut) Object.assign(p, cut);
    }
    p.state = "off";
    p.wear = 1;
    if (!p.piece) continue;
    // Turn about its own middle, not the body's.
    if (!hanging.has(p)) pivot(p.piece, [p.centre[0], 0.6, p.centre[1]]);
    // Outward: sideways for a door, fore or aft for a bumper.
    const x = p.kind === "door" ? p.side : 0,
      z = p.kind === "door" ? 0 : p.key === "bumperF" ? -1 : 1;
    tearOff(
      root,
      p,
      -(c * x + s * z),
      -(-s * x + c * z),
      3 + Math.random() * 4,
    );
  }
}

const lost: WeakMap<Vehicle, T.Object3D[]> = new WeakMap(); // root -> wheel nodes that came off

// The topmost Wheel nodes at a corner of the body.
function wheelNodes(root: Vehicle, wheel: XZ) {
  const nodes = [],
    toBody = frameOf(root).matrixWorld.clone().invert(),
    p = new T.Vector3();
  (function walk(o: T.Object3D) {
    if (o !== root && o.name?.startsWith("Wheel")) {
      p.setFromMatrixPosition(o.matrixWorld).applyMatrix4(toBody);
      if (Math.hypot(p.x - wheel.x, p.z - wheel.z) < 0.35) nodes.push(o);
      return;
    }
    for (const child of o.children) walk(child);
  })(root);
  return nodes;
}

export function shedWheel(
  root: Vehicle,
  wheel: Wheel,
  push = { x: 0, y: 2, z: 0 },
) {
  if (wheel.lost || !root.traverse) return false;
  wheel.lost = true;
  wheel.damage = 1;
  const scene = root.parent;
  if (!scene) return false;
  root.updateWorldMatrix(true, true);
  const nodes = wheelNodes(root, wheel).filter((o) => o.visible);
  if (!nodes.length) return false;
  // The originals stay on the car, unseen, for repair().
  const group = new T.Group();
  box.makeEmpty();
  for (const node of nodes) {
    const copy = node.clone();
    node.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    group.add(copy);
    box.expandByObject(node, true);
    node.visible = false;
  }
  lost.set(root, (lost.get(root) ?? []).concat(nodes));
  // Turn it about its middle, with the axle along the group's own X.
  box.getCenter(centre);
  box.getSize(size);
  group.position.copy(centre);
  group.quaternion.setFromRotationMatrix(root.matrixWorld);
  scene.add(group);
  group.updateMatrixWorld(true);
  const back = group.matrixWorld.clone().invert(),
    m = new T.Matrix4();
  for (const copy of group.children) {
    copy.updateMatrix();
    m.multiplyMatrices(back, copy.matrix);
    m.decompose(copy.position, copy.quaternion, copy.scale);
  }
  const radius = Math.max(0.15, size.y / 2);
  const yaw = root.rotation.y,
    st = root.userData.physics,
    fwd = Number.isFinite(st?.speed) ? st!.speed : 0;
  const vx = -Math.sin(yaw) * fwd,
    vz = -Math.cos(yaw) * fwd;
  debris.push({
    group,
    velocity: { x: vx + push.x, y: push.y, z: vz + push.z },
    // Still turning as it did on the road.
    spin: {
      x: (-fwd / radius) * Math.cos(yaw) + Math.random() * 2,
      y: (Math.random() - 0.5) * 2,
      z: (fwd / radius) * Math.sin(yaw) + Math.random() * 2,
    },
    life: DEBRIS_LIFE,
    age: 0,
    scale: group.scale.clone(),
    space: null,
    collider: null,
    body: null!,
    reach: 1,
    wheel: { radius, width: Math.min(0.16, radius * 0.5) },
  });
  while (debris.length > MAX_DEBRIS) drop(debris.shift()!);
  return true;
}

export function clearPanels(root: Vehicle) {
  for (const node of lost.get(root) ?? []) node.visible = true;
  lost.delete(root);
  const panels = root.userData?.panels;
  if (!panels) return;
  for (const p of Object.values(panels)) {
    hanging.delete(p);
    p.piece?.removeFromParent();
    p.recess?.removeFromParent();
  }
  delete root.userData.panels;
}

const box = new T.Box3(),
  box2 = new T.Box3(),
  size = new T.Vector3(),
  centre = new T.Vector3(),
  at = { x: 0, y: 0, z: 0 };

// Into the world as a slab the size of the part.
function enter(d: Debris, space: Space) {
  const g = d.group;
  box.makeEmpty();
  for (const m of g.children) {
    m.geometry.boundingBox ?? m.geometry.computeBoundingBox();
    m.updateMatrix();
    box.union(box2.copy(m.geometry.boundingBox).applyMatrix4(m.matrix));
  }
  box.getCenter(centre).multiply(d.scale);
  box.getSize(size).multiply(d.scale);
  const half = size.toArray().map((v) => Math.max(0.02, Math.abs(v) / 2));
  d.space = space;
  const { wheel } = d;
  if (wheel) centre.set(0, 0, 0);
  d.reach = wheel ? wheel.radius + 0.1 : Math.hypot(...half) + centre.length();
  d.body = space.add(
    RAPIER.RigidBodyDesc.dynamic()
      .setRotation(g.quaternion)
      .setLinvel(d.velocity.x, d.velocity.y, d.velocity.z)
      .setAngvel(d.spin)
      .setAngularDamping(wheel ? 0.25 : 0.8)
      .setCcdEnabled(true),
    g.position.x,
    g.position.y,
    g.position.z,
  );
  // A wheel is a cylinder lying along its axle; rubber grips and bounces.
  const shape = wheel
    ? RAPIER.ColliderDesc.cylinder(wheel.width / 2, wheel.radius).setRotation({
        x: 0,
        y: 0,
        z: Math.SQRT1_2,
        w: Math.SQRT1_2,
      })
    : RAPIER.ColliderDesc.cuboid(...(half as Vec3));
  d.collider = space.world.createCollider(
    shape
      .setTranslation(centre.x, centre.y, centre.z)
      .setMass(wheel ? 16 : 4 + 6 * size.length())
      .setFriction(wheel ? 0.9 : 0.5)
      .setRestitution(wheel ? 0.45 : 0.2)
      .setCollisionGroups(groups(PART, STILL)),
    d.body,
  );
  // Tyres hold air. Steel doors and bonnets go down.
  d.float = wheel ? 0.7 : FLOAT.panel;
  space.loose.add(d);
}
function drop(d: Debris) {
  d.group.removeFromParent();
  d.space?.remove(d);
}

export function stepPanels(dt: number, space: Space | null = null) {
  if (!(dt > 0)) return;
  dt = Math.min(dt, 0.05);
  for (const p of hanging) {
    const root = p.root;
    if (!p.piece || !root.parent) {
      hanging.delete(p);
      continue;
    }
    // The car's sideways and fore-aft acceleration shakes the panel.
    const x = root.position.x,
      z = root.position.z;
    let push = 0;
    if (p.last) {
      const vx = (x - p.last.x) / dt,
        vz = (z - p.last.z) / dt;
      const yaw = root.rotation.y;
      const fwd = -Math.sin(yaw) * vx - Math.cos(yaw) * vz;
      const ax = p.last.fwd === undefined ? 0 : (fwd - p.last.fwd) / dt;
      // Braking flings a door forward on its hinge (open); speed drags it.
      push =
        p.axis === "y"
          ? -Math.sign(p.target) * Math.max(-20, Math.min(20, ax)) * 0.15 +
            p.target * Math.min(1, Math.abs(fwd) / 15) * 6
          : Math.abs(ax) * 0.02 * Math.sign(p.target);
      p.last.fwd = fwd;
    }
    p.last = { ...p.last, x, z };
    const k = 30,
      damp = 3.5;
    p.rate += (k * (p.target - p.angle) - damp * p.rate + push) * dt;
    p.angle += p.rate * dt;
    // Doors stop against the wing; bumpers against the road.
    const lim = p.axis === "y" ? 1.3 : 0.5;
    if (Math.abs(p.angle) > lim) {
      p.angle = Math.sign(p.angle) * lim;
      p.rate *= -0.3;
    }
    if (p.axis === "y" && p.side * p.angle < 0) {
      p.angle = 0;
      p.rate = Math.abs(p.rate) * 0.3 * p.side;
    }
    p.piece.rotation.set(
      0,
      p.axis === "y" ? p.angle : 0,
      p.axis === "z" ? p.angle : 0,
    );
  }
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i],
      g = d.group;
    d.life -= dt;
    if (d.life <= 0 || !g.parent) {
      drop(d);
      debris.splice(i, 1);
      continue;
    }
    if (d.life < 2)
      g.scale.copy(d.scale).multiplyScalar(Math.max(0.01, d.life / 2));
    if (!d.body) {
      if (space) enter(d, space);
      continue;
    }
    if (d.age < FREE && d.age + dt >= FREE)
      d.collider!.setCollisionGroups(groups(PART, ALL));
    d.age += dt;
    if (d.body.isSleeping()) continue;
    g.position.copy(d.space!.at(d.body, at));
    g.quaternion.copy(d.body.rotation());
  }
}

// For tests.
export const _state = { hanging, debris };
