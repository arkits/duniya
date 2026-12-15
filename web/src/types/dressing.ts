// The tools scenery is built with: world/world.ts batches what they draw.
import type {
  BufferGeometry,
  Color,
  ColorRepresentation,
  Material,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import type { Declare, Post, Prop } from "../physics/props.ts";

/** Adds one instance of a geometry; `rot` is about the vertical, or in full. */
export type Put = (
  geo: BufferGeometry,
  mat: Material,
  c: ColorRepresentation,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rot?: number | Quaternion,
) => void;
/** An upright box of concrete, or of road paint when it lies on the road. */
export type BoxPut = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: ColorRepresentation,
  r?: number | Quaternion,
) => void;
/**
 * A box on one wall of a building: u along it, v up and t out from its middle,
 * or a picture on it when there is a material.
 */
export type Face = (
  u: number,
  v: number,
  t: number,
  w: number,
  h: number,
  d: number,
  c: ColorRepresentation,
  m?: Material,
) => void;
/** A rod from a to b, w thick. */
export type BeamPut = (
  a: Vector3,
  b: Vector3,
  w: number,
  c: ColorRepresentation,
) => void;

/** Instances of one geometry and material, with the props that own them. */
export interface Batch {
  geo: BufferGeometry;
  mat: Material;
  items: [matrix: Matrix4, color: Color, owner?: Prop | null][];
}
/** A wire hung from a to b, r thick. */
export interface Wire {
  a: number[];
  b: number[];
  r: number;
  sag: number;
}

export interface Dressing {
  box: BoxPut;
  beam: BeamPut;
  put: Put;
  /** A plain material that takes the instance's colour. */
  base: Material;
  plane: BufferGeometry;
  /** The contact shadow painted under things. */
  shade: Material;
  posts: Post[];
  art: any;
  declare?: Declare;
}
