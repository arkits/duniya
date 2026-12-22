// View-dependent culling shared by every pass that draws the city.
//
// The street is drawn up to four times a frame: the camera, the puddle
// mirror and two shadow cascades. three.js culls each mesh by its bounding
// sphere alone, which keeps a 2 cm bolt 200 m away and draws in the mirror
// what no puddle can show. While a pass is open (see createCulling) meshes are
// also dropped when
//   - they would cover less than about a pixel (or a shadow texel),
//   - in the mirror, they sit below the rays any puddle in range reflects,
//   - a building hides them (see occlusion.ts). Shadow passes ignore this: the
//     shadow of something hidden may well be in view.
//
// Vehicles and people register their root with cullGroup(). A group no pass
// can see is hidden for the length of the frame and keeps its old matrices,
// so hundreds of parked bikes cost one sphere test each.
import * as T from "three";
import { ownInstances, ownersOf } from "../physics/props.ts";
import { held, skipBones } from "./bones.ts";
import { createOcclusion, hideBehind } from "./occlusion.ts";
import {
  buildLadder,
  drawLadder,
  drawReduced,
  reduceCaster,
  reduceIndex,
} from "./reduced.ts";
import { whiten } from "./shared-shaders.ts";
import { strained } from "./strain.ts";
import type { ShadowReach } from "./post/shadow-reach.ts";
import type { StandIn } from "./stand-in.ts";

/** One instance of a batch, and where it stands. */
interface Spot {
  i: number;
  x: number;
  z: number;
}

/**
 * What to draw of the puddle mirror: everything, or scenery in one frame and
 * the rest, with whatever is see-through, on top of it in the next.
 */
export type MirrorPart = "all" | "still" | "moving";

/** What a colour pass sees; the mirror has the last few. */
interface View {
  eye: T.Vector3;
  scale: number; // pixels per metre, one metre away
  smallest: number; // pixels
  behind: ReturnType<typeof createOcclusion> | null;
  mirror?: number; // height of the water
  slope?: number;
  /** Only buildings and other large things that stand still. */
  sparse?: boolean;
  part?: MirrorPart;
}
interface ShadowMap {
  light: T.DirectionalLight;
  texel: number;
  reach?: ShadowReach;
}
/** Something culled as one sphere. */
interface Group {
  root: T.Group;
  radius: number;
  height: number;
  asleep: boolean;
  shown: boolean; // by its owner, this frame
  drawn?: boolean;
  mirrored?: boolean;
  /** One light mesh for all of it, when it is small on screen. */
  standIn?: StandIn;
  /** Its owner left its limbs as they were (poseDue), for how long by now. */
  held?: boolean;
  age?: number;
  /** Drawn in the pose of an earlier frame, struck when it stood at `posed`. */
  rests?: boolean;
  posed?: T.Vector3;
  /** Pixels per metre below which that is drawn. */
  fine: number;
  far: boolean;
  /** Whether the root still looks as it was baked, and if so just now. */
  whole?: () => boolean;
  fits?: boolean;
  /** Its soft shadow on the ground, as a stretch of a 1 m square. */
  contact?: T.Matrix4;
}

const shadowViews = new WeakMap<object, any>(); // a shadow camera's frustum -> its view
const groups = new Set<Group>();

/** Many of one stand-in that never move: parked cars, down the street. */
export interface Row {
  mesh: T.InstancedMesh;
  /** Where they stand. Replace the list to change it. */
  places: T.Matrix4[];
  radius: number;
  height: number;
  contact?: T.Matrix4;
  /** How many are in view, and with those that only throw a shadow. */
  seen: number;
  casting: number;
  /** m from the eye to the first of those in view. */
  nearest: number;
}
const rows = new Set<Row>();
let open: View | null = null; // the view of the colour pass being drawn
let last: View | null = null; // the latest main view

const sphere = new T.Sphere(),
  matrix = new T.Matrix4(),
  column = new T.Vector3();

/**
 * Pure: can something show up in a puddle? The farthest puddle is seen along
 * the shallowest ray the mirror is ever sampled on; anything wholly under the
 * cone of such rays is reflected beyond it.
 * @param across horizontal distance from the eye to its near side
 * @param top height of its top above the water
 * @param slope rise per metre of the shallowest useful ray
 * @param eye height of the eye above the water
 */
export function reflects(
  across: number,
  top: number,
  slope: number,
  eye: number,
) {
  return top + eye >= across * slope;
}

/**
 * Pure: slope of the shallowest ray worth reflecting. Puddles fade out towards
 * `reach`, so the last of it only gets what nearer ones already need. Ripples
 * bend the lookup a little.
 */
export function mirrorSlope(eye: number, reach: number) {
  if (eye <= 0) return 0;
  const far = reach * 0.87;
  if (eye >= far) return Infinity;
  return Math.max(0, eye / Math.sqrt(far * far - eye * eye) - 0.004);
}

