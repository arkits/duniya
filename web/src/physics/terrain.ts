// The city as Rapier colliders, built in 8 m patches around whatever is
// tumbling and dropped again once nothing has needed them for a while.
//
//   const terrain = createTerrain(world, { ground, clear, origin });
//   terrain.cover(x, z, reach)   have the patches around a point ready
//   terrain.hold(x, z, reach)    keep those there already, if any
//   terrain.drop(x, z, reach)    something there broke or was put back:
//                                build them afresh
//   terrain.settle()             ...now: before every step of the world
//   terrain.expire(dt)           forget patches nobody covered lately
//   terrain.clear()              drop them all (the origin moved)
//
// The game describes its world with two questions, ground(x, z) => height and
// clear(x, z, r, y) => does a disc of radius r at height y stand free? Every
// district answers them its own way. Driving and walking use the same answers,
// so nothing here can disagree with where the player may go.
//
//   * The ground becomes a height field, sampled every half metre.
//   * Walls, poles and railings are traced: marching squares over a lattice
//     of clear() samples, each crossing refined by bisection. The trace runs
//     a little outside the solids, where even a thin pole spans a lattice
//     cell, and is pulled back onto them afterwards.
//   * wet(x, z, r, y), where given, says where a thing may lie in the water.
//     Nothing stands along the bank, so whatever slides that far falls in.
//   * blocks(x, z, size), where given, has the convex blocks of what is over
//     the ground of a patch: the flyovers.

import RAPIER, { FRUIT, GROUND, WALL, groups } from "./rapier.ts";
import type { RigidBody, World } from "@dimforge/rapier3d-compat";
import type { RoadClear, XZ } from "../types/vehicles.ts";

/** [x, z] corners of a wall, with the solid on the left. */
type Outline = number[][];
type Clear = NonNullable<RoadClear["point"]>;
/** The corners of convex blocks, x y z, near a square of ground. */
export type Blocks = (x: number, z: number, size: number) => Float32Array[];
interface Patch {
  body: RigidBody;
  idle: number;
}

export const PATCH = 8; // m
const ROWS = 16; // ground cells per side
const N = 32; // wall lattice cells per side
const CELL = PATCH / N;
// A patch runs on a little past its edge, under the surface of the next one.
// A bare edge would stop whatever slides across it.
const DIP = 0.01, // m the ground dips over its last half metre
  TAIL = 0.2, // m a wall goes on
  TUCK = 0.01; // m further into the solid
const PAD = 0.15; // m outside the solids the trace runs
const TALL = 4; // m a wall rises above the ground
// Something free at the first height is no taller than the second: a bench or
// the seawall, a kiosk, a stall with its canopy.
const TOPS = [
  [1.25, 1],
  [2.1, 2],
  [3, 2.8],
];
const KEEP = 6; // s
const DEEP = -30; // m: where there is no ground at all

// Solid corners of a lattice cell (1: x0z0, 2: x1z0, 4: x1z1, 8: x0z1) to the
// cell edges the outline joins, walking with the solid on the left. Edges:
// 0 z0, 1 x1, 2 z1, 3 x0.
const TRACE: [from: number, to: number][][] = [
  [],
  [[3, 0]],
  [[0, 1]],
  [[3, 1]],
  [[1, 2]],
  [
    [3, 0],
    [1, 2],
  ],
  [[0, 2]],
  [[3, 2]],
  [[2, 3]],
  [[2, 0]],
  [
    [0, 1],
    [2, 3],
  ],
  [[2, 1]],
  [[1, 3]],
  [[1, 0]],
  [[0, 3]],
  [],
];

/**
 * Outlines of the solids in a square patch with corner (x0, z0), as polylines
 * [[x, z], ...] with the solid on the left (on a map, x east and z south). A closed outline repeats its
 * first point at the end.
 */
