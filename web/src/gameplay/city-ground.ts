import { shoreX } from "../districts/chowpatty.ts";
import { EXITS, FORT } from "../world/open/geo.ts";

/** The part of the world to paint. */
export interface MapView {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  unit: number; // world units per screen pixel; 0 on the minimap
}
interface City {
  /** The streamed map round the hand-built parts. */
  open: {
    paint(
      c: CanvasRenderingContext2D,
      x0: number,
      x1: number,
      z0: number,
      z1: number,
      unit?: number,
    ): void;
  };
  roads: number[]; // x of the Fort's avenues
  blocks: number[][]; // [x, z, width, depth]
}

// City geography in world units (x east, z south), shared by the minimap and
// the full-screen map.
export function cityPainter({ open, roads, blocks }: City) {
  return function paintCity(
    c: CanvasRenderingContext2D,
    { x0, x1, z0, z1, unit }: MapView,
  ) {
    open.paint(c, x0, x1, z0, z1, unit);
    c.fillStyle = "#276279";
    c.fillRect(-1300, -590, 1287, 1200);
    c.fillStyle = "#7d817d";
    c.fillRect(-100, -178, 87, 154);
    c.fillRect(-60, -245, 47, 67);
    c.fillRect(-83, -215, 6, 37);
    c.fillStyle = "#343838";
    c.fillRect(-96, -169, 32, 18);
    c.fillRect(-48, -242, 32, 58);
    c.fillRect(-37.6, -184, 21.1, 34.5);
    c.fillStyle = "#908672";
    c.beginPath();
    c.moveTo(-13, 12);
    for (let z = 12; z <= 239; z += 3) c.lineTo(shoreX(z), z);
    c.lineTo(-13, 239);
    c.fill();
    c.fillStyle = "#353b40";
    c.fillRect(-21, 12, 8, 227);
    c.fillRect(-849, -11, 842, 22);
    c.fillStyle = "#848b91";
    c.fillRect(-848, -9, 841, 8);
    c.fillRect(-848, 1, 841, 8);
    c.fillRect(-847, -9, 32, 18);
    // The sea link's far shore, left off the whole-city view.
    if (unit < 4) {
      c.fillStyle = "#323a39";
      c.fillRect(-1130, -410, 279, 820);
    }
    c.fillStyle = "#22282b";
    c.fillRect(FORT.x0, FORT.z0, FORT.x1 - FORT.x0, FORT.z1 - FORT.z0);
    c.fillStyle = "#818a8f";
    for (const [a, b, e, f] of EXITS)
      if (b === FORT.x1) c.fillRect(216, (e + f) / 2 - 7, b - 216, 14);
      else
        c.fillRect((a + b) / 2 - 7, Math.min(e, 252), 14, f - Math.min(e, 252));
    for (const x of roads) c.fillRect(x - 7, -259, 14, 518);
    for (let z = -252; z <= 252; z += 84) c.fillRect(-7, z - 7, 230, 14);
    c.fillStyle = "#293134";
    for (const [x, z, w, d] of blocks) {
      c.fillStyle = "#353e43";
      c.fillRect(x, z, w, d);
      c.fillStyle = "#495358";
      for (let i = 1; i < w; i += 12)
        for (let j = 1; j < d; j += 15) c.fillRect(x + i, z + j, 10, 13);
    }
  };
}