/** Radius of the largest single instance, or of the mesh itself. */
function detailRadius(mesh: T.InstancedMesh<any, any>) {
  const { geometry } = mesh;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const r = geometry.boundingSphere.radius;
  let scale = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    for (let k = 0; k < 3; k++)
      scale = Math.max(scale, column.setFromMatrixColumn(matrix, k).lengthSq());
  }
  return r * Math.sqrt(scale);
}

// The same for batches whose instances may have changed since.
function eachRadius(mesh: T.InstancedMesh<any, any>) {
  const data = mesh.userData,
    { version } = mesh.instanceMatrix;
  if (data.each?.version !== version || data.each.count !== mesh.count)
    data.each = { version, count: mesh.count, radius: detailRadius(mesh) };
  return data.each.radius as number;
}

// Lamps stay bright when they are smaller than a pixel.
function glows(material: T.Material | T.Material[] | any) {
  return (
    material.isMeshBasicMaterial ||
    (material.emissive && material.emissive.getHex() !== 0)
  );
}

function worldSphere(mesh: T.InstancedMesh<any, any>) {
  if (mesh.boundingSphere !== undefined) {
    if (mesh.boundingSphere === null) mesh.computeBoundingSphere();
    sphere.copy(mesh.boundingSphere!);
  } else {
    if (mesh.geometry.boundingSphere === null)
      mesh.geometry.computeBoundingSphere();
    sphere.copy(mesh.geometry.boundingSphere);
  }
  return sphere.applyMatrix4(mesh.matrixWorld);
}

// Scenery never moves, so its tighter box is measured once, with a little
// room for what sways in the wind.
function worldBox(mesh: T.InstancedMesh<any, any>) {
  const data = mesh.userData;
  if (data.worldBox) return data.worldBox;
  if (mesh.isInstancedMesh) mesh.computeBoundingBox();
  else if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const local = mesh.isInstancedMesh
    ? mesh.boundingBox
    : mesh.geometry.boundingBox;
  return (data.worldBox = local
    .clone()
    .applyMatrix4(mesh.matrixWorld)
    .expandByScalar(0.3));
}

// How far the surface of simplified scenery may shift, in pixels. At twice
// this the bars of a railing fold up and vanish.
let shiftPixels = 0.35;
// Largest such shift a shadow may show, m: about a texel of the near map.
let coarseShadow = 0.03;
// Whether people far away move their limbs less often than every frame.
let sparing = false;
// Anything smaller is left out, in pixels or texels of radius.
let smallestPixels = 1,
  smallestTexels = 1;
export const lowDetail = () => sparing;
/** How much may be left out. Call before anything else here. */
export function setDetail(quality: string) {
  const low = quality === "low";
  shiftPixels = low ? 0.55 : 0.35;
  coarseShadow = low ? 0.1 : 0.03;
  sparing = low;
  smallestPixels = low ? 1.8 : 1;
  smallestTexels = low ? 2 : 1;
}

/**
 * Whether buildings hid all of `sphere` in the last frame, for owners that
 * choose what to draw before the next one is set up. Leave room in the sphere
 * for a frame of movement. After a cut the last frame says nothing.
 */
export function wasHidden(sphere: T.Sphere, eye: T.Vector3) {
  return (
    !!last?.behind &&
    last.eye.distanceTo(eye) < 1.5 &&
    last.behind.hidesSphere(sphere, true)
  );
}

/** Which part of the mirror a mesh that is culled belongs to. */
function partOf({ userData, material }: T.Object3D): MirrorPart {
  return userData.still && !material.transparent ? "still" : "moving";
}

/**
 * Whether the part of the mirror being drawn goes without `object`, one of
 * those that are never culled and so drawn in every pass. Marks on the ground
 * (userData.underfoot) are in none: no puddle shows the road it lies on.
 */
export function elsewhere(object: T.Object3D, material: T.Material) {
  if (object.frustumCulled || open?.mirror === undefined) return false;
  if (object.userData.underfoot) return true;
  if (!open.part || open.part === "all") return false;
  // The sky comes before everything else.
  return (material.depthTest ? "moving" : "still") !== open.part;
}