export function traceWalls(clear: Clear, x0: number, z0: number): Outline[] {
  const S = N + 1,
    state = new Int8Array(S * S).fill(-1);
  const at = (i: number, j: number) => {
    const k = j * S + i;
    if (state[k] < 0)
      state[k] = clear(x0 + i * CELL, z0 + j * CELL, PAD) ? 0 : 1;
    return state[k];
  };
  // Quadrants a big disc finds empty need no closer look.
  let any = false;
  (function split(i: number, j: number, size: number) {
    const half = (size * CELL) / 2;
    if (
      clear(x0 + i * CELL + half, z0 + j * CELL + half, half * 1.4143 + PAD)
    ) {
      for (let b = j; b <= j + size; b++)
        for (let a = i; a <= i + size; a++)
          if (state[b * S + a] < 0) state[b * S + a] = 0;
      return;
    }
    if (size > 4) {
      const h = size / 2;
      split(i, j, h);
      split(i + h, j, h);
      split(i, j + h, h);
      split(i + h, j + h, h);
    } else
      for (let b = j; b <= j + size; b++)
        for (let a = i; a <= i + size; a++) if (at(a, b)) any = true;
  })(0, 0, N);
  if (!any) return [];

  // Where the outline crosses a lattice edge.
  const points = new Map<number, number[]>();
  function crossing(i: number, j: number, edge: number) {
    if (edge === 1) i++;
    if (edge === 2) j++;
    const along = edge === 0 || edge === 2; // runs along x
    const id = 2 * (j * S + i) + (along ? 0 : 1);
    if (!points.has(id)) {
      const ax = x0 + i * CELL,
        az = z0 + j * CELL,
        first = at(i, j);
      let lo = 0,
        hi = CELL;
      for (let k = 0; k < 4; k++) {
        const mid = (lo + hi) / 2;
        const solid = clear(ax + (along ? mid : 0), az + (along ? 0 : mid), PAD)
          ? 0
          : 1;
        if (solid === first) lo = mid;
        else hi = mid;
      }
      const t = (lo + hi) / 2;
      points.set(id, [ax + (along ? t : 0), az + (along ? 0 : t)]);
    }
    return id;
  }
  const next = new Map<number, number>(),
    entered = new Set<number>();
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const c =
        at(i, j) |
        (at(i + 1, j) << 1) |
        (at(i + 1, j + 1) << 2) |
        (at(i, j + 1) << 3);
      for (const [from, to] of TRACE[c]) {
        const a = crossing(i, j, from),
          b = crossing(i, j, to);
        next.set(a, b);
        entered.add(b);
      }
    }
  const lines: Outline[] = [];
  const walk = (start: number) => {
    const line = [points.get(start)!];
    let id = start;
    while (next.has(id)) {
      const to = next.get(id)!;
      next.delete(id);
      line.push(points.get(to)!);
      id = to;
      if (id === start) break;
    }
    lines.push(line);
  };
  for (const id of next.keys()) if (!entered.has(id)) walk(id);
  for (const id of next.keys()) if (next.has(id)) walk(id);
  return lines
    .map(simplify)
    .map(pullBack)
    .map(tuck)
    .filter((l) => l.length > 1);
}

