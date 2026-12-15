// How a patrol SUV finds the player: along the streets of the streamed map,
// through the gaps in the Fort's perimeter, or over the Fort grid
// (police.js waypoint()). Plain data, no three.js.
//
//   const route = createPursuitRoute({ streets, covers })
//   route.aim(car, target, dt)   -> { x, z, final, speed } for steerKeys()
//   route.spawns(pos, ready)     -> [{ x, z, yaw }] on the streets around
import { EXITS, FORT, TILE, tileKey } from "../world/open/geo.js";
import { GRID, waypoint } from "./police.js";

const PACE = [18, 24, 30]; // m/s by street class
const CLOSE = 22; // m at which a van drives straight at the player
const REPLAN = 0.5; // s between searches
const GRIP = 7; // m/s² a van may corner at
const BRAKE = 6; // m/s² it plans to slow at
const STEP = 5; // m between points of a planned route
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Each gap as the junction inside and a point on the street outside.
export const GATES = EXITS.map(([x0, x1, z0, z1]) => {
  if (x1 === FORT.x1) {
    const z = (z0 + z1) / 2;
    return { inner: { x: GRID.avenues.at(-1), z }, outer: { x: x1 + 12, z } };
  }
  const x = (x0 + x1) / 2,
    s = Math.sign(z0);
  return {
    inner: { x, z: s * GRID.streets.at(-1) },
    outer: { x, z: s * (FORT.z1 + 12) },
  };
});