/** Whether `mesh` is worth drawing in `view`. */
export function worthDrawing(
  mesh: T.InstancedMesh<any, any>,
  view: any,
  frustum: T.Frustum | T.FrustumArray,
) {
  const data = mesh.userData;
  // The shadow maps are drawn between choosing and drawing a colour pass.
  if (!view.shadow) data.shift = 0;
  if (data.shadowOnly && !view.shadow) return false;
  if (view.shadow && data.shadowedBy) return false;
  if (view.shadow && (view.coarse ? data.nearOnly : data.farOnly)) return false;
  if (data.split) return false; // its chunks draw instead
  if (view.sparse && !data.still) return false;
  if (view.part && view.part !== "all" && view.part !== partOf(mesh))
    return false;
  // Posed batches and skins leave their bind sphere; their owner culls them.
  if (data.always) return true;
  if (data.fine) {
    if (view.shadow) return false;
    const e = mesh.matrixWorld.elements;
    sphere.center.set(e[12], e[13] + 1, e[14]);
    return data.fine * view.scale > sphere.center.distanceTo(view.eye);
  }
  const box = data.still ? worldBox(mesh) : null;
  let top, across, near, detail;
  if (box) {
    if (!frustum.intersectsBox(box)) return false;
    detail = data.detail ??= mesh.isInstancedMesh
      ? detailRadius(mesh)
      : Infinity;
    if (view.shadow)
      return detail >= view.smallest && (!view.reach || view.reach.box(box));
    const { x, y, z } = view.eye;
    top = box.max.y;
    const dx = Math.max(box.min.x - x, 0, x - box.max.x),
      dz = Math.max(box.min.z - z, 0, z - box.max.z);
    across = Math.hypot(dx, dz);
    near = Math.hypot(across, Math.max(box.min.y - y, 0, y - box.max.y));
  } else {
    if (data.region) sphere.copy(data.region);
    else worldSphere(mesh);
    if (!frustum.intersectsSphere(sphere)) return false;
    const { center, radius } = sphere;
    detail = data.detail ?? radius;
    if (mesh.isInstancedMesh && !data.region) {
      // Batches on a ride or a boat: the size of one counts once far enough
      // off that it doesn't matter how they move.
      if (view.shadow) return !view.reach || view.reach.sphere(center, radius);
      if (center.distanceTo(view.eye) < radius + 150) return true;
      detail = eachRadius(mesh);
    }
    if (view.shadow)
      return (
        detail >= view.smallest &&
        (!view.reach || view.reach.sphere(center, radius))
      );
    top = center.y + radius;
    across = Math.max(
      0,
      Math.hypot(center.x - view.eye.x, center.z - view.eye.z) - radius,
    );
    near = center.distanceTo(view.eye) - radius;
  }
  if (
    view.mirror !== undefined &&
    !reflects(across, top - view.mirror, view.slope, view.eye.y - view.mirror)
  )
    return false;
  const pixels = near > 0 ? (detail / near) * view.scale : Infinity;
  if (pixels < view.smallest * (glows(mesh.material) ? 0.35 : 1)) return false;
  if (
    view.behind &&
    (box ? view.behind.hidesBox(box) : view.behind.hidesSphere(sphere))
  )
    return false;
  if (data.grown) {
    // The box of a row of lamps starts long before the nearest of them.
    if (
      near < NEARBY &&
      mesh.isInstancedMesh &&
      mesh.count <= FEW &&
      !data.prop
    )
      near = Math.max(near, nearest(mesh, view.eye));
    data.shift = (shiftPixels * Math.max(0, near)) / view.scale;
  }
  return true;
}

const NEARBY = 60, // m
  FEW = 200;
/** Distance from `eye` to the closest instance of a batch that never moves. */
function nearest(mesh: T.InstancedMesh<any, any>, eye: T.Vector3) {
  const data = mesh.userData;
  if (!data.spots) {
    const { center } = mesh.geometry.boundingSphere;
    data.detail ??= detailRadius(mesh);
    data.spots = new Float32Array(mesh.count * 3);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      column.copy(center).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
      column.toArray(data.spots, i * 3);
    }
  }
  const spots: Float32Array = data.spots;
  const { x, y, z } = eye;
  let least = Infinity;
  for (let i = 0; i < spots.length; i += 3) {
    const dx = spots[i] - x,
      dy = spots[i + 1] - y,
      dz = spots[i + 2] - z,
      d = dx * dx + dy * dy + dz * dz;
    if (d < least) least = d;
  }
  return Math.sqrt(least) - data.detail;
}

const plain = T.Mesh.prototype.intersectsFrustum;
T.Mesh.prototype.intersectsFrustum = function (frustum) {
  // three works out the light of a new environment in the middle of a pass, by
  // drawing a box that is in no scene and nowhere near this view.
  const view = this.parent && (shadowViews.get(frustum) ?? open);
  return view
    ? worthDrawing(this as T.InstancedMesh, view, frustum)
    : !this.userData.split &&
        !this.userData.shadowOnly &&
        (!!this.userData.always || plain.call(this, frustum));
};

// Lights too faint by day to be seen from afar say how far.
const plainPoints = T.Points.prototype.intersectsFrustum;
T.Points.prototype.intersectsFrustum = function (frustum) {
  if (!plainPoints.call(this, frustum)) return false;
  const { sight } = this.userData;
  if (open?.part === "still") return false;
  if (!open || sight === undefined) return true;
  const { center, radius } = sphere
    .copy(this.geometry.boundingSphere!)
    .applyMatrix4(this.matrixWorld);
  return center.distanceTo(open.eye) - radius < sight;
};

