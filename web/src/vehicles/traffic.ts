import { extraLength } from "./fleet.ts";
import { repair } from "./damage.ts";
import { AVENUES, STREETS } from "../world/fort-plan.ts";
import type {
  Curve,
  GridCar,
  Lane,
  MakeVehicle,
  PathPoint,
  Turn,
} from "../types/traffic.ts";
import type { Vehicle, XZ } from "../types/vehicles.ts";

/** A capsule to look out for: a car, or a disc for someone on foot. */
interface Obstacle extends XZ {
  /** Half its centre line. */
  ax: number;
  az: number;
  r: number;
  owner: GridCar | null;
}
type TrafficOptions = Partial<typeof DEFAULTS> & {
  /** Whether buildings hide a vehicle that stands there. */
  hidden?: (x: number, y: number, z: number) => boolean;
  random?: () => number;
  /** May traffic heading `d` enter the junction at (x, z) now? */
  greenLight?: (x: number, z: number, d: number, clock: number) => boolean;
  updateLights?: (clock: number) => void;
  /** The first few cars start within this ring. */
  nearCount?: number;
  nearSpawn?: number[];
  spawnAttempts?: number;
  spacing?: number; // m between spawned vehicles
  parkClearance?: number;
  /** Which of them are the police, on their rounds. */
  patrols?: number[];
  patrol?: () => Vehicle;
};
/** Someone in the road; `r` is their radius. */
type Walker = XZ & { r?: number };
// Left-hand NPC traffic on the street grid drawn by world.ts.
//
// The grid is a set of junction nodes (avenue x × street z). Cars drive along
// "lane" segments between stop lines and through "turn" segments (quadratic
// Béziers) inside junctions. A car must reserve a junction before entering it;
// reservations only coexist when the movements cannot cross, and conflicting
// waiters are served first-come, first-served. Everything else (queues, parked
// cars, the player) is handled by looking ahead along the car's own path.
//
// No three.js import: the module only moves the Object3D roots it is given, so it
// can be tested in plain Node with stub roots.

export const DEFAULTS = {
  avenues: AVENUES, // x of the roads that run north to south
  streets: STREETS, // z of those that cross them
  count: 22, // pool size; every car is reused when culled
  lane: 2.1, // lane centre offset from the road centre line (inner lanes)
  junction: 10, // lane segments end this far from a junction centre
  cruise: [9.5, 13], // per-car lane speed range, m/s
  turnSpeed: { straight: 11, left: 4.6, right: 6 },
  accel: 3.2,
  brake: 5, // comfortable deceleration used for planning
  hardBrake: 13, // what a car may actually use when it has to
  look: 32, // max look-ahead along the path, m
  margin: 1.4, // gap kept to whatever is ahead, m
  visible: 150, // draw distance
  cull: 175, // beyond this, a car out of view is recycled
  spawn: [95, 150], // respawn ring around the player
  firstSpawn: [20, 150], // initial fill (hidden behind the loading screen)
  stuckTime: 14, // recycle a car stopped this long if the player is far
  // Areas where cars are never spawned: the initial taxi lane / smoke-test strip.
  keepOut: [{ minX: -10, maxX: -3.4, minZ: -32, maxZ: 34 }],
  seed: 1931,
};

