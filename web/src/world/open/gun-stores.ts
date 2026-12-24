// Shamsher Arms & Ammunition: ten gun stores in the row of shops, one to a
// tile, open to walk into. Surveyed flat plots on named streets, clear of tile
// seams, junctions, flyovers and petrol pumps. World x, floor level, z, yaw.
// Local +Z faces the street, as in the model (scripts/gun-store.py).
import type { Box, Tile } from "../../types/open-world.ts";
import type { XZ } from "../../types/vehicles.ts";
import { FOOTPATH, TILE, tileKey } from "./geo.ts";
import { STORE, door, storeSolids } from "./gun-store-layout.ts";
import { onForecourt, overlapsPlot } from "./petrol.ts";
import { solidBox } from "./solid-box.ts";

export const STORE_NAME = "Shamsher Arms & Ammunition";
const plots = [
  [90.92, 1.3, 362.15, -0.07841], // Colaba · Madame Cama Road
  [251.55, 3.64, -447.96, -2.40666], // Crawford Market · Janjiker Street
  [282.07, 1.55, -1455.61, 1.86982], // Byculla · N M Joshi Marg
  [436.92, 2.33, -3189.91, 2.91974], // Dadar West · D S Babrekar Marg
  [456.07, 2.92, -4788.18, 1.49183], // Bandra West · Swami Vivekanand Road
  [2128.25, 0.91, -4779.55, 0.65079], // Kurla East · Chembur Link Road
  [177.88, 0.95, -6802.36, -0.83153], // Andheri West · Balasaheb Sawant Road
  [746.61, 4.71, -8972.99, 2.78762], // Malad West · Chincholi Bunder Road
  [1110.08, 6.88, -11114.73, -1.53484], // Borivali · Sardar Patel Road
  [4787, 3.45, -8966.74, -1.18249], // Mulund East · ACC Road
];
export const gunStores = new Map(
  plots.map(([x, y, z, yaw]) => [
    tileKey(Math.floor(x / TILE), Math.floor(z / TILE)),
    solidBox(x, y, z, STORE.width, STORE.height, STORE.depth, yaw),
  ]),
);

export const storeAt = (x: number, z: number) =>
  gunStores.get(tileKey(Math.floor(x / TILE), Math.floor(z / TILE)));

/** From the store's own right, up and front to the world. */
export const fromStore = (s: Box, u: number, y: number, v: number) => ({
  x: s.x + u * s.cos + v * s.sin,
  y: s.y + y,
  z: s.z - u * s.sin + v * s.cos,
});

/** On the shop floor, through the doorway and up to the edge of the step. */
export const inStore = (x: number, z: number, margin = 0) => {
  const s = storeAt(x, z);
  return !!s && onForecourt(s, x, z, margin);
};

/** The footpath before the door, where nothing may stand in the way. */
export function atStoreDoor(x: number, z: number) {
  const s = storeAt(x, z);
  if (!s) return false;
  const dx = x - s.x,
    dz = z - s.z,
    u = dx * s.cos - dz * s.sin - door.x,
    v = dx * s.sin + dz * s.cos;
  return Math.abs(u) < door.w + 1 && v > 0 && v < s.d / 2 + FOOTPATH + 1;
}

export function prepareStore(tile: Tile) {
  const s = gunStores.get(tileKey(tile.tx, tile.tz));
  if (s) {
    tile.armoury = s;
    tile.buildings = tile.buildings.filter((b) => !overlapsPlot(s, b, 0.6));
  }
  return tile;
}

export function clearDoorway(tile: Tile) {
  const s = tile.armoury;
  if (!s) return;
  const clear = ({ x, z }: XZ) =>
    !onForecourt(s, x, z, 1.2) && !atStoreDoor(x, z);
  tile.trees = tile.trees.filter(clear);
  tile.posts = tile.posts.filter(clear);
  tile.furniture = tile.furniture.filter(clear);
}

export const storeWalls = (s: Box) =>
  storeSolids.map(({ x, y, z, w, h, d, overhead }) => {
    const at = fromStore(s, x, y, z),
      box = solidBox(at.x, at.y, at.z, w, h, d, s.yaw);
    box.overhead = !!overhead;
    return box;
  });

export function paintStores(
  c: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  unit: number,
) {
  // At city scale leave room for district names and travel pins.
  if (unit > 8) return;
  const scale = unit || 0.95,
    edge = 10 * scale;
  for (const { x, z } of gunStores.values()) {
    if (x < x0 - edge || x > x1 + edge || z < z0 - edge || z > z1 + edge)
      continue;
    c.save();
    c.translate(x, z);
    c.scale(scale, scale);
    c.fillStyle = "#7d1d1d";
    c.beginPath();
    c.arc(0, 0, 9, 0, 2 * Math.PI);
    c.fill();
    // A pistol, muzzle to the right.
    c.fillStyle = "#ffd98a";
    c.beginPath();
    c.moveTo(-5.5, -3.6);
    c.lineTo(6, -3.6);
    c.lineTo(6, -0.4);
    c.lineTo(0.6, -0.4);
    c.lineTo(-0.2, 1.4);
    c.lineTo(-1.8, 1.4);
    c.lineTo(-2.8, 5.4);
    c.lineTo(-6, 5.4);
    c.lineTo(-4.4, -0.2);
    c.closePath();
    c.fill();
    c.restore();
  }
}
