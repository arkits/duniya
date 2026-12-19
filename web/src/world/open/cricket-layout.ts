// Each pitch and the transition back to street level fit in one tile.
// Local +Z points through the gate nearest the road.
import { CELL, CELLS, COVER } from "./geo.ts";
import { coverAt, heightAt } from "./tile.ts";
import type { Cricket, Site, Tile, Tree } from "../../types/open-world.ts";

function ground(
  id: string,
  name: string,
  x: number,
  z: number,
  yaw: number,
  cricket: Cricket = "maidan",
) {
  const stadium = cricket !== "maidan",
    approach = stadium ? 23 : 19;
  // Just outside the bowler's run-up, with both wickets clear of the player.
  const view = yaw - 0.25;
  return {
    id,
    name,
    x,
    z,
    yaw,
    cricket,
    approach,
    yard: stadium ? 99 : 46,
    lift: 0,
    wetland: 0,
    sight: {
      x: x + Math.sin(view) * approach,
      z: z + Math.cos(view) * approach,
      yaw,
      pitch: 0.12,
    },
  };
}

export const cricketGrounds = [
  ground(
    "mahalakshmiStadium",
    "Mahalakshmi Cricket Stadium",
    -144,
    -1768,
    0.67,
    "bowl",
  ),
  ground("bkcStadium", "BKC Cricket Stadium", 1200, -4944, -0.46, "pavilion"),
  ground("fortMaidan", "Fort Cricket Ground", 192, 320, -1.83),
  ground("matungaMaidan", "Matunga Cricket Ground", 744, -3472, 2.9),
  ground("chemburMaidan", "Chembur Cricket Ground", 2888, -4536, 2.67),
  ground("bangurMaidan", "Bangur Nagar Cricket Ground", 328, -8784, 2.95),
];

export const outfield = (kind: Cricket) => (kind === "maidan" ? 34 : 64);
export const wicket = 10.06; // half the distance between the two bowling creases

export function gradeGround(tile: Tile, s: Site, kind: Cricket) {
  const flat = kind === "maidan" ? 44 : 92;
  for (let j = 1; j < CELLS; j++)
    for (let i = 1; i < CELLS; i++) {
      const d = Math.hypot(tile.ox + i * CELL - s.x, tile.oz + j * CELL - s.z);
      if (d >= flat + 8) continue;
      if (kind === "maidan" && d < flat) tile.cover[coverAt(i, j)] = COVER.park;
      const k = heightAt(i, j);
      tile.heights[k] =
        s.y + (tile.heights[k] - s.y) * Math.max(0, (d - flat) / 8);
    }
}

// A little shade around the open grounds, away from the pitch and the walk in.
export function shadeTrees(tile: Tile): Tree[] {
  const trees: Tree[] = [];
  for (const s of tile.landmarks ?? []) {
    if (s.cricket !== "maidan") continue;
    for (const side of [-1, 1]) {
      for (const angle of [0.82, 1.12, 2.19, 2.49, 2.83]) {
        const a = s.yaw + angle * side;
        trees.push({
          x: s.x + 41 * Math.sin(a),
          z: s.z + 41 * Math.cos(a),
          y: s.y,
          size: 4.6 + Math.cos(8 * a),
          tone: 0.5 + 0.4 * Math.sin(4 * a),
        });
      }
    }
  }
  return trees;
}

// Leave a full bay open at each compass point. The stand is deeper at
// the back, so split its footprint into two chords for the gate jambs.
export const step = Math.PI / 24;
export const bays = Array.from({ length: 48 }, (_, i) => i).filter(
  (i) => i % 12 !== 0,
);
export const front = 66,
  back = 88;
export function cricketWalls(
  kind: Cricket,
  box: (
    x: number,
    z: number,
    w: number,
    d: number,
    top: number,
    angle?: number,
    bottom?: number,
  ) => void,
) {
  if (kind === "maidan") {
    // A timber bench under a tin awning, open towards the square.
    box(0, -37, 7, 0.62, 0.53);
    for (const side of [-1, 1]) box(side * 3.6, -37.35, 0.15, 0.15, 2.7);
    box(0, -37, 8, 2.6, 2.9, 0, 2.65);
    return;
  }
  for (const i of bays) {
    const a = i * step;
    for (const r of [front, 77]) {
      const mid = r + 5.5;
      box(
        Math.sin(a) * mid,
        Math.cos(a) * mid,
        2 * mid * Math.tan(step / 2),
        11,
        r === front ? 8 : 18,
        a,
      );
    }
  }
  box(0, -68, 16, 0.8, 16.4, 0, 9.6);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    box(Math.sin(a) * 77, Math.cos(a) * 77, 10, 22, 7, a, 5);
    const b = a + Math.PI / 4;
    box(Math.sin(b) * 86, Math.cos(b) * 86, 1.25, 1.25, 43, b);
  }
}

export function paintCricket(
  c: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
) {
  for (const { x, z, yaw, cricket } of cricketGrounds) {
    const r = outfield(cricket);
    if (x + r < x0 || x - r > x1 || z + r < z0 || z - r > z1) continue;
    c.save();
    c.translate(x, z);
    c.rotate(-yaw);
    c.beginPath();
    c.arc(0, 0, r, 0, 2 * Math.PI);
    c.fillStyle = "#54855c";
    c.fill();
    c.lineWidth = 1.6;
    c.strokeStyle = "#c0d6a3";
    c.stroke();
    c.fillStyle = "#ebcd92";
    c.fillRect(-3, -12, 6, 24);
    c.restore();
  }
}
