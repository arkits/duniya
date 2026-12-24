// Bhar Lo Petroleum. Surveyed flat plots on named surface streets, at least
// 990 m apart and clear of tile seams, junctions, utility poles and flyovers.
// World x, forecourt level, z, yaw. Local +Z points out to the pavement.
import type { Box, Tile } from "../../types/open-world.ts";
import type { Impact, Point, XZ } from "../../types/vehicles.ts";
import { FOOTPATH, TILE, tileKey } from "./geo.ts";
import { solidBox } from "./solid-box.ts";

const plots = [
  [88.38, 2.07, 675.86, 0.82056], // Colaba · Nanabhai Moos Marg
  [629.22, 0.98, -743.63, 1.32413], // Masjid Bunder · P D' Mello Road
  [-353.37, 2.46, -1088.97, -1.21781], // Gamdevi · Javji Dadaji Marg
  [1163.77, 0.72, -1879.79, 1.90612], // Darukhana · Signal Hill Avenue
  [-113.38, 0.79, -2197.62, -0.75447], // Mahalakshmi · Dainik Shivner Mark
  [2837.0, 1.92, -2478.0, 1.5708], // Mahul · Bhikaji Damaji Patil Marg
  [1146.03, 1.84, -2976.27, 0.85196], // Matunga East · Rafi Ahmed Kidwai Marg
  [2149.58, 0.65, -3246.61, -0.3512], // Wadala · Mahul Road
  [1187.85, 0.72, -4209.35, -2.29505], // Dharavi · Sion Bandra Link Road
  [184.49, 2.47, -4311.23, -2.13092], // Bandra West · Mount Carmel Road
  [3240.59, 2.74, -4320.22, 2.59136], // Govandi West · Deonar Village Road
  [2195.14, 0.86, -4526.75, 2.1858], // Kurla East · SG Barve Marg
  [2407.52, 4.74, -5510.36, -2.9072], // Vidya Vihar West · Lal Bahadur Shastri Marg
  [569.48, 0.87, -5847.73, -1.764], // Santacruz West · Swami Vivekanand Road
  [3784.44, 0.71, -6747.17, 1.3597], // Vikhroli East · Ganesh Mandir Marg
  [1951.04, 11.9, -6964.75, 1.73712], // MIDC · Marol Maroshi Village Road
  [266.92, 0.77, -7392.62, 1.59163], // Jogeshwari West · Link Road
  [-1178.66, 1.63, -7841.16, 1.52083], // Madh · Madh Marve Road
  [4736.36, 0.71, -8069.77, 2.97642], // Nahur · Mulund - Airoli Link Road
  [788.96, 3.87, -8553.36, -1.56355], // Goregaon West · Swami Vivekanand Road
  [-893.03, 0.72, -9093.1, -1.56366], // Marve · Madh Marve Road
  [5039.08, 5.61, -9470.35, 0.59976], // Naupada · Lal Bahadur Shastri Marg
  [864.83, 5.3, -9661.55, -1.94868], // Orlem · Swami Vivekanand Road
  [1610.61, 7.51, -10329.83, 0.07735], // Thakur Village · Thakur Road
  [149.0, 0.71, -10430.36, 1.5708], // Charkop · RDP Road No 5
  [5396.35, 10.77, -10836.59, -1.52047], // Manpada · Eastern Express Turnpike
  [-739.28, 0.72, -11043.67, 2.08372], // Gorai · Global Pagoda Road
  [772.26, 1.26, -11666.49, 1.11972], // Dahisar West · Link Road
  [5048.58, 2.75, -12231.29, -1.19028], // Anand Nagar · Thane Ghodbunder Road
  [1364.44, 0.71, -12645.62, -2.26271], // Mira · Dr Babasaheb Ambedkar Rd
  [4239.92, 1.08, -12924.49, -0.09331], // Bhayander Pada · Thane Ghodbunder Road
];
export const petrolPumps = new Map(
  plots.map(([x, y, z, yaw]) => [
    tileKey(Math.floor(x / TILE), Math.floor(z / TILE)),
    solidBox(x, y, z, 28, 0.48, 20, yaw),
  ]),
);

