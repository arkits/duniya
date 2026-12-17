// The self-driving vehicles: the Fort grid (vehicles/traffic.ts), the streamed
// streets (street-traffic.ts) and the police.
import type { Street } from "./streets.ts";
import type { TrafficEntry, Vehicle, XZ } from "./vehicles.ts";

/** Makes a vehicle facing `yaw`; `small` asks for an auto or a two-wheeler. */
export type MakeVehicle = (
  x: number,
  z: number,
  yaw: number,
  small?: boolean,
) => Vehicle;

/** A point on a curve and the direction it runs in there. */
export interface PathPoint extends XZ {
  dx: number;
  dz: number;
}
export interface Curve {
  len: number;
  /** Writes the point at arc length s into out. */
  at(s: number, out: PathPoint): PathPoint;
}

/** Between two junctions of the Fort grid, stop line to stop line. */
export interface Lane {
  kind: "lane";
  key: string;
  i: number;
  j: number;
  ti: number;
  tj: number;
  d: number; // index into DIRS
  curve: Curve;
  len: number;
}
/** Through a junction. */
export interface Turn {
  kind: "turn";
  key: string;
  node: string;
  din: number;
  dout: number;
  move: "straight" | "left" | "right";
  curve: Curve;
  len: number;
  limit: number; // m/s
  exit: Lane;
}

/** Offsets that decay once a knocked vehicle is driving again. */
interface Knocked {
  knocked: boolean;
  rejoin: boolean;
  wreck: boolean;
  offset: number; // m across the lane
  yawOff: number;
}

export interface GridCar extends TrafficEntry, Partial<Knocked> {
  id: number;
  small: boolean;
  half: number;
  cruise: number;
  live: boolean;
  /** Null only while pooled. */
  seg: Lane | Turn;
  s: number; // m along seg
  v: number;
  plan: (Lane | Turn)[];
  turn: Turn | null; // reserved
  waitKey: string | null;
  waitSince: number;
  stuck: number;
}

/** A street to drive on into, and which way along it. */
export interface Heading {
  street: Street;
  dir: number;
  /** It carries on ahead, so that one lane leads into the other. */
  lane?: boolean;
}
export interface StreetCar extends TrafficEntry, Partial<Knocked> {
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
