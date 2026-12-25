// The Fort's buildings from above. On the ground its blocks are walls without
// a top (canMove in world.ts); this knows how high each lot goes and what is
// on its roof, for aircraft and for whoever gets out of one up there.
import { createGrid } from "../physics/grid.ts";
import { EAVE, createRoofs, fitter, strike, strikeFittings } from "./roofs.ts";
import { solidBox } from "./open/solid-box.ts";
import type { terracePlan } from "./fort-fronts.ts";
import type { Roof } from "./roofs.ts";
import type { Box } from "../types/open-world.ts";
import type { Point } from "../types/vehicles.ts";

const HASH = 24;
const WIDEST = 12; // m, half of the largest building

export function createFortRoofs() {
  const grid = createGrid<{ box: Box; roof: Roof }>(HASH);
  let tallest = 0;
  const visit = (
    x: number,
    z: number,
    r: number,
    fn: (b: Box, roof: Roof) => void,
  ) => {
    const reach = r + WIDEST + 1;
    grid.query(x - reach, z - reach, x + reach, z + reach, ({ box, roof }) =>
      fn(box, roof),
    );
  };
  const roofs = createRoofs(visit);
  function add(box: Box, roof: Roof) {
    grid.insert({ box, roof }, box.x, box.z);
    for (const f of [box, ...roof.fittings])
      tallest = Math.max(tallest, f.y + f.h);
  }
  return {
    /** A lot twelve metres square with roofTerrace() on it. */
    terrace(
      x: number,
      z: number,
      top: number,
      yaw: number,
      { tall, u, w, sheet }: ReturnType<typeof terracePlan>,
    ) {
      const box = solidBox(x, 0, z, 12, top, 12, yaw),
        { fittings, put, parapet } = fitter(box, top + 0.15);
      parapet(11.86, 11.86, tall + 0.04);
      put(u, w, 2.8, 4.3, 2.78);
      put(u, w, 1.6, 1.6, 4.8, 2.7);
      if (sheet !== null) put(sheet, 0, 4.7, 6, 2.72, 2.2);
      add(box, { y: top + 0.15, flat: true, fittings });
    },
    /** One that nothing can stand on, with something `rise` high on it. */
    pitched(x: number, z: number, w: number, top: number, rise: number) {
      const box = solidBox(x, 0, z, w, top, w, 0),
        { fittings, put } = fitter(box, top);
      put(0, 0, w * 0.6, w * 0.6, rise);
      add(box, { y: top + 0.15, flat: false, fittings });
    },
    /** A tower block of towerBlock(), whose lift room can be landed on. */
    tower(x: number, z: number, w: number, top: number, tier: number) {
      const box = solidBox(x, 0, z, w, top, w, 0),
        { fittings, put } = fitter(box, top);
      if (tier === 3) put(0, 0, w * 0.81, w * 0.8, 10.915, -0.3, true);
      else put(0, 0, w * 0.65, w * 0.68, 3.475, -0.3, true);
      put((tier % 2 ? -1 : 1) * w * 0.46, -w * 0.19, w * 0.16, w * 0.28, 2.5);
      add(box, { y: top + 0.4, flat: true, fittings });
    },
    /** The top of the building there, below `feet`. */
    under: roofs.under,
    /** The roof that someone with their feet that high is up on or over. */
    walked: (x: number, z: number, feet = 0) =>
      feet > 2 ? roofs.under(x, z, feet, EAVE) : null,
    blocked: roofs.blocked,
    ray(o: Point, d: Point, reach: number, pad: number) {
      let best = Infinity;
      if (Math.min(o.y, o.y + d.y * reach) - pad > tallest) return best;
      visit(
        o.x + (d.x * reach) / 2,
        o.z + (d.z * reach) / 2,
        reach / 2 + pad,
        (b, roof) => {
          best = Math.min(
            best,
            strike(b, o, d, pad),
            strikeFittings(b, roof, o, d, reach, pad),
          );
        },
      );
      return best <= reach ? best : Infinity;
    },
  };
}
