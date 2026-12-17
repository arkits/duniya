// The seam between the game and its boss arenas; see arenas/registry.ts.
import type * as T from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Human } from "./people.ts";
import type { XZ } from "./vehicles.ts";

export interface ArenaContext {
  scene: T.Scene;
  renderer: T.WebGLRenderer;
  camera: T.PerspectiveCamera;
  sun: T.DirectionalLight;
  loader: GLTFLoader;
  THREE: typeof T;
  /** The game is stopped: keys and clicks are not for the fight. */
  paused(): boolean;
  [service: string]: any;
}

/** What the chase camera settled on, as createChaseCamera().update() says. */
export interface Boom {
  dist: number;
  [detail: string]: any;
}

/** What the game hands an arena every frame. */
export interface ArenaFrame {
  pos: T.Vector3;
  keys: Set<string>;
  camera: T.PerspectiveCamera;
  player: Human;
  [detail: string]: any;
}

export interface ArenaInstance {
  spawn: XZ & { yaw: number; pitch: number };
  height(x: number, z: number): number;
  /** May the player stand here? */
  clear(pos: XZ, radius: number): boolean;
  objective: string;
  enter?(): void;
  exit?(): void;
  update(dt: number, t: number, frame: ArenaFrame): void;
  /** Passed to the film pass, 0 to 1. */
  evening?: number;
  /** Moves the camera the game has placed. */
  frameCamera?(cam: T.PerspectiveCamera, pos: T.Vector3, boom: Boom): void;
  drawMap?(ctx: CanvasRenderingContext2D, view: { pos: XZ; yaw: number }): void;
  [detail: string]: any;
}

export interface Arena {
  key: string;
  digit: number;
  name: string;
  origin: XZ;
  radius: number;
  create(ctx: ArenaContext): Promise<ArenaInstance>;
  /** Set once it has been created. */
  instance?: ArenaInstance | null;
  loading?: Promise<void>;
  [detail: string]: any;
}
