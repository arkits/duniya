// Who the ferns have to part for: the player, and whoever is nearest to them
// off the roads and footpaths, where nothing grows.
import { waders } from "../../render/breeze.ts";
import type { Point } from "../../types/vehicles.ts";

const SIGHT = 35; // m from the player
export const BERTH = { person: 0.6, car: 1.5 }; // m

export function createWading(paved: (x: number, z: number) => boolean) {
  const slots = waders.value,
    far = slots.map(() => Infinity);
  let used = 0;
  return {
    /** Starts a frame, with the player. */
    begin({ x, y, z }: Point, berth: number) {
      slots[0].set(x, y, z, berth);
      far[0] = 0;
      for (let i = 1; i < slots.length; i++) {
        slots[i].y = -1e4;
        far[i] = Infinity;
      }
      used = 1;
    },
    /** Somebody else. The nearest of them are kept. */
    add({ x, y, z }: Point, berth: number) {
      const d = Math.hypot(x - slots[0].x, z - slots[0].z);
      if (d > SIGHT || d >= far[far.length - 1] || paved(x, z)) return;
      let i = Math.min(used, slots.length - 1);
      for (; i > 1 && far[i - 1] > d; i--) {
        slots[i].copy(slots[i - 1]);
        far[i] = far[i - 1];
      }
      slots[i].set(x, y, z, berth);
      far[i] = d;
      used = Math.min(used + 1, slots.length);
    },
  };
}
