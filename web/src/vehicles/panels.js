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
//                                  first changed (damage.js keeps originals)
//   stepPanels(dt, world?)         swing hanging panels, fly loose debris.
//                                  world = { clear(x, z, r), vehicles() }
//                                  lets fallen parts bounce off static
//                                  geometry (clear: is a circle free?) and
//                                  get shoved by vehicles (roots, as the
//                                  capsules collisions.js uses)
//   clearPanels(root)              drop hanging panels and recesses (repair)

import * as T from "three";
import { closestSegments } from "../physics/rigid.js";

const LOOSE = 0.45, // panel wear at which it hangs
  OFF = 0.85; // and at which it tears away
const DEBRIS_LIFE = 40; // s a fallen panel stays on the road
const MAX_DEBRIS = 24;
const GRAVITY = 9.81;

const hanging = new Set(); // panel records swinging on a car
const debris = []; // { group, vx, vy, vz, wx, wy, wz, floor, life, rest }

const recessMaterial = new T.MeshStandardMaterial({
  color: 0x121212,
  roughness: 0.95,
  side: T.DoubleSide,
});

const isBody = (o) =>
  o.isMesh &&
  !o.isSkinnedMesh &&
  o.material?.isMeshStandardMaterial &&
  !o.userData.panel &&
  !o.userData.groundShadow &&
  !Array.isArray(o.material);
const skip = (o) =>
  o.name.startsWith("Wheel") ||
  o.name === "Rider" ||
  o.name === "RoofRack" ||
  o.userData.panel ||
  o.userData.groundShadow;

function frameOf(root) {
  return root.userData.rollBody ?? root;
}

// Body meshes (not wheels, rider, racks, shadows or our own pieces).
function bodyMeshes(root) {
  const out = [];
  (function walk(o) {
    if (o !== root && skip(o)) return;
    if (isBody(o)) out.push(o);
    for (const c of o.children) walk(c);
  })(root);
  return out;
}

function layout(root) {
  const data = root.userData;
  if (data.bike || data.parkedBus || (data.half ?? 1.19) > 3) return [];
  const frame = frameOf(root);
  root.updateWorldMatrix(true, true);
  const toBody = frame.matrixWorld.clone().invert(),
    m = new T.Matrix4(),
    box = new T.Box3(),
    piece = new T.Box3();
  for (const mesh of bodyMeshes(root)) {
    mesh.geometry.computeBoundingBox();
    piece.copy(mesh.geometry.boundingBox);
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
      region: (x, y, z) => z < min.z + 0.3 && y > low && y < bumperTop,
      centre: [0, min.z],
      reach: [1.15, 0.65],
    },
    {
      key: "bumperR",
      kind: "bumper",
      region: (x, y, z) => z > max.z - 0.28 && y > low && y < bumperTop,
      centre: [0, max.z],
      reach: [1.15, 0.65],
    },
  ];
  // Doors: sedans and vans have four hung on the front edge; an auto
  // rickshaw is open-sided and a tempo's load bed has no doors.
  const tempo = (data.height ?? 0) > 2.4;
  if (!data.auto && (data.model || (data.half ?? 1.19) >= 0.9)) {
    const mid = (wf + wr) / 2 - 0.05;
    const spans = data.truck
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
      ]) {
        const edge = s > 0 ? max.x : min.x;
        panels.push({
          key: "door" + end + side,
          kind: "door",
          side: s,
          region: (x, y, z) =>
            s * x > s * edge - 0.24 &&
            y > min.y + 0.22 &&
            y < top &&
            z > z0 &&
            z < z1,
          centre: [edge, (z0 + z1) / 2],
          reach: [0.55, 0.55],
          hinge: [edge, (min.y + top) / 2, z0],
          length: z1 - z0,
        });
      }
  }
  for (const p of panels) {
    p.wear = 0;
    p.state = "on";
    p.bounds = { min: min.clone(), max: max.clone() };
  }
  return panels;
}

export function panelsOf(root) {
  const data = root.userData;
  if (!data.panels) {
    data.panels = {};
    for (const p of layout(root)) data.panels[p.key] = p;
  }
  return data.panels;
}