// Douglas-Peucker: drop points within 2 cm of the line through the rest.
function simplify(line: Outline) {
  const closed = line[0] === line.at(-1) && line.length > 3;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [];
  if (closed) {
    // Split a ring at the point furthest from its start.
    let far = 1,
      best = 0;
    line.forEach(([x, z], i) => {
      const d = Math.hypot(x - line[0][0], z - line[0][1]);
      if (d > best) [best, far] = [d, i];
    });
    keep[far] = 1;
    stack.push([0, far], [far, line.length - 1]);
  } else stack.push([0, line.length - 1]);
  while (stack.length) {
    const [a, b] = stack.pop()!,
      [ax, az] = line[a],
      dx = line[b][0] - ax,
      dz = line[b][1] - az,
      l = Math.hypot(dx, dz) || 1;
    let worst = 0.02,
      at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((line[i][0] - ax) * dz - (line[i][1] - az) * dx) / l;
      if (d > worst) [worst, at] = [d, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    stack.push([a, at], [at, b]);
  }
  return line.filter((_, i) => keep[i]);
}

// Move an outline from PAD outside the solid onto its surface.
function pullBack(line: Outline): Outline {
  const closed = line.length > 3 && line[0] === line.at(-1);
  const normal = (a: number[], b: number[]) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l];
  };
  const n = line.length;
  return line.map((p, i) => {
    const before = i > 0 ? line[i - 1] : closed ? line[n - 2] : null,
      after = i < n - 1 ? line[i + 1] : closed ? line[1] : null;
    const u = before && normal(before, p),
      v = after && normal(p, after);
    let x = (u?.[0] ?? 0) + (v?.[0] ?? 0),
      z = (u?.[1] ?? 0) + (v?.[1] ?? 0);
    const l = Math.hypot(x, z);
    if (l < 1e-6) return p.slice();
    x /= l;
    z /= l;
    // Mitre, so both neighbouring walls move by PAD; sharp tips are cut.
    const w = (u ?? v)!,
      k = PAD / Math.max(0.6, x * w[0] + z * w[1]);
    return [p[0] + x * k, p[1] + z * k];
  });
}

