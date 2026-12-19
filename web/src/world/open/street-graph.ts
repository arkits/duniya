// Finding the way along the streets of the streamed map, for the police and
// for taxi fares. Plain data, no three.js.
//
// A place on the network is { street, s, d }: how far along a street, and how
// far from its centre line the point asked about was.

import type { XZ } from "../../types/vehicles.ts";
import type { Leg, Street, StreetPlace } from "../../types/streets.ts";
import type { Streets } from "../../types/open-world.ts";

export function createStreetGraph(streets: Streets) {
  const size = streets.nodes.length,
    ground = [...streets.streets, ...streets.fort];
  const links = streets.nodes.map((_, node) =>
    streets.ways(node).map((street) => ({
      street,
      to: street.a === node ? street.b : street.a,
    })),
  );

  /**
   * The place on a street nearest to a point, or null far from any. With a
   * height it may be up on a flyover.
   */
  function locate(q: XZ & { y?: number }, reach = 600): StreetPlace | null {
    const up = q.y === undefined ? null : streets.deckAt(q.x, q.z, q.y);
    if (up) return { street: up.street, s: up.s, d: up.d };
    let best: { street: Street; s: number; d: number } | null = null;
    streets.roads(q.x, q.z, (street, d, _y, s) => {
      if (!best || d - street.half < best.d - best.street.half)
        best = { street, s, d };
    });
    if (best) return best;
    const far = streets.nearest(q.x, q.z, reach, ground);
    return far && { street: far.street, s: far.s, d: far.distance };
  }

  /**
   * Dijkstra from a place. Stops early once nothing is nearer than `goal`.
   */
  function spread(
    a: StreetPlace,
    goal: (node: number, cost: number) => number = () => Infinity,
  ) {
    const cost = new Float64Array(size).fill(Infinity),
      via: ({ street: Street; from: number } | null)[] = Array.from(
        { length: size },
        () => null,
      ),
      done = new Uint8Array(size);
    cost[a.street.a] = a.s;
    cost[a.street.b] = Math.min(cost[a.street.b], a.street.length - a.s);
    for (;;) {
      let at = -1;
      for (let k = 0; k < size; k++)
        if (!done[k] && cost[k] < Infinity && (at < 0 || cost[k] < cost[at]))
          at = k;
      if (at < 0 || cost[at] >= goal(at, cost[at])) break;
      done[at] = 1;
      for (const { street, to } of links[at])
        if (cost[at] + street.length < cost[to]) {
          cost[to] = cost[at] + street.length;
          via[to] = { street, from: at };
        }
    }
    return { cost, via };
  }

  /** Metres by road from a place to any other: from(a)(b). */
  function from(a: StreetPlace) {
    const { cost } = spread(a);
    return (b: StreetPlace | null) =>
      Math.min(
        a.street === b!.street ? Math.abs(a.s - b!.s) : Infinity,
        cost[b!.street.a] + b!.s,
        cost[b!.street.b] + b!.street.length - b!.s,
      );
  }

  /** Shortest way between two places: [{ street, from, to }], or null. */
  function search(a: StreetPlace, b: StreetPlace): Leg[] | null {
    let total = a.street === b.street ? Math.abs(a.s - b.s) : Infinity,
      last = -1;
    const { via } = spread(a, (node, cost) => {
      if (cost >= total) return total;
      for (const [end, rest] of [
        [b.street.a, b.s],
        [b.street.b, b.street.length - b.s],
      ])
        if (end === node && cost + rest < total)
          [total, last] = [cost + rest, node];
      return Infinity;
    });
    if (total === Infinity) return null;
    if (last < 0) return [{ street: a.street, from: a.s, to: b.s }];
    // Which end of a street a node is, the nearer one on a loop.
    const end = (street: Street, node: number, s: number) =>
      street.a === node && (street.b !== node || s < street.length / 2)
        ? 0
        : street.length;
    const legs = [
      { street: b.street, from: end(b.street, last, b.s), to: b.s },
    ];
    let node = last;
    while (via[node]) {
      const { street, from: before } = via[node]!,
        start = street.a === before ? 0 : street.length;
      legs.push({ street, from: start, to: street.length - start });
      node = before;
    }
    legs.push({ street: a.street, from: a.s, to: end(a.street, node, a.s) });
    return legs.reverse();
  }

  return { locate, search, from };
}
