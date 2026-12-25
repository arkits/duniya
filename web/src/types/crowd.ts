// What the crowd's activities (football, feeding pigeons, sitting on the kerb)
// know about the people doing them. The people themselves come from createSim()
// in crowd/crowd-ai.ts and carry much more than this.
import type { Riders } from "../crowd/train-passengers.ts";
import type { RelaxedHands } from "../crowd/hands.ts";
import type {
  BufferGeometry,
  InterleavedBufferAttribute,
  InstancedMesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Vector3,
} from "three";
import type { Mood } from "../crowd/mood.ts";
import type { Frame } from "../world/sites.ts";
import type { Point, Vehicle, XZ } from "./vehicles.ts";

/** The place someone stands in. Only some places have water or pigeons. */
export interface Site {
  height(x: number, z: number): number;
  waterLevel?(x: number, z: number): number;
  splash?(x: number, z: number, scale: number): void;
  feedPigeons?(x: number, z: number): void;
}

export interface Resident extends Point {
  yaw: number;
  /** Height and width relative to the scan. */
  scale: number;
  girth: number;
  mode: string;
  /** The spot they return to when disturbed. */
  anchor: XZ & { yaw: number };
  /** A random angle that keeps neighbours out of step. */
  gesture: number;
  site: Site;
}

/** Morph weights, as InstancedMesh.setMorphAt() reads them. */
export interface MorphWeights {
  morphTargetInfluences: number[];
}

/** The district someone lives in, as the simulation sees it. */
export interface CrowdSite extends Partial<Site> {
  /** The bus parked there, if any. */
  coach?: Vehicle;
  /** Vada pav stands that need somebody behind the counter. */
  stands?: readonly { x: number; z: number; yaw: number }[];
  /** The streamed map: too wide and changeable for the memo of clear(). */
  live?: boolean;
  /** A footbridge, over whatever is below: is it there to stand on yet? */
  deck?: () => boolean;
  spawn?: XZ;
  clear(x: number, z: number, r: number): boolean;
  [detail: string]: any;
}

/** The places populate() fills, by name. */
export type CrowdSites = Partial<
  Record<
    "fort" | "chowpatty" | "gateway" | "sealink" | "road" | "street",
    CrowdSite | null
  >
> & {
  /** The trains that run, and who rides in those near a point. */
  trains?: {
    evening: { value: number };
    near(eye: XZ): Iterable<Riders>;
  };
};

/** Where walkers roam: a disc, or a rectangle. */
export interface Home {
  /** The axes it is given on, unless those of the map. */
  frame?: Frame;
  x?: number;
  z?: number;
  r?: number;
  x0?: number;
  x1?: number;
  z0?: number;
  z1?: number;
}

export interface Look extends XZ {
  t: number;
  who?: XZ;
  player?: boolean;
}
/** Looking back at the player (crowd/stare.ts). Angles in radians. */
export interface Regard {
  /** Where the body turns, at `pace` rad/s. Null: it stays as it is. */
  yaw: number | null;
  pace: number;
  /** They stop walking for it. */
  stop: boolean;
  /** From the body: the head towards a person's left, the shoulders on top. */
  head: number;
  chest: number;
  pitch: number; // chin down
}
/** Anyone who may notice being stared at: residents and skinned commuters. */
export interface Onlooker extends Point {
  readonly yaw: number;
  readonly height: number;
  readonly seated: boolean;
  readonly role: string;
  readonly mode: string;
  readonly moving: boolean;
  readonly vx: number;
  readonly vz: number;
  readonly gesture: number;
  readonly mood: Mood;
  readonly dead?: boolean;
  readonly group: { members: Onlooker[] } | null;
  regard?: Regard | null;
}
/** Where the player looks: from `eye` along `dir`, standing at `at`. */
export interface Gaze {
  eye: Point;
  dir: Point;
  at: Point;
  speed: number; // m/s
}
export interface Goal extends XZ {
  t: number;
  d?: number;
  yaw?: number;
  pose?: number;
  then?: string;
  speed?: number;
}

/** How a thrown rider starts out (physics/ragdoll.ts). */
export interface ThrownPose {
  start?: Record<string, Vector3> | null;
  lift?: number;
  [pose: string]: any;
}
/** A bullet's hit in the frame of whoever it struck. */
export interface ShotHit {
  point: Vector3;
  dx: number;
  dz: number;
  power: number;
}

