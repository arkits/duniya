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
/** From and to how many metres left of the middle of a street. */
export type Band = readonly [number, number];
/** A way across a junction, from one side of it to another. */
export interface Crossing {
  node: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dx: number; // the way it goes in
  dz: number;
  held: boolean; // still waiting at the side
}
export interface StreetCar extends TrafficEntry {
  small: boolean;
  pace: number;
  half: number;
  live: boolean;
  v: number;
  lastSpeed: number;
  /** Null only while pooled. */
  street: Street;
  dir: number;
  s: number; // m along the street
  /** m left of the middle of the street: where it steers for now... */
  line: number;
  aim: number; // ...and where it wants to be
  /** Where it is: m along the street, not quite `s`, and left of its middle. */
  along: number;
  across: number;
  skew: number; // rad it is turned from the way the street runs
  whim: number; // 0..1, how far out it likes to drive when nobody is about
  think: number; // s until it looks for a better line
  /** Who it is held up by. */
  behind?: StreetCar | null;
  back: number; // s left of backing up, from behind something in the road
  asked: number; // s left in which someone ahead wants it to back up
  wait: number; // s until it goes forward again after that
  held: number; // s it has waited at a junction for a gap
  stuck: number; // s it has got nowhere
  /** Who it has run up against. */
  against?: StreetCar | null;
  /** The way it is taking across a junction, or will once there is room. */
  crossing?: Crossing | null;
  temper: number; // s of patience left with the player in the way, 0 if not
  charge: number; // s left of driving on regardless of them
  bold: boolean; // overtakes over the middle of the road
  next?: Heading | null;
  turns: number; // which way that is: 1 left, -1 right, 0 straight on
  /** The side it came from, if that ran beside or up a ramp. */
  from?: Band | null;
  /** The last street, if a ramp runs up it or beside it. */
  was?: Street | null;
}
