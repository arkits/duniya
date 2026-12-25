// What the physics, traffic, police and damage code know about a vehicle.
// Vehicles are three.js objects; everything else hangs off userData.
import type { Object3D } from "three";
import type { aircraft } from "../world/open/airport-layout.ts";
import type { Panel } from "../vehicles/panels.ts";

export interface XZ {
  x: number;
  z: number;
}
/** A position; three's Vector3 is one. */
export interface Point extends XZ {
  y: number;
}

export type PlaneKind = keyof typeof aircraft;
export interface Stand extends XZ {
  id: PlaneKind;
  y?: number;
  yaw: number;
}
/** Wheel height in world space, speed in m/s, angles in radians. */
export interface Flight extends Stand {
  origin: Stand;
  y: number;
  speed: number;
  climb: number;
  braking: boolean;
  bank: number;
  pitch: number;
  altitude: number;
  airborne: boolean;
  perched: boolean; // where it stands is a roof
  gear: number;
  power: number;
}

/** State of a driven vehicle, kept by vehicles/physics.ts between frames. */
export interface DriveState {
  steer: number; // rad
  lat: number; // m/s of sideways slip
  speed: number; // m/s, negative in reverse
  contact: boolean;
  pinned?: boolean;
  spin?: number; // rad/s left over from a collision
  impact?: number; // m/s into an obstacle this step
  shove?: XZ | null; // change of world velocity from the last hit, m/s
  hitV?: { x: number; z: number; w: number } | null; // velocity on arrival
  scrape?: { x: number; z: number; speed: number } | null;
  trapTravel?: number; // m moved while overlapping something
  wobble?: number;
  pedalling?: boolean;
  yaw?: number; // rad/s from steering
  throttle?: number; // 0..1, what the engine has made of the pedal
  drift?: number; // 0..1, rear tyres broken loose by the handbrake
  way?: number; // 1 or -1, the way it was going when the slide began
  gear?: number; // from 0
  shift?: number; // s left of a gear change
  skid?: number; // 0..1, how hard the tyres slide over the road
  surge?: number; // m/s² forward
  sway?: number; // m/s² toward the car's left
}

/** A two-wheeler falling over or lying down (physics/tipping.ts). */
export interface TipState {
  side: number; // 1 falls to its right, -1 to its left
  angle: number;
  rate: number;
  down: boolean;
  vx?: number; // the velocity its rider leaves with
  vz?: number;
}

/** A car off its wheels (physics/rollover.ts). */
export interface RollState {
  side: number;
  angle: number; // 0 upright, π/2 on its side, π on its roof
  done: boolean;
}

/** A wheel in body space (vehicles/damage.ts). */
export interface Wheel extends XZ {
  key: string; // F/R + L/R, or just F/R on a two-wheeler
  damage: number; // 0..1
  wear?: number; // the same without the limit
  lost?: boolean; // off its hub
}
/** Wear of each part, 0..1. */
export interface Parts {
  front: number;
  rear: number;
  left: number;
  right: number;
  roof: number;
  engine: number;
  overkill?: number; // past a dead engine
  wheels: Wheel[];
}
/** A noticeable hit, as onImpact() reports it. */
export interface Impact extends Point {
  root: Vehicle;
  kind: "hit" | "tip";
  nx: number; // into the vehicle
  nz: number;
  loss: number; // m/s
  amount: number; // of wear
  wall?: boolean; // against something that can't move
}

/** An axle on its springs, as m above a road without any bumps. */
export interface Axle {
  y: number;
  road: number; // what is under it
  v: number; // m/s upwards
  slant: number; // m that its right wheel stands above the left one
}
/** What potholes and speed breakers do to a vehicle (vehicles/suspension.ts). */
export interface Ride extends XZ {
  front: Axle;
  back: Axle;
  roll: number; // rad, with one side in a hole
  jolt: number; // m/s of the last step's knock
  tug: number; // the same, + for one to the left wheels and - to the right
  grip: number; // 0..1 that is left of it, with the wheels off the road
}

export interface VehicleData {
  half?: number; // m, half the capsule's straight part
  halfWidth?: number;
  height?: number;
  wheelbase?: number;
  mass?: number; // kg
  doorCuts?: number[]; // longitudinal boundaries of the side doors
  model?: string; // name of a modelled body; plain taxis have none
  bike?: boolean; // any two-wheeler; narrowed by the next two
  bicycle?: boolean;
  scooter?: boolean;
  auto?: boolean;
  riderPose?: "tractor" | "cart" | "cruiser";
  truck?: boolean;
  bus?: boolean; // square at both ends, and keeps to the wider streets
  /** Who rides in a bus (crowd/bus-passengers.ts). */
  passengers?: Object3D;
  physics?: DriveState;
  signal?: number; // of a driver in traffic: 1 left, -1 right, 0 neither
  steered?: number; // rad the front wheels are turned to the left, as drawn
  tip?: TipState;
  roll?: RollState;
  damage?: number; // 0..1
  parts?: Parts;
  panels?: Record<string, Panel>;
  rollBody?: Object3D;
  /** Lean of the body on its springs, rad (vehicles/impact-fx.ts). */
  sway?: { pitch: number; roll: number };
  ride?: Ride;
  // In the water (physics/flotation.ts).
  flood?: number; // 0..1, how full it is
  soaked?: number; // s of drying before the engine runs again
  afloat?: { lift: number; depth: number; vy?: number } | null;
  groundShadow?: boolean;
  [detail: string]: any;
}
export interface Vehicle extends Object3D {
  userData: VehicleData;
}

/** A vehicle that drives itself: traffic and the police. */
export interface TrafficEntry {
  root: Vehicle;
  v?: number; // m/s along its lane
  live?: boolean; // false while pooled out of sight
  half?: number;
  police?: boolean;
  knocked?: boolean; // thrown out of lane: the contact solver moves it
  rejoin?: boolean; // at rest again: steer back into lane
  [detail: string]: any;
}

/** How deep a pose overlaps, in metres. */
export interface Overlap {
  solid: number;
  vehicles: number;
}
/** May `car`, turned as it is now, stand at `next`? (vehicles/collisions.ts) */
export interface RoadClear {
  (car: Vehicle, next: Point): boolean;
  /** Is a disc clear of static geometry at height y? */
  point?(x: number, z: number, r: number, y?: number): boolean;
  /** The same for buildings, posts and map edges only. */
  solid?(car: Vehicle, next: Point): boolean;
  depths?(car: Vehicle, next: Point): Overlap;
  penetration?(car: Vehicle, next: Point): number;
  /**
   * Break whatever gives way at `next`, hit at velocity `v`. Returns the
   * velocity left, or null when nothing gave (physics/breakables.ts).
   */
  smash?(
    car: Vehicle,
    next: Point,
    v: { x: number; z: number; w: number },
  ): { x: number; z: number; w: number; loss: number } | null;
}
