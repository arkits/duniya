// Extend the surveyed roads at the terminal boundary after the city road
// solver has fixed the grades of the two expressway interchanges.
import { airportLevel } from "../../src/world/open/airport-layout.ts";
const ground = airportLevel + 0.07;
export function airportRoads(roads, nodes, nameIndex) {
  const join = (x, z) => {
    const i = nodes.findIndex(([u, , v]) => Math.hypot(x - u, z - v) < 10);
    if (i < 0) throw Error(`Missing airport approach at ${x}, ${z}`);
    return i;
  };
  const node = (x, z) => nodes.push([x, ground, z]) - 1;
  // Cubics share tangents at each join. Sample closely enough for the
  // parapets and split the ramp from the approach at a real graph node.
  function path(start, curves) {
    const p = [start];
    for (const [cx, cz, dx, dz, b] of curves) {
      const [x, y, z] = p.at(-1),
        [u, h, v] = typeof b === "number" ? nodes[b] : b;
      const n = Math.ceil(
        (Math.hypot(x - cx, z - cz) +
          Math.hypot(cx - dx, cz - dz) +
          Math.hypot(dx - u, dz - v)) /
          6,
      );
      for (let i = 1; i <= n; i++) {
        const t = i / n,
          s = 1 - t;
        const at = (a, b, c, d) =>
          a * s ** 3 + 3 * b * t * s * s + 3 * c * t * t * s + d * t ** 3;
        p.push([at(x, cx, dx, u), y + (h - y) * t, at(z, cz, dz, v)]);
      }
    }
    return p;
  }
  function link(name, a, curves, extra = {}) {
    const r = {
      a,
      b: curves.at(-1)[4],
      c: 1,
      n: nameIndex(name),
      p: path(nodes[a], curves),
      ...extra,
    };
    roads.push(r);
    return r;
  }
  // Santacruz. Branch under Airport Flyover, turn along the kerb and
  // double back around the central island to the same signal.
  const west = join(1016, -5952),
    fork = node(1064, -5913),
    kerb = [1110, ground, -5871],
    bend = node(1110, -5786),
    back = node(1036, -5786);
  const t1 = "Terminal 1 Road";
  link(t1, west, [[1031, -5940, 1047, -5924, fork]]);
  link(t1, fork, [
    [1088, -5901, 1110, -5899, kerb],
    [1110, -5844, 1110, -5810, bend],
  ]);
  link(t1, bend, [
    [1110, -5760, 1096, -5749, [1073, ground, -5749]],
    [1050, -5749, 1036, -5760, back],
  ]);
  link(t1, back, [[1036, -5840, 1036, -5865, fork]]);
  // Sahar. The OSM stub ends pointing west inside the return bend.
  // Join it tangentially to the outbound end of the terminal loop.
  const east = join(1842.7, -6122.4),
    end = join(1516, -5992);
  const stub = roads.find((r) => r.b === end);
  const cut = stub.p.findIndex(([x, , z]) => z > -6062 && x > 1650);
  if (cut < 1) throw Error("Sahar exit changed");
  const anchor = [1610, ground, -6050];
  nodes[end] = [1540, ground, -6050];
  const pivot = stub.p[cut - 1];

  stub.p = [
    ...stub.p.slice(0, cut),
    ...path(pivot, [
      [1659, -6051, 1636, -6050, anchor],
      [1588, -6050, 1564, -6050, end],
    ]).slice(1),
  ];
  stub.c = 1;
  const start = node(1858, -6088),
    stop = node(1497, -6025);
  link("Sahar Airport Road", east, [[1848, -6112, 1854, -6100, start]], {
    half: 12,
  });
  const arrivals = link(
    "Terminal 2 Arrivals",
    start,
    [
      [1886, -6004, 1843, -5950, [1768, ground, -5950]],
      [1710, -5950, 1640, -5950, [1540, ground, -5950]],
      [1500, -5950, 1476, -5992, stop],
    ],
    { core: 5.2, half: 12 },
  );
  link("Sahar Airport Road", stop, [[1507, -6041, 1520, -6050, end]]);
  const distances = [0];
  arrivals.p.forEach(([x, , z], i) => {
    if (i) {
      const [u, , v] = arrivals.p[i - 1];
      distances.push(distances[i - 1] + Math.hypot(x - u, z - v));
    }
  });
  const p = arrivals.p.map(([x, y, z], i) => {
    const s = distances[i],
      t = Math.min(1, s / 114, (distances.at(-1) - s) / 114);
    return [x, y + 0.03 + 6.7 * t * t * (3 - 2 * t), z];
  });
  return {
    ...arrivals,
    n: nameIndex("Terminal 2 Departures"),
    p,
    fly: true,
    core: 0,
    half: 4.6,
  };
}