// Carry an outline that leaves the patch on past its ends, into the solid.
function tuck(line: Outline): Outline {
  const n = line.length,
    first = line[0],
    last = line[n - 1];
  if (n < 2 || (first[0] === last[0] && first[1] === last[1])) return line;
  const on = (p: number[], from: number[]) => {
    const dx = p[0] - from[0],
      dz = p[1] - from[1],
      l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  const [ax, az] = on(first, line[1]),
    [bx, bz] = on(last, line[n - 2]);
  return [
    [first[0] + ax * TAIL - az * TUCK, first[1] + az * TAIL + ax * TUCK],
    ...line,
    [last[0] + bx * TAIL + bz * TUCK, last[1] + bz * TAIL - bx * TUCK],
  ];
}

export function createTerrain(
  world: World,
  {
    ground,
    clear,
    wet = null,
    blocks = null,
    origin,
  }: {
    ground: (x: number, z: number) => number;
    clear?: Clear | null;
    wet?: Clear | null;
    blocks?: Blocks | null;
    origin: XZ;
  },
) {
  const patches = new Map<number, Patch>(), // key -> { body, idle }
    stale = new Map<number, [i: number, j: number]>();

  function build(i: number, j: number): Patch {
    const x0 = i * PATCH,
      z0 = j * PATCH,
      S = ROWS + 3,
      step = PATCH / ROWS;
    const heights = new Float32Array(S * S); // rows run along z
    let low = Infinity,
      high = -Infinity;
    for (let c = 0; c < S; c++)
      for (let r = 0; r < S; r++) {
        let y = ground(x0 + (c - 1) * step, z0 + (r - 1) * step);
        if (!(y > DEEP)) y = DEEP;
        if (!c || !r || c === S - 1 || r === S - 1) y -= DIP;
        heights[c * S + r] = y;
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        x0 - origin.x,
        0,
        z0 - origin.z,
      ),
    );
    // Told to ignore its inner edges, so that cars slide over them, the field
    // loses hold of a round flat hull: a basket or a plate sinks through it.
    // Small wares lie on a plain one.
    for (const [flags, hits] of [
      [RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES, 0xffff & ~FRUIT],
      [undefined, FRUIT],
    ])
      world.createCollider(
        RAPIER.ColliderDesc.heightfield(
          S - 1,
          S - 1,
          heights,
          { x: PATCH + 2 * step, y: 1, z: PATCH + 2 * step },
          flags,
        )
          .setTranslation(PATCH / 2, 0, PATCH / 2)
          .setFriction(0.6)
          .setCollisionGroups(groups(GROUND, hits!)),
        body,
      );
    if (clear) {
      let bank = false;
      if (wet)
        for (let c = 0; c <= 8 && !bank; c++)
          for (let r = 0; r <= 8 && !bank; r++) {
            const x = x0 + c,
              z = z0 + r;
            bank = !clear(x, z, PAD) && wet(x, z, PAD);
          }
      raise(
        body,
        bank ? (x, z, r, y) => clear(x, z, r, y) || wet!(x, z, r, y) : clear,
        x0,
        z0,
        low,
      );
    }
    for (const corners of blocks?.(x0, z0, PATCH) ?? []) {
      for (let k = 0; k < corners.length; k += 3) {
        corners[k] -= x0;
        corners[k + 2] -= z0;
      }
      const shape = RAPIER.ColliderDesc.convexHull(corners);
      if (shape)
        world.createCollider(
          shape.setFriction(0.6).setCollisionGroups(groups(GROUND, 0xffff)),
          body,
        );
    }
    return { body, idle: 0 };
  }

  /** Stand walls along the outline of everything `free` keeps out. */
  function raise(
    body: RigidBody,
    free: Clear,
    x0: number,
    z0: number,
    low: number,
  ) {
    const vertices: number[] = [],
      indices: number[] = [];
    for (const line of traceWalls(free, x0, z0)) {
      // Judge the height just inside the solid.
      const [ax, az] = line[0],
        [bx, bz] = line[1],
        l = Math.hypot(bx - ax, bz - az) || 1;
      const mx = (ax + bx) / 2 + ((bz - az) / l) * 0.02,
        mz = (az + bz) / 2 - ((bx - ax) / l) * 0.02;
      const floor = Math.max(DEEP, ground(mx, mz));
      const height =
        (floor > DEEP &&
          TOPS.find(([over]) => free(mx, mz, PAD, floor + over))?.[1]) ||
        TALL;
      const top = height + Math.max(floor, low);
      const base = vertices.length / 3;
      for (const [x, z] of line)
        vertices.push(x - x0, low - 1, z - z0, x - x0, top, z - z0);
      for (let k = 0; k < line.length - 1; k++) {
        const a = base + 2 * k;
        // Faces look away from the solid.
        indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
    }
    if (indices.length)
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          new Float32Array(vertices),
          new Uint32Array(indices),
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
        )
          .setFriction(0.4)
          .setCollisionGroups(groups(WALL, 0xffff)),
        body,
      );
  }

  function over(
    x: number,
    z: number,
    reach: number,
    fn: (key: number, i: number, j: number) => void,
  ) {
    for (let i = Math.floor((x - reach) / PATCH); i * PATCH <= x + reach; i++)
      for (let j = Math.floor((z - reach) / PATCH); j * PATCH <= z + reach; j++)
        fn(i * 65536 + j, i, j);
  }

  return {
    cover(x: number, z: number, reach: number) {
      over(x, z, reach, (key, i, j) => {
        let patch = patches.get(key);
        if (!patch) patches.set(key, (patch = build(i, j)));
        patch.idle = 0;
      });
    },
    hold(x: number, z: number, reach: number) {
      over(x, z, reach, (key) => {
        const patch = patches.get(key);
        if (patch) patch.idle = 0;
      });
    },
    drop(x: number, z: number, reach: number) {
      // Not built yet: a blast breaks half a dozen things on one patch.
      over(x, z, reach, (key, i, j) => {
        if (patches.has(key)) stale.set(key, [i, j]);
      });
    },
    settle() {
      for (const [key, [i, j]] of stale) {
        const patch = patches.get(key);
        if (!patch) continue;
        // Swap it in place: whatever rests there must not fall through.
        patches.set(key, build(i, j));
        world.removeRigidBody(patch.body);
      }
      stale.clear();
    },
    expire(dt: number) {
      for (const [key, patch] of patches)
        if ((patch.idle += dt) > KEEP) {
          world.removeRigidBody(patch.body);
          patches.delete(key);
        }
    },
    clear() {
      for (const { body } of patches.values()) world.removeRigidBody(body);
      patches.clear();
      stale.clear();
    },
    get size() {
      return patches.size;
    },
  };
}
