// How the city is drawn on the minimap and the city map. The streamed map and
// the hand-built Fort share it, so they read as one city.
import { ROAD_HALF } from "./geo.ts";

export const BUILDING_INK = "#59666d";
/** By street class. */
export const STREET_INK = ["#707c84", "#9aa3a6", "#d9b25c"];
/**
 * How wide a street is drawn. `unit` is the world size of a screen pixel:
 * zoomed out, streets are drawn wider than life.
 */
export const streetWidth = (level: number, unit = 0) =>
  Math.max(2 * ROAD_HALF[level], (1 + level * 0.8) * unit);
