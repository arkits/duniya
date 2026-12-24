// What street furniture is made of, and the link between a breakable thing
// and the instances that draw it.
//
// A Prop is plain data: where it stands, how big it is and what kind it is.
// The streamed map's furniture (world/open/scatter.ts) already has that shape.
// The Fort's props are declared while its scene is built (world/world.ts).
// `broken` is all that collision queries need to look at.

import type { Color, Material, Matrix4, BufferGeometry } from "three";

export interface Prop {
  kind: string;
  x: number;
  y: number; // the ground it stands on
  z: number;
  yaw: number;
  w: number; // m along its own X, across its front
  d: number; // m along its own Z
  h: number;
  broken?: boolean;
  worn?: number; // 0..1, what earlier hits have taken out of it
  [detail: string]: any;
}

/** One drawn instance of a prop, taken out of the scenery. */
export interface Part {
  geometry: BufferGeometry;
  material: Material;
  matrix: Matrix4; // in the world
  color: Color | null; // null where the scenery isn't tinted
}

/** A district's props, and the instances that draw them. */
export interface Yard {
  near(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    fn: (prop: Prop) => void,
  ): void;
  /** Stop drawing a prop and return what it was drawn with. */
  take(prop: Prop): Part[];
  /** Put it back. */
  mend(prop: Prop): void;
}

/** A box in a prop's own frame: centre, then half extents. */
type Slab = [number, number, number, number, number, number];

export interface Spec {
  mass: number; // kg
  hold: number; // N·s a blow needs to break it off or apart
  pieces: number; // bodies it comes apart into; 1 stays whole
  stuff: "metal" | "wood" | "plastic" | "stone" | "glass";
  slabs?: Slab[]; // its shape, where the drawn parts don't give it away
  stump?: number; // m, radius of what stays in the ground: a trunk snaps
  round?: boolean; // rolls
  fuel?: boolean; // gas under pressure: goes up when it is holed
}

// A 1150 kg taxi carries 1150 N·s for every m/s, so it needs about 13 km/h
// to fell a lamp post and loses that much doing it.
const SPECS: Record<string, Spec | ((prop: Prop) => Spec)> = {
  // The streamed map draws its lamps as one merged mesh.
  lamp: {
    mass: 150,
    hold: 4200,
    pieces: 1,
    stuff: "metal",
    slabs: [
      [0, 3.8, 0, 0.09, 3.8, 0.09],
      [0, 7.6, 1.3, 0.12, 0.07, 1.3],
    ],
  },
  fortLamp: { mass: 150, hold: 4200, pieces: 1, stuff: "metal" },
  // Merged on the streamed map, like its lamps.
  signal: ({ tile }) => ({
    mass: 230,
    hold: 5200,
    pieces: 1,
    stuff: "metal",
    slabs: tile && [
      [0, 3.2, 0, 0.1, 3.2, 0.1],
      [1.9, 6.13, 0, 1.95, 0.08, 0.08],
      [3.6, 5.4, 0.14, 0.24, 0.62, 0.2],
      [0, 3.16, 0.14, 0.24, 0.62, 0.2],
    ],
  }),
  gantry: { mass: 380, hold: 6800, pieces: 1, stuff: "metal" },
  shelter: { mass: 520, hold: 4600, pieces: 6, stuff: "metal" },
  kiosk: { mass: 320, hold: 1900, pieces: 7, stuff: "wood" },
  cart: { mass: 150, hold: 260, pieces: 7, stuff: "wood" },
  pottery: { mass: 190, hold: 420, pieces: 10, stuff: "wood" },
  books: { mass: 190, hold: 420, pieces: 10, stuff: "wood" },
  fish: { mass: 190, hold: 420, pieces: 10, stuff: "wood" },
  vadapav: { mass: 210, hold: 640, pieces: 9, stuff: "metal" },
  juice: { mass: 230, hold: 700, pieces: 7, stuff: "metal" },
  papers: { mass: 110, hold: 330, pieces: 7, stuff: "metal" },
  postbox: { mass: 170, hold: 2300, pieces: 1, stuff: "metal" },
  bench: { mass: 75, hold: 850, pieces: 4, stuff: "wood" },
  bins: { mass: 36, hold: 120, pieces: 2, stuff: "plastic" },
  cabinet: { mass: 140, hold: 1700, pieces: 2, stuff: "metal" },
  crates: { mass: 22, hold: 30, pieces: 10, stuff: "plastic" },
  sacks: { mass: 150, hold: 150, pieces: 5, stuff: "wood" },
  drum: { mass: 24, hold: 40, pieces: 1, stuff: "plastic" },
  stools: { mass: 8, hold: 12, pieces: 7, stuff: "plastic" },
  cylinders: { mass: 48, hold: 70, pieces: 3, stuff: "metal", fuel: true },
  bin: { mass: 14, hold: 30, pieces: 1, stuff: "plastic" },
  aboard: { mass: 11, hold: 16, pieces: 1, stuff: "wood" },
  // `h` sets a tree's size. A street tree of 6 m goes over at about 15 km/h,
  // one of 9 m takes a taxi doing 35.
  tree: ({ h, w }) => ({
    mass: 6 * h * h,
    hold: 135 * h * h,
    pieces: 1,
    stuff: "wood",
    stump: 0.6 * w,
    slabs: trunkAndCrown(0.026 * h, 0.64 * h, 0.1 * h),
  }),
  palm: ({ h, w }) => ({
    mass: 4.5 * h * h,
    hold: 105 * h * h,
    pieces: 1,
    stuff: "wood",
    stump: 0.55 * w,
    // It leans towards its own +X.
    slabs: trunkAndCrown(0.12, 0.97 * h, 0.4, 0.085 * h),
  }),
};