export function onForecourt(p: Box, x: number, z: number, margin = 0) {
  const dx = x - p.x,
    dz = z - p.z;
  return (
    Math.abs(dx * p.cos - dz * p.sin) <= p.w / 2 + margin &&
    Math.abs(dx * p.sin + dz * p.cos) <= p.d / 2 + margin
  );
}

// Project the building onto the plot's axes, leaving a little room for
// balconies and shop awnings beyond the baked footprint.
export function overlapsPlot(p: Box, b: Box, room = 2) {
  const dx = b.x - p.x,
    dz = b.z - p.z,
    c = Math.abs(p.cos * b.cos + p.sin * b.sin),
    s = Math.abs(p.cos * b.sin - p.sin * b.cos);
  return (
    Math.abs(dx * p.cos - dz * p.sin) < (p.w + c * b.w + s * b.d) / 2 + room &&
    Math.abs(dx * p.sin + dz * p.cos) < (p.d + c * b.d + s * b.w) / 2 + room
  );
}

function plotAt(x: number, z: number) {
  return petrolPumps.get(tileKey(Math.floor(x / TILE), Math.floor(z / TILE)));
}

/** Leave space for turns from the kerb, including the bumper overhang. */
export function atDriveway(x: number, z: number) {
  const p = plotAt(x, z);
  return !!p && onForecourt(p, x, z, FOOTPATH + 2);
}

/** Ramp from asphalt to forecourt, tapering back to full kerb at either end. */
export function drivewayKerb(x: number, z: number) {
  const p = plotAt(x, z);
  if (!p) return 1;
  const dx = x - p.x,
    dz = z - p.z;
  const v = dx * p.sin + dz * p.cos - p.d / 2;
  if (v <= 0 || v > FOOTPATH + 1) return 1;
  const u = Math.abs(dx * p.cos - dz * p.sin);
  return Math.min(1, Math.max(0, 1 - v / FOOTPATH, (u - p.w / 2 + 2) / 2));
}

export function preparePump(tile: Tile) {
  const p = petrolPumps.get(tileKey(tile.tx, tile.tz));
  if (p) {
    tile.petrol = p;
    tile.buildings = tile.buildings.filter((b) => !overlapsPlot(p, b));
  }
  return tile;
}

export function clearDriveways(tile: Tile) {
  const p = tile.petrol;
  if (!p) return;
  const clear = ({ x, z }: XZ) => !onForecourt(p, x, z, 3.2);
  tile.trees = tile.trees.filter(clear);
  tile.posts = tile.posts.filter(clear);
  tile.furniture = tile.furniture.filter(clear);
}

// Match the Blender model (scripts/petrol.py). Leave the aisles open to
// traffic and give camera rays real gaps above and between the dispensers.
export function pumpWalls(p: Box) {
  function part(
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    overhead = false,
  ) {
    const box = solidBox(
      p.x + u * p.cos + v * p.sin,
      p.y + y,
      p.z - u * p.sin + v * p.cos,
      w,
      h,
      d,
      p.yaw,
    );
    box.overhead = overhead;
    return box;
  }
  const walls = [
    part(0, 4.93, 1.5, 20, 1.61, 11, true),
    part(0, 0, -8.25, 11, 3.67, 3.5),
    part(-12, 0, 7.6, 2.7, 0.36, 1.24),
    part(-12, 0.36, 7.6, 1.58, 2.3, 0.56),
    part(-12, 2.66, 7.6, 2.46, 5.52, 0.73, true),
    part(9, 0, -8, 3, 0.24, 2),
    part(9, 0.24, -8, 0.83, 1.6, 0.78),
  ];
  for (const x of [-4.5, 4.5]) {
    walls.push(
      part(x, 0, 1.5, 1.5, 0.24, 6),
      part(x, 0.24, 1.5, 0.8, 4.69, 0.8),
    );
    for (const z of [-0.05, 3.05]) {
      walls.push(part(x, 0.24, z, 0.7, 1.78, 1.18));
      // Nozzles and hoses protrude past the case at either end.
      for (const side of [-1, 1])
        walls.push(part(x, 0.38, z + side * 0.76, 0.46, 1.24, 0.34));
    }
  }
  return walls;
}

