import { shoreX } from "../districts/chowpatty.ts";
import { DECK, DECK_HALF, TOWERS } from "../districts/sealink.ts";
import { EXITS, FORT } from "../world/open/geo.ts";
import { CHOWPATTY, GATEWAY, SEA_LINK, type Frame } from "../world/sites.ts";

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

/** Draw on a hand-built place's own axes. */
function on(
  c: CanvasRenderingContext2D,
  { x, z, cos, sin }: Frame,
  draw: () => void,
) {
  c.save();
  c.transform(cos, -sin, sin, cos, x, z);
  draw();
  c.restore();
}

// City geography in world units (x east, z south), shared by the minimap and
// the full-screen map.
export function cityPainter({ open, roads, blocks }: City) {
  return function paintCity(
    c: CanvasRenderingContext2D,
    { x0, x1, z0, z1, unit }: MapView,
  ) {
    open.paint(c, x0, x1, z0, z1, unit);
    on(c, GATEWAY, () => {
      c.fillStyle = "#7d817d";
      c.fillRect(-100, -178, 87, 154);
      c.fillRect(-60, -245, 47, 67);
      c.fillRect(-83, -215, 6, 37);
      c.fillStyle = "#343838";
      c.fillRect(-96, -169, 32, 18);
      c.fillRect(-48, -242, 32, 58);
      c.fillRect(-37.6, -184, 21.1, 34.5);
    });
    on(c, CHOWPATTY, () => {
      c.fillStyle = "#276279";
      c.fillRect(-90, 14, 91, 223);
      c.fillStyle = "#908672";
      c.beginPath();
      c.moveTo(-13, 14);
      for (let z = 14; z <= 237; z += 3) c.lineTo(shoreX(z), z);
      c.lineTo(-13, 237);
      c.fill();
      c.fillStyle = "#4a5152";
      c.fillRect(-21, 14, 22, 223);
    });
    on(c, SEA_LINK, () => {
      c.fillStyle = "#d9b25c";
      c.fillRect(DECK.x0, -DECK_HALF, DECK.x1 - DECK.x0, 2 * DECK_HALF);
      c.fillStyle = "#353b40";
      c.fillRect(DECK.x0, -0.6, DECK.x1 - DECK.x0, 1.2);
      // The stays fan out from a tower either side of the main span.
      c.strokeStyle = "#b9c0c4";
      c.lineWidth = Math.max(1.5, unit);
      for (const x of TOWERS) {
        c.beginPath();
        for (const z of [-DECK_HALF, DECK_HALF]) {
          c.moveTo(x - 90, z);
          c.lineTo(x, 2.2 * z);
          c.lineTo(x + 90, z);
        }
        c.moveTo(x, -2.2 * DECK_HALF);
        c.lineTo(x, 2.2 * DECK_HALF);
        c.stroke();
      }
    });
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