export interface WalkGroup {
  kind: "walk";
  members: Agent[];
  x: number;
  z: number;
  yaw: number;
  speed: number;
  home?: Home | null;
  site: CrowdSite | null;
  target: XZ | null;
  plan: number;
  detour: number;
  side: number;
  pause: number;
  walked: number;
  nextPause: number;
  offsets: number[][];
  stuck: number;
}
export interface PhotoGroup {
  kind: "photo";
  members: Agent[];
  photographer: Agent;
  posers: Agent[];
  stage: "shoot" | "review" | "gather" | "look" | "back";
  timer: number;
}
export interface TalkGroup {
  kind: "talk";
  members: Agent[];
  turn?: number;
  speaker?: Agent;
}
export type Group = WalkGroup | PhotoGroup | TalkGroup;

/** What createSim().add() is told about a new resident. */
export interface AgentOptions extends XZ {
  y?: number;
  yaw?: number;
  role?: string;
  pose?: number;
  radius?: number;
  height?: number;
  mode?: string;
  site?: CrowdSite | null;
  ground?: (x: number, z: number) => number;
  lift?: number;
  scale?: number;
  girth?: number;
  strideScale?: number;
  speed?: number;
  anchor?: boolean;
  home?: Home | null;
  stand?: number;
  canPhone?: boolean;
}

/** One resident of the simulation in crowd/crowd-ai.ts. */
export interface Agent extends Point {
  yaw: number;
  role: string;
  pose: number;
  radius: number;
  height: number;
  seated: boolean;
  mode: string;
  site: CrowdSite | null;
  ground: (x: number, z: number) => number;
  lift: number;
  scale: number;
  girth: number;
  strideScale: number;
  speed: number;
  rest: number;
  face: number;
  anchor: (XZ & { yaw: number; pose: number }) | null;
  home: Home | null;
  stand: number;
  phase: number;
  gesture: number;
  side: number;
  group: Group | null;
  look: Look | null;
  goal: Goal | null;
  target: XZ | null;
  timer: number;
  plan: number;
  detour: number;
  stuck: number;
  crowd: number;
  still: number; // s without a step forward
  going?: number; // s on the move
  running?: boolean; // rather than walking, when they move
  bound?: number; // how much of the full running stride they take
  kx: number;
  kz: number;
  vx: number;
  vz: number;
  dvx: number;
  dvz: number;
  moving: boolean;
  awake: number;
  canPhone: boolean;
  mood: Mood;
  fidget: number;
  glanceAt: { who?: XZ; t: number } | null;
  talking: number;
  tiltX: number;
  tiltZ: number;
  tiltVX: number;
  tiltVZ: number;
  shoveX: number;
  shoveZ: number;
  lx: number | null;
  lz: number | null;
  stumble: number;
  slot?: number; // place in a walking group
  pick?: number; // pose for the next photo
  dodge?: XZ;
  light?: boolean; // only bumped
  dead?: boolean;
  shot?: ShotHit | null;
  thrown?: ThrownPose | null;
  aloft?: number;
  fallSpeed?: number;
  limp?: boolean; // the fall itself says how fast they slide
  land?: XZ | null; // the spot they are stepping onto
  phoneT?: number;
  away?: number;
  regard?: Regard | null;
  guide?: ((a: Agent) => XZ | null | undefined) | null;
  /** A constable who is after the player, and what they go back to. */
  onCall?: { anchor: Agent["anchor"]; mode: string } | null;
  /** What the renderer (crowd/crowd.ts) and the activities keep on them. */
  [detail: string]: any;
}

/** What vehicles and the player's fists know about the crowd. */
export interface CrowdApi {
  agents?: Agent[];
  impact?(a: Agent, nx: number, nz: number, speed: number): void;
  /** Hit by the player on purpose: impact(), and they take it personally. */
  strike?(a: Agent, nx: number, nz: number, speed: number): void;
  [detail: string]: any;
}

/** What tells the instances of a batch of people apart, in one buffer. */
export type PersonLook = Record<string, InterleavedBufferAttribute>;

/** A scanned person: one body and one garment mesh per pose. */
export interface CrowdModel {
  frames: BufferGeometry[];
  garments: BufferGeometry[];
  mat: MeshStandardMaterial;
  depth: MeshDepthMaterial;
  gMat: MeshStandardMaterial;
  gDepth: MeshDepthMaterial;
  height: number; // m
  hands: RelaxedHands;
}
/** Bodies in one pose, drawn together. */
export interface PoseBatch {
  mesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  cloth: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  attrs: PersonLook;
}
