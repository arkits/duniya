// The baked street network: what road is under a point, how high it is, and
// where each street leads. No three.js, so physics, traffic, the maps and the
// tests share it.
import { BOUNDS, FOOTPATH, ROAD_HALF, TILE, tileKey, isOpen } from "./geo.ts";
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
  /flyover|bridge|connector|elevated|tunnel|subway|skywalk|coastal road|expressway/i;
export const localStreet = (s: Pick<Street, "class" | "name">) =>
  s.class < 2 && !raised.test(s.name);
export const atCrossing = (street: Street, s: number, margin: number) =>
  street.crossings.some((c) => Math.abs(c - s) < margin);
const CELL = 32;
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
        half: ROAD_HALF[r.c],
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

  /**
   * Visit the streets whose carriageway or footpath may cover a point:
   * fn(street, distance from its centre line, height there, distance along).
   * Only the nearest point of each street counts.
   */
  function query(x: number, z: number, fn: Visit) {
    const list = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return;
    let street = null,
      best = Infinity,
      y = 0,
      s = 0;
    for (const seg of list) {
      if (seg.street !== street) {
        if (street) fn(street, best, y, s);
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
        d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < best) {
        best = d;
        y = street.y[k] + (street.y[k + 1] - street.y[k]) * t;
        s = street.s[k] + (street.s[k + 1] - street.s[k]) * t;
      }
    }
    if (street) fn(street, best, y, s);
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
    query(x, z, (street, d, y) => {
      if (d > street.half + FOOTPATH) return;
      const road = d <= street.half;
      surface.edge = Math.max(surface.edge, street.half + FOOTPATH - d);
      // Asphalt wins over a neighbour's footpath, as it does in the mesh.
      if (road && surface.kerb) {
        surface.kerb = false;
        surface.y = y;
        surface.street = street;
      } else if (road === !surface.kerb) {
        const top = road ? y : y + KERB;
        if (top > surface.y) {
          surface.y = top;
          surface.street = street;
        }
      }
    });
    return surface.street ? surface : null;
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
      street.crossings.push(s);
      return;
    }
  }
  for (const street of streets) {
    if (!localStreet(street) || street.length < 72) continue;
    crossing(street, street.a, 1);
    crossing(street, street.b, -1);
  }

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
    along,
    nearest,
  };
}