// Strings and wires far off are no more than a speck either.
const plainLine = T.Line.prototype.intersectsFrustum;
T.Line.prototype.intersectsFrustum = function (frustum) {
  if (!plainLine.call(this, frustum)) return false;
  if (!open || !this.parent) return true;
  if (open.sparse || open.part === "still") return false;
  const { center, radius } = sphere
    .copy(this.geometry.boundingSphere!)
    .applyMatrix4(this.matrixWorld);
  const near = center.distanceTo(open.eye) - radius;
  return near <= 0 || (radius / near) * open.scale >= open.smallest;
};

/**
 * Cull everything under `root` (a direct child of the scene) as one sphere
 * of `radius` around a point `height` above its origin.
 */
export function cullGroup(root: T.Group, radius: number, height = 1) {
  const group: Group = {
    root,
    radius,
    height,
    asleep: false,
    shown: false,
    fine: 0,
    far: false,
  };
  const update = root.updateMatrixWorld;
  // Nothing reads the matrices of a group no pass draws. Code that needs
  // them between frames calls updateWorldMatrix or forces the update.
  root.updateMatrixWorld = function (force) {
    if (force || !group.asleep) update.call(this, force);
  };
  skipBones(root);
  groups.add(group);
  return group;
}

/**
 * Draw `group` as `standIn` while a metre of it covers fewer than `fine`
 * pixels, and always in the puddles.
 * @param whole false while it no longer looks the way it was baked
 */
export function standInFor(
  group: Group,
  standIn: StandIn,
  { fine, whole }: { fine: number; whole?: () => boolean },
) {
  const { mesh } = standIn,
    { root } = group;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData.standIn = true;
  mesh.castShadow = true;
  // A skin follows its bones wherever they are, so it stays near the origin.
  if (mesh.isSkinnedMesh)
    (mesh as T.SkinnedMesh).boundingSphere = new T.Sphere(
      new T.Vector3(),
      group.radius,
    );
  // How far its surface may shift is told as it is culled (worthDrawing).
  mesh.userData.grown = 1;
  reduceStandIn(mesh, () => mesh.userData.shift);
  root.parent!.add(mesh);
  Object.assign(group, {
    standIn,
    fine,
    whole,
    contact: contactOf(root),
    posed: new T.Vector3(),
  });
}

const ROW = 192; // more than that of one model are never in view

/**
 * Draw `standIn`, baked from `root`, at any number of places with one call.
 * Each is culled by itself.
 */
export function cullRow(
  root: T.Object3D,
  standIn: StandIn,
  radius: number,
  height: number,
): Row {
  const { geometry, material } = standIn.mesh,
    mesh = new T.InstancedMesh(geometry, material, ROW);
  mesh.name = "Stand-ins";
  mesh.count = 0;
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.userData.standIn = mesh.userData.always = true;
  const row: Row = {
    mesh,
    places: [],
    radius,
    height,
    contact: contactOf(root),
    seen: 0,
    casting: 0,
    nearest: 0,
  };
  reduceStandIn(mesh, () => (shiftPixels * row.nearest) / open!.scale);
  const { onBeforeRender, onBeforeShadow } = mesh;
  mesh.onBeforeRender = (...args) => {
    mesh.count = row.seen;
    onBeforeRender.apply(mesh, args);
  };
  mesh.onBeforeShadow = (...args) => {
    mesh.count = row.casting;
    onBeforeShadow.apply(mesh, args);
  };
  root.parent!.add(mesh);
  rows.add(row);
  return row;
}

// The soft shadows under everyone who is far away, in one draw.
let blobs: T.InstancedMesh | null = null;
const BLOBS = 640;
function contactOf(root: T.Object3D) {
  const decal = root.children.find(
    (o) => o.userData.groundShadow && !o.userData.shadowOnly,
  );
  if (!decal) return;
  if (!blobs) {
    blobs = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      decal.material,
      BLOBS,
    );
    blobs.name = "Far contact shadows";
    whiten(blobs);
    blobs.instanceMatrix.setUsage(T.DynamicDrawUsage);
    blobs.frustumCulled = blobs.visible = false;
    blobs.userData.standIn = true;
    blobs.count = 0;
    root.parent!.add(blobs);
  }
  decal.updateMatrix();
  decal.geometry.computeBoundingBox();
  const { min, max } = decal.geometry.boundingBox
    .clone()
    .applyMatrix4(decal.matrix);
  return new T.Matrix4()
    .makeTranslation((min.x + max.x) / 2, max.y, (min.z + max.z) / 2)
    .scale(column.set(max.x - min.x, 1, max.z - min.z));
}

/**
 * Whether a figure needs a new pose this frame; ask once a frame, before it is
 * animated. Those who are small on screen do with every second (or third, at
 * low quality) and glide along in between, and those out of sight with every
 * fourth. Near ones always do, and so do all who `must`.
 */
export function poseDue(group: Group, must = false) {
  const { drawn, mirrored, far, root, fine } = group;
  let every = 1;
  if (must || !group.standIn) every = 1;
  else if (!drawn && !mirrored) every = 4;
  else if (far && last) {
    const small = last.scale / root.position.distanceTo(last.eye) < fine / 2;
    every = (small ? 2 : 1) + (sparing || strained() ? 1 : 0);
  }
  group.age = (group.age ?? 0) + 1;
  group.held = group.age < every;
  if (!group.held) group.age = 0;
  return !group.held;
}

