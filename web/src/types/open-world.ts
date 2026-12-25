// What the tiles of the streamed map carry (world/open/).
import type { Group } from "three";
import type { createOpenWorld } from "../world/open/index.ts";
import type { skyline } from "../world/open/skyline.ts";
import type { createStreets } from "../world/open/streets.ts";
import type { decodeTile } from "../world/open/tile.ts";
import type { Signal, Street } from "./streets.ts";
import type { Wire } from "./dressing.ts";
import type { UtilityPole } from "../world/open/wires.ts";
import type { Point, XZ } from "./vehicles.ts";

export type OpenWorld = Awaited<ReturnType<typeof createOpenWorld>>;
export type Streets = ReturnType<typeof createStreets>;

/** Points from one side of a top to the other: across `w`, and below its crown. */
export type Profile = readonly (readonly [u: number, drop: number])[];
/** A rotated footprint: a building, a landmark's wall or street furniture. */
export interface Box extends Point {
  w: number;
  d: number;
  h: number;
  yaw: number;
  cos: number;
  sin: number;
  style?: number; // of a building
  tint?: number;
  landmark?: boolean;
  overhead?: boolean; // can be walked under
  deck?: boolean; // a flyover, which is no obstacle to those up on it
  flat?: boolean; // its top is a roof to land and walk on
  profile?: Profile; // of a pitched or vaulted top
  hung?: boolean; // clear of the ground, for those who can pass below
  seat?: boolean; // a chair, which residents may walk up to and sit on
  kind?: string; // of furniture
  broken?: boolean; // furniture that no longer stands
  tile?: Tile;
  r?: undefined;
}
/** A lamp post, a traffic light or a tree trunk. */
export interface Pole extends Point {
  r: number;
  h: number;
  tile: Tile;
  style?: undefined;
  landmark?: undefined;
  overhead?: undefined;
  deck?: undefined;
  seat?: undefined;
  profile?: undefined;
  hung?: undefined;
  kind?: string; // in physics/props.ts
  broken?: boolean;
}
export type Solid = Box | Pole;

export interface Tree extends Point {
  size: number;
  tone: number;
  wild?: boolean;
  bed?: boolean; // a low planting bed
  palm?: boolean;
  mangrove?: boolean;
  bedYaw?: number | null;
}
export interface LampPost extends Point {
  yaw: number; // facing the carriageway
  rise: number; // of the street, m per m to the left of whoever faces it
  district: number; // on its sign, -1 for none
}
export interface Furniture extends Box {
  kind: string;
  variant: number;
  district?: number;
}

/** Where travel puts the player, and which way they look. */
export interface Viewpoint extends XZ {
  yaw: number;
  pitch?: number;
}
export type Cricket = "bowl" | "pavilion" | "maidan";

/** A landmark or a district scene, ready to build. */
export interface Site extends Point {
  id: string;
  name: string;
  yaw: number;
  cricket?: Cricket;
  yard?: number;
  approach?: number;
  wetland?: number;
  lift?: number;
  sight?: Viewpoint;
  [detail: string]: any;
}

export interface Tile extends ReturnType<typeof decodeTile> {
  /** Added by prepareLandmarks(). */
  landmarks: Site[];
  petrol?: Box;
  /** The gun store (gun-stores.ts). */
  armoury?: Box;
  skyline?: ReturnType<typeof skyline>;
  // Added by scatter() while the tile is built.
  trees: Tree[];
  posts: LampPost[];
  /** Up on the flyovers, out of reach. */
  deckPosts?: LampPost[];
  furniture: Furniture[];
  /** Electricity poles and what hangs from them (wires.ts). */
  wiring?: { poles: UtilityPole[]; wires: Wire[] };
  /** Its traffic lights (signals.ts). */
  signals?: Signal[];
  /** The hash buckets holding its solids. */
  buckets: Set<number>;
  ready?: boolean;
}

/** A tile the streamer holds. */
export interface Held {
  key: string;
  tx: number;
  tz: number;
  tile: Tile | null;
  handle?: Group;
  level: number;
  /** A mesh for another level that can't be drawn yet. */
  next?: { handle: Group; level: number } | null;
  want?: number;
  distance?: number;
  abort?: AbortController | null;
  pending?: Promise<unknown> | null;
  /** How many arrivals are waiting for it. */
  primed?: number;
  failed?: number;
  retryAt?: number;
}

/** A walker's place on the footpaths (footpaths.ts). */
export interface PathRoute {
  street: Street;
  dir: number;
  side: number;
  s: number;
  off: number; // m from the kerb
  via: XZ[];
}
