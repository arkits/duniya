// The self-driving vehicles (vehicles/street-traffic.ts).
import type { Street } from "./streets.ts";
import type { TrafficEntry, Vehicle } from "./vehicles.ts";

/** Makes a vehicle facing `yaw`; `small` asks for an auto or a two-wheeler. */
export type MakeVehicle = (
  x: number,
  z: number,
  yaw: number,
  small?: boolean,
) => Vehicle;

/** A street to drive on into, and which way along it. */
export interface Heading {
  street: Street;
  dir: number;
  /** It carries on ahead, so that one lane leads into the other. */
  lane?: boolean;
}
export interface StreetCar extends TrafficEntry {
  small: boolean;
  fast: boolean;
  pace: number;
  half: number;
  live: boolean;
  v: number;
  lastSpeed: number;
  /** Null only while pooled. */
  street: Street;
  dir: number;
  s: number; // m along the street
  next?: Heading | null;
  /** The lane it came from, if that ran beside or up a ramp. */
  from?: number | null;
  /** The last street, if a ramp runs up it or beside it. */
  was?: Street | null;
}
