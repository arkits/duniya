// The skinned people: the player, commuters, drivers pulled from their cars
// and constables on foot.
import type * as T from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { shoppingBag } from "../crowd/shopping.ts";
import type { createOfficer } from "../gameplay/arrest.ts";
import type { createFugitive } from "../gameplay/carjack.ts";
import type { createBrawler } from "../gameplay/melee.ts";
import type { createSoleProbe } from "../player/wardrobe.ts";
import type { dressBeacons } from "../vehicles/patrol-suv.ts";
import type { Mood } from "../crowd/mood.ts";
import type { Zeal } from "../gameplay/arrest.ts";
import type { Agent, Regard } from "./crowd.ts";
import type { TrafficEntry, Vehicle, XZ } from "./vehicles.ts";

export type Model = Pick<GLTF, "scene">;

export interface Human {
  root: T.Group;
  /** What they were cloned from. */
  model: Model;
  hip?: number; // m, standing; measured before the first vault
  sole?: ReturnType<typeof createSoleProbe>;
  /** Commuters take a gait and a pace, the player what createGait() does. */
  update: (dt: number, gait: number, ...rest: any[]) => void;
  officer?: boolean;
  constable?: Constable;
}

/** Someone with a footpath to walk (crowd/commuters.ts). */
export interface Commuter extends Human {
  dir: number; // along z; 0 for those standing at a stall
  lane: number;
  face: number;
  pace: number;
  time: number;
  wait: number;
  release: number;
  pass: number;
  shopping?: ReturnType<typeof shoppingBag>;
  mood: Mood;
  /** Where they left off to fight or run, until they are back. */
  left?: XZ | null;
  guard: number; // 0..1, how far their fists are up
  /** Looking back at the player, who is staring at them. */
  regard?: Regard | null;
}

export type Fugitive = ReturnType<typeof createFugitive>;
/** A driver running from the car that was taken from them. */
export interface Evicted extends Human {
  state: Fugitive;
  from: Vehicle;
}

export type Officer = ReturnType<typeof createOfficer> & {
  /** Cuffing the player or floored: others make way. */
  fixed?: boolean;
  clearFor?: number; // s since the last obstacle
};
export interface Constable {
  h: Human;
  cop: Cop;
  side: number; // of the SUV
  /** Null while aboard. */
  o: Officer | null;
  anger: number; // s left of hitting back
  life: number; // 1 unhurt .. 0 dead
  zeal: Zeal;
  started: boolean; // has been close enough to start on the player
  brawl: ReturnType<typeof createBrawler>;
}

/** A patrol SUV (gameplay/police.ts). */
export interface Cop extends TrafficEntry {
  livery?: ReturnType<typeof dressBeacons>;
  police: boolean;
  live: boolean;
  v: number;
  half: number;
  crew: Constable[];
  parked?: boolean; // the crew is out
  speed: number; // signed, unlike v
  stuck: number;
  back: number; // s left of reversing
  cool?: number; // s before the crew may get out again
  lastSpeed: number;
  route?: PursuitPlan | null;
}
/** Where a patrol SUV should head for. */
export interface Aim extends XZ {
  final: boolean; // the player, rather than a corner
  speed?: number;
}
export interface RoutePoint extends XZ {
  v: number; // m/s it can be taken at
  d: number; // m from the start
}
export interface PursuitPlan {
  points: RoutePoint[];
  at: number;
  age: number;
  target: XZ;
}

/** Somebody the player's fists can reach. */
export interface Target extends XZ {
  root?: T.Object3D;
  agent?: Agent;
  officer?: boolean;
  constable?: Constable;
  commuter?: Commuter;
  /** Lying on the ground: only a kick or a blade reaches them. */
  down?: boolean;
  /** Fighting the player. */
  hostile?: boolean;
}
/** Where somebody stands and which way they face. */
export interface Stance extends XZ {
  yaw: number;
}
