// The baked street network: what road is under a point, how high it is, and
// where each street leads. No three.js, so physics, traffic, the maps and the
// tests share it.
import { BOUNDS, FOOTPATH, ROAD_HALF, TILE, tileKey, isOpen } from "./geo.ts";
import { kerbLeft } from "./rail-track.ts";
import type {
  MapData,
  Segment,
  Street,
  StreetPoint,
} from "../../types/streets.ts";

/** Calls back with a street, the distance from its centre line, the height there and the distance along. */
type Visit = (street: Street, d: number, y: number, s: number) => void;

export const KERB = 0.15; // footpath above the asphalt
const raised =
  /flyover|bridge|connector|elevated|tunnel|subway|skywalk|coastal road|expressway|sea link/i;
/** On the ground, where people cross and side streets join. */
export const atGrade = (s: Pick<Street, "name">) => !raised.test(s.name);
export const localStreet = (s: Pick<Street, "class" | "name">) =>
  s.class < 2 && atGrade(s);
export const atCrossing = (street: Street, s: number, margin: number) =>
  street.crossings.some((c) => Math.abs(c - s) < margin);
const CELL = 32;
// Where streets overlap their levels are blended over this many metres, unless
// one passes over the other.
const BLEND = 2,
  STOREY = 1.2;
/** How far out `survey` sees: the reach of the cells past the carriageway. */
export const SIGHT = FOOTPATH + 2;
const ramp = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

