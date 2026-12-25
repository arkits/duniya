// Pedestrians on the streamed map and the pavements of Fort. A fixed pool of residents lives within
// sight of the player: whoever falls behind is placed again further along, so
// the cost is the same in Colaba and in Borivali. Plain logic over the crowd
// simulation (crowd-ai.ts), no three.js.
//
//   const street = createStreetCrowd({ sim, open, walkers, circles, rnd })
//   street.update(pos, look)     before sim.update
//   street.reset()               everyone is placed afresh
//
//   walkers  agents who follow the footpaths, some in pairs
//   circles  arrays of two or three agents who stand and talk
//   patrols  constables on their beat, in pairs
import { COVER, FOOTPATH, TILE, tileKey } from "../world/open/geo.ts";
import { crossing } from "../world/open/station-layout.ts";
import { createFootpaths } from "../world/open/footpaths.ts";
import {
  depotWalk,
  walks,
  walkPoint,
  followWalk,
} from "../world/open/walks.ts";
import { platformWalks } from "../world/open/station-fittings.ts";
import {
  beatPoint,
  beatsNear,
  followBeat,
  STRIP,
} from "../world/fort-walks.ts";
import { freshen, POSE } from "./crowd-ai.ts";
import type { Prop, Yard } from "../physics/props.ts";
import type { Agent } from "../types/crowd.ts";
import type { OpenWorld, PathRoute } from "../types/open-world.ts";
import type { Segment } from "../types/streets.ts";
import type { XZ } from "../types/vehicles.ts";
import type { createSim } from "./crowd-ai.ts";

/** Whoever is placed together: a lone walker, a pair or a circle. */
interface Party {
  members: Agent[];
  walk: boolean;
  stall?: Prop;
  /** Waiting for a place. */
  out?: boolean;
}
interface StreetCrowdOptions {
  sim: ReturnType<typeof createSim>;
  open: Pick<OpenWorld, "streets" | "covers" | "coverAt"> & {
    yard?: Pick<Yard, "near">;
    ready(x: number, z: number): boolean;
    clear(x: number, z: number, r: number): boolean;
    /** Whether a point is in Fort, which has no streets of this map. */
    fort?(x: number, z: number): boolean;
  };
  walkers: Agent[];
  circles: Agent[][];
  patrols?: Agent[][];
  sweepers?: Agent[];
  rnd?: () => number;
}

const everyWalk = walks.concat(platformWalks);
const GONE = 106; // m, just past the distance at which residents fade out
const EDGE = [86, 102]; // m, where they are placed while the player can see
const BEHIND = 34; // m, nearest placement outside the view
const SURVEY = 15; // m moved before the streets around are looked up again
const PER_FRAME = 5; // placements tried each frame
const COMPANY = 3; // people within 7 m that are enough for a stretch of Fort
// How busy the footpaths are by street class. Few people walk by a highway.
const BUSY = [1, 0.85, 0.4];
const QUIET: Record<number, number> = {
  [COVER.forest]: 0.12,
  [COVER.mangrove]: 0.1,
  [COVER.sea]: 0.2,
};

