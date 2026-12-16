// What the ground and the air around a point are like, for city-audio.ts.
import { KERB_X } from "../districts/chowpatty.ts";
import { locationAt } from "./coast.ts";
import { COVER } from "./open/geo.ts";
import { moodAt } from "./open/moods.ts";
import type { OpenWorld } from "../types/open-world.ts";
import type { Surroundings } from "../gameplay/city-audio.ts";
import type { Point, XZ } from "../types/vehicles.ts";

const SHORE = -50; // x where the bay beside the Fort is open water
const CROWD = 25; // m within which voices carry
const FULL = 18; // people who make a market of it

export function createSurroundings(
  open: Pick<OpenWorld, "covers" | "dry" | "coverAt" | "streets">,
) {
  const sea = (x: number, z: number) =>
    open.covers(x, z) ? !open.dry(x, z) : x < SHORE;
  let rest = 0,
    shore = 0,
    voices = 0;
  return {
    /** Sand underfoot? */
    sand(x: number, z: number) {
      if (!open.covers(x, z))
        return locationAt(x, z) === "chowpatty" && x < KERB_X;
      return (
        open.coverAt(x, z) === COVER.beach && !open.streets.surfaceAt(x, z)
      );
    },
    /** Looks about twice a second; call it every frame. */
    around(dt: number, { x, y, z }: Point, people: XZ[]): Surroundings {
      rest -= dt;
      if (rest <= 0) {
        rest = 0.5;
        let wet = 0;
        for (let i = 0; i < 8; i++)
          for (const r of [18, 55]) {
            const a = (i * Math.PI) / 4;
            if (sea(x + r * Math.cos(a), z + r * Math.sin(a))) wet++;
          }
        shore = Math.min(1, wet / 6);
        voices = people.filter(
          (q) => (q.x - x) ** 2 + (q.z - z) ** 2 < CROWD ** 2,
        ).length;
      }
      return {
        street: (1 - moodAt(x, y, z).forest) * (1 - 0.6 * shore),
        market: Math.min(1, voices / FULL),
        beach: shore,
        rain: 0,
      };
    },
  };
}