export function createStreets(map: MapData) {
  const cells: Map<number, Segment[]> = new Map(); // cell -> segments
  const byTile: Map<string, Segment[]> = new Map(); // tile -> streets with a piece in it
  const at: Street[][] = map.nodes.map(() => []);
  const streets = map.roads.map((r, id) => {
    const n = r.p.length / 3,
      street = {
        id,
        a: r.a,
        b: r.b,
        class: r.c,
        half: r.half ?? ROAD_HALF[r.c],
        span: !!r.span,
        name: map.names[r.n] ?? "",
        n,
        x: new Float32Array(n),
        y: new Float32Array(n),
        z: new Float32Array(n),
        s: new Float32Array(n), // distance from the start
        segments: [],
        crossings: [],
      } as unknown as Street;
    for (let k = 0; k < n; k++) {
      street.x[k] = r.p[k * 3];
      street.y[k] = r.p[k * 3 + 1];
      street.z[k] = r.p[k * 3 + 2];
      if (k)
        street.s[k] =
          street.s[k - 1] +
          Math.hypot(
            street.x[k] - street.x[k - 1],
            street.z[k] - street.z[k - 1],
          );
    }
    street.length = street.s[n - 1];
    at[r.a].push(street);
    if (r.b !== r.a) at[r.b].push(street);
    for (let k = 0; k < n - 1; k++) {
      const seg = { street, k };
      street.segments.push(seg);
      const reach = street.half + FOOTPATH + 2,
        x0 = Math.min(street.x[k], street.x[k + 1]) - reach,
        x1 = Math.max(street.x[k], street.x[k + 1]) + reach,
        z0 = Math.min(street.z[k], street.z[k + 1]) - reach,
        z1 = Math.max(street.z[k], street.z[k + 1]) + reach;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
          const c = key(i, j);
          if (!cells.has(c)) cells.set(c, []);
          cells.get(c)!.push(seg);
        }
      const t = tileKey(
        Math.floor((street.x[k] + street.x[k + 1]) / 2 / TILE),
        Math.floor((street.z[k] + street.z[k + 1]) / 2 / TILE),
      );
      if (!byTile.has(t)) byTile.set(t, []);
      byTile.get(t)!.push(seg);
    }
    return street;
  });

  // Streets meet on one level, and their meshes run on a little into each other.
  // A layer that no street nearby shares keeps two of them out of one plane.
  const near: Set<Street>[] = streets.map(() => new Set());
  for (const list of cells.values()) {
    const here = new Set(list.map((seg) => seg.street));
    for (const street of here)
      for (const other of here) near[street.id].add(other);
  }
  for (const street of streets) {
    const taken = new Set<number>();
    for (const other of near[street.id])
      if (other.id < street.id) taken.add(other.layer);
    street.layer = 0;
    while (taken.has(street.layer)) street.layer++;
  }

  /**
   * Visit the streets whose carriageway or footpath may cover a point:
   * fn(street, distance from its centre line, height there, distance along).
   * Only the nearest point of each street counts.
   */
  function query(x: number, z: number, fn: Visit) {
    const list = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return;
    let street = null,
      best = Infinity, // squared
      y = 0,
      s = 0;
    for (const seg of list) {
      if (seg.street !== street) {
        if (street) fn(street, Math.sqrt(best), y, s);
        street = seg.street;
        best = Infinity;
      }
      const { k } = seg,
        ax = street.x[k],
        az = street.z[k],
        dx = street.x[k + 1] - ax,
        dz = street.z[k + 1] - az,
        l2 = dx * dx + dz * dz || 1,
        t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)),
        d = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
      if (d < best) {
        best = d;
        y = street.y[k] + (street.y[k + 1] - street.y[k]) * t;
        s = street.s[k] + (street.s[k + 1] - street.s[k]) * t;
      }
    }
    if (street) fn(street, Math.sqrt(best), y, s);
  }

  /** True when a point lies on the asphalt of any street but `except`. */
  function paved(
    x: number,
    z: number,
    except: Street | null = null,
    margin = 0,
  ) {
    let hit = false;
    query(x, z, (street, d) => {
      if (street !== except && d < street.half + margin) hit = true;
    });
    return hit;
  }

  // The streets over the point last asked about: metres outside the
  // carriageway (negative on the asphalt) and height.
  const over: { street: Street; own: number; y: number; s: number }[] = [];
  let met = 0;
  const meet: Visit = (street, d, y, s) => {
    const hit = (over[met++] ??= {} as (typeof over)[number]);
    hit.street = street;
    hit.own = d - street.half;
    hit.y = y;
    hit.s = s;
  };
  /**
   * The level where streets run into each other. The nearest has the most say
   * and, on the line between two, both have the same, so there is no step.
   */
  function level(y: number) {
    let least = Infinity,
      sum = 0,
      total = 0;
    for (let i = 0; i < met; i++)
      if (Math.abs(over[i].y - y) < STOREY)
        least = Math.min(least, over[i].own);
    for (let i = 0; i < met; i++) {
      const w =
        Math.max(0, 1 - (over[i].own - least) / BLEND) ** 2 *
        (1 - ramp(STOREY / 2, STOREY, Math.abs(over[i].y - y)));
      sum += w * over[i].y;
      total += w;
    }
    return total ? sum / total : y;
  }

  const surface: {
    y: number;
    street: Street | null;
    kerb: boolean;
    edge: number;
  } = { y: 0, street: null, kerb: false, edge: 0 };
  /**
   * The street surface at a point, or null off the streets. `edge` is how far
   * inside the outer edge of the footpath the point is. Shared object.
   */
  function surfaceAt(x: number, z: number) {
    surface.street = null;
    surface.y = -Infinity;
    surface.edge = 0;
    surface.kerb = true;
    met = 0;
    query(x, z, meet);
    for (let i = 0; i < met; i++) {
      const { street, own, y } = over[i];
      if (own > FOOTPATH) continue;
      const road = own <= 0;
      surface.edge = Math.max(surface.edge, FOOTPATH - own);
      // Asphalt wins over a neighbour's footpath, as it does in the mesh.
      if (road && surface.kerb) {
        surface.kerb = false;
        surface.y = y;
        surface.street = street;
      } else if (road === !surface.kerb && y > surface.y) {
        surface.y = y;
        surface.street = street;
      }
    }
    if (!surface.street) return null;
    surface.y = level(surface.y) + (surface.kerb ? KERB * kerbLeft(x, z) : 0);
    return surface;
  }

  const view = { meet: 0, cut: 0, y: 0 };
  /**
   * What the mesh of a street needs to know at a point `own` metres outside its
   * carriageway and `y` high. `meet` is the same distance for the nearest other
   * street, which the ground belongs to where it is less than `own`. `cut` is
   * how far off the mouth of a side street is, for the markings to stop at: a
   * street that only carries this one on does not count. Both stop at SIGHT.
   * `y` is the level to draw. Shared object.
   */
  function survey(
    x: number,
    z: number,
    street: Street | null,
    own: number,
    y: number,
  ) {
    met = 0;
    query(x, z, meet);
    view.meet = view.cut = SIGHT;
    for (let i = 0; i < met; i++) {
      const hit = over[i],
        other = hit.street;
      if (other === street) {
        hit.own = own;
        hit.y = y;
        continue;
      }
      const apart = Math.abs(hit.y - y);
      if (apart > STOREY) continue;
      const lift = SIGHT * ramp(STOREY / 2, STOREY, apart);
      view.meet = Math.min(view.meet, hit.own + lift);
      if (street && straight(street, other)) continue;
      // Square ended, so the far side of a T keeps its markings.
      let past = -Math.min(hit.s, other.length - hit.s),
        side = hit.own;
      if (past >= 0) {
        const end = hit.s > 0 ? other.n - 1 : 0,
          from = end ? end - 1 : 1,
          dx = other.x[end] - other.x[from],
          dz = other.z[end] - other.z[from],
          l = Math.hypot(dx, dz) || 1,
          px = x - other.x[end],
          pz = z - other.z[end];
        past = (px * dx + pz * dz) / l;
        side = Math.abs(px * dz - pz * dx) / l - other.half;
      }
      view.cut = Math.min(
        view.cut,
        (past > 0 && side > 0 ? Math.hypot(past, side) : Math.max(past, side)) +
          lift,
      );
    }
    view.y = level(y);
    return view;
  }

  /** Position and heading at distance s along a street. */
  function along(
    street: Street,
    s: number,
    out: StreetPoint = {} as StreetPoint,
  ): StreetPoint {
    const { n } = street;
    s = Math.max(0, Math.min(street.length, s));
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (street.s[mid] <= s) lo = mid;
      else hi = mid;
    }
    const l = street.s[hi] - street.s[lo] || 1,
      t = (s - street.s[lo]) / l;
    out.x = street.x[lo] + (street.x[hi] - street.x[lo]) * t;
    out.y = street.y[lo] + (street.y[hi] - street.y[lo]) * t;
    out.z = street.z[lo] + (street.z[hi] - street.z[lo]) * t;
    out.dx = (street.x[hi] - street.x[lo]) / l;
    out.dz = (street.z[hi] - street.z[lo]) / l;
    return out;
  }

  /** Nearest point on any street within `reach`, or null. */
  function nearest(x: number, z: number, reach = 400) {
    let best = null,
      least = reach;
    for (const street of streets)
      for (let k = 0; k < street.n; k++) {
        const d = Math.hypot(street.x[k] - x, street.z[k] - z);
        if (d < least) {
          least = d;
          best = { street, s: street.s[k], distance: d };
        }
      }
    return best;
  }

  // Search back from each junction until both pavements are continuous.
  // The road material, kerbside parking and taxi stops use the same positions.
  function crossing(street: Street, node: number, dir: number) {
    if (at[node].length < 3) return;
    for (let d = 13; d <= 27; d += 2) {
      const s = dir > 0 ? d : street.length - d;
      // Short streets have room for one.
      if (atCrossing(street, s, 18)) continue;
      const p = along(street, s);
      // Keep the full marking inside the playable map, including its edge buffer.
      const edge = 40 + street.half + FOOTPATH;
      if (
        !isOpen(p.x, p.z) ||
        p.x < BOUNDS.x0 + edge ||
        p.x > BOUNDS.x1 - edge ||
        p.z < BOUNDS.z0 + edge ||
        p.z > BOUNDS.z1 - edge
      )
        continue;
      const a = along(street, s - 3),
        b = along(street, s + 3);
      if (a.dx * b.dx + a.dz * b.dz < 0.985 || Math.abs(a.y - b.y) > 0.38)
        continue;
      if (
        [a, p, b].some((q) =>
          [-1, 0, 1].some((side) => {
            const w = (street.half + 1.6) * side;
            return paved(q.x - q.dz * w, q.z + q.dx * w, street, FOOTPATH + 1);
          }),
        )
      )
        continue;
      // Nor where it bends back over its own pavement.
      if (
        [a, p, b].some((q) =>
          [-1, 1].some((side) => {
            const w = (street.half + 1) * side;
            let bent = false;
            query(q.x - q.dz * w, q.z + q.dx * w, (on, gap) => {
              if (on === street && gap <= street.half) bent = true;
            });
            return bent;
          }),
        )
      )
        continue;
      street.crossings.push(s);
      return;
    }
  }
  for (const street of streets) {
    if (!atGrade(street) || street.length < 44) continue;
    crossing(street, street.a, 1);
    crossing(street, street.b, -1);
  }

  /** Unit direction a street sets off in from one of its ends. */
  function leaving(street: Street, node: number) {
    const first = street.a === node,
      p = along(street, first ? 0 : street.length),
      way = first ? 1 : -1;
    return { x: p.dx * way, z: p.dz * way };
  }
  // Streets are split where others join. Find which carries each one straight
  // on, so its markings run through.
  const onward: Map<Street, Street>[] = at.map((arms, node) => {
    const pairs: { dot: number; p: Street; q: Street }[] = [],
      partner = new Map<Street, Street>();
    for (const [i, p] of arms.entries())
      for (const q of arms.slice(i + 1)) {
        if (p.half !== q.half || p.a === p.b || q.a === q.b) continue;
        const u = leaving(p, node),
          v = leaving(q, node),
          dot = u.x * v.x + u.z * v.z;
        if (dot < -0.8) pairs.push({ dot, p, q });
      }
    pairs.sort((u, v) => u.dot - v.dot);
    for (const { p, q } of pairs)
      if (!partner.has(p) && !partner.has(q)) partner.set(p, q).set(q, p);
    return partner;
  });
  /** True when one street leads straight into the other. */
  const straight = (p: Street, q: Street) =>
    onward[p.a].get(p) === q || onward[p.b].get(p) === q;

  function district(x: number, z: number) {
    let id = -1,
      best = Infinity;
    for (let i = 0; i < map.places.length; i++) {
      const p = map.places[i],
        d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) {
        best = d;
        id = i;
      }
    }
    return id;
  }

  return {
    streets,
    district,
    places: map.places,
    nodes: map.nodes,
    at: (node: number) => at[node],
    inTile: (k: string) => byTile.get(k) ?? [],
    query,
    paved,
    surfaceAt,
    survey,
    straight,
    leaving,
    along,
    nearest,
  };
}