export function createStreetCrowd({
  sim,
  open, // { streets, covers, coverAt, ready, clear }
  walkers,
  circles,
  patrols = [],
  sweepers = [],
  rnd = Math.random,
}: StreetCrowdOptions) {
  const paths = createFootpaths(open.streets);
  // One entry per placement: a lone walker, a pair, or a circle.
  const parties: Party[] = [];
  for (let i = 0; i < walkers.length;) {
    const n = i % 5 === 3 && i + 1 < walkers.length ? 2 : 1;
    parties.push({ members: walkers.slice(i, i + n), walk: true });
    i += n;
  }
  // At the edge of Fort only part of the pool is placed. Mix in the
  // standing groups so walkers don't take every spot beside the shops.
  const total = parties.length + circles.length;
  circles.forEach((members, i) => {
    const index = Math.floor(((i + 0.5) * total) / circles.length);
    parties.splice(index, 0, { members, walk: false });
  });
  // Early on the list, so that a quiet street has one too.
  patrols.forEach((members, i) =>
    parties.splice(3 + i * 14, 0, { members, walk: true }),
  );
  sweepers.forEach((a, i) =>
    parties.splice(6 + i * 18, 0, { members: [a], walk: false }),
  );
  for (const party of parties) {
    party.out = true;
    for (const a of party.members) {
      a.street = true;
      a.company = party.members.length > 1;
      a.guide = party.walk
        ? () =>
            a.route.walk
              ? followWalk(a.route)
              : a.route.beat
                ? followBeat(a.route)
                : paths.next(a.route)
        : null;
    }
  }

  function reset(a: Agent, x: number, z: number, yaw: number) {
    const { group } = a;
    if (group) {
      const at = sim.groups.indexOf(group);
      if (at >= 0) sim.groups.splice(at, 1);
      a.group = null;
    }
    freshen(a, x, z, yaw);
  }
  // A pair can trade at the end of a counter instead of chatting. If the
  // counter goes down, stop the exchange without moving either resident.
  function closeStall(party: Party) {
    const [vendor, customer] = party.members;
    party.stall = undefined;
    vendor.guest = customer.server = vendor.orderTime = null;
    vendor.role = customer.role = "group";
    if (vendor.anchor) vendor.anchor.pose = POSE.talk;
    if (vendor.pose === POSE.vend) vendor.pose = POSE.talk;
    vendor.rest = POSE.talk;
  }
  // Out of the simulation until a place turns up.
  function park(party: Party) {
    if (party.stall) closeStall(party);
    party.out = true;
    for (const a of party.members) {
      reset(a, -1e6, -1e6, 0);
      a.mode = "idle";
      a.anchor = null;
    }
  }
  for (const party of parties) park(party);

  // sim.active still describes the previous frame when we arrive. Include
  // the locals already here and every party placed earlier in this frame.
  const occupied: Agent[] = [];
  const free = (x: number, z: number) =>
    open.ready(x, z) &&
    open.clear(x, z, 0.3) &&
    !occupied.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < 0.8);

  const fort = open.fort ?? (() => false);
  // Part of the surroundings there are footpaths for. Near a waterfront only
  // that share of the pool is out, or everyone would crowd into the rest.
  function shareOf(pos: XZ) {
    let all = 0,
      on = 0;
    for (let u = -EDGE[1]; u <= EDGE[1]; u += EDGE[1] / 5)
      for (let v = -EDGE[1]; v <= EDGE[1]; v += EDGE[1] / 5) {
        if (Math.hypot(u, v) > EDGE[1]) continue;
        all++;
        const x = pos.x + u,
          z = pos.z + v;
        if (open.covers(x, z) || fort(x, z)) on++;
      }
    return on / all;
  }

  // Pieces of street within reach of where the player last was.
  let pieces: Segment[] = [],
    pavements: ReturnType<typeof beatsNear> = [],
    nearby: (typeof walks)[number][] = [],
    surveyed: XZ | null = null,
    room = 0; // parties there is space for
  function survey(pos: XZ) {
    if (surveyed && Math.hypot(pos.x - surveyed.x, pos.z - surveyed.z) < SURVEY)
      return;
    surveyed = { x: pos.x, z: pos.z };
    pieces = [];
    room = Math.ceil(shareOf(pos) * parties.length);
    nearby = everyWalk.filter(
      (w) => Math.hypot(w.x - pos.x, w.z - pos.z) < 132,
    );
    pavements = open.fort ? beatsNear(pos.x, pos.z, EDGE[1] + SURVEY) : [];
    const reach = EDGE[1] + SURVEY + 15,
      i1 = Math.floor((pos.x + reach) / TILE),
      j1 = Math.floor((pos.z + reach) / TILE);
    for (let i = Math.floor((pos.x - reach) / TILE); i <= i1; i++)
      for (let j = Math.floor((pos.z - reach) / TILE); j <= j1; j++)
        for (const piece of open.streets.inTile(tileKey(i, j))) {
          const { street, k } = piece;
          if (Math.hypot(street.x[k] - pos.x, street.z[k] - pos.z) < reach)
            pieces.push(piece);
        }
  }

  function fortRoute() {
    const { beat, k, from, to } =
      pavements[Math.floor(rnd() * pavements.length)];
    return {
      beat,
      k,
      t: from + rnd() * (to - from),
      off: STRIP[0] + rnd() * (STRIP[1] - STRIP[0]),
      dir: rnd() < 0.5 ? 1 : -1,
    };
  }
  // The market round the first junction has people of its own.
  const crowded = (q: XZ) => {
    let near = 0;
    for (const b of occupied)
      if ((b.x - q.x) ** 2 + (b.z - q.z) ** 2 < 49 && ++near >= COMPANY)
        return true;
    return false;
  };
  function streetRoute() {
    if (!pieces.length) return null;
    const { street, k } = pieces[Math.floor(rnd() * pieces.length)],
      off = 0.55 + rnd() * 0.86; // inside the clear strip in front of the stalls
    return paths.on(
      street,
      street.s[k] + rnd() * (street.s[k + 1] - street.s[k]),
      rnd() < 0.5 ? 1 : -1,
      off,
      rnd() < 0.5 ? 1 : -1,
    );
  }
  function serve(party: Party, q: XZ, eligible: (point: XZ) => boolean) {
    const [vendor, customer] = party.members;
    open.yard?.near(q.x - 9, q.z - 9, q.x + 9, q.z + 9, (stall) => {
      if (
        party.stall ||
        stall.broken ||
        !["cart", "juice", "vadapav", "fish", "pottery", "books"].includes(
          stall.kind,
        ) ||
        Math.hypot(stall.x - q.x, stall.z - q.z) > 9 ||
        parties.some((p) => p.stall === stall)
      )
        return;
      const c = Math.cos(stall.yaw),
        s = Math.sin(stall.yaw);
      const spot = (u: number, v: number) => ({
        x: stall.x + c * u + s * v,
        z: stall.z - s * u + c * v,
      });
      const side = stall.variant < 0.5 ? 1 : -1;
      const end = spot(side * (stall.w / 2 + 0.48), 0.13),
        front = spot(side * 0.64, stall.d / 2 + 0.52);
      if (
        ![end, front].every(
          (p) =>
            eligible(p) &&
            open.streets.surfaceAt(p.x, p.z)?.kerb &&
            free(p.x, p.z),
        )
      )
        return;
      function stand(a: Agent, p: XZ, other: XZ, pose: number) {
        const yaw = Math.atan2(other.x - p.x, other.z - p.z);
        reset(a, p.x, p.z, yaw);
        a.mode = "idle";
        a.pose = a.rest = pose;
        a.anchor = { ...p, yaw, pose };
      }
      stand(vendor, end, front, POSE.vend);
      stand(customer, front, end, POSE.talk);
      vendor.role = "vendor";
      customer.role = "ordering";
      vendor.guest = customer;
      customer.server = vendor;
      party.stall = stall;
    });
  }

  function place(party: Party, pos: XZ, look: XZ, arriving: boolean) {
    // On arrival give the promenade its share of the existing pool.
    // Once in view, only replenish behind the player or in the distance.
    const chance =
      nearby[0]?.id === "juhu" ||
      nearby[0]?.id === "bandraStation" ||
      nearby[0]?.id === "borivali"
        ? 0.62
        : nearby[0]?.id === "dharavi"
          ? 0.23
          : nearby[0]?.id === "platform"
            ? 0.45
            : 0.36;
    const walk =
      nearby.length && rnd() < chance
        ? nearby[Math.floor(rnd() * nearby.length)]
        : null;
    // Limit the hiking path itself, leaving the neighbouring streets busy.
    if (walk?.id === "kanheri" || walk?.id === "gilbert") {
      let hikers = 0;
      for (const p of parties)
        if (!p.out && p.members[0].route?.walk === walk)
          hikers += p.members.length;
      if (!party.walk || hikers + party.members.length > 10) return false;
    }
    const beaten =
      !walk &&
      pavements.length > 0 &&
      rnd() * (pavements.length + pieces.length) < pavements.length;
    const route = walk
      ? {
          walk,
          s: walk.start + rnd() * (walk.end - walk.start),
          off: 0.8 + rnd() * 1.45,
          dir: rnd() < 0.5 ? 1 : -1,
        }
      : beaten
        ? fortRoute()
        : streetRoute();
    if (!route) return false;
    const point = (walk ? walkPoint : beaten ? beatPoint : paths.point) as (
      r: typeof route,
    ) => XZ;
    const eligible = (q: XZ) => {
      const dx = q.x - pos.x,
        dz = q.z - pos.z,
        far = Math.hypot(dx, dz),
        seen = dx * look.x + dz * look.z > 0.35 * far;
      return (
        far <= EDGE[1] &&
        far >= (arriving ? 7 : seen ? EDGE[0] : BEHIND) &&
        (beaten || open.covers(q.x, q.z))
      );
    };
    const q = point(route);
    if (!eligible(q)) return false;
    if (beaten && crowded(q)) return false;
    if (
      !walk &&
      !beaten &&
      rnd() >
        BUSY[(route as PathRoute).street.class] *
          (QUIET[open.coverAt(q.x, q.z)!] ?? 1)
    )
      return false;
    const { members } = party;
    if (
      !party.walk &&
      !walk &&
      !beaten &&
      members.length === 2 &&
      !members[0].mood.young
    )
      serve(party, q, eligible);
    if (members[0].role === "sweeper") {
      if (walk || !free(q.x, q.z)) return false;
      // Work along the pavement, with room in front for the broom.
      const ahead = point(
        "t" in route
          ? { ...route, t: route.t + route.dir }
          : { ...route, s: route.s + route.dir },
      );
      if (
        Math.hypot(ahead.x - q.x, ahead.z - q.z) < 0.75 ||
        !free(ahead.x, ahead.z)
      )
        return false;
      const a = members[0],
        yaw = Math.atan2(ahead.x - q.x, ahead.z - q.z);
      reset(a, q.x, q.z, yaw);
      a.mode = "idle";
      a.pose = a.rest = POSE.talk;
      a.anchor = { ...q, yaw, pose: a.pose };
    } else if (!party.walk && !party.stall) {
      if (beaten) route.off = (STRIP[0] + STRIP[1]) / 2;
      else if (!walk || walk.spread <= 1) route.off = FOOTPATH / 2;
      const c = point(route);
      // The two market streams meet the east-west path here. Leave room
      // for walkers on all three approaches, including the outermost friend.
      if (
        walk?.id === "borivali" &&
        Math.abs(c.z - depotWalk.z) < crossing.depth / 2 + 0.7
      )
        return false;
      const turn = rnd() * Math.PI * 2,
        r = members.length > 2 ? 0.66 : 0.52,
        spots = members.map((_, k) => {
          const a = turn + (k / members.length) * Math.PI * 2;
          return [c.x + Math.sin(a) * r, c.z + Math.cos(a) * r, a + Math.PI];
        });
      if (!spots.every(([x, z]) => free(x, z))) return false;
      members.forEach((a, k) => {
        const [x, z, yaw] = spots[k],
          pose = Math.floor(rnd() * 3);
        reset(a, x, z, yaw);
        a.mode = "idle";
        a.pose = a.rest = pose;
        a.anchor = { x, z, yaw, pose };
      });
      sim.talkGroup(members);
    } else if (party.walk) {
      // On a broad path vary the centre of each pair without multiplying
      // the distance between friends by the width of the route.
      const half = walk && walk.spread > 1 ? 0.4 / walk.spread : 0;
      const centre = Math.max(0.75 + half, Math.min(2.25 - half, route.off));
      const routes = members.map((_, k) => ({
        ...route,
        via: [],
        off:
          members.length === 1
            ? route.off
            : half
              ? centre + (2 * k - 1) * half
              : walk
                ? 0.75 + k * 0.8
                : beaten
                  ? STRIP[0] + k * (STRIP[1] - STRIP[0])
                  : 0.55 + k * 0.84,
      }));
      const spots = routes.map((r) => point(r));
      if (!spots.every(({ x, z }) => free(x, z))) return false;
      const ahead = point(
          "t" in route
            ? { ...route, t: route.t + route.dir * 2 }
            : { ...route, s: route.s + route.dir * 2 },
        ),
        yaw = Math.atan2(ahead.x - q.x, ahead.z - q.z),
        pace = members[0].speed;
      members.forEach((a, k) => {
        reset(a, spots[k].x, spots[k].z, yaw);
        a.route = routes[k];
        a.speed = pace; // friends keep step
        a.mode = "wander";
        a.pose = POSE.walk;
        a.anchor = null;
        a.home = a.route; // on their feet again, they walk on
      });
    }
    for (const a of members) a.y = a.ground(a.x, a.z);
    occupied.push(...members);
    party.out = false;
    return true;
  }

  let before: XZ | null = null;
  // Runs in the hand-built places too: the streets beyond their edge fill up
  // before the player gets there, so crossing over is not an arrival.
  function update(pos: XZ, look: XZ) {
    if (!parties.length) return;
    const jumped =
      !before || Math.hypot(pos.x - before.x, pos.z - before.z) > 60;
    before = { x: pos.x, z: pos.z };
    const loading = open.covers(pos.x, pos.z) && !open.ready(pos.x, pos.z);
    const arriving = jumped && !loading;
    if (jumped && loading) before = null; // arrive once the ground is there
    for (const party of parties) {
      if (party.stall?.broken) closeStall(party);
      if (
        !party.out &&
        // Off giving chase (police-force.ts): their place is kept.
        !party.members.some((a) => a.onCall) &&
        party.members.every((a) => Math.hypot(a.x - pos.x, a.z - pos.z) > GONE)
      )
        park(party);
    }
    survey(pos);
    let out = 0;
    for (const party of parties) if (!party.out) out++;
    if (out >= room) return;
    occupied.length = 0;
    if (arriving) {
      for (const a of sim.agents)
        if (Math.abs(a.x - pos.x) < GONE && Math.abs(a.z - pos.z) < GONE)
          occupied.push(a);
    } else occupied.push(...sim.active);
    let left = arriving ? parties.length * 12 : PER_FRAME;
    for (const party of parties)
      while (party.out && out < room && left > 0) {
        left--;
        if (place(party, pos, look, arriving)) out++;
        else if (!arriving) break;
      }
  }
  function clearOut() {
    for (const party of parties) park(party);
    before = surveyed = null;
  }
  return { update, reset: clearOut, parties };
}
