// The footprint of every building, for the minimap and the city map. They come
// from the tiles the city itself is built from, so the maps show what is there.
// The minimap has those tiles in memory. The city map looks further than the
// game does, and fetches the rest as they come into view.
//
//   const plans = createPlans({ keys, held, fetchTile, foundations, scale })
//   plans.paint(ctx, x0, x1, z0, z1, unit)   in world units
import { BOUNDS, TILE, tileKey } from "./geo.ts";
import { BUILDING_INK } from "./inks.ts";
import type { Box, Site, Tile } from "../../types/open-world.ts";

type Built = Pick<Tile, "buildings" | "landmarks">;
interface PlanOptions {
  keys: string[];
  /** The tile if the game has it loaded. */
  held(key: string): Built | null | undefined;
  fetchTile(key: string): Promise<Built>;
  foundations(site: Site): Box[];
  /** Pixels per metre of the picture used when zoomed out. */
  scale: number;
  parallel?: number;
  now?: () => number;
}
type Footprint = Pick<Box, "x" | "z" | "w" | "d" | "cos" | "sin">;

const OVERHANG = 64; // m a building may reach out of its own tile
const FAR = 3; // m per screen pixel from which the picture will do
const RETRY = 5000; // ms before asking again for a tile that did not come

/** The corners of a rotated footprint, in order round it. */
export const corners = ({ x, z, w, d, cos, sin }: Footprint) =>
  [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ].map(([u, v]) => [x + u * cos + v * sin, z - u * sin + v * cos]);

export function createPlans({
  keys,
  held,
  fetchTile,
  foundations,
  scale,
  parallel = 8,
  now = () => performance.now(),
}: PlanOptions) {
  const known = new Set(keys);
  const plans = new Map<string, Path2D>();
  const asked = new Map<string, number>(); // key -> when it may be asked again
  let loading = 0;
  // Tens of thousands of outlines are too many to fill each frame, so the
  // whole city is also kept as one picture, made when first zoomed out.
  let picture: CanvasRenderingContext2D | null = null;

  function add(key: string, tile: Built) {
    const path = new Path2D();
    for (const b of [
      ...tile.buildings,
      ...tile.landmarks.flatMap(foundations),
    ]) {
      corners(b).forEach(([x, z], i) =>
        i ? path.lineTo(x, z) : path.moveTo(x, z),
      );
      path.closePath();
    }
    plans.set(key, path);
    picture?.fill(path);
    return path;
  }
  function planOf(key: string) {
    const path = plans.get(key);
    if (path) return path;
    const tile = held(key);
    return tile ? add(key, tile) : null;
  }
  function ask(key: string) {
    if (loading >= parallel || now() < (asked.get(key) ?? 0)) return;
    asked.set(key, Infinity);
    loading++;
    fetchTile(key)
      .then((tile) => {
        if (!plans.has(key)) add(key, tile);
      })
      .catch(() => asked.set(key, now() + RETRY))
      .finally(() => loading--);
  }
  function overview() {
    if (picture) return picture;
    const canvas = document.createElement("canvas");
    canvas.width = (BOUNDS.x1 - BOUNDS.x0) * scale;
    canvas.height = (BOUNDS.z1 - BOUNDS.z0) * scale;
    picture = canvas.getContext("2d")!;
    picture.scale(scale, scale);
    picture.translate(-BOUNDS.x0, -BOUNDS.z0);
    picture.fillStyle = BUILDING_INK;
    for (const path of plans.values()) picture.fill(path);
    return picture;
  }

  return {
    /** `unit` is the world size of a screen pixel, or 0 on the minimap. */
    paint(
      c: CanvasRenderingContext2D,
      x0: number,
      x1: number,
      z0: number,
      z1: number,
      unit: number,
    ) {
      const missing: [distance: number, key: string][] = [],
        paths: Path2D[] = [];
      const first = (v: number) => Math.floor((v - OVERHANG) / TILE),
        last = (v: number) => Math.floor((v + OVERHANG) / TILE);
      for (let tz = first(z0); tz <= last(z1); tz++)
        for (let tx = first(x0); tx <= last(x1); tx++) {
          const key = tileKey(tx, tz);
          if (!known.has(key)) continue;
          const path = planOf(key);
          if (path) paths.push(path);
          else
            missing.push([
              Math.hypot(
                (tx + 0.5) * TILE - (x0 + x1) / 2,
                (tz + 0.5) * TILE - (z0 + z1) / 2,
              ),
              key,
            ]);
        }
      if (unit && loading < parallel)
        for (const [, key] of missing.sort((a, b) => a[0] - b[0])) ask(key);
      if (unit > FAR)
        c.drawImage(
          overview().canvas,
          BOUNDS.x0,
          BOUNDS.z0,
          BOUNDS.x1 - BOUNDS.x0,
          BOUNDS.z1 - BOUNDS.z0,
        );
      else {
        c.fillStyle = BUILDING_INK;
        for (const path of paths) c.fill(path);
      }
    },
  };
}
