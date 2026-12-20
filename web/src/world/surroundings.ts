// What the ground and the air around a point are like, for city-audio.ts.
import { KERB_X, shoreX } from "../districts/chowpatty.ts";
import { COVER } from "./open/geo.ts";
import { onApproach } from "./open/approaches.ts";
import { CAUSEWAY, MINARET } from "./open/landmarks.ts";
import { moodAt } from "./open/moods.ts";
import { CHOWPATTY, siteAt, toSiteX, toSiteZ } from "./sites.ts";
import type { OpenWorld } from "../types/open-world.ts";
import type { Surroundings } from "../gameplay/city-audio.ts";
import type { Point, XZ } from "../types/vehicles.ts";

const RAIL = 300; // m within which a railway is looked for
const minaret = {
  ...onApproach("hajiAli", MINARET.x, MINARET.z),
  y: CAUSEWAY.level + MINARET.speaker,
};

export function createSurroundings(
  open: Pick<OpenWorld, "covers" | "dry" | "coverAt" | "streets">,
) {
  const sea = (x: number, z: number) => {
    if (open.covers(x, z)) return !open.dry(x, z);
    return (
      siteAt(x, z) === "chowpatty" &&
      toSiteX(CHOWPATTY, x, z) < shoreX(toSiteZ(CHOWPATTY, x, z))
    );
  };
  let wait = 0,
    track: XZ | null = null;
  function nearestRail(x: number, z: number) {
    for (let r = 0; r <= RAIL; r += 12)
      for (let i = 0; i < 48; i++) {
        const a = (i * Math.PI) / 24,
          at = { x: x + r * Math.cos(a), z: z + r * Math.sin(a) };
        if (open.coverAt(at.x, at.z) === COVER.rail) return at;
      }
    return null;
  }
  let rest = 0,
    shore = 0;
  return {
    /** Sand underfoot? */
    sand(x: number, z: number) {
      if (!open.covers(x, z))
        return (
          siteAt(x, z) === "chowpatty" && toSiteX(CHOWPATTY, x, z) < KERB_X
        );
      return (
        open.coverAt(x, z) === COVER.beach && !open.streets.surfaceAt(x, z)
      );
    },
    /** Where a railway is closest, if there is one near. Call it every frame. */
    rail(dt: number, { x, z }: XZ) {
      wait -= dt;
      if (wait <= 0) {
        wait = 3;
        track = nearestRail(x, z);
      }
      return track;
    },
    /** Looks about twice a second; call it every frame. */
    around(dt: number, { x, y, z }: Point): Surroundings {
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
      }
      return {
        street: (1 - moodAt(x, y, z).forest) * (1 - 0.6 * shore),
        beach: shore,
        rain: 0,
        minaret:
          Math.hypot(x - minaret.x, y - minaret.y, z - minaret.z) < 145
            ? minaret
            : undefined,
      };
    },
  };
}
