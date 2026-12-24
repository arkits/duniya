// What keeps the town off the airfield at Santacruz, and what stands on it:
// where the fences, gates, vehicles, lights and aids are, and what of them is
// solid. airside-mesh.ts draws it all.
import { airportLevel, runways } from "./airport-layout.ts";
import { TILE } from "./geo.ts";
import { solidBox } from "./solid-box.ts";
import { groundAt } from "./tile.ts";
import type { Box, Tile } from "../../types/open-world.ts";

export type Spot = [x: number, z: number];
interface Fence {
  /** A concrete compound wall where the houses come right up to it. */
  wall?: boolean;
  points: Spot[];
}
/** m: the netting or the wall, and the wire above it. */
export const FENCE = { high: 2.45, wire: 0.55, panel: 3, thick: 0.24 };

// From one end of each terminal round to the other. The buildings close the
// gaps, and the kerbs, car parks and terminal loops stay open to the public.
export const fences: Fence[] = [
  // South of Terminal 1 and round the outside of its loop to the hangar.
  {
    points: [
      [1141, -5767.5],
      [1141, -5757],
      [1120, -5757],
      [1111, -5751],
      [1104.5, -5745.2],
      [1095, -5740.6],
      [1087, -5738],
      [1079, -5737],
    ],
  },
  {
    points: [
      [1069, -5737],
      [1061, -5737.7],
      [1051.8, -5740],
      [1043.8, -5743.8],
      [1035.6, -5750.8],
      [1030.2, -5758.3],
      [1026.3, -5768],
      [1024.5, -5776],
    ],
  },
  // From the back of the hangar to the western perimeter.
  {
    points: [
      [1024, -5791.5],
      [1023.9, -5800],
      [1024, -5814],
      [1025.1, -5836],
      [1026.8, -5850],
      [1005, -5866],
      [971, -5811],
      [904, -5732],
      [805.5, -5700],
      [805.5, -5614.5],
    ],
  },
  // Kalina, along the south.
  {
    wall: true,
    points: [
      [805.5, -5614.5],
      [966.5, -5589],
      [1190, -5573],
      [1471, -5550],
      [1590, -5512.5],
      [1774, -5369.5],
      [1857, -5332],
    ],
  },
  // Up the Mithi to Terminal 2.
  {
    points: [
      [1857, -5332],
      [1893, -5373],
      [1872.5, -5516],
      [1906, -5627],
      [2008, -5645],
      [2006.5, -5705],
      [1930, -5717.5],
      [1899, -5779],
      [1921, -5838],
      [1921, -5885],
      [1915, -5944],
      [1868, -5938],
      [1818, -5911],
    ],
  },
  // From the other side of it round the head of runway 14 to Terminal 1.
  {
    points: [
      [1582, -5911],
      [1576, -5934],
      [1561.5, -5934],
    ],
  },
  {
    points: [
      [1551.5, -5934],
      [1541, -5934],
      [1531.5, -5934.6],
      [1523, -5936.1],
      [1514.9, -5938.6],
      [1506, -5942.8],
      [1498.6, -5947.7],
      [1491.3, -5954.3],
      [1485.7, -5960.9],
      [1480.4, -5969.3],
      [1477, -5977.2],
      [1474.2, -5987],
      [1473.2, -5995.5],
      [1473.4, -6006],
      [1450.5, -5987],
      [1426, -5987],
    ],
  },
  // On from the walk to the control tower.
  {
    points: [
      [1416, -5987],
      [1341.5, -5987],
      [1209, -6078.5],
      [1139, -6070],
      [1118.5, -5982.5],
      [1079, -5954],
      [1077, -5933],
      [1099, -5920],
      [1106, -5913],
    ],
  },
  {
    points: [
      [1113, -5906],
      [1121, -5898],
      [1128, -5880],
      [1141, -5872.5],
    ],
  },
];

interface Post {
  x: number;
  z: number;
  /** The way in, from the road to the apron. */
  yaw: number;
  wide: number;
  name: string;
}
const gateway = (a: Spot, b: Spot, name: string): Post => ({
  x: (a[0] + b[0]) / 2,
  z: (a[1] + b[1]) / 2,
  // Its right-hand jamb is `b`, seen from the road.
  yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
  wide: Math.hypot(b[0] - a[0], b[1] - a[1]),
  name,
});
/** Where a vehicle can drive in. The barriers are up. */
export const gateways = [
  gateway(fences[1].points[0], fences[0].points.at(-1)!, "GATE 1"),
  gateway(fences[6].points[0], fences[5].points.at(-1)!, "GATE 2"),
  gateway(fences[8].points[0], fences[7].points.at(-1)!, "GATE 3"),
  gateway(fences[7].points[0], fences[6].points.at(-1)!, "GATE 4"),
];

