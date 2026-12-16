import { shoreX } from "../districts/chowpatty.ts";
import { DECK, DECK_HALF, TOWERS } from "../districts/sealink.ts";
import { outerLots } from "../world/fort-perimeter.ts";
import {
  AVENUES,
  BLOCKS,
  EXITS,
  FORT,
  STREETS,
  blockPlots,
} from "../world/fort-plan.ts";
import { BUILDING_INK, STREET_INK, streetWidth } from "../world/open/inks.ts";
import type { Plot } from "../world/fort-plan.ts";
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
}

// The Fort's buildings, drawn with the alleys there are between the rest.
const GAP = 2.2;
const FORT_PLOTS: Plot[] = [
  ...BLOCKS.flatMap(([i, j]) => blockPlots(i, j)),
  ...outerLots(EXITS).map(({ a, b }): Plot => [a - 6, b - 6, 12, 12]),
];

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
export function cityPainter({ open }: City) {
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
    c.fillStyle = BUILDING_INK;
    for (const [x, z, w, d] of FORT_PLOTS)
      c.fillRect(x + GAP / 2, z + GAP / 2, w - GAP, d - GAP);
    c.lineCap = "round";
    // The side streets first, as out in the city.
    for (const level of [0, 1]) {
      c.strokeStyle = STREET_INK[level];
      c.lineWidth = streetWidth(level, unit);
      c.beginPath();
      if (level)
        for (const x of AVENUES) {
          c.moveTo(x, FORT.z0);
          c.lineTo(x, FORT.z1);
        }
      else
        for (const z of STREETS) {
          c.moveTo(0, z);
          c.lineTo(FORT.x1, z);
        }
      c.stroke();
    }
  };
}
