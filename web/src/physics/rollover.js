// Cars roll over when a hard side hit trips them.
//
// startRoll(root, side, dv)   a sideways velocity change dv (m/s) toward
//                             local +X (side > 0) or -X tips the body up on
//                             its far wheels. Small kicks lift two wheels and
//                             drop back; big ones carry it over onto its
//                             side or roof, or all the way round.
// stepRoll(root, dt)          advance the roll and pose the body. Returns the
//                             sideways ground travel (m, along the roll
//                             direction) the rolling caused this step, for
//                             the caller to move the body by.
// unroll(root)                put the body back upright (repair, recycle).
// rolled(root)                true while not on its wheels.
//
// The cross-section is a rigid four-cornered shape (track width at the
// sills, a narrower roof) rolling over whichever corner is lowest, driven
// by gravity about that corner. Each time a new corner hits the road the
// roll loses most of its speed, and a slow landing settles flat on that
// face. State lives in root.userData.roll:
//   { side, angle, rate, done }   angle 0 upright, π/2 on its side, π roof.
//
// The posing rotates a "Roll" group that holds the vehicle's parts about
// the centre of mass, so root.position and the yaw (which the contact solver
// and traffic own) never change.

import { G } from "./rigid.js";

const LANDING = 0.45; // share of roll rate kept when a new corner lands
const SETTLE = 1.8; // rad/s: a landing slower than this comes to rest
export const ROLL_DV = 5; // m/s sideways change that lifts a car

export function rollShape(root) {
  const u = root.userData;
  const small = (u.half ?? 1.19) < 0.9;
  const w = (u.halfWidth ?? (small ? 0.69 : 0.94)) * 0.92,
    H = u.height ?? (small ? 1.75 : 1.55),
    hc = H * 0.42; // centre of mass above the road
  // Corners relative to the centre of mass, in (lateral, up): right sill,
  // right roof, left roof, left sill, going round.
  const corners = [
    [w, -hc],
    [w * 0.78, H - hc],
    [-w * 0.78, H - hc],
    [-w, -hc],
  ];
  return { w, H, hc, corners, inertia: (4 * w * w + H * H) / 12 };
}

// Lowest corner after rotating by `angle`; ties go the way it is rolling.
function lowest(corners, angle, rate) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  let best = -1,
    by = Infinity,
    bl = 0;
  for (let i = 0; i < corners.length; i++) {
    const [l, y] = corners[i];
    const rl = l * c + y * s,
      ry = -l * s + y * c;
    if (
      ry < by - 1e-6 ||
      (Math.abs(ry - by) <= 1e-6 && (rate >= 0 ? rl > bl : rl < bl))
    ) {
      best = i;
      by = ry;
      bl = rl;
    }
  }
  return { i: best, l: bl, y: by };
}

export function rolled(root) {
  return !!root.userData.roll;
}

export function startRoll(root, side, dv) {
  const u = root.userData;
  if (u.bike || u.parkedBus || (u.half ?? 1.19) > 3) return false;
  const shape = rollShape(root);
  const [l0, y0] = shape.corners[0];
  // Trip about the far sill: the kick's moment arm is the centre of mass
  // height, over the inertia about that sill. Tyres scrub off a share.
  const kI = l0 * l0 + y0 * y0 + shape.inertia;
  const rate = (0.7 * Math.abs(dv) * shape.hc) / kI;
  const st = u.roll;
  if (st && !st.done) {
    // Already rolling: a further kick the same way adds to it.
    if (Math.sign(side) === st.side) st.rate += rate * 0.5;
    return false;
  }
  if (st?.done) {
    st.done = false;
    st.rate += Math.sign(side) === st.side ? rate : -rate;
    return true;
  }
  u.roll = {
    side: side < 0 ? -1 : 1,
    angle: 0,
    rate,
    done: false,
    pivot: 0,
  };
  return true;
}

// The vehicle's parts under one group we can rotate.
function body(root) {
  let g = root.userData.rollBody;
  if (!g) {
    g = new root.constructor();
    g.name = "Roll";
    root.userData.rollBody = g;
  }
  if (g.parent !== root) root.add(g);
  // Keep ground shadows on the road; everything else (late additions such
  // as a rider too) rolls with the body.
  for (const o of Array.from(root.children))
    if (o !== g && !o.userData.groundShadow) g.add(o);
  return g;
}

function pose(root, st, shape) {
  const g = body(root);
  const low = lowest(shape.corners, st.angle, st.rate);
  const height = -low.y; // centre of mass above the road
  // Rotate about the centre of mass at (0, hc) and lift it to `height`.
  g.rotation.z = -st.side * st.angle;
  g.position.x = -st.side * shape.hc * Math.sin(st.angle);
  g.position.y = height - shape.hc * Math.cos(st.angle);
  // Shadows fade as the body leaves its wheels.
  for (const o of root.children)
    if (o.userData.groundShadow)
      o.visible = st.angle < 0.5 || Math.abs(st.angle - 2 * Math.PI) < 0.5;
}

export function stepRoll(root, dt, onLand) {
  const st = root.userData.roll;
  if (!st) return 0;
  const shape = rollShape(root);
  let travel = 0;
  if (!st.done) {
    const n = Math.max(1, Math.ceil(dt / 0.004)),
      h = dt / n;
    for (let k = 0; k < n && !st.done; k++) {
      const p = lowest(shape.corners, st.angle, st.rate);
      // Gravity about the pivot corner: arm is the centre of mass's
      // sideways offset from it.
      const arm = -p.l;
      st.rate +=
        ((G * arm) / (p.l * p.l + p.y * p.y + shape.inertia)) * h -
        0.25 * st.rate * h;
      const d = st.rate * h;
      // Rolling about the pivot carries the centre of mass sideways.
      const c = Math.cos(d),
        s = Math.sin(d);
      const rl = -p.l,
        ry = -p.y;
      travel += rl * c + ry * s - rl;
      st.angle += d;
      const q = lowest(shape.corners, st.angle, st.rate);
      if (q.i !== p.i && q.y < p.y - 1e-5) {
        // A new corner struck the road.
        const speed = Math.abs(st.rate) * Math.hypot(q.l, q.y);
        onLand?.(q.i, speed, st);
        st.rate *= LANDING;
        if (Math.abs(st.rate) < SETTLE) {
          // Lie flat on the face between the two corners.
          const [al, ay] = shape.corners[p.i],
            [bl, by] = shape.corners[q.i];
          const el = bl - al,
            ey = by - ay;
          const ca = Math.cos(st.angle),
            sa = Math.sin(st.angle);
          const rel = el * ca + ey * sa,
            rey = -el * sa + ey * ca;
          let tilt = Math.atan2(rey, rel);
          if (tilt > Math.PI / 2) tilt -= Math.PI;
          if (tilt < -Math.PI / 2) tilt += Math.PI;
          st.angle -= tilt;
          st.rate = 0;
          st.done = true;
        }
      }
    }
  }
  pose(root, st, shape);
  // Back on its wheels: nothing left to model.
  const turns = st.angle / (2 * Math.PI);
  if (st.done && Math.abs(turns - Math.round(turns)) < 0.02) unroll(root);
  return st.side * travel;
}

export function unroll(root) {
  const g = root.userData?.rollBody;
  if (g) {
    for (const o of Array.from(g.children)) root.add(o);
    g.removeFromParent();
    delete root.userData.rollBody;
  }
  if (root.userData?.roll) delete root.userData.roll;
  for (const o of root.children ?? [])
    if (o.userData.groundShadow) o.visible = true;
}
