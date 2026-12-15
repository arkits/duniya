// Taxi stops and routes across the streamed map, joined to the Fort grid
// (fares.js) through the gaps in its perimeter. Plain data, no three.js.
//
//   const city = createFareMap({ streets, covers, places, free, dry })
//   city.stops                 kerbside stops, named for street and area
//   city.from(point)(stop)     metres by road
//   city.route(a, b)           { pts: [[x, z]], len }
import { createStreetGraph } from "../world/open/street-graph.js";
import { atCrossing } from "../world/open/streets.js";
import { GATES } from "./pursuit-route.js";

const SPACING = 85; // m between stops along one side of a street
const CORNER = 14; // m a stop keeps from a crossing street
const KERB = 1.5; // m from the kerb to the middle of a stopped taxi
const RAISED = /flyover|bridge|connector|elevated|tunnel|subway|skywalk/i;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createFareMap(
  /** @type {{
  streets: any,
  covers: (x: number, z: number) => boolean,
  places: { name: string, x: number, z: number }[],
  grid: (a: any, b: any) => any,
  free?: (stop: any) => boolean,
  dry?: (x: number, z: number) => boolean,
}} */ {
    streets,
    covers, // (x, z) => is the streamed map in charge there
    places, // [{ name, x, z }]
    grid, // (a, b) => route on the Fort grid, { pts, len }
    free = () => true, // (stop) => nothing solid in the way, as far as is known
    dry = () => true, // (x, z) => land under the street rather than sea
  },
) {
  const graph = createStreetGraph(streets);
  const area = (q) =>
    places.reduce((a, b) => (dist(b, q) < dist(a, q) ? b : a)).name;

  const stops = [];
  for (const street of streets.streets) {
    // Nobody hails a taxi from the expressway or a flyover.
    if (street.class > 1 || RAISED.test(street.name)) continue;
    if (street.length < 2 * CORNER + 20) continue;
    const n = Math.max(1, Math.floor((street.length - 2 * CORNER) / SPACING)),
      gap = (street.length - 2 * CORNER) / n;
    for (let k = 0; k < n; k++)
      for (const side of [-1, 1]) {
        const s = CORNER + gap * (k + (side > 0 ? 0.35 : 0.65)),
          p = streets.along(street, s, {}),
          w = (street.half - KERB) * side,
          x = p.x - p.dz * w,
          z = p.z + p.dx * w;
        if (atCrossing(street, s, 6)) continue;
        if (!covers(x, z) || !dry(x, z)) continue;
        // Clear of side streets for a car's length either way.
        if (
          [-9, 0, 9].some((d) =>
            streets.paved(x + p.dx * d, z + p.dz * d, street, 0.5),
          )
        )
          continue;
        const ahead = streets.along(street, s + 3, {}),
          behind = streets.along(street, s - 3, {});
        stops.push({
          x,
          z,
          y: p.y,
          dx: p.dx,
          dz: p.dz,
          slope: (ahead.y - behind.y) / 6,
          street,
          s,
          d: street.half - KERB,
          open: true,
          name: street.name || "Main road",
          area: area({ x, z }),
        });
      }
  }

  const open = (q) => q.open ?? covers(q.x, q.z);
  const place = (q) => (q.street ? q : graph.locate(q, 4000));
  // The gaps as places on the network, and the length of each passage.
  const gates = GATES.map(({ inner, outer }) => ({
    inner,
    outer,
    at: graph.locate(outer),
    through: dist(inner, outer),
  }));

  /** Metres by road from a point to any stop, here or in the Fort. */
  function from(a) {
    if (open(a)) {
      const start = place(a),
        reach = start && graph.from(start);
      if (!reach) return () => Infinity;
      return (b) =>
        open(b)
          ? reach(place(b))
          : Math.min(
              ...gates.map(
                (g) => reach(g.at) + g.through + grid(g.inner, b).len,
              ),
            );
    }
    const ways = gates.map((g) => ({
      lead: grid(a, g.inner).len + g.through,
      reach: graph.from(g.at),
    }));
    return (b) =>
      open(b)
        ? Math.min(...ways.map((w) => w.lead + w.reach(place(b))))
        : grid(a, b).len;
  }

  function along(a, b) {
    const start = place(a),
      end = place(b),
      legs = start && end && graph.search(start, end),
      pts = [[a.x, a.z]];
    if (!legs) return [...pts, [b.x, b.z]];
    const p = {};
    for (const { street, from: s0, to: s1 } of legs) {
      const way = Math.sign(s1 - s0);
      streets.along(street, s0, p);
      pts.push([p.x, p.z]);
      const bends = [];
      for (let k = 0; k < street.n; k++)
        if ((street.s[k] - s0) * way > 0 && (s1 - street.s[k]) * way > 0)
          bends.push([street.x[k], street.z[k]]);
      pts.push(...(way < 0 ? bends.reverse() : bends));
      streets.along(street, s1, p);
      pts.push([p.x, p.z]);
    }
    pts.push([b.x, b.z]);
    return pts;
  }

  function route(a, b) {
    const out = open(a),
      away = open(b);
    if (!out && !away) return grid(a, b);
    let pts;
    if (out && away) pts = along(a, b);
    else {
      // Through whichever gap makes the shortest trip.
      const [inside, outside] = out ? [b, a] : [a, b],
        there = place(outside),
        reach = there && graph.from(there);
      if (!reach)
        return {
          pts: [
            [a.x, a.z],
            [b.x, b.z],
          ],
          len: dist(a, b),
        };
      const cost = (g) => grid(inside, g.inner).len + g.through + reach(g.at),
        gate = gates.reduce((g, h) => (cost(h) < cost(g) ? h : g));
      pts = grid(inside, gate.inner).pts.concat(along(gate.outer, outside));
      if (out) pts.reverse();
    }
    let len = 0;
    for (let k = 1; k < pts.length; k++)
      len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    return { pts, len };
  }

  return { stops, from, route, free, covers };
}