// --- What stands on the aprons and the grass --------------------------------
export type Kind =
  | "tug"
  | "bus"
  | "steps"
  | "power"
  | "bowser"
  | "tender"
  | "catering"
  | "container"
  | "mast"
  | "station"
  | "radar"
  | "deflector"
  | "sock"
  | "localizer"
  | "papi"
  | "cones";
export interface Item {
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
}
const item = (kind: Kind, x: number, z: number, yaw = 0): Item => ({
  kind,
  x,
  z,
  yaw,
});
const row = (
  kind: Kind,
  x: number,
  z: number,
  dx: number,
  dz: number,
  n: number,
  yaw = 0,
) =>
  Array.from({ length: n }, (_, i) => item(kind, x + i * dx, z + i * dz, yaw));
const quarter = Math.PI / 2;

/** A point in the frame of something that faces `yaw`. */
export const placed = (
  p: { x: number; z: number; yaw: number },
  u: number,
  v: number,
): Spot => [
  p.x + u * Math.cos(p.yaw) + v * Math.sin(p.yaw),
  p.z - u * Math.sin(p.yaw) + v * Math.cos(p.yaw),
];
const station = item("station", 1493, -5823, -0.77);

/** A point beside a runway: `along` from an end, `off` to the right of it. */
function beside(index: number, far: boolean, along: number, off: number) {
  const { x, z, endX, endZ } = runways[index],
    yaw = Math.atan2(endX - x, endZ - z) + (far ? Math.PI : 0),
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  return {
    x: (far ? endX : x) + s * along - c * off,
    z: (far ? endZ : z) + c * along + s * off,
    yaw,
  };
}
const aid = (kind: Kind, ...place: Parameters<typeof beside>): Item => ({
  kind,
  ...beside(...place),
});

export const equipment: Item[] = [
  // Terminal 2: a tug at the nose of each jet on the south face, power carts
  // between the stands, and the freight and catering park to the east.
  item("tug", 1630, -5830.5),
  item("tug", 1770, -5830.5),
  item("tug", 1700, -5836),
  item("power", 1666, -5838, 0.3),
  item("power", 1733, -5840, -0.2),
  item("steps", 1677, -5836, Math.PI),
  item("cones", 1663, -5831),
  item("cones", 1737, -5832),
  item("mast", 1671, -5850.5),
  item("mast", 1729, -5850.5),
  item("mast", 1834, -5836),
  // Freight, meals and fuel wait north of the eastern stand.
  ...row("container", 1831, -5909, 4.6, 0, 5),
  ...row("container", 1831, -5902.5, 4.6, 0, 5),
  ...row("catering", 1857, -5905, 5, 0, 3),
  ...row("bowser", 1872.5, -5905, 5.5, 0, 2),
  item("bus", 1543.5, -5907),
  // Beside the taxiway junction, clear of the jet that backs out west of the hall.
  station,
  ...[-12.2, -6].map((u) => {
    const [x, z] = placed(station, u, 13.5);
    return { ...station, kind: "tender" as const, x, z };
  }),
  item("mast", 1566, -5836),
  // Terminal 1.
  item("tug", 1197, -5854, quarter),
  item("tug", 1201.5, -5810, quarter),
  item("tug", 1197, -5768, quarter),
  item("power", 1192, -5846, 1.4),
  item("power", 1191, -5779, 1.8),
  item("cones", 1194, -5838),
  item("mast", 1188, -5840.5),
  item("mast", 1188, -5792),
  ...row("bowser", 1176, -5877.5, 12, 0, 2, quarter),
  ...row("bus", 1126, -5739.8, 5, 0, 3),
  ...row("container", 1146, -5753, 4.6, 0, 5),
  ...row("steps", 1175, -5751, 5, 0, 2),
  item("mast", 1121.5, -5744),
  item("mast", 1046, -5735),
  // Out on the grass.
  item("radar", 1250, -5610),
  aid("sock", 0, false, 74, 36),
  aid("sock", 0, true, 74, 36),
  aid("sock", 1, false, 84, 36),
  aid("sock", 1, true, 74, -31),
  aid("papi", 0, false, 122, -32),
  aid("papi", 0, true, 122, -32),
  aid("papi", 1, true, 122, -29),
  aid("localizer", 0, false, -20, 0),
  aid("deflector", 1, false, -21, 0),
];

