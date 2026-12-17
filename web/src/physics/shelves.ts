// What stands on the stalls: which drawn pieces make up each thing for sale.
//
// Stalls are drawn in two ways, as instances in shared batches and as runs of
// triangles in one merged mesh. Whoever builds one takes stock while drawing:
//
//   const stock = stocktake<Mark>();
//   stock.ware("fruit", () => {...})   what is drawn inside is one thing
//   stock.ware("fruit", draw, 3)       it hangs, on string number 3
//   stock.note(mark)                   where a piece went, told by the code
//                                      that draws it
//   stock.take()                       { wares, fixed } since the last take()
//
// and turns the marks into Pieces once the meshes exist. gameplay/wares.ts
// shoots them off their shelves.

import * as T from "three";
import type { Prop } from "./props.ts";

export type Stuff =
  | "fruit"
  | "wood"
  | "plastic"
  | "metal"
  | "glass"
  | "stone"
  | "clay"
  | "cloth";

/** A run of triangles in a merged geometry, shared by every copy of it. */
export interface Run {
  start: number; // into the index, or the vertices where there is none
  count: number;
  round?: boolean; // a ball, however few its faces
}
/** One drawn piece: an instance of a batch, or a run of a merged mesh. */
export type Piece =
  | { mesh: T.InstancedMesh; index: number; run?: undefined }
  | { mesh: T.Mesh; run: Run; index?: undefined };

/** A list of marks drawn as one thing. */
export interface Lot<M> {
  stuff: Stuff;
  marks: M[];
  /** The string it hangs on. Cut one, and what hangs below it drops too. */
  string?: number;
}
export interface Ware {
  stuff: Stuff;
  pieces: Piece[];
  string?: number;
}
export interface Shelf {
  /** Holds everything, in the world. */
  sphere: T.Sphere;
  wares: Ware[];
  /** The stall itself: stops bullets and goods, but never leaves. */
  fixed: Piece[];
  /** Solid parts that the scenery draws and shoots by itself. */
  beds?: T.Matrix4[]; // unit cubes, placed in the world
  /** The street furniture it belongs to, which can break. */
  prop?: Prop | null;
  /** Its meshes have left the scene. */
  gone?: boolean;
}

/** Draws one thing for sale. `string` is for what hangs. */
export type WareOf = (stuff: Stuff, draw: () => void, string?: number) => void;

export function stocktake<M>() {
  let wares: Lot<M>[] = [],
    fixed: M[] = [],
    open: Lot<M> | null = null;
  return {
    note(mark: M) {
      (open ? open.marks : fixed).push(mark);
    },
    ware: ((stuff, draw, string) => {
      // A bowl in a set of bowls goes with the set.
      if (open) return draw();
      open = { stuff, marks: [], string };
      draw();
      if (open.marks.length) wares.push(open);
      open = null;
    }) as WareOf,
    take() {
      const all = { wares, fixed };
      wares = [];
      fixed = [];
      return all;
    },
  };
}
export type Stocktake<M> = ReturnType<typeof stocktake<M>>;

// The shelves drawn by an object that nothing streams in or out. Kept off
// userData, which clone() copies.
const shelves = new WeakMap<T.Object3D, Shelf[]>();
export const addShelf = (root: T.Object3D, shelf: Shelf) =>
  shelves.set(root, [...(shelves.get(root) ?? []), shelf]);

/** Every shelf in a part of the scene. */
export function shelvesIn(root: T.Object3D): Shelf[] {
  const found: Shelf[] = [];
  root.traverse((o) => void found.push(...(shelves.get(o) ?? [])));
  return found;
}
