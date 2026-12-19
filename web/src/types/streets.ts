// The street network of the streamed map (world/open/streets.ts).
import type { Point, XZ } from "./vehicles.ts";

/** public/mumbai/map.json, as the bake writes it. */
export interface MapData {
  nodes: number[][];
  names: string[];
  places: (XZ & { name: string; [detail: string]: any })[];
  roads: {
    /** x, y, z per vertex. */
    p: number[];
    /** The nodes it runs between. */
    a: number;
    b: number;
    c: RoadClass;
    /** Index into names. */
    n: number;
    /** m, where it is not the usual half width of its class. */
    half?: number;
    /** Part of a hand-built bridge. */
    span?: boolean;
    /** A flyover, which runs over the streets that have a `core`. */
    deck?: boolean;
    /** m each side of the middle that a flyover's ramps and piers take up. */
    core?: number;
  }[];
  [layer: string]: any;
}
export type RoadClass = 0 | 1 | 2;

export interface Segment {
  street: Street;
  k: number;
}
export interface Street {
  id: number;
  /** The nodes it runs between. */
  a: number;
  b: number;
  class: RoadClass;
  half: number; // m, half the carriageway
  /** The hand-built deck of the sea link, which districts/sealink.ts draws. */
  span: boolean;
  /** A flyover: a road over other streets, with no footpaths. */
  deck: boolean;
  /** Of a street below one: m each side of its middle that ramps and piers take. */
  core: number;
  /** m along a flyover that its piers stand at. */
  piers: number[];
  name: string;
  n: number; // vertices
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  s: Float32Array; // m from the start
  length: number;
  segments: Segment[];
  crossings: number[];
  /** Differs from that of every street near it. Sets their meshes apart. */
  layer: number;
}

/** A place on the network. */
export interface StreetPlace {
  street: Street;
  s: number; // m along it
  d: number; // m from its centre line
}
/** One stretch of a route. */
export interface Leg {
  street: Street;
  from: number;
  to: number;
}
/** A point on a street and the direction it runs in there. */
export interface StreetPoint extends Point {
  dx: number;
  dz: number;
}

/** Where a taxi picks up and sets down (gameplay/fares.ts, fare-map.ts). */
export interface FareStop extends XZ {
  name: string;
  area: string;
  /** On the Fort grid: the axis its road runs along. */
  axis?: "x" | "z";
  // On the streamed map.
  open?: boolean;
  y?: number;
  dx?: number;
  dz?: number;
  slope?: number;
  street?: Street;
  s?: number;
  d?: number;
}
/** A way by road. */
export interface FareRoute {
  /** x, z, and on the streamed map the height and the id of the street. */
  pts: number[][];
  len: number;
}

/** The traffic light for those who drive one way along a street. */
export interface Signal extends Point {
  yaw: number; // its lights face the other way
  street: Street;
  dir: number;
  /** m along the street, the line to stop at. */
  stop: number;
  node: number;
  /** Which half of the cycle is its own, as in signalAspect(). */
  axis: number;
  offset: number; // s ahead of the first junction
}