/** Bring the stand-in to where its group is. */
function place({ root, height, standIn, contact, far, rests, posed }: Group) {
  const { mesh, repaint } = standIn!;
  root.updateMatrix();
  if (far && contact && blobs && blobs.count < BLOBS)
    blobs.setMatrixAt(
      blobs.count++,
      matrix.multiplyMatrices(root.matrix, contact),
    );
  if (mesh.isSkinnedMesh) {
    const { center } = (mesh as T.SkinnedMesh).boundingSphere!;
    // Its bones are where it was posed. From there the mesh carries it along.
    if (!rests) posed!.copy(root.position);
    center.copy(posed!).y += height;
    mesh.matrix.setPosition(column.subVectors(root.position, posed!));
    mesh.matrixWorldNeedsUpdate = true;
    return;
  }
  repaint();
  mesh.matrix.copy(root.matrix);
  mesh.matrixWorldNeedsUpdate = true;
}

/**
 * Pixels that a metre covers at a distance of one metre in the last main
 * view. Owners that pick a level of detail divide it by the distance.
 */
export const pixelsPerMetre = () => last?.scale ?? Infinity;

/**
 * Simplify `mesh` in shadow maps, in the mirror and beyond `distance` metres
 * from the camera (never, for posed batches that pass Infinity).
 */
export function reduceDetail(
  mesh: T.Object3D,
  {
    distance = 30,
    ratio,
    error,
    caster,
    coarse = () => false,
    loose,
    skip,
    nearest,
  }: {
    distance?: number;
    ratio?: number;
    error?: number;
    /** An even simpler shape for shadow maps. */
    caster?: {
      ratio: number;
      error: number;
      skip?: (vertex: number) => boolean;
    };
    /** Other reasons to simplify. */
    coarse?: () => boolean;
    /** Collapse across hard edges too. */
    loose?: boolean;
    /** Vertices whose triangles the simple shape does without. */
    skip?: (vertex: number) => boolean;
    /**
     * m to the closest of a batch. Before it is far enough off for the above,
     * leave out what shifts its surface by a fraction of a pixel.
     */
    nearest?: () => number;
  } = {},
) {
  reduceIndex(mesh.geometry, ratio, error, undefined, loose, skip);
  if (caster)
    reduceCaster(mesh.geometry, caster.ratio, caster.error, caster.skip);
  const far = () => {
    if (distance < 0 || coarse()) return true;
    if (!open || distance === Infinity) return open?.mirror !== undefined;
    if (open.mirror !== undefined) return true;
    const e = mesh.matrixWorld.elements,
      { x, y, z } = open.eye;
    return (
      (e[12] - x) ** 2 + (e[13] - y) ** 2 + (e[14] - z) ** 2 > distance ** 2
    );
  };
  if (nearest) buildLadder(mesh.geometry, [0.0015, 0.003, 0.0055], true);
  drawReduced(
    mesh,
    far,
    true,
    nearest && (() => (open ? (shiftPixels * nearest()) / open.scale : 0)),
  );
}

/** How much larger the instances of a batch show an error in its shape. */
function growth(mesh: T.InstancedMesh<any, any>) {
  const { type, parameters, boundingSphere } = mesh.geometry;
  // A pole has fewer sides when simplified, so its length doesn't matter.
  if (type !== "CylinderGeometry" || parameters.heightSegments > 1)
    return (
      (mesh.userData.detail ??= detailRadius(mesh)) / boundingSphere.radius
    );
  let scale = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    for (const k of [0, 2])
      scale = Math.max(scale, column.setFromMatrixColumn(matrix, k).lengthSq());
  }
  return Math.sqrt(scale);
}

/**
 * Draw detailed scenery that never moves simplified wherever that shows by no
 * more than a pixel or so, and in shadow maps by no more than a texel.
 */
export function reduceScenery(mesh: T.Object3D) {
  const { geometry, material } = mesh;
  if ((geometry.index ?? geometry.attributes.position).count < 90) return;
  if (Array.isArray(material) || material.transparent || material.alphaTest)
    return;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const { radius } = geometry.boundingSphere,
    data = mesh.userData;
  data.grown = mesh.isInstancedMesh ? growth(mesh as T.InstancedMesh) : 1;
  // A chunk of a whole district goes by metres, not by its size.
  buildLadder(
    geometry,
    mesh.isInstancedMesh
      ? [0.0075, 0.012, 0.02, 0.04, 0.09, 0.2].map((share) => share * radius)
      : [0.03, 0.06, 0.12, 0.3],
    !!(material.map || material.normalMap),
  );
  drawLadder(
    mesh,
    () => (open ? data.shift / data.grown : 0),
    coarseShadow / data.grown,
  );
}