const RADIUS = 0.95; // half width of a car capsule (main.ts roadClear uses 1.87)
const DIRS = [
  [0, -1], // 0 north (-z)
  [1, 0], // 1 east
  [0, 1], // 2 south
  [-1, 0], // 3 west
];
const leftOf = (d: number) => (d + 3) % 4; // left-hand traffic: lanes sit left of travel
const opposite = (d: number) => (d + 2) % 4;
const JUMP = 60; // m in one step: the player was put there
const VIEW = 0.5; // cosine of the angle to the side that counts as in view

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Quadratic Bézier with an arc-length table so speed along it is uniform.
const SAMPLES = 16;
export function makeCurve(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): Curve {
  const ts = [0],
    cum = [0];
  let px = x0,
    pz = z0,
    len = 0;
  for (let k = 1; k <= SAMPLES; k++) {
    const t = k / SAMPLES,
      u = 1 - t,
      x = u * u * x0 + 2 * u * t * x1 + t * t * x2,
      z = u * u * z0 + 2 * u * t * z1 + t * t * z2;
    len += Math.hypot(x - px, z - pz);
    ts.push(t);
    cum.push(len);
    px = x;
    pz = z;
  }
  return {
    len,
    // Writes position and unit tangent at arc length s into out.
    at(s: number, out: PathPoint) {
      s = Math.max(0, Math.min(len, s));
      let k = 1;
      while (k < SAMPLES && cum[k] < s) k++;
      const span = cum[k] - cum[k - 1] || 1,
        t = ts[k - 1] + ((s - cum[k - 1]) / span) * (ts[k] - ts[k - 1]),
        u = 1 - t;
      out.x = u * u * x0 + 2 * u * t * x1 + t * t * x2;
      out.z = u * u * z0 + 2 * u * t * z1 + t * t * z2;
      const dx = u * (x1 - x0) + t * (x2 - x1),
        dz = u * (z1 - z0) + t * (z2 - z1),
        n = Math.hypot(dx, dz) || 1;
      out.dx = dx / n;
      out.dz = dz / n;
      return out;
    },
  };
}

// Two turns may share a junction when their paths cannot cross.
export function compatible(
  a: Pick<Turn, "din" | "move">,
  b: Pick<Turn, "din" | "move">,
) {
  if (a.din === b.din) return true; // same approach: plain following
  // Opposing right turns pass offside to offside; a right turn still cuts
  // across oncoming straight or left traffic.
  if (a.din === opposite(b.din))
    return (a.move === "right") === (b.move === "right");
  return a.move === "left" && b.move === "left"; // tight left corners never meet
}

function segDist2(px: number, pz: number, o: Obstacle) {
  // squared distance from (px,pz) to obstacle o's centre segment
  const vx = o.ax * 2,
    vz = o.az * 2,
    wx = px - (o.x - o.ax),
    wz = pz - (o.z - o.az),
    l2 = vx * vx + vz * vz;
  const t = l2 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / l2)) : 0;
  const dx = wx - t * vx,
    dz = wz - t * vz;
  return dx * dx + dz * dz;
}