// The crown is far smaller than its leaves reach: they give way.
/** Trunk, then crown: half width of the trunk, then height, half size and lean of the crown. */
const trunkAndCrown = (
  r: number,
  top: number,
  crown: number,
  lean = 0,
): Slab[] => [
  [lean / 3, top / 2 + 0.15, 0, r, top / 2 - 0.15, r],
  [lean, top, 0, crown, 1.4 * crown, crown],
];

const sized = new WeakMap<Prop, Spec>();
export function specOf(prop: Prop): Spec | undefined {
  const spec = SPECS[prop.kind];
  if (typeof spec !== "function") return spec;
  let own = sized.get(prop);
  if (!own) sized.set(prop, (own = spec(prop)));
  return own;
}
/** Steel that rings and comes down whole: a lamp post, not a bus shelter. */
export const isPole = (spec: Spec) =>
  spec.stuff === "metal" && spec.pieces === 1;
export const isTree = (prop: Prop) =>
  prop.kind === "tree" || prop.kind === "palm";

// Which prop each instance of a batch belongs to. Kept off userData, which
// the Unreal exporter would try to write out.
const owners = new WeakMap<object, (Prop | null)[]>();

/** Note who owns the instances of a mesh. Nothing to note when nobody does. */
export function ownInstances(mesh: object, list: (Prop | null | undefined)[]) {
  if (list.some(Boolean))
    owners.set(
      mesh,
      list.map((p) => p ?? null),
    );
}
export const ownersOf = (mesh: object) => owners.get(mesh);

// Collision lists name the prop a post belongs to in their fifth place:
// [x, z, radius, top, prop].
export type Post = [
  x: number,
  z: number,
  radius?: number,
  top?: number,
  prop?: Prop,
];

/**
 * Draw a prop through `draw` and tie the posts it adds to it. Scene builders
 * take one of these; without it their props simply never break.
 */
export type Declare = (
  kind: string,
  x: number,
  z: number,
  shape: { w: number; d: number; h: number; yaw?: number; y?: number },
  draw: () => void,
) => Prop | null;
export const unbreakable: Declare = (_kind, _x, _z, _shape, draw) => {
  draw();
  return null;
};
