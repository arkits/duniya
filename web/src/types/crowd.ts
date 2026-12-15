// What the crowd's activities (football, feeding pigeons, sitting on the kerb)
// know about the people doing them. The people themselves come from createSim()
// in crowd/crowd-ai.js and carry much more than this.
import type { Point, XZ } from "./vehicles.ts";

/** The place someone stands in. Only some places have water or pigeons. */
export interface Site {
  height(x: number, z: number): number;
  waterLevel?(z: number): number;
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
