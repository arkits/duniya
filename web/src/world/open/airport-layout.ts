// VABB. The two centrelines are the aeroways in the Mumbai OSM extract.
// Horizontal distances here are already compressed into game metres.
import { TILE, toGeo } from "./geo.ts";
import type { Profile, Site, Tile } from "../../types/open-world.ts";

export const airportLevel = 2.1;
export const domestic = toGeo(1160, -5820);
export const international = toGeo(1700, -5887);
export const runways = [
  {
    x: 843,
    z: -5659,
    endX: 2000,
    endZ: -5675,
    width: 38,
    numbers: ["09", "27"],
  },
  {
    x: 1177,
    z: -6031,
    endX: 1864,
    endZ: -5365,
    width: 32,
    numbers: ["14", "32"],
  },
];
// Follow the expressway on the west, the Mithi on the east and the edge
// of Kalina to the south. Keep the residential neighbourhoods outside.
const perimeter = [
  [800, -5704],
  [905, -5737],
  [974, -5815],
  [1034, -5928],
  [1114, -5985],
  [1135, -6075],
  [1210, -6084],
  [1340, -5992],
  [1453, -5992],
  [1500, -6055],
  [1624, -6087],
  [1700, -6070],
  [1887, -6070],
  [1920, -5957],
  [1902, -5780],
  [1934, -5722],
  [2018, -5710],
  [2025, -5642],
  [1911, -5622],
  [1878, -5516],
  [1899, -5371],
  [1858, -5326],
  [1776, -5364],
  [1592, -5507],
  [1472, -5545],
  [1190, -5568],
  [966, -5584],
  [801, -5610],
];
/** Signed distance in metres, positive inside the airfield. */
export function airportDistance(x: number, z: number) {
  if (x < 740 || x > 2080 || z < -6140 || z > -5270) return -Infinity;
  let inside = false,
    d = Infinity;
  for (let a = perimeter.at(-1)!, i = 0; i < perimeter.length; i++) {
    const b = perimeter[i],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      u = x - a[0],
      v = z - a[1];
    if (a[1] > z !== b[1] > z && u < (dx * v) / dz) inside = !inside;
    const t = Math.max(0, Math.min(1, (u * dx + v * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, (u - t * dx) ** 2 + (v - t * dz) ** 2);
    a = b;
  }
  return (inside ? 1 : -1) * Math.sqrt(d);
}

export const apron = [
  // west, north, width, depth
  [1129, -5882, 153, 147],
  [1165, -5840, 148, 105],
  [1510, -5916, 372, 154],
  [1580, -5860, 251, 118],
  [963, -5756, 66, 36],
  [990, -5746, 248, 41],
  [1478, -5919, 74, 89],
  [1560, -6028, 244, 60],
  [1595, -5935, 216, 31],
  [1121, -5875, 12, 110],
  [1061, -5871, 36, 94],
];
// Mark and populate the same bays. Empty places break up the taxi queues.
export const airportBays = [
  { x: 1081, z: -5855 },
  { x: 1785, z: -6018 },
].flatMap(({ x, z }) =>
  Array.from({ length: 7 }, (_, i) => ({
    x,
    z: z + i * 6.6,
    y: airportLevel,
    yaw: 0,
    pitch: 0,
    occupied: i !== 2 && i !== 5,
  })),
);
export const taxiways = [
  [
    [891, -5660],
    [934, -5714],
    [1870, -5728],
    [1940, -5674],
  ],
  [
    [1199, -6009],
    [1260, -5996],
    [1574, -5691],
    [1609, -5670],
  ],
  [
    [1300, -5912],
    [1314, -5850],
    [1314, -5719],
    [1348, -5666],
  ],
  [
    [976, -5661],
    [1026, -5715],
    [1074, -5738],
  ],
  [
    [1184, -5664],
    [1183, -5718],
    [1212, -5759],
  ],
  [
    [1517, -5719],
    [1551, -5771],
    [1860, -5781],
    [1860, -5728],
  ],
  [
    [1700, -5778],
    [1700, -5672],
  ],
  [
    [1800, -5778],
    [1800, -5728],
    [1855, -5673],
  ],
  [
    [1596, -5623],
    [1658, -5609],
    [1838, -5434],
    [1840, -5389],
  ],
];

export const helipad = { id: "helicopter", x: 996, z: -5737, yaw: 0 } as const;
export const aircraft = {
  helicopter: {
    length: 10.8,
    span: 10.8,
    radius: 1,
    axis: 1.5,
    paint: 0x026779,
    trim: 0xff872b,
  },
  cessna: {
    length: 8.3,
    span: 11,
    radius: 0.62,
    axis: 1.37,
    paint: 0xb8262e,
    trim: 0x153b5d,
  },
  widebody: {
    length: 62,
    span: 61,
    radius: 2.98,
    axis: 4.9,
    paint: 0xac1936,
    trim: 0xf8b743,
  },
  jet: {
    length: 38,
    span: 36,
    radius: 1.97,
    axis: 3.34,
    paint: 0x164399,
    trim: 0x47cef2,
  },
  turboprop: {
    length: 26,
    span: 27,
    radius: 1.42,
    axis: 2.56,
    paint: 0x086862,
    trim: 0xf28c21,
  },
};
export const gates = [
  { id: "widebody", x: 1630, z: -5794, yaw: Math.PI },
  { id: "jet", x: 1700, z: -5812, yaw: Math.PI },
  { id: "widebody", x: 1770, z: -5794, yaw: Math.PI },
  { id: "jet", x: 1852, z: -5864, yaw: -Math.PI / 2 },
  { id: "jet", x: 1548, z: -5864, yaw: Math.PI / 2 },
  { id: "turboprop", x: 1217, z: -5854, yaw: -Math.PI / 2 },
  { id: "jet", x: 1226, z: -5810, yaw: -Math.PI / 2 },
  { id: "turboprop", x: 1217, z: -5768, yaw: -Math.PI / 2 },
] as const;
const airportProps = [
  { id: "hangar", x: 997, z: -5773, yaw: 0 },
  { id: "hangar", x: 1255, z: -5891, yaw: 0 },
  { id: "hangar", x: 1511, z: -5905, yaw: 0 },
  { id: "saharSigns", x: 1852, z: -6104, yaw: -2.72 },
  { id: "domesticSign", x: 1088, z: -5901, yaw: -2.17 },
  { id: "baggage", x: 1661, z: -5821, yaw: Math.PI / 2 },
  { id: "baggage", x: 1740, z: -5825, yaw: Math.PI / 2 },
  { id: "baggage", x: 1200, z: -5833, yaw: 0 },
  { id: "baggage", x: 1207, z: -5786, yaw: 0 },
  { id: "parking", x: 1700, z: -6007, yaw: 0 },
] as const;
export const trainers = runways.map(({ x, z, endX, endZ }) => {
  const yaw = Math.atan2(endX - x, endZ - z);
  return {
    id: "cessna" as const,
    x: x + 72 * Math.sin(yaw),
    z: z + 72 * Math.cos(yaw),
    yaw,
  };
});

// Bridge coordinates in the terminal frame. The round cab stands clear of
// the skin. Its flexible hood faces squarely towards the forward door.
export const doorStation = 0.305;
function link(
  gate: (typeof gates)[number],
  x: number,
  z: number,
  domestic = false,
) {
  const { axis, radius, length } = aircraft[gate.id];
  const a = gate.yaw - (domestic ? -Math.PI / 2 : Math.PI);
  const gx = domestic ? gate.z + 5820 : 1700 - gate.x;
  const gz = domestic ? 1160 - gate.x : -5887 - gate.z;
  const side = Math.abs(Math.sin(a)) > 0.5 ? -Math.sin(a) : 1;
  const dx = side * Math.cos(a),
    dz = -side * Math.sin(a);
  const u = gx + length * doorStation * Math.sin(a) + dx * (radius + 3.1);
  const v = gz + length * doorStation * Math.cos(a) + dz * (radius + 3.1);
  return { x, z, u, v, h: axis + 0.33, dx, dz };
}
export const bridges = {
  terminal1: [link(gates[6], 18, -20, true)],
  terminal2: [
    link(gates[0], 82, -40),
    link(gates[1], 9, -29),
    link(gates[2], -62, -27),
    link(gates[3], -113, 13),
    link(gates[4], 113, 13),
  ],
};
const names = {
  parking: "T2 multi-storey parking",
  hangar: "Aircraft hangar",
  saharSigns: "Airport directions",
  domesticSign: "Airport directions",
  baggage: "Baggage train",
};
const fixtures = airportProps.map((s) => ({
  ...s,
  y: airportLevel,
  name: names[s.id],
}));
export function airportSites(tile: Tile) {
  return fixtures.filter(
    (s) =>
      Math.floor(s.x / TILE) === tile.tx && Math.floor(s.z / TILE) === tile.tz,
  );
}

// Shared pier positions for the concourse walls and the glass facades.
export const piers = [-1, 1].flatMap((side) => [
  { x: side * 92, z: -45, yaw: side * 0.68, length: 119 },
  { x: side * 88, z: 8, yaw: -side * 0.39, length: 67 },
]);
export const columns = Array.from({ length: 8 }, (_, i) => (i - 3.5) * 18);
type Wall = (
  u: number,
  v: number,
  w: number,
  d: number,
  h: number,
  yaw?: number,
  bottom?: number,
  overhead?: boolean,
) => void;
/** Terminal 1's barrel vaults, with the facets they are drawn with. */
export const vaults = {
  x: [-3, -2, -1, 0, 1, 2, 3].map((j) => j * 15),
  y: 11,
  half: 7.5,
  rise: 3.15,
  length: 50,
  facets: 16,
};
const vaulted: Profile = Array.from({ length: vaults.facets + 1 }, (_, i) => {
  const a = Math.PI * (i / vaults.facets - 0.5);
  return [vaults.half * Math.sin(a), vaults.rise * (1 - Math.cos(a))];
});
/**
 * `flat` marks the last box as a roof to land on, whose top is the one drawn.
 * A vault is level enough for skids along its crown.
 */
export function airportWalls(
  s: Site,
  box: Wall,
  flat: (profile?: Profile) => void,
) {
  if (s.id === "terminal1" || s.id === "terminal2")
    for (const { x, z, u, v, h, dx, dz } of bridges[s.id]) {
      box(
        (x + u) / 2,
        (z + v) / 2,
        3.8,
        Math.hypot(u - x, v - z),
        h + 1.63,
        s.yaw + Math.atan2(u - x, v - z),
        h - 1.63,
      );
      box(u, v, 2.8, 2.8, h - 1.5);
      box(u, v, 4.3, 4.3, h + 1.74, s.yaw, h - 1.6);
      box(
        u - dx * 2.4,
        v - dz * 2.4,
        2.35,
        1.65,
        h + 1.18,
        s.yaw + Math.atan2(dx, dz),
        h - 1.23,
      );
    }
  switch (s.id) {
    case "domesticSign":
    case "saharSigns": {
      const half = s.id === "saharSigns" ? 15 : 11.5;
      for (const side of [-1, 1]) box(side * half, 0, 0.45, 0.45, 8);
      box(0, 0, 2 * half, 0.45, 8, s.yaw, 5.9);
      break;
    }
    case "terminal1":
      box(0, 0, 104, 46, 11);
      box(0, 0, 106, 48, 11.325, s.yaw, 10.675);
      flat();
      for (const x of vaults.x) {
        const { y, half, rise, length } = vaults;
        box(x, 0, 2 * half, length, y + rise, s.yaw, y);
        flat(vaulted);
      }
      box(0, 32, 111, 21, 8.28, s.yaw, 7.6);
      flat();
      // The name stands up from the canopy.
      box(0, 25.2, 13.1, 0.2, 12.2, s.yaw, 8.2);
      flat();
      for (let i = -5; i < 5; i++) box(i * 10 + 5, 36, 0.6, 0.6, 8);
      break;
    case "terminal2":
      box(0, 0, 144, 64, 21.5);
      flat();
      box(0, 45, 144, 26, 6.8, s.yaw, 5.99);
      box(0, 52, 148, 44, 21.5, s.yaw, 19.6);
      flat();
      for (const x of columns) box(x, 43, 1.55, 1.55, 20);
      for (const p of piers) {
        box(p.x, p.z, p.length, 20, 13, s.yaw + p.yaw);
        flat();
      }
      break;
    case "baggage":
      box(0, 0, 1.86, 12.2, 1.75);
      break;
    case "hangar":
      box(0, 0, 55, 38, 15);
      flat();
      break;
    case "parking":
      box(0, 0, 128, 48, 15);
      flat();
      break;
    case "helicopter":
      box(0, 0.48, 2, 4.9, 2.7);
      box(0, -4.7, 0.62, 6.1, 2.35, s.yaw, 1.48);
      box(0, -7.1, 0.8, 1.2, 3.4, s.yaw, 0.98);
      break;
    case "cessna":
      box(0, 0, 1.25, 7.9, 2.21);
      box(0, 0.95, 11, 1.6, 2.43, s.yaw, 2.16);
      for (const side of [-1, 1]) box(side * 1.14, 0.21, 0.33, 0.57, 0.58);
      break;
    case "jet":
    case "widebody":
    case "turboprop": {
      const { span, length, radius: r, axis } = aircraft[s.id];
      box(0, 0, 2 * r, length * 0.94, axis + r, s.yaw, axis - r, false);
      for (const side of [-1, 1]) {
        box(
          side * span * 0.24,
          -length * 0.06,
          span * 0.49,
          length * 0.1,
          axis + 0.4,
          s.yaw + side * 0.34,
          axis - 0.6,
        );
        box(
          side * span * 0.16,
          length * 0.07,
          r,
          r * 2,
          axis,
          s.yaw,
          0.45,
          false,
        );
        box(side * r * 1.4, -length * 0.07, 0.8, 1.1, axis);
      }
      box(0, length * 0.34, 0.65, 0.8, axis);
    }
  }
}