export function createPursuitRoute({ streets, covers }) {
  const links = streets.nodes.map((_, node) =>
    streets.at(node).map((street) => ({
      street,
      to: street.a === node ? street.b : street.a,
    })),
  );

  function locate(q) {
    let best = null;
    streets.query(q.x, q.z, (street, d, _y, s) => {
      if (!best || d - street.half < best.d - best.street.half)
        best = { street, s, d };
    });
    if (best) return best;
    const far = streets.nearest(q.x, q.z, 600);
    return far && { street: far.street, s: far.s, d: far.distance };
  }

  /** Shortest way between two points on streets: [{ street, from, to }]. */
  function search(a, b) {
    const n = streets.nodes.length,
      cost = new Float64Array(n).fill(Infinity),
      via = Array.from({ length: n }, () => null),
      done = new Uint8Array(n);
    cost[a.street.a] = a.s;
    cost[a.street.b] = Math.min(cost[a.street.b], a.street.length - a.s);
    let total = a.street === b.street ? Math.abs(a.s - b.s) : Infinity,
      last = -1;
    for (;;) {
      let at = -1;
      for (let k = 0; k < n; k++)
        if (!done[k] && cost[k] < total && (at < 0 || cost[k] < cost[at]))
          at = k;
      if (at < 0) break;
      done[at] = 1;
      for (const [end, rest] of [
        [b.street.a, b.s],
        [b.street.b, b.street.length - b.s],
      ])
        if (end === at && cost[at] + rest < total)
          [total, last] = [cost[at] + rest, at];
      for (const { street, to } of links[at])
        if (cost[at] + street.length < cost[to]) {
          cost[to] = cost[at] + street.length;
          via[to] = { street, from: at };
        }
    }
    if (total === Infinity) return null;
    if (last < 0) return [{ street: a.street, from: a.s, to: b.s }];
    const legs = [];
    // Which end of the last street the search arrived at.
    const ends = (street, node, s) =>
      street.a === node && (street.b !== node || s < street.length / 2)
        ? 0
        : street.length;
    legs.push({ street: b.street, from: ends(b.street, last, b.s), to: b.s });
    let node = last;
    while (via[node]) {
      const { street, from } = via[node],
        start = street.a === from ? 0 : street.length;
      legs.push({ street, from: start, to: street.length - start });
      node = from;
    }
    legs.push({ street: a.street, from: a.s, to: ends(a.street, node, a.s) });
    return legs.reverse();
  }

  /** Points along a route with the speed each can be taken at. */
  function plan(from, to) {
    const a = locate(from),
      b = locate(to);
    if (!a || !b) return null;
    const legs = search(a, b);
    if (!legs) return null;
    const points = [];
    for (const { street, from: s0, to: s1 } of legs) {
      const n = Math.max(1, Math.round(Math.abs(s1 - s0) / STEP));
      for (let k = points.length ? 1 : 0; k <= n; k++) {
        const q = streets.along(street, s0 + ((s1 - s0) * k) / n, {});
        points.push({ x: q.x, z: q.z, v: PACE[street.class], d: 0 });
      }
    }
    for (let k = 1; k < points.length; k++)
      points[k].d = points[k - 1].d + dist(points[k], points[k - 1]);
    // Corner speed from the bend over a car length or two either side.
    for (let k = 2; k < points.length - 2; k++) {
      const [p, q, r] = [points[k - 2], points[k], points[k + 2]],
        turn =
          Math.atan2(r.x - q.x, r.z - q.z) - Math.atan2(q.x - p.x, q.z - p.z),
        bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))),
        radius = dist(p, r) / 2 / Math.max(0.01, bend);
      q.v = Math.min(q.v, Math.max(6.5, Math.sqrt(GRIP * radius)));
    }
    for (let k = points.length - 2; k >= 0; k--)
      points[k].v = Math.min(
        points[k].v,
        Math.sqrt(
          points[k + 1].v ** 2 + 2 * BRAKE * (points[k + 1].d - points[k].d),
        ),
      );
    return { points, at: 0 };
  }

  /** Follow the streets from the van to `target`. */
  function follow(car, target, dt) {
    const q = car.root.position;
    let r = car.route;
    if (!r || (r.age += dt) > REPLAN || dist(r.target, target) > 60) {
      const fresh = plan(q, target);
      // Spread the vans' searches over different frames.
      r = car.route = fresh && {
        ...fresh,
        age: Math.random() * 0.1,
        target: { x: target.x, z: target.z },
      };
    }
    if (!r) return { x: target.x, z: target.z, final: true };
    const { points } = r;
    while (
      r.at + 1 < points.length &&
      dist(q, points[r.at + 1]) <= dist(q, points[r.at])
    )
      r.at++;
    const here = points[r.at],
      end = points.at(-1),
      reach = 7 + (car.speed > 0 ? car.speed : 0) * 0.55;
    // The end of the road: the player is off it, so drive straight at them.
    if (end.d - here.d < 8 && dist(q, end) < 14)
      return { x: target.x, z: target.z, final: true };
    let k = r.at;
    while (k + 1 < points.length && points[k].d < here.d + reach) k++;
    return { x: points[k].x, z: points[k].z, final: false, speed: here.v };
  }

  const gateFor = (from, to, side) => {
    const key = side === "in" ? "outer" : "inner";
    return GATES.reduce((a, b) =>
      dist(from, b[key]) + dist(b[key], to) <
      dist(from, a[key]) + dist(a[key], to)
        ? b
        : a,
    );
  };
  const steady = (aim) => ({ x: aim.x, z: aim.z, final: false, speed: 10 });

  return {
    plan,
    aim(car, target, dt) {
      const q = car.root.position,
        outside = covers(q.x, q.z),
        away = covers(target.x, target.z);
      if (dist(q, target) < CLOSE)
        return { x: target.x, z: target.z, final: true };
      if (outside && away) return follow(car, target, dt);
      if (!outside && !away) return waypoint(q, target);
      if (outside) {
        // Back into the Fort: to the gap, then through it.
        const gate = gateFor(q, target, "in");
        return dist(q, gate.outer) < 16
          ? steady(gate.inner)
          : follow(car, gate.outer, dt);
      }
      const gate = gateFor(q, target, "out"),
        { inner, outer } = gate,
        l = dist(inner, outer),
        ux = (outer.x - inner.x) / l,
        uz = (outer.z - inner.z) / l,
        along = (q.x - inner.x) * ux + (q.z - inner.z) * uz,
        off = Math.abs((q.x - inner.x) * uz - (q.z - inner.z) * ux);
      if (along > -10 && off < 12) return steady(outer);
      return { ...waypoint(q, inner), final: false };
    },
    /** Street points within a tile or so, facing the player. */
    spawns(pos, ready = () => true) {
      const list = [],
        cx = Math.floor(pos.x / TILE),
        cz = Math.floor(pos.z / TILE);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const { street, k } of streets.inTile(tileKey(cx + i, cz + j))) {
            const x = street.x[k],
              z = street.z[k];
            if (!covers(x, z) || !ready(x, z)) continue;
            let dx = street.x[k + 1] - x,
              dz = street.z[k + 1] - z;
            if (dx * (pos.x - x) + dz * (pos.z - z) < 0) [dx, dz] = [-dx, -dz];
            list.push({ x, z, yaw: Math.atan2(-dx, -dz) });
          }
      return list;
    },
  };
}
