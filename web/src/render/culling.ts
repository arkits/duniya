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
import { skipBones } from "./bones.ts";
import { createOcclusion, hideBehind } from "./occlusion.ts";
import { drawReduced, reduceIndex } from "./reduced.ts";

/** One instance of a batch, and where it stands. */
interface Spot {
  i: number;
  x: number;
  z: number;
}

/** What a colour pass sees; the mirror has the last two. */
interface View {
  eye: T.Vector3;
  scale: number; // pixels per metre, one metre away
  smallest: number; // pixels
  behind: ReturnType<typeof createOcclusion> | null;
  mirror?: number; // height of the water
  slope?: number;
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
}

const shadowViews = new WeakMap<object, any>(); // a shadow camera's frustum -> its view
const groups = new Set<Group>();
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

// Simplified instances may shift by a few per cent of their radius. Below
// this many pixels of radius that is about half a pixel.
const COARSE_PIXELS = 16;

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

/** Whether `mesh` is worth drawing in `view`. */
export function worthDrawing(
  mesh: T.InstancedMesh<any, any>,
  view: any,
  frustum: T.Frustum | T.FrustumArray,
) {
  const data = mesh.userData;
  if (data.shadowOnly && !view.shadow) return false;
  if (view.shadow && data.shadowedBy) return false;
  if (view.coarse && data.nearOnly) return false;
  if (data.split) return false; // its chunks draw instead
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
    if (view.shadow) return detail >= view.smallest;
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
    if (mesh.isInstancedMesh && !data.region) return true;
    detail = data.detail ?? radius;
    if (view.shadow) return detail >= view.smallest;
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
  data.tiny = pixels < COARSE_PIXELS;
  if (pixels < view.smallest * (glows(mesh.material) ? 0.35 : 1)) return false;
  if (!view.behind) return true;
  return !(box ? view.behind.hidesBox(box) : view.behind.hidesSphere(sphere));
}

const plain = T.Mesh.prototype.intersectsFrustum;
T.Mesh.prototype.intersectsFrustum = function (frustum) {
  const view = shadowViews.get(frustum) ?? open;
  return view
    ? worthDrawing(this as T.InstancedMesh, view, frustum)
    : !this.userData.split &&
        !this.userData.shadowOnly &&
        (!!this.userData.always || plain.call(this, frustum));
};

/**
 * Cull everything under `root` (a direct child of the scene) as one sphere
 * of `radius` around a point `height` above its origin.
 */
export function cullGroup(root: T.Group, radius: number, height = 1) {
  const group: Group = { root, radius, height, asleep: false, shown: false };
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
 * Simplify `mesh` in shadow maps, in the mirror and beyond `distance` metres
 * from the camera (never, for posed batches that pass Infinity).
 */
export function reduceDetail(
  mesh: T.Object3D,
  {
    distance = 30,
    ratio,
    error,
  }: { distance?: number; ratio?: number; error?: number } = {},
) {
  reduceIndex(mesh.geometry, ratio, error);
  drawReduced(mesh, () => {
    if (!open || distance === Infinity) return open?.mirror !== undefined;
    if (distance < 0) return true;
    if (open.mirror !== undefined) return true;
    const e = mesh.matrixWorld.elements,
      { x, y, z } = open.eye;
    return (
      (e[12] - x) ** 2 + (e[13] - y) ** 2 + (e[14] - z) ** 2 > distance ** 2
    );
  });
}

// Batches of detailed scenery draw simplified once even their nearest instance
// is small on screen, and in shadow maps when the shift stays under a texel.
function reduceScenery(mesh: T.Object3D) {
  const { geometry } = mesh;
  if ((geometry.index ?? geometry.attributes.position).count < 240) return;
  if (mesh.material.transparent) return;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const error = 0.03 * geometry.boundingSphere.radius;
  reduceIndex(geometry, 0.25, error);
  drawReduced(mesh, () => !!open && mesh.userData.tiny, error < 0.03);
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
    maps: { light: T.DirectionalLight; texel: number }[];
    casts: (point: T.Vector3, radius: number) => boolean;
  } | null,
  { occlusion = true }: { occlusion?: boolean } = {},
) {
  const behind = () => (occlusion ? createOcclusion() : null);
  const main = {
    eye: new T.Vector3(),
    scale: 1,
    smallest: 1,
    behind: behind(),
  };
  const mirror = {
    eye: new T.Vector3(),
    scale: 1,
    smallest: 2.5,
    mirror: 0,
    slope: 0,
    behind: behind(),
  };
  /** Call again whenever the shadow maps have been set up anew. */
  function readShadows() {
    (
      shadows?.maps ?? ([] as { light: T.DirectionalLight; texel: number }[])
    ).forEach(({ light, texel }, i) =>
      shadowViews.set(light.shadow.getFrustum(), {
        shadow: true,
        coarse: i > 0,
        smallest: texel * (i ? 2.5 : 1),
      }),
    );
  }
  readShadows();
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    at = new T.Vector3();

  function seen({ root, radius, height }: Group, flip?: number) {
    const p = root.position;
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
    main.behind?.begin(projection, main.eye, null, camera.near);
    last = main;
    for (const g of groups) {
      const { root } = g;
      if (!root.parent) {
        groups.delete(g);
        continue;
      }
      g.shown = root.visible;
      g.drawn = g.shown && (seen(g) || casts(g));
      g.asleep = !g.drawn;
    }
  }
  function casts({ root, radius, height }: Group) {
    if (!shadows) return true;
    at.copy(root.position).y += height;
    return shadows.casts(at, radius);
  }
  /** Before matrices are updated: groups the mirror will show. */
  function prepareMirror(level: number, reach: number, pixels: number) {
    mirror.eye.copy(main.eye);
    mirror.mirror = level;
    mirror.slope = mirrorSlope(main.eye.y - level, reach);
    mirror.scale = heightOf(camera, pixels);
    mirror.behind?.begin(projection, mirror.eye, level, camera.near);
    for (const g of groups) {
      g.mirrored = g.shown && seen(g, level);
      if (g.mirrored) g.asleep = false;
    }
  }
  function pass(view: View, key: "drawn" | "mirrored", draw: () => void) {
    for (const g of groups) g.root.visible = g[key]!;
    open = view;
    try {
      draw();
    } finally {
      open = null;
      for (const g of groups) g.root.visible = g.shown;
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
  { triangles = 9000, spread = 45 } = {},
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
      if (mesh.userData.prop || mesh.userData.whole || mesh.children.length)
        continue;
      const { geometry } = mesh;
      const each = (geometry.index ?? geometry.attributes.position).count / 3;
      const reach = each * mesh.count > 60000 ? spread / 3 : spread;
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
      (a) => (a as T.InstancedBufferAttribute).isInstancedBufferAttribute,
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
  const parts = divide(items, 1, 5000, 30);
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