// Move the triangles of `region` out of every body mesh into a new group of
// meshes in body space, leaving an inset dark copy behind.
function carve(root, region, save) {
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
    const vertex = (t, k) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const taken = [];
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
function pivot(piece, [x, y, z]) {
  piece.position.set(x, y, z);
  for (const m of piece.children) m.position.set(-x, -y, -z);
}

function hang(root, p, nx) {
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
    pivot(p.piece, [end, min.y + 0.45, z]);
    p.axis = "z";
    p.target = (end < 0 ? 1 : -1) * 0.22;
  } else {
    pivot(p.piece, p.hinge);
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

function tearOff(root, p, nx, nz) {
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
  const fwd = Number.isFinite(st?.speed) ? st.speed : 0;
  const d = {
    group: piece,
    vx: ox * (1 + Math.random() * 2) - Math.sin(yaw) * fwd * 0.6,
    vy: 1.2 + Math.random() * 2,
    vz: oz * (1 + Math.random() * 2) - Math.cos(yaw) * fwd * 0.6,
    wx: (Math.random() - 0.5) * 8,
    wy: (Math.random() - 0.5) * 6,
    wz: (Math.random() - 0.5) * 8,
    floor: root.position.y,
    life: DEBRIS_LIFE,
    rest: false,
    source: root,
    age: 0,
  };
  debris.push(d);
  while (debris.length > MAX_DEBRIS) debris.shift().group.removeFromParent();
  p.piece = null;
}

export function wearPanels(root, amount, x, z, nx, nz, save) {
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

export function clearPanels(root) {
  const panels = root.userData?.panels;
  if (!panels) return;
  for (const p of Object.values(panels)) {
    hanging.delete(p);
    p.piece?.removeFromParent();
    p.recess?.removeFromParent();
  }
  delete root.userData.panels;
}

const q = new T.Quaternion(),
  oq = new T.Quaternion(),
  e = new T.Euler(),
  box = new T.Box3(),
  box2 = new T.Box3();

// World bounding box of a piece (left in `box`); returns its lowest point.
function lowest(g) {
  g.updateWorldMatrix(false, true);
  box.makeEmpty();
  for (const m of g.children) {
    m.geometry.boundingBox ?? m.geometry.computeBoundingBox();
    box.union(box2.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
  }
  return box.min.y;
}

// A fallen part as a flat capsule along its longer horizontal side.
const THICK = 0.12;
function capsuleOf(out) {
  const { min, max } = box,
    cx = (min.x + max.x) / 2,
    cz = (min.z + max.z) / 2;
  const sx = max.x - min.x,
    sz = max.z - min.z;
  const h = Math.max(0, Math.max(sx, sz) / 2 - THICK);
  if (sx > sz) out.splice(0, 4, cx - h, cz, cx + h, cz);
  else out.splice(0, 4, cx, cz - h, cx, cz + h);
  out.top = max.y;
  return out;
}

// Vehicle velocities from their motion between steps.
const motion = new WeakMap();
let stepCount = 0;
function velocityOf(root, dt) {
  let m = motion.get(root);
  const { x, z } = root.position;
  if (!m) motion.set(root, (m = { x, z, vx: 0, vz: 0, step: stepCount }));
  if (m.step !== stepCount) {
    const fresh = m.step === stepCount - 1;
    m.vx = fresh ? (x - m.x) / dt : 0;
    m.vz = fresh ? (z - m.z) / dt : 0;
    m.x = x;
    m.z = z;
    m.step = stepCount;
  }
  return m;
}

const seg = [0, 0, 0, 0],
  ends = [0, 0, 0, 0],
  near = [0, 0, 0, 0];
const ANGLES = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);

// Shoved by any vehicle overlapping it: pushed clear and, if the vehicle
// moves into it, knocked along at the vehicle's speed (it is far lighter).
function hitVehicles(d, world, dt) {
  const g = d.group;
  capsuleOf(seg);
  const px = (seg[0] + seg[2]) / 2,
    pz = (seg[1] + seg[3]) / 2;
  for (const root of world.vehicles()) {
    if (!root || root.visible === false) continue;
    if (root === d.source && d.age < 0.4) continue;
    const dx = root.position.x - px,
      dz = root.position.z - pz;
    if (dx * dx + dz * dz > 36) continue;
    if (
      Math.abs(root.position.y - d.floor) > 2 ||
      seg.top < root.position.y - 0.2
    )
      continue;
    const u = root.userData,
      half = u.half ?? 1.19,
      radius = u.bike ? 0.413 : 0.935,
      yaw = root.rotation.y,
      fx = -Math.sin(yaw) * half,
      fz = -Math.cos(yaw) * half;
    ends[0] = root.position.x - fx;
    ends[1] = root.position.z - fz;
    ends[2] = root.position.x + fx;
    ends[3] = root.position.z + fz;
    const dist = closestSegments(...seg, ...ends, near);
    const reach = THICK + radius;
    if (dist >= reach) continue;
    let nx, nz;
    if (dist > 1e-4) {
      nx = (near[0] - near[2]) / dist;
      nz = (near[1] - near[3]) / dist;
    } else {
      nx = px - root.position.x;
      nz = pz - root.position.z;
      const l = Math.hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
    }
    // Out of the body...
    const depth = reach - dist;
    g.position.x += nx * depth;
    g.position.z += nz * depth;
    // ...and away at the speed it was struck.
    const car = velocityOf(root, dt);
    const rvx = d.vx - car.vx,
      rvz = d.vz - car.vz,
      vn = rvx * nx + rvz * nz;
    if (vn < 0) {
      d.vx -= 1.35 * vn * nx;
      d.vz -= 1.35 * vn * nz;
      // Driven over or punted: it lifts and tumbles.
      const kick = Math.min(4, -vn * 0.35);
      d.vy = Math.max(d.vy, kick);
      d.wx += (Math.random() - 0.5) * kick * 4;
      d.wy += (Math.random() - 0.5) * kick * 3;
      d.wz += (Math.random() - 0.5) * kick * 4;
      if (-vn > 0.3) d.rest = false;
    }
  }
}

// Bounce off static geometry: undo the step, reflect off the wall normal.
// The whole footprint counts (corners, edge middles and centre of the
// world box), since a part may come to lie at any angle.
const FOOT = [-1, 0, 1];
// Is the footprint in `box`, shifted by (x, z), clear of static geometry?
function footClear(world, x = 0, z = 0) {
  const { min, max } = box,
    cx = (min.x + max.x) / 2,
    cz = (min.z + max.z) / 2,
    hx = Math.max(0, (max.x - min.x) / 2 - 0.05),
    hz = Math.max(0, (max.z - min.z) / 2 - 0.05);
  return FOOT.every((i) =>
    FOOT.every((j) => world.clear(cx + i * hx + x, cz + j * hz + z, 0.05)),
  );
}
function hitWalls(d, world, ox, oz, oq) {
  const clear = (x, z) => footClear(world, x, z);
  if (clear(0, 0)) return;
  const g = d.group;
  // Outward normal: the directions nearby that are free.
  let nx = 0,
    nz = 0;
  for (const a of ANGLES) {
    const sx = Math.sin(a),
      sz = Math.cos(a);
    if (clear(sx * 0.3, sz * 0.3)) {
      nx += sx;
      nz += sz;
    }
  }
  const l = Math.hypot(nx, nz);
  g.position.x = ox;
  g.position.z = oz;
  // The turn could have swung an end into the wall as well.
  g.quaternion.copy(oq);
  d.wx *= -0.4;
  d.wy *= -0.4;
  d.wz *= -0.4;
  if (l < 1e-6) {
    d.vx = d.vz = 0;
    return;
  }
  nx /= l;
  nz /= l;
  const vn = d.vx * nx + d.vz * nz;
  if (vn < 0) {
    d.vx -= 1.3 * vn * nx;
    d.vz -= 1.3 * vn * nz;
    // Scrape along the wall and spin off it.
    d.vx *= 0.7;
    d.vz *= 0.7;
    d.wy += (Math.random() - 0.5) * Math.abs(vn) * 3;
  }
}

export function stepPanels(dt, world = null) {
  if (!(dt > 0)) return;
  dt = Math.min(dt, 0.05);
  stepCount++;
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
      g.removeFromParent();
      debris.splice(i, 1);
      continue;
    }
    if (d.life < 2) g.scale.setScalar(Math.max(0.01, d.life / 2));
    d.age += dt;
    if (world?.vehicles) {
      lowest(g);
      hitVehicles(d, world, dt);
    }
    if (d.rest) continue;
    d.vy -= GRAVITY * dt;
    const ox = g.position.x,
      oz = g.position.z;
    oq.copy(g.quaternion);
    g.position.x += d.vx * dt;
    g.position.y += d.vy * dt;
    g.position.z += d.vz * dt;
    q.setFromEuler(e.set(d.wx * dt, d.wy * dt, d.wz * dt));
    g.quaternion.premultiply(q);
    // Lowest point of the piece against the road.
    const under = d.floor + 0.01 - lowest(g);
    if (world?.clear && box.min.y < d.floor + 2.5)
      hitWalls(d, world, ox, oz, oq);
    if (under > 0) {
      g.position.y += under;
      if (d.vy < 0) d.vy *= -0.25;
      // Scrape along the road and stop tumbling.
      const f = Math.exp(-6 * dt);
      d.vx *= f;
      d.vz *= f;
      d.wx *= f;
      d.wy *= f;
      d.wz *= f;
      if (
        Math.hypot(d.vx, d.vy, d.vz) < 0.15 &&
        Math.hypot(d.wx, d.wy, d.wz) < 0.3
      ) {
        // Lay it flat-ish where it fell, unless that tips it into a wall.
        oq.copy(g.quaternion);
        const oy = g.position.y;
        e.setFromQuaternion(g.quaternion, "YXZ");
        e.x *= 0.5;
        e.z *= 0.5;
        g.quaternion.setFromEuler(e);
        g.position.y += d.floor + 0.01 - lowest(g);
        if (world?.clear && !footClear(world)) {
          g.quaternion.copy(oq);
          g.position.y = oy;
        }
        d.rest = true;
      }
    }
  }
}

// For tests.
export const _state = { hanging, debris };