// One ignition per station per game. Hold the plot, not the streamed tile:
// driving away and coming back must not refuel the pumps. Drain the blasts
// outside the physics contact callback, on the game clock (including pause).
export function createPumpFire(change: (p: Box, burnt: boolean) => void) {
  const spent = new Set<Box>();
  const pending: { at: Point; delay: number }[] = [];
  function strike(at: Point, margin: number) {
    const p = plotAt(at.x, at.z);
    if (!p || spent.has(p) || at.y < p.y - 0.05 || at.y > p.y + 2.4)
      return false;
    const dx = at.x - p.x,
      dz = at.z - p.z;
    const u = dx * p.cos - dz * p.sin,
      v = dx * p.sin + dz * p.cos;
    // The bumper contact may be off centre on a glancing collision.
    if (
      Math.abs(Math.abs(u) - 4.5) > 0.76 + margin ||
      Math.abs(v - 1.5) > 3.01 + margin
    )
      return false;
    spent.add(p);
    change(p, true);
    const side = u < 0 ? -4.5 : 4.5;
    const z = v > 1.5 ? 3.05 : -0.05;
    for (const x of [side, -side]) {
      pending.push({
        delay: x === side ? 0 : 0.28,
        at: {
          x: p.x + x * p.cos + z * p.sin,
          y: p.y + 0.55,
          z: p.z - x * p.sin + z * p.cos,
        },
      });
    }
    return true;
  }
  return {
    burnt: (p: Box) => spent.has(p),
    shot: (point: Point) => strike(point, 0),
    crash: (e: Impact) => !!e.wall && e.loss >= 2.5 && strike(e, 0.95),
    update(dt: number, explode: (at: Point) => void) {
      for (let i = 0; i < pending.length;) {
        const event = pending[i];
        event.delay -= dt;
        if (event.delay > 0) {
          i++;
          continue;
        }
        pending.splice(i, 1);
        explode(event.at);
      }
    },
    reset() {
      pending.length = 0;
      for (const p of spent) change(p, false);
      spent.clear();
    },
  };
}

export function paintPumps(
  c: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  unit: number,
) {
  // At city scale leave room for district names and travel pins.
  if (unit > 8) return;
  const scale = unit || 0.95;
  for (const { x, z } of petrolPumps.values()) {
    if (
      x < x0 - 10 * scale ||
      x > x1 + 10 * scale ||
      z < z0 - 10 * scale ||
      z > z1 + 10 * scale
    )
      continue;
    c.save();
    c.translate(x, z);
    c.scale(scale, scale);
    c.fillStyle = "#073763";
    c.beginPath();
    c.arc(0, 0, 9, 0, 2 * Math.PI);
    c.fill();
    c.fillStyle = c.strokeStyle = "#ffcb26";
    c.lineWidth = 1.4;
    c.fillRect(-5, -5, 7, 10);
    c.fillRect(-6, 4, 9, 1.5);
    c.beginPath();
    c.moveTo(1, 0);
    c.bezierCurveTo(6, -1, 2, 4, 5, 4);
    c.quadraticCurveTo(6, 4, 6, 2);
    c.lineTo(6, -2);
    c.lineTo(4, -4);
    c.stroke();
    c.fillStyle = "#073763";
    c.fillRect(-3.7, -3.7, 4.4, 3.2);
    c.restore();
  }
}
