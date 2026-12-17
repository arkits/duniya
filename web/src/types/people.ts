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
  /** Whether they need a new pose this frame (poseDue in culling.ts). */
  due?: (must: boolean) => boolean;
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
  missed?: number; // s since they were last posed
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
/** Who comes after the player, mildest first. */
export type Force = "police" | "cid" | "army";
/** Anyone on foot for the police: constables, commandos and soldiers. */
export interface Constable {
  h: Human;
  kind: Force;
  /** What they came in, null for a foot patrol. */
  cop: Cop | null;
  /** Their place in it: 0 and 1 in front, right first. */
  seat: number;
  /** The resident they were before they joined in (crowd.ts). */
  agent: Agent | null;
  post: XZ; // where a foot patrol goes back to
  duty: "off" | "on" | "dead";
  /** Null while aboard. */
  o: Officer | null;
  anger: number; // s left of hitting back
  life: number; // 1 unhurt .. 0 dead
  zeal: Zeal;
  started: boolean; // has been close enough to start on the player
  brawl: ReturnType<typeof createBrawler>;
  gait: number; // 0 standing .. 2 running, eased
  guard: number; // 0..1, lathi or rifle up
  sees: boolean; // has the player in view
  look: number; // s until they check again
  search: number; // s looking where the player was last seen
  rifle: RifleInHand | null;
  trigger: number; // s until the next round
  burst: number; // rounds left in it
}
/** The player, as far as the police are concerned. */
export interface Suspect {
  /** Where they are: on foot or at the wheel. */
  pos: T.Vector3;
  car: Vehicle | null;
  speed: number; // m/s
  /** Where somebody stands to pull them out of the car. */
  door: XZ;
  facing: number; // yaw on foot
  /** Unit vector on the ground: which way the camera looks. */
  view: XZ;
  guarding: boolean; // fists up
  cuffed: boolean; // being arrested
  down: boolean; // done for
  hidden: boolean; // under water
  indoors: boolean; // in an arena, off the map
}
/** A rifle and where it is held (player/rifle-pose.ts). */
export interface RifleInHand {
  root: T.Object3D;
  support: T.Vector3;
  muzzle: T.Object3D;
  kick: number; // 0..1
}

/** A patrol SUV, or what the CID or the army come in (gameplay/police.ts). */
export interface Cop extends TrafficEntry {
  kind: Force;
  /** Out of use until its model has arrived. */
  ready: boolean;
  /** On the player's case, or on the way home. */
  leaving?: boolean;
  /** Where it is headed while nobody sees the player. */
  beat?: (XZ & { y?: number }) | null;
  /** The line it keeps to on its way round a queue, for `t` s more. */
  pass?: (XZ & { fx: number; fz: number; t: number }) | null;
  away?: number; // s since it set out for the beat, or for home
  seats?: number; // how many get out
  lost?: boolean; // wrecked, or nobody left to drive it
  cap?: number; // m/s
  standoff?: number; // m short of the player it pulls up
  held?: number; // s behind something in its way
  sees?: boolean;
  look?: number;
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
  y?: number; // up on a flyover
}