/**
 * Draw a stand-in from fewer triangles the farther off it is. Most cars on a
 * long road are a few dozen pixels, with thousands of triangles each: smaller
 * than a pixel they cost more than a close one that fills the screen.
 */
function reduceStandIn(mesh: T.Object3D, shift: () => number) {
  buildLadder(mesh.geometry, [0.015, 0.03, 0.06, 0.12, 0.24], true);
  drawLadder(mesh, () => (open ? shift() : 0), 0.06);
}

/** Mark a mesh that will never move again. */
export function still(mesh: T.Object3D) {
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.userData.still = true;
}

const heightOf = (camera: T.PerspectiveCamera, pixels: number) =>
  pixels / (2 * Math.tan((camera.fov * Math.PI) / 360));

export function createCulling(
  camera: T.PerspectiveCamera,
  shadows: {
    maps: ShadowMap[];
    casts: (point: T.Vector3, radius: number) => boolean;
  } | null,
  {
    occlusion = true,
    sparseMirror = false,
  }: { occlusion?: boolean; sparseMirror?: boolean } = {},
) {
  const behind = () => (occlusion ? createOcclusion() : null);
  const main = {
    eye: new T.Vector3(),
    scale: 1,
    smallest: smallestPixels,
    behind: behind(),
  };
  const mirror: View & { mirror: number; slope: number } = {
    eye: new T.Vector3(),
    scale: 1,
    smallest: sparseMirror ? 9 : 2.5,
    sparse: sparseMirror,
    mirror: 0,
    slope: 0,
    behind: behind(),
  };
  /** Call again whenever the shadow maps have been set up anew. */
  function readShadows() {
    (shadows?.maps ?? ([] as ShadowMap[])).forEach(
      ({ light, texel, reach }, i) =>
        shadowViews.set(light.shadow.getFrustum(), {
          shadow: true,
          reach,
          coarse: i > 0,
          // Things a few texels across are a smudge on the ground.
          get smallest() {
            return texel * (i ? 2.5 : strained() ? 3 : smallestTexels);
          },
        }),
    );
  }
  readShadows();
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    at = new T.Vector3(),
    spot = new T.Vector3();

  const seen = ({ root, radius, height }: Group, flip?: number) =>
    inView(root.position, radius, height, flip);
  function inView(
    p: { x: number; y: number; z: number },
    radius: number,
    height: number,
    flip?: number,
  ) {
    sphere.center.set(p.x, p.y + height, p.z);
    sphere.radius = radius;
    if (flip !== undefined) {
      const { eye, slope } = mirror;
      if (
        !reflects(
          Math.max(0, Math.hypot(p.x - eye.x, p.z - eye.z) - radius),
          p.y + 2 * height - flip,
          slope,
          eye.y - flip,
        )
      )
        return false;
      sphere.center.y = 2 * flip - sphere.center.y;
    }
    if (!frustum.intersectsSphere(sphere)) return false;
    sphere.center.y = p.y + height;
    return !(flip === undefined ? main : mirror).behind?.hidesSphere(sphere);
  }

  /** Decide which groups this frame needs. Call once the lights are placed. */
  function begin(pixels: number) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    main.eye.setFromMatrixPosition(camera.matrixWorld);
    main.scale = heightOf(camera, pixels);
    main.smallest = smallestPixels * (strained() ? 1.6 : 1);
    main.behind?.begin(projection, main.eye, null, camera.near);
    last = main;
    if (blobs) blobs.count = 0;
    for (const g of groups) {
      const { root } = g;
      if (!root.parent) {
        groups.delete(g);
        g.standIn?.mesh.removeFromParent();
        continue;
      }
      g.shown = root.visible;
      g.drawn = g.shown && (seen(g) || casts(g));
      g.mirrored = false;
      g.fits = g.shown && !!g.standIn && (g.whole?.() ?? true);
      g.far = g.drawn && g.fits && small(g);
      // Its bones must have been brought up to date since it was last unseen.
      const awake = !g.asleep || g.rests;
      g.rests = g.far && !!g.held && awake;
      if (g.far) place(g);
      settle(g);
    }
    for (const row of rows) fill(row);
    if (blobs) blobs.instanceMatrix.needsUpdate = true;
  }
  const out: T.Matrix4[] = []; // of view, though the shadow may not be
  function fill(row: Row) {
    const { mesh, places, radius, height, contact } = row;
    let n = 0;
    out.length = 0;
    row.nearest = Infinity;
    for (const place of places) {
      spot.setFromMatrixPosition(place);
      if (!inView(spot, radius, height)) {
        spot.y += height;
        if (mesh.castShadow && shadows?.casts(spot, radius)) out.push(place);
        continue;
      }
      if (n === ROW) break;
      row.nearest = Math.min(
        row.nearest,
        Math.max(0, spot.distanceTo(main.eye) - radius),
      );
      mesh.setMatrixAt(n++, place);
      if (contact && blobs && blobs.count < BLOBS)
        blobs.setMatrixAt(
          blobs.count++,
          matrix.multiplyMatrices(place, contact),
        );
    }
    row.seen = n;
    for (const place of out) if (n < ROW) mesh.setMatrixAt(n++, place);
    row.casting = mesh.count = n;
    const { instanceMatrix } = mesh;
    instanceMatrix.clearUpdateRanges();
    if (!n) return;
    instanceMatrix.addUpdateRange(0, n * 16);
    instanceMatrix.needsUpdate = true;
  }
  function small({ root, fine, far }: Group) {
    const pixels = main.scale / root.position.distanceTo(main.eye);
    // A little slack, so that nobody flickers between the two.
    return (
      pixels < fine * (far ? 1.15 : 1) * (sparing || strained() ? 1.35 : 1)
    );
  }
  // Only a skin reads the matrices of what it stands for: its bones.
  const needsParts = ({ drawn, mirrored, far, fits, standIn }: Group) =>
    standIn?.mesh.isSkinnedMesh
      ? !!(drawn || mirrored)
      : (!!drawn && !far) || (!!mirrored && !fits);
  function settle(g: Group) {
    g.asleep = g.rests || !needsParts(g);
    const skeleton = (g.standIn?.mesh as T.SkinnedMesh)?.skeleton;
    if (!skeleton) return;
    if (g.rests) held.add(skeleton);
    else held.delete(skeleton);
  }
  function casts({ root, radius, height }: Group) {
    if (!shadows) return true;
    at.copy(root.position).y += height;
    return shadows.casts(at, radius);
  }
  /** Before matrices are updated: groups the mirror will show. */
  function prepareMirror(
    part: MirrorPart,
    level: number,
    reach: number,
    pixels: number,
  ) {
    mirror.part = part;
    // The rest is drawn as seen from where the first of it was.
    if (part !== "moving") {
      mirror.eye.copy(main.eye);
      mirror.mirror = level;
      mirror.slope = mirrorSlope(main.eye.y - level, reach);
      mirror.scale = heightOf(camera, pixels);
      mirror.smallest = sparseMirror ? 9 : strained() ? 5 : 2.5;
      mirror.behind?.begin(projection, mirror.eye, level, camera.near);
    }
    if (part === "still") return;
    for (const g of groups) {
      g.mirrored = !sparseMirror && g.shown && seen(g, level);
      if (g.mirrored && g.fits && !g.far) place(g);
      settle(g);
    }
  }
  function pass(view: View, key: "drawn" | "mirrored", draw: () => void) {
    for (const g of groups) {
      const baked = key === "mirrored" ? g.fits : g.far;
      g.root.visible = g[key]! && !baked;
      if (g.standIn) g.standIn.mesh.visible = g[key]! && !!baked;
    }
    if (blobs) blobs.visible = key === "drawn" && blobs.count > 0;
    for (const { mesh, casting } of rows)
      mesh.visible = key === "drawn" && casting > 0;
    open = view;
    try {
      draw();
    } finally {
      open = null;
      if (blobs) blobs.visible = false;
      for (const { mesh } of rows) mesh.visible = false;
      for (const { root, shown, standIn } of groups) {
        root.visible = shown;
        if (standIn) standIn.mesh.visible = false;
      }
    }
  }
  return {
    readShadows,
    begin,
    prepareMirror,
    drawMirror: (draw: () => void) => pass(mirror, "mirrored", draw),
    drawMain: (draw: () => void) => pass(main, "drawn", draw),
  };
}

