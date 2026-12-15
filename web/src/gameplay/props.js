// Small loose things you can shoot: the fruit stacked on the market carts.
// Each piece sits in the city's static instanced batch until something
// disturbs it; then it leaves the batch and becomes a rigid sphere that
// falls, bounces off the cart bed and the road, rolls and comes to rest.
// Pieces resting on one that leaves the pile lose their support and follow.
//
//   const props = createProps(scene, { ground });
//   props.cast(ray, far)      nearest piece on a ray within far metres:
//                             { point, normal, ref, kind: "fruit" } or null
//   props.shoot(ref, point, velocity)
//                             burst the piece hit, knock its neighbours loose
//   props.update(dt)
//
// The pure stepping (stepBodies) is exported for tests.

import * as T from "three";

const G = 9.81;
const CELL = 2;
const MAX_LOOSE = 160;
const key = (x, z) => Math.floor(x / CELL) * 8192 + Math.floor(z / CELL);

// Advance loose spheres one step against a ground height, cart beds, the
// pieces still stacked (immovable) and each other.
export function stepBodies(
  bodies,
  dt,
  { ground, beds = [], fixed = () => [] },
) {
  const n = Math.max(1, Math.ceil(dt / 0.008)),
    h = dt / n;
  for (let step = 0; step < n; step++) {
    for (const b of bodies) {
      if (b.sleep) continue;
      b.vy -= G * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      // Floor: the road, or a cart bed it is above.
      let floor = ground(b.x, b.z);
      for (const bed of beds)
        if (
          Math.abs(b.x - bed.x) < bed.hx &&
          Math.abs(b.z - bed.z) < bed.hz &&
          b.y - b.r > bed.top - 0.05
        )
          floor = Math.max(floor, bed.top);
      if (b.y - b.r < floor) {
        b.y = floor + b.r;
        if (b.vy < -0.5) {
          b.vy *= -0.32;
          b.bounced = (b.bounced ?? 0) + 1;
        } else b.vy = 0;
        // Rolling resistance and scuffing.
        const sp = Math.hypot(b.vx, b.vz),
          loss = 1.4 * h;
        const k = sp > loss ? (sp - loss) / sp : 0;
        b.vx *= k;
        b.vz *= k;
        // Roll without slipping (for the spin you see).
        b.ax += (b.vz / b.r) * h;
        b.az -= (b.vx / b.r) * h;
      } else {
        b.ax += b.wx * h;
        b.az += b.wz * h;
      }
      // Pieces still stacked are immovable.
      for (const s of fixed(b)) collide(b, s, true);
    }
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++)
        collide(bodies[i], bodies[j], false);
    for (const b of bodies) {
      if (b.sleep) continue;
      if (Math.hypot(b.vx, b.vy, b.vz) < 0.04) {
        if ((b.still = (b.still ?? 0) + h) > 0.4) b.sleep = true;
      } else b.still = 0;
    }
  }
}
function collide(a, b, fixed) {
  const dx = a.x - b.x,
    dy = a.y - b.y,
    dz = a.z - b.z;
  const reach = a.r + b.r,
    d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= reach * reach || d2 < 1e-10) return;
  if (!fixed && a.sleep && b.sleep) return;
  const d = Math.sqrt(d2),
    nx = dx / d,
    ny = dy / d,
    nz = dz / d,
    depth = reach - d;
  const wa = fixed ? 1 : 0.5,
    wb = fixed ? 0 : 0.5;
  a.x += nx * depth * wa;
  a.y += ny * depth * wa;
  a.z += nz * depth * wa;
  if (!fixed) {
    b.x -= nx * depth * wb;
    b.y -= ny * depth * wb;
    b.z -= nz * depth * wb;
  }
  const rvx = a.vx - (fixed ? 0 : b.vx),
    rvy = a.vy - (fixed ? 0 : b.vy),
    rvz = a.vz - (fixed ? 0 : b.vz);
  const vn = rvx * nx + rvy * ny + rvz * nz;
  if (vn >= 0) return;
  const j = (-(1 + 0.25) * vn) / (fixed ? 1 : 2);
  a.vx += j * nx;
  a.vy += j * ny;
  a.vz += j * nz;
  // Tangential friction.
  a.vx *= 0.97;
  a.vz *= 0.97;
  if (!fixed) {
    b.vx -= j * nx;
    b.vy -= j * ny;
    b.vz -= j * nz;
    if (Math.abs(vn) > 0.15) a.sleep = b.sleep = false;
  }
}

export function createProps(scene, { ground = () => 0, onBurst = null } = {}) {
  const cells = new Map(),
    beds = [];
  let loose = null,
    looseMesh = null;
  const m = new T.Matrix4(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    s = new T.Vector3(),
    e = new T.Euler(),
    sphere = new T.Sphere(),
    hidden = new T.Matrix4().makeScale(0, 0, 0);
  const bodies = [];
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
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      m.decompose(p, q, s);
      const c = new T.Color();
      o.getColorAt(i, c);
      const item = {
        mesh: o,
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
      cells.get(k).push(item);
    }
  });
  loose = looseMesh;
  function around(x, z, r, fn) {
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
  // Leave the static pile and become a loose body.
  function release(it, vx, vy, vz, scale = 1) {
    if (!it.alive) return;
    it.alive = false;
    it.mesh.setMatrixAt(it.index, hidden);
    it.mesh.instanceMatrix.needsUpdate = true;
    if (bodies.length >= MAX_LOOSE) bodies.shift();
    bodies.push({
      x: it.x,
      y: it.y,
      z: it.z,
      vx,
      vy,
      vz,
      r: it.r * scale,
      color: it.color,
      ax: Math.random() * 6,
      az: Math.random() * 6,
      wx: (Math.random() - 0.5) * 20,
      wz: (Math.random() - 0.5) * 20,
    });
  }
  // Pieces resting on a removed one topple off towards the gap, and so on
  // up the pile.
  function unsettle(x, y, z, r) {
    const queue = [[x, y, z, r]];
    while (queue.length) {
      const [qx, qy, qz, qr] = queue.shift();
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
    cast(ray, far) {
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
                kind: "fruit",
              };
            }
          }
      return best;
    },
    shoot(it, point, velocity) {
      if (!it?.alive) return;
      const dir = velocity.clone().normalize();
      // The piece hit bursts: two halves thrown on with the bullet.
      release(it, dir.x * 3.2, 1.2 + dir.y * 2, dir.z * 3.2, 0.62);
      const half = bodies[bodies.length - 1];
      bodies.push({
        ...half,
        vx: dir.x * 2 + (Math.random() - 0.5) * 2,
        vy: 1.6,
        vz: dir.z * 2 + (Math.random() - 0.5) * 2,
        wx: -half.wx,
        wz: -half.wz,
      });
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
    update(dt) {
      if (!bodies.length || !(dt > 0)) return;
      stepBodies(bodies, Math.min(dt, 0.05), {
        ground,
        beds,
        fixed: (b) => {
          const out = [];
          around(b.x, b.z, b.r + 0.1, (it) => out.push(it));
          return out;
        },
      });
      for (const [i, b] of bodies.entries()) {
        p.set(b.x, b.y, b.z);
        q.setFromEuler(e.set(b.ax, 0, b.az));
        s.setScalar(b.r * 2);
        loose.setMatrixAt(i, m.compose(p, q, s));
        loose.setColorAt(i, b.color);
      }
      loose.count = bodies.length;
      loose.instanceMatrix.needsUpdate = true;
      loose.instanceColor.needsUpdate = true;
    },
  };
  return api;
}