export function createTraffic(
  vehicle: MakeVehicle,
  options: TrafficOptions = {},
) {
  const cfg: typeof DEFAULTS & TrafficOptions = { ...DEFAULTS, ...options };
  const rand = cfg.random ?? seeded(cfg.seed);
  const X = cfg.avenues,
    Z = cfg.streets,
    L = cfg.lane,
    J = cfg.junction;
  const lanes: Map<string, Lane> = new Map(),
    turns: Map<string, Turn> = new Map(),
    occupants: Map<string, Set<GridCar>> = new Map(); // junction key -> Set of cars inside / reserved
  let clock = 0,
    started = false,
    before: XZ | null = null,
    eye: XZ = { x: 0, z: 0 },
    gaze: XZ | null = null; // which way the player looks, if that matters
  /** Whether the player could watch a car come or go at (x, z). */
  function watched(x: number, z: number) {
    if (!gaze) return false;
    const dx = x - eye.x,
      dz = z - eye.z,
      far = Math.hypot(dx, dz);
    return (
      far < cfg.visible &&
      dx * gaze.x + dz * gaze.z > far * VIEW &&
      !cfg.hidden?.(x, 0, z)
    );
  }

  const hasNode = (i: number, j: number) =>
    i >= 0 && i < X.length && j >= 0 && j < Z.length;

  function lane(i: number, j: number, d: number): Lane {
    const key = i + "," + j + "," + d;
    let seg = lanes.get(key);
    if (seg) return seg;
    const [dx, dz] = DIRS[d],
      [lx, lz] = DIRS[leftOf(d)],
      ti = i + dx,
      tj = j + dz;
    const x0 = X[i] + dx * J + lx * L,
      z0 = Z[j] + dz * J + lz * L,
      x2 = X[ti] - dx * J + lx * L,
      z2 = Z[tj] - dz * J + lz * L;
    const curve = makeCurve(x0, z0, (x0 + x2) / 2, (z0 + z2) / 2, x2, z2);
    seg = { kind: "lane", key, i, j, ti, tj, d, curve, len: curve.len };
    lanes.set(key, seg);
    return seg;
  }

  function turn(i: number, j: number, din: number, dout: number): Turn {
    const key = i + "," + j + "," + din + "," + dout;
    let seg = turns.get(key);
    if (seg) return seg;
    const cx = X[i],
      cz = Z[j],
      [ax, az] = DIRS[din],
      [bx, bz] = DIRS[dout],
      [lax, laz] = DIRS[leftOf(din)],
      [lbx, lbz] = DIRS[leftOf(dout)];
    const x0 = cx - ax * J + lax * L,
      z0 = cz - az * J + laz * L,
      x2 = cx + bx * J + lbx * L,
      z2 = cz + bz * J + lbz * L;
    const move =
      dout === din ? "straight" : dout === leftOf(din) ? "left" : "right";
    // Control point: where the two lane centre lines meet.
    const x1 = move === "straight" ? (x0 + x2) / 2 : cx + (lax + lbx) * L,
      z1 = move === "straight" ? (z0 + z2) / 2 : cz + (laz + lbz) * L;
    const curve = makeCurve(x0, z0, x1, z1, x2, z2);
    seg = {
      kind: "turn",
      key,
      node: i + "," + j,
      din,
      dout,
      move,
      curve,
      len: curve.len,
      limit: cfg.turnSpeed[move],
      exit: lane(i, j, dout),
    };
    turns.set(key, seg);
    return seg;
  }

  // Pick the next movement at the end of a lane (no U-turns).
  function chooseTurn(seg: Lane) {
    const options: number[][] = [];
    for (let d = 0; d < 4; d++) {
      if (
        d === opposite(seg.d) ||
        !hasNode(seg.ti + DIRS[d][0], seg.tj + DIRS[d][1])
      )
        continue;
      const w = d === seg.d ? 5 : d === leftOf(seg.d) ? 3 : 2;
      options.push([d, w]);
    }
    let r = rand() * options.reduce((a, [, w]) => a + w, 0);
    for (const [d, w] of options)
      if ((r -= w) <= 0) return turn(seg.ti, seg.tj, seg.d, d);
    return turn(seg.ti, seg.tj, seg.d, options[options.length - 1][0]);
  }

  function allLanes() {
    const out: Lane[] = [];
    for (let i = 0; i < X.length; i++)
      for (let j = 0; j < Z.length; j++)
        for (let d = 0; d < 4; d++)
          if (hasNode(i + DIRS[d][0], j + DIRS[d][1])) out.push(lane(i, j, d));
    return out;
  }
  const laneList = allLanes();

  const traffic = Array.from({ length: cfg.count }, (_, id) => {
    const police = !!cfg.patrol && !!cfg.patrols?.includes(id),
      small = !police && id % 4 < 2;
    const root = police ? cfg.patrol!() : vehicle(0, 0, 0, small);
    const half = root.userData?.half ?? (small ? 0.65 : 1.19);
    const car: GridCar = {
      root,
      id,
      small,
      police,
      half,
      cruise:
        cfg.cruise[0] +
        (police ? 0.15 : rand()) * (cfg.cruise[1] - cfg.cruise[0]),
      live: false,
      seg: null!,
      s: 0,
      v: 0,
      plan: [],
      turn: null, // reserved turn segment
      waitKey: null,
      waitSince: -1,
      stuck: 0,
    };
    hide(car);
    return car;
  });

  function hide(car: GridCar) {
    release(car);
    unknock(car);
    car.live = false;
    car.seg = null!;
    car.plan = [];
    car.v = 0;
    car.root.visible = false;
    car.root.position.set(0, -1000, 0); // far away for roadClear's distance test
  }

  function release(car: GridCar) {
    if (car.turn) occupants.get(car.turn.node)?.delete(car);
    car.turn = null;
    car.waitKey = null;
    car.waitSince = -1;
  }

  // Arc length along turn `b` beyond which a car's tail on `b` no longer
  // touches turn `a`'s swept path (a's lane end and exit included). Lets a
  // crossing car go once the one ahead of it has passed the conflict point,
  // instead of waiting for it to leave the whole box.
  const clearAt: Map<string, number> = new Map();
  function passedAt(b: Turn, a: Turn): number {
    const key = b.key + "|" + a.key;
    let last = clearAt.get(key);
    if (last !== undefined) return last;
    const pa = [],
      p = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let s = -4; s <= a.len + 4; s += 0.5) {
      a.curve.at(Math.min(Math.max(s, 0), a.len), p);
      const k = s < 0 ? s : s > a.len ? s - a.len : 0;
      pa.push([p.x + p.dx * k, p.z + p.dz * k]);
    }
    const reach = (2 * RADIUS + 0.5) ** 2;
    last = -Infinity;
    for (let s = 0; s <= b.len; s += 0.5) {
      b.curve.at(s, p);
      if (pa.some(([x, z]) => (x - p.x) ** 2 + (z - p.z) ** 2 < reach))
        last = s;
    }
    clearAt.set(key, last);
    return last;
  }
  // Has `o` (holding o.turn) driven clear of turn `t`'s path?
  function clearOf(o: GridCar, t: Turn) {
    const b = o.turn,
      at =
        o.seg === b ? o.s : o.seg === b!.exit ? b!.len + o.s : o.s - o.seg.len; // still on its approach lane
    return at - o.half - 0.5 > passedAt(b!, t);
  }

  function reserve(car: GridCar, t: Turn) {
    let set = occupants.get(t.node);
    if (!set) occupants.set(t.node, (set = new Set()));
    set.add(car);
    car.turn = t;
    car.waitKey = null;
    car.waitSince = -1;
  }

  // ---- Obstacles: capsules for parked/player cars, traffic, and the walker ----
  const obstacles: Obstacle[] = [];
  const radius = (root: Vehicle) =>
    root.userData?.model ? root.userData.halfWidth! : RADIUS;
  function capsule(
    root: Vehicle,
    half: number,
    owner: GridCar | null,
  ): Obstacle {
    const a = root.rotation.y;
    return {
      x: root.position.x,
      z: root.position.z,
      ax: -Math.sin(a) * half,
      az: -Math.cos(a) * half,
      r: radius(root),
      owner,
    };
  }
  // People standing in a carriageway (pedestrians crossing, someone knocked
  // into the road): traffic yields to them like any other obstacle.
  const R = 7.5; // half road width plus kerb
  function onRoad(x: number, z: number) {
    const inX = x > X[0] - R && x < X[X.length - 1] + R,
      inZ = z > Z[0] - R && z < Z[Z.length - 1] + R;
    return (
      (inZ && X.some((a) => Math.abs(x - a) < R)) ||
      (inX && Z.some((b) => Math.abs(z - b) < R))
    );
  }
  function gatherObstacles(
    pos: XZ,
    cars: Vehicle[],
    active: Vehicle | null,
    people: Walker[] | null,
  ) {
    obstacles.length = 0;
    if (people)
      for (const p of people)
        if (onRoad(p.x, p.z))
          obstacles.push({
            x: p.x,
            z: p.z,
            ax: 0,
            az: 0,
            r: p.r ?? 0.3,
            owner: null,
          });
    for (const t of traffic)
      if (t.live) obstacles.push(capsule(t.root, t.half, t));
    for (const c of cars)
      obstacles.push(capsule(c, c.userData?.half ?? 1.19, null));
    if (active && !cars.includes(active))
      obstacles.push(capsule(active, active.userData?.half ?? 1.19, null));
    if (!active)
      obstacles.push({
        x: pos.x,
        z: pos.z,
        ax: 0,
        az: 0,
        r: 0.55,
        owner: null,
      });
  }

  const tmp = { x: 0, z: 0, dx: 0, dz: 0 };
  // Point at distance `ahead` beyond the car's position along its planned path.
  function pathPoint(car: GridCar, ahead: number, out: PathPoint) {
    let s = car.s + ahead,
      seg = car.seg,
      k = 0;
    while (s > seg.len && k < car.plan.length) {
      s -= seg.len;
      seg = car.plan[k++];
    }
    return seg.curve.at(s, out);
  }

  // How far the car's nose can advance before touching something.
  function freeDistance(car: GridCar, look: number) {
    const reach = look + car.half + 8,
      near = [];
    const p = car.root.position;
    for (const o of obstacles) {
      if (o.owner === car) continue;
      if (Math.abs(o.x - p.x) < reach && Math.abs(o.z - p.z) < reach)
        near.push(o);
    }
    if (!near.length) return look;
    const own = radius(car.root);
    for (let d = 0; d <= look; d += 0.75) {
      pathPoint(car, car.half + d, tmp);
      for (const o of near) {
        const r = own + o.r;
        if (segDist2(tmp.x, tmp.z, o) < r * r) return d;
      }
    }
    return look;
  }

  // Is a segment stretch free of non-reserved obstacles (parked cars, player,
  // traffic that is not about to move off)?
  // `node`: junction whose own occupants are ignored (reservations cover them).
  function stretchClear(
    seg: Lane | Turn,
    from: number,
    to: number,
    self: GridCar,
    node: string,
  ) {
    for (let s = from; s <= to; s += 1) {
      seg.curve.at(s, tmp);
      for (const o of obstacles) {
        if (o.owner === self) continue;
        if (o.owner && (o.owner.v > 3 || o.owner.turn?.node === node)) continue;
        const r = radius(self.root)! + o.r + (o.owner ? 0 : 0.3);
        if (segDist2(tmp.x, tmp.z, o) < r * r) return false;
      }
    }
    return true;
  }

  function hasGreen(turn: Turn) {
    return (
      !cfg.greenLight ||
      cfg.greenLight(X[turn.exit.i], Z[turn.exit.j], turn.din, clock)
    );
  }

  function canEnter(car: GridCar, t: Turn) {
    if (!hasGreen(t)) return false;
    for (const o of occupants.get(t.node) ?? [])
      if (o !== car && !compatible(t, o.turn!) && !clearOf(o, t)) return false;
    const mine = car.waitSince < 0 ? clock : car.waitSince;
    for (const o of traffic) {
      if (o === car || !o.live || o.waitKey !== t.node) continue;
      const older =
        o.waitSince < mine || (o.waitSince === mine && o.id < car.id);
      // A red approach should not block a conflicting green queue.
      if (
        older &&
        hasGreen(o.plan[0] as Turn) &&
        !compatible(t, o.plan[0] as Turn)
      )
        return false;
    }
    // Do not enter a box that is physically blocked or whose exit is full.
    return (
      stretchClear(t, 0, t.len, car, t.node) &&
      stretchClear(
        t.exit,
        0,
        2 * (car.half + radius(car.root)) + 3,
        car,
        t.node,
      )
    );
  }

  function extendPlan(car: GridCar) {
    if (car.seg.kind === "lane" && !car.plan.length) {
      const t = chooseTurn(car.seg);
      car.plan.push(t, t.exit);
    }
  }

  function place(car: GridCar) {
    const p = car.seg.curve.at(car.s, tmp);
    // Easing back into lane after a knock: offset to the left of the path.
    const off = car.offset ?? 0;
    car.root.position.set(p.x + p.dz * off, 0.015, p.z - p.dx * off);
    car.root.rotation.set(
      0,
      Math.atan2(-p.dx, -p.dz) + (car.yawOff ?? 0),
      0,
      car.root.rotation.order,
    );
  }

  // ---- Knocks (physics/solver.ts) ----
  // A car the contact solver throws off its lane (car.knocked) is moved by
  // the solver until it comes to rest; car.rejoin then hands it back. Near
  // its path it eases back into lane through offsets that decay as it drives;
  // otherwise it stays put as a wreck that is recycled once the player is
  // away. A shove along the lane only changes car.v and needs nothing here.
  function unknock(car: GridCar) {
    car.knocked = car.rejoin = car.wreck = false;
    car.offset = car.yawOff = 0;
  }
  function rejoin(car: GridCar) {
    car.rejoin = false;
    const q = car.root.position,
      yaw = car.root.rotation.y;
    let best: {
      d: number;
      k: number;
      s: number;
      off: number;
      yawOff: number;
    } | null = null;
    const segs = [car.seg, ...car.plan];
    for (const [k, seg] of segs.entries())
      for (let s = 0; s <= seg.len + 0.25; s += 0.5) {
        const p = seg.curve.at(Math.min(s, seg.len), tmp);
        const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        if (!best || d < best.d)
          best = {
            d,
            k,
            s: Math.min(s, seg.len),
            off: (q.x - p.x) * p.dz - (q.z - p.z) * p.dx,
            yawOff: Math.atan2(
              Math.sin(yaw - Math.atan2(-p.dx, -p.dz)),
              Math.cos(yaw - Math.atan2(-p.dx, -p.dz)),
            ),
          };
      }
    if (
      !best ||
      car.root.userData.roll || // on its side or roof
      car.root.userData.tip || // a bike lying on the road
      car.root.userData.flood || // in the water
      Math.abs(best.off) > 3.5 ||
      best.d - best.off ** 2 > 1 || // back beyond where its path begins
      Math.abs(best.yawOff) > 1.1
    ) {
      // Too far off the road or facing the wrong way: a wreck.
      car.wreck = true;
      car.offset = car.yawOff = 0;
      release(car);
      return;
    }
    for (let k = 0; k < best.k; k++) {
      car.seg = car.plan.shift()!;
      if (car.seg.kind === "turn" && car.turn !== car.seg) {
        release(car);
        reserve(car, car.seg);
      }
      extendPlan(car);
    }
    car.s = best.s;
    car.offset = best.off;
    car.yawOff = best.yawOff;
    place(car);
  }

  function inKeepOut(x: number, z: number) {
    return cfg.keepOut.some(
      (b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ,
    );
  }

  function trySpawn(
    car: GridCar,
    pos: XZ,
    cars: Vehicle[],
    [minR, maxR]: number[],
    arriving = false,
  ) {
    if (pos.x < X[0] - maxR - J || pos.x > X[X.length - 1] + maxR + J)
      return false;
    for (let attempt = 0; attempt < (cfg.spawnAttempts ?? 40); attempt++) {
      const seg = laneList[Math.floor(rand() * laneList.length)];
      if (seg.len < 24) continue;
      const s = 4 + rand() * (seg.len - 18);
      const p = seg.curve.at(s, tmp),
        dist = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (dist < minR || dist > maxR || inKeepOut(p.x, p.z)) continue;
      if (!arriving && watched(p.x, p.z)) continue;
      const clear =
        traffic.every(
          (o) =>
            !o.live ||
            o === car ||
            Math.hypot(o.root.position.x - p.x, o.root.position.z - p.z) >
              (cfg.spacing ?? 14) + extraLength(car.root) + extraLength(o.root),
        ) &&
        cars.every(
          (c) =>
            Math.hypot(c.position.x - p.x, c.position.z - p.z) >
            (c.userData?.parkedBus ? 6.9 : (cfg.parkClearance ?? 9)) +
              extraLength(car.root) +
              extraLength(c),
        );
      if (!clear) continue;
      release(car);
      repair(car.root);
      car.live = true;
      car.seg = seg;
      car.s = s;
      car.plan = [];
      car.v = car.cruise * 0.75;
      car.stuck = 0;
      unknock(car);
      extendPlan(car);
      place(car);
      car.root.visible = dist < cfg.visible;
      return true;
    }
    return false;
  }

  function drive(car: GridCar, dt: number) {
    // A burning car is abandoned where it stands, and gives up its turn at
    // the junction ahead.
    if (car.root.userData.fire && !car.knocked && !car.wreck) {
      car.wreck = true;
      release(car);
    }
    if (car.knocked || car.wreck) {
      // The contact solver owns the body; a wreck just sits there.
      car.v = 0;
      car.stuck += dt;
      return;
    }
    if (car.rejoin) rejoin(car);
    if (car.wreck) return;
    const seg = car.seg;
    if (
      car.turn &&
      seg === car.turn.exit &&
      car.s > car.half + radius(car.root) + 1
    )
      release(car);

    let target = seg.kind === "lane" ? car.cruise : seg.limit;
    const B = cfg.brake;
    if (seg.kind === "lane") {
      const next = car.plan[0] as Turn, // a lane always ends in one
        rem = seg.len - car.s;
      target = Math.min(target, Math.sqrt(next.limit ** 2 + 2 * B * rem));
      if (!car.turn) {
        // Fort's painted line is 0.99 m before the end of the lane.
        const stop =
          rem - car.half - radius(car.root) - (cfg.greenLight ? 1.4 : 0.4);
        if (stop < (car.v * car.v) / (2 * B) + 2.5) {
          if (canEnter(car, next)) reserve(car, next);
          else {
            if (car.waitKey !== next.node) {
              car.waitKey = next.node;
              car.waitSince = clock;
            }
            target = Math.min(target, Math.sqrt(2 * B * Math.max(0, stop)));
          }
        }
      }
    }
    const look = Math.min(cfg.look, (car.v * car.v) / (2 * B) + 12),
      free = freeDistance(car, look);
    target = Math.min(
      target,
      Math.sqrt(2 * B * Math.max(0, free - cfg.margin)),
    );
    if (free < 0.4) target = 0;

    car.v =
      target > car.v
        ? Math.min(target, car.v + cfg.accel * dt)
        : Math.max(target, car.v - cfg.hardBrake * dt);
    car.stuck = car.v < 0.3 ? car.stuck + dt : 0;

    car.s += car.v * dt;
    if (car.offset || car.yawOff) {
      // Steer back into lane over a few car lengths.
      const k = Math.exp(-(car.v * dt) / 6);
      car.offset = Math.abs(car.offset! * k) < 0.01 ? 0 : car.offset! * k;
      car.yawOff = Math.abs(car.yawOff! * k) < 0.002 ? 0 : car.yawOff! * k;
    }
    while (car.s > car.seg.len) {
      car.s -= car.seg.len;
      car.seg = car.plan.shift()!;
      if (car.seg.kind === "turn" && car.turn !== car.seg) {
        release(car);
        reserve(car, car.seg); // overshot the stop line: claim it anyway
      }
      extendPlan(car);
    }
    place(car);
  }

  // people: optional [{x, z, r}] (physics.people) to yield to on the road.
  // look: optional unit view direction, to come and go out of sight.
  function update(
    dt: number,
    pos: XZ,
    cars: Vehicle[] = [],
    active: Vehicle | null = null,
    people: Walker[] | null = null,
    look: XZ | null = null,
  ) {
    dt = Math.min(dt, 0.1);
    eye = pos;
    gaze = look;
    const jumped =
      !before || Math.hypot(pos.x - before.x, pos.z - before.z) > JUMP;
    before = { x: pos.x, z: pos.z };
    clock += dt;
    cfg.updateLights?.(clock);
    gatherObstacles(pos, cars, active, people);
    if (!started) {
      started = true;
      for (const [i, car] of traffic.entries())
        trySpawn(
          car,
          pos,
          cars,
          i < (cfg.nearCount ?? 6) && cfg.nearSpawn
            ? cfg.nearSpawn
            : cfg.firstSpawn,
          true,
        );
      gatherObstacles(pos, cars, active, people);
    } else if (jumped && look) {
      // Put down somewhere else in the grid: it was busy all along.
      for (const car of traffic) {
        const { x, z } = car.root.position;
        if (car.live && Math.hypot(x - pos.x, z - pos.z) < cfg.cull) continue;
        if (!trySpawn(car, pos, cars, cfg.firstSpawn, true)) hide(car);
      }
      gatherObstacles(pos, cars, active, people);
    }

    let spawns = 2; // spread respawn work over frames
    for (const car of traffic) {
      if (!car.live) {
        if (spawns-- > 0) trySpawn(car, pos, cars, cfg.spawn);
        continue;
      }
      drive(car, dt);
      const p = car.root.position,
        dist = Math.hypot(p.x - pos.x, p.z - pos.z);
      const stale = (car.stuck > cfg.stuckTime || car.wreck) && dist > 45;
      // Nobody vanishes while the player watches.
      if ((dist > cfg.cull || stale) && !watched(p.x, p.z)) {
        if (!trySpawn(car, pos, cars, cfg.spawn)) hide(car);
      } else car.root.visible = dist < cfg.visible;
    }
  }

  function reset() {
    for (const car of traffic) hide(car);
    started = false;
    before = null;
  }

  // Carjacking: hand this car's body to the caller where it stands and give
  // the pool entry a fresh body, which respawns out of sight like any other.
  function takeover(car: GridCar, body?: Vehicle) {
    const stolen = car.root;
    car.root = body ?? vehicle(0, 0, 0, car.small);
    car.half = car.root.userData?.half ?? (car.small ? 0.65 : 1.19);
    hide(car);
    return stolen;
  }
  return {
    traffic,
    update,
    reset,
    takeover,
    lanes: laneList,
    occupants,
    clearOf,
  };
}