/**
 * Split static instanced batches that span many blocks into compact chunks, so
 * each pass draws only the ones it can see. The original mesh stays in the
 * graph as the parent (its transform and visibility still apply) but no
 * longer draws. Only direct children of `roots` are touched: anything deeper
 * may belong to a ride, boat or vehicle that moves. Batches whose instances
 * change later must use DynamicDrawUsage or set userData.whole.
 */
export function splitBatches(
  roots: T.Object3D[],
  { triangles = 16000, spread = 60 } = {},
) {
  let chunks = 0;
  for (const root of roots)
    for (const mesh of root.children as T.InstancedMesh[]) {
      if (sprawling(mesh)) {
        chunks += splitGeometry(mesh);
        continue;
      }
      if (!unchanging(mesh)) continue;
      still(mesh);
      hideBehind(mesh);
      if (mesh.userData.prop) reduceScenery(mesh);
      if (mesh.userData.prop || mesh.userData.whole || mesh.children.length)
        continue;
      const { geometry } = mesh;
      const each = (geometry.index ?? geometry.attributes.position).count / 3;
      const reach =
        each > 2000
          ? Math.min(spread, 8) // where the nearest ones cost the most
          : each * mesh.count > 60000
            ? spread / 3
            : spread;
      reduceScenery(mesh);
      const { array } = mesh.instanceMatrix;
      const items = Array.from({ length: mesh.count }, (_, i) => ({
        i,
        x: array[i * 16 + 12],
        z: array[i * 16 + 14],
      }));
      const parts = divide(items, each, triangles, reach);
      if (parts.length < 2) continue;
      for (const part of parts) {
        const piece = chunk(mesh, part);
        mesh.add(piece);
        reduceScenery(piece);
      }
      mesh.userData.split = true;
      chunks += parts.length;
    }
  return chunks;
}

