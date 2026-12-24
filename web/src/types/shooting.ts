// What a bullet can meet on its way (gameplay/shot-world.ts) and what
// happens then (gameplay/sidearms.ts).
import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import type { Color, InstancedMesh, Matrix4, Object3D, Vector3 } from "three";
import type { WareRef } from "../gameplay/wares.ts";
import type { Prop } from "../physics/props.ts";
import type { Agent } from "./crowd.ts";
import type { Point, TrafficEntry, Vehicle } from "./vehicles.ts";

export type Firearm =
  | "pistol"
  | "katta"
  | "revolver"
  | "smg"
  | "ak"
  | "m4"
  | "rocket";
/** Weapons for close quarters (gameplay/melee.ts). */
export type Blade = "kukri" | "talwar" | "whip" | "claws";
/** How a firearm handles (gameplay/shooting.ts). */
export interface Gun {
  name: string;
  capacity: number;
  interval: number; // s between shots
  reload: number; // s
  speed: number; // m/s
  spread: number;
  kick: number;
  /** What a body takes where the round lands, m/s at the joint. */
  power: number;
  color: number;
  /** Goes on firing while the trigger is held. */
  auto?: boolean;
  /** Its round flies on a motor and blows up: how hard it falls, m/s², and for
   * how long it burns, s. */
  rocket?: { drop: number; life: number };
}
export type Weapon = Firearm | Blade;

/** A small breakable such as a balloon. */
export interface Balloon {
  kind: "balloon";
  center: Vector3;
  radius: number;
  color: number;
  ref: any;
}
/** One piece of the fruit stacked on a market cart (gameplay/props.ts). */
export interface Fruit extends Point {
  mesh: InstancedMesh;
  index: number;
  r: number;
  color: Color;
  alive: boolean;
  /** Its place in the pile, once it has left. */
  was?: Matrix4;
}
/** A piece off its pile. */
export interface LooseFruit {
  body: RigidBody;
  reach: number;
  r: number;
  color: Color;
  out: boolean;
}
/** The bed of a market cart. */
export interface CartBed {
  x: number;
  z: number;
  hx: number;
  hz: number;
  top: number;
  /** The cart itself, which can break. */
  prop?: Prop | null;
}
export type { Collider };

export type Hit = {
  point: Vector3;
  normal: Vector3 | null;
  /** Carries on through it. */
  pass?: boolean;
} & (
  | { kind: "wall" | "ground" | "water"; ref?: undefined }
  | { kind: "vehicle"; ref: Vehicle; mesh?: Object3D }
  | {
      kind: "glass";
      ref: Vehicle;
      mesh: Object3D;
      index: number; // of its material
      local: Vector3;
      localNormal: Vector3;
    }
  | { kind: "agent"; ref: Agent }
  | { kind: "walker"; ref: Object3D }
  /** Somebody riding a motorcycle in traffic. */
  | { kind: "rider"; ref: TrafficEntry }
  | { kind: "balloon"; ref: any; target: Balloon }
  | { kind: "fruit"; ref: Fruit; prop?: unknown }
  | { kind: "ware"; ref: WareRef }
);
/** The first thing between two points. */
export type CityCast = (from: Vector3, to: Vector3) => Hit | null;