/** Width, height and depth of what is solid. */
const SOLID: Partial<Record<Kind, [number, number, number]>> = {
  tug: [2.5, 1.7, 4.9],
  bus: [2.9, 3.1, 12],
  steps: [2.3, 3.4, 7.2],
  power: [1.6, 1.6, 2.7],
  bowser: [2.5, 3.1, 8.8],
  tender: [2.9, 3.5, 10],
  catering: [2.4, 3.7, 7.4],
  container: [2.3, 2.2, 3.4],
  mast: [0.9, 18, 0.9],
  station: [32, 7.2, 14],
  radar: [5, 17, 5],
  deflector: [44, 4.2, 2.6],
  sock: [0.24, 6.6, 0.24],
  localizer: [17, 2.3, 0.7],
};

const owns = (tile: Pick<Tile, "ox" | "oz">, x: number, z: number) =>
  x >= tile.ox && x < tile.ox + TILE && z >= tile.oz && z < tile.oz + TILE;
/** Whether a tile has any of the airfield on it. */
export const airsideAt = ({ tx, tz }: Pick<Tile, "tx" | "tz">) =>
  tx >= 1 && tx <= 3 && tz >= -12 && tz <= -11;
export const equipmentIn = (tile: Tile) =>
  equipment.filter((p) => owns(tile, p.x, p.z));
export const gatewaysIn = (tile: Tile) =>
  gateways.filter((p) => owns(tile, p.x, p.z));

export interface Panel {
  a: Spot;
  b: Spot;
  /** Ground at either end. */
  from: number;
  to: number;
  wall: boolean;
  /** Along its fence, for signs and lamps at intervals. */
  index: number;
  /** The last of its fence, which needs a post at the far end too. */
  last: boolean;
}
/** The panels of all fences whose middles are on a tile. */
export function panelsIn(tile: Tile): Panel[] {
  const panels: Panel[] = [];
  if (!airsideAt(tile)) return panels;
  for (const { points, wall = false } of fences) {
    let index = 0;
    for (let i = 1; i < points.length; i++) {
      const [x0, z0] = points[i - 1],
        [x1, z1] = points[i],
        n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / FENCE.panel));
      for (let k = 0; k < n; k++, index++) {
        const at = (t: number): Spot => [
          x0 + ((x1 - x0) * t) / n,
          z0 + ((z1 - z0) * t) / n,
        ];
        const a = at(k),
          b = at(k + 1);
        if (!owns(tile, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
        panels.push({
          a,
          b,
          from: groundAt(tile, ...a),
          to: groundAt(tile, ...b),
          wall,
          index,
          last: i === points.length - 1 && k === n - 1,
        });
      }
    }
  }
  return panels;
}

/** Beside each gateway: a guard's cabin and the post of the barrier. */
export const CABIN = { off: 2.6, back: 3.2, wide: 2.4, deep: 2.8, high: 2.9 };

export function airsideWalls(tile: Tile): Box[] {
  if (!airsideAt(tile)) return [];
  const boxes: Box[] = [];
  const panels = panelsIn(tile);
  // One box for up to four panels in a line.
  for (let i = 0; i < panels.length;) {
    const first = panels[i],
      yaw = Math.atan2(-(first.b[1] - first.a[1]), first.b[0] - first.a[0]);
    let end = first,
      low = Math.min(first.from, first.to),
      high = Math.max(first.from, first.to);
    for (i++; i < panels.length; i++) {
      const next = panels[i],
        turn = Math.atan2(-(next.b[1] - next.a[1]), next.b[0] - next.a[0]);
      if (
        next.index !== end.index + 1 ||
        next.index - first.index >= 4 ||
        next.wall !== first.wall ||
        Math.abs(turn - yaw) > 1e-6
      )
        break;
      end = next;
      low = Math.min(low, next.to);
      high = Math.max(high, next.to);
    }
    boxes.push(
      solidBox(
        (first.a[0] + end.b[0]) / 2,
        low - 1,
        (first.a[1] + end.b[1]) / 2,
        Math.hypot(end.b[0] - first.a[0], end.b[1] - first.a[1]),
        high - low + 1 + FENCE.high + FENCE.wire,
        FENCE.thick,
        yaw,
      ),
    );
  }
  for (const p of equipmentIn(tile)) {
    const size = SOLID[p.kind];
    if (!size) continue;
    boxes.push(
      solidBox(
        p.x,
        airportLevel - 1,
        p.z,
        size[0],
        size[1] + 1,
        size[2],
        p.yaw,
      ),
    );
  }
  for (const g of gatewaysIn(tile)) {
    const { off, back, wide, deep, high } = CABIN,
      [x, z] = placed(g, g.wide / 2 + off, back);
    boxes.push(solidBox(x, airportLevel - 1, z, wide, high + 1, deep, g.yaw));
  }
  return boxes;
}