function unchanging(mesh: T.InstancedMesh) {
  return (
    mesh.isInstancedMesh &&
    mesh.frustumCulled &&
    mesh.count > 0 &&
    !mesh.morphTexture &&
    mesh.instanceMatrix.usage === T.StaticDrawUsage &&
    !Object.values(mesh.geometry.attributes).some(
      (a) =>
        (a as T.InstancedBufferAttribute).isInstancedBufferAttribute ||
        (a as { data?: { isInstancedInterleavedBuffer?: boolean } }).data
          ?.isInstancedInterleavedBuffer,
    )
  );
}

// Merged scenery: one mesh that covers a whole district.
function sprawling(mesh: T.InstancedMesh) {
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) return false;
  const { geometry, material } = mesh;
  if (!mesh.frustumCulled || mesh.children.length || Array.isArray(material))
    return false;
  if (material.transparent || geometry.drawRange.count !== Infinity)
    return false;
  const count = (geometry.index ?? geometry.attributes.position).count / 3;
  if (count < 10000) return false;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  return geometry.boundingSphere!.radius > 45;
}

// Each chunk indexes its own triangles in the shared vertex buffers.
function splitGeometry(mesh: T.Object3D) {
  const { geometry } = mesh,
    { index } = geometry,
    { position } = geometry.attributes;
  const corner = (i: number) => (index ? index.getX(i) : i);
  const items = Array.from(
    { length: (index ?? position).count / 3 },
    (_, i) => {
      const a = corner(i * 3),
        b = corner(i * 3 + 1),
        c = corner(i * 3 + 2);
      return {
        i,
        x: (position.getX(a) + position.getX(b) + position.getX(c)) / 3,
        z: (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3,
      };
    },
  );
  const parts = divide(items, 1, 9000, 45);
  if (parts.length < 2) return 0;
  const box = new T.Box3(),
    point = new T.Vector3();
  for (const part of parts) {
    const indices = new Uint32Array(part.length * 3);
    box.makeEmpty();
    part.forEach(({ i }, k) => {
      for (let j = 0; j < 3; j++) {
        const v = (indices[k * 3 + j] = corner(i * 3 + j));
        box.expandByPoint(point.fromBufferAttribute(position, v));
      }
    });
    const g = new T.BufferGeometry();
    g.attributes = geometry.attributes;
    g.setIndex(new T.BufferAttribute(indices, 1));
    g.boundingBox = box.clone();
    g.boundingSphere = box.getBoundingSphere(new T.Sphere());
    g.boundingSphere.radius += 1.5; // room for swaying and lapping shaders
    const piece = new T.Mesh(g, mesh.material);
    inherit(piece, mesh);
    piece.onBeforeRender = mesh.onBeforeRender;
    mesh.add(piece);
    still(piece);
    reduceScenery(piece);
  }
  still(mesh);
  mesh.userData.split = true;
  return parts.length;
}

/** Halve a set of instances along its longer side until it is compact. */
export function divide(
  items: Spot[],
  each: number,
  triangles: number,
  spread: number,
): Spot[][] {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const { x, z } of items) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const wide = x1 - x0 > z1 - z0;
  if (
    items.length < 2 ||
    items.length * each < triangles ||
    Math.hypot(x1 - x0, z1 - z0) < 2 * spread
  )
    return [items];
  const middle = wide ? (x0 + x1) / 2 : (z0 + z1) / 2;
  const low = items.filter((p) => (wide ? p.x : p.z) < middle);
  const high = items.filter((p) => (wide ? p.x : p.z) >= middle);
  return [low, high].flatMap((s) => divide(s, each, triangles, spread));
}

function chunk(mesh: T.InstancedMesh, items: Spot[]) {
  const part = new T.InstancedMesh(mesh.geometry, mesh.material, items.length);
  const color = mesh.instanceColor;
  if (color)
    part.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(items.length * color.itemSize),
      color.itemSize,
    );
  items.forEach(({ i }, k) => {
    for (let j = 0; j < 16; j++)
      part.instanceMatrix.array[k * 16 + j] =
        mesh.instanceMatrix.array[i * 16 + j];
    if (color)
      for (let j = 0; j < color.itemSize; j++)
        part.instanceColor!.array[k * color.itemSize + j] =
          color.array[i * color.itemSize + j];
  });
  const owners = ownersOf(mesh);
  if (owners)
    ownInstances(
      part,
      items.map(({ i }) => owners[i]),
    );
  inherit(part, mesh);
  still(part);
  return part;
}

function inherit(part: any, mesh: any) {
  for (const key of [
    "name",
    "castShadow",
    "receiveShadow",
    "renderOrder",
    "customDepthMaterial",
  ])
    part[key] = mesh[key];
  part.layers.mask = mesh.layers.mask;
}
