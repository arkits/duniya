// Skips what stands wholly behind a building.
//
// The large boxes the city is built from are drawn into a small depth map on
// the CPU, once per view and before anything is submitted, so the answer is
// never a frame late. Only boxes the frame really draws are used, read from
// their own instance matrices: a wall that is cut open or streamed out stops
// hiding things by itself.
//
// Samples lie on a grid whose outermost ones sit on the screen edge. Something
// is hidden when every sample around its screen rectangle is nearer than its
// nearest corner, so no part of it can show past the straight edge of a wall.
import * as T from "three";
import type { Point } from "../types/vehicles.ts";

/** Draws boxes [centre, half axes...], STRIDE numbers each. */
type Boxes = ArrayLike<number>;

const COLUMNS = 257,
  ROWS = 145;
const CELL = 8; // samples along one side of a coarse cell
const WALLS = 128; // boxes drawn per view
const REACH = 600; // metres beyond which a building hides too little
const FOOTING = 5; // metres
const STRIDE = 12; // centre, then three half axes

const blockers: Set<{ mesh: T.InstancedMesh; boxes?: Boxes | null }> =
  new Set(); // { mesh, boxes }, measured when first in view

/** Pure: whether a box of these dimensions can hide anything worth skipping. */
export function solid(width: number, height: number, depth: number) {
  return height >= 3 && Math.max(width, depth) >= 5;
}

const matrix = new T.Matrix4(),
  middle = new T.Vector3(),
  extent = new T.Vector3(),
  axis = new T.Vector3();

/** World boxes [centre, half axes...] of the instances of `mesh` that hide. */
export function wallsOf(mesh: T.InstancedMesh) {
  const { geometry } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  geometry.boundingBox!.getCenter(middle);
  geometry.boundingBox!.getSize(extent);
  mesh.updateWorldMatrix(true, false);
  const out = [],
    size: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    matrix.premultiply(mesh.matrixWorld);
    const axes = [];
    for (let k = 0; k < 3; k++) {
      axis
        .setFromMatrixColumn(matrix, k)
        .multiplyScalar(extent.getComponent(k) / 2);
      size[k] = axis.length() * 2;
      axes.push(axis.x, axis.y, axis.z);
    }
    // Leaning boxes are beams and props, not walls.
    if (Math.hypot(axes[3], axes[5]) > 1e-4 || !solid(...size)) continue;
    axis.copy(middle).applyMatrix4(matrix);
    // Street level is y = 0, and the ground hides whatever is under it. Walls
    // that stand there go on below, for bounds that dip into the ground.
    if (Math.abs(axis.y - axes[4]) < 0.2) {
      axis.y -= FOOTING / 2;
      axes[4] += FOOTING / 2;
    }
    out.push(axis.x, axis.y, axis.z, ...axes);
  }
  return new Float32Array(out);
}

function opaqueBoxes(mesh: T.Object3D) {
  const { geometry, material } = mesh;
  return (
    mesh.isInstancedMesh &&
    geometry.type === "BoxGeometry" &&
    !Array.isArray(material) &&
    !material.transparent &&
    !material.alphaTest &&
    !material.alphaHash &&
    material.depthWrite &&
    material.colorWrite &&
    material.visible
  );
}

/** Let the buildings in a batch of boxes that never moves hide things. */
export function hideBehind(mesh: T.Object3D) {
  if (opaqueBoxes(mesh))
    blockers.add({ mesh: mesh as T.InstancedMesh, boxes: null });
}

/** Whether `mesh` is drawn at all; null once it has left the scene. */
function shown(mesh: T.Object3D) {
  let visible = true;
  for (let o = mesh; o; o = o.parent!) {
    visible &&= o.visible;
    if (o.isScene) return visible;
  }
  return null;
}

// The corners of each face, in order, as signs of the three half axes.
const FACES = [0, 1, 2].flatMap((k) =>
  [-1, 1].map((side) => {
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => {
      const p = [0, 0, 0];
      p[k] = side;
      p[(k + 1) % 3] = u;
      p[(k + 2) % 3] = v;
      return p;
    });
    return { k, side, corners };
  }),
);

/** A depth map of the buildings around one view. */
export function createOcclusion() {
  // Both hold 1 / distance along the view, which is linear across a wall on
  // screen; 0 is open. `coarse` has the farthest sample of each cell.
  const depth = new Float32Array(COLUMNS * ROWS);
  const across = Math.ceil(COLUMNS / CELL),
    down = Math.ceil(ROWS / CELL);
  const coarse = new Float32Array(across * down);
  const view = new Float64Array(16);
  const picks: { boxes: Boxes; at: number; size: number }[] = [];
  let flip: number | null = null,
    near = 0.1,
    ready = false;

  // Clip space x, y and w of a world point, taken in the mirror when flipped.
  const point = [0, 0, 0];
  function project(x: number, y: number, z: number) {
    if (flip !== null) y = 2 * flip - y;
    point[0] = view[0] * x + view[4] * y + view[8] * z + view[12];
    point[1] = view[1] * x + view[5] * y + view[9] * z + view[13];
    point[2] = view[3] * x + view[7] * y + view[11] * z + view[15];
  }

  const poly = new Float64Array(8 * 3),
    clipped = new Float64Array(8 * 3);
  /** Fill one face given as four clip-space corners in `poly`. */
  function fill() {
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const a = i * 3,
        b = ((i + 1) % 4) * 3,
        wa = poly[a + 2],
        wb = poly[b + 2];
      if (wa >= near) {
        for (let k = 0; k < 3; k++) clipped[n * 3 + k] = poly[a + k];
        n++;
      }
      if (wa >= near !== wb >= near) {
        const t = (near - wa) / (wb - wa);
        for (let k = 0; k < 3; k++)
          clipped[n * 3 + k] = poly[a + k] + (poly[b + k] - poly[a + k]) * t;
        n++;
      }
    }
    if (n < 3) return;
    let top = Infinity,
      bottom = -Infinity;
    for (let i = 0; i < n; i++) {
      const at = i * 3,
        w = clipped[at + 2];
      clipped[at] = (clipped[at] / w / 2 + 0.5) * (COLUMNS - 1);
      clipped[at + 1] = (clipped[at + 1] / w / 2 + 0.5) * (ROWS - 1);
      clipped[at + 2] = 1 / w;
      top = Math.min(top, clipped[at + 1]);
      bottom = Math.max(bottom, clipped[at + 1]);
    }
    // 1 / w = p x + q y + r over the face, from its largest triangle.
    let area = 0,
      p = 0,
      q = 0;
    const [x0, y0, d0] = clipped;
    for (let i = 1; i < n - 1; i++) {
      const b = i * 3,
        c = b + 3;
      const ux = clipped[b] - x0,
        uy = clipped[b + 1] - y0,
        ud = clipped[b + 2] - d0,
        vx = clipped[c] - x0,
        vy = clipped[c + 1] - y0,
        vd = clipped[c + 2] - d0,
        s = ux * vy - uy * vx;
      if (Math.abs(s) <= Math.abs(area)) continue;
      area = s;
      p = (ud * vy - vd * uy) / s;
      q = (vd * ux - ud * vx) / s;
    }
    if (Math.abs(area) < 0.5) return; // edge on
    const r = d0 - p * x0 - q * y0;
    const first = Math.max(0, Math.ceil(top)),
      last = Math.min(ROWS - 1, Math.floor(bottom));
    for (let y = first; y <= last; y++) {
      let left = Infinity,
        right = -Infinity;
      for (let i = 0; i < n; i++) {
        const a = i * 3,
          b = ((i + 1) % n) * 3,
          ya = clipped[a + 1],
          yb = clipped[b + 1];
        if ((ya < y && yb < y) || (ya > y && yb > y)) continue;
        if (ya === yb) {
          left = Math.min(left, clipped[a], clipped[b]);
          right = Math.max(right, clipped[a], clipped[b]);
          continue;
        }
        const x =
          clipped[a] + ((clipped[b] - clipped[a]) * (y - ya)) / (yb - ya);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      const from = Math.max(0, Math.ceil(left)),
        to = Math.min(COLUMNS - 1, Math.floor(right));
      const row = y * COLUMNS;
      let d = p * from + q * y + r;
      for (let x = from; x <= to; x++, d += p)
        if (d > depth[row + x]) depth[row + x] = d;
    }
  }

  function wall(boxes: Boxes, at: number, eye: Point) {
    for (const { k, side, corners } of FACES) {
      if (flip !== null && k === 1 && side < 0) continue; // clipped away
      const ax = boxes[at + 3 + k * 3] * side,
        ay = boxes[at + 4 + k * 3] * side,
        az = boxes[at + 5 + k * 3] * side;
      // Back faces are not drawn.
      if (
        (eye.x - boxes[at] - ax) * ax +
          (eye.y - boxes[at + 1] - ay) * ay +
          (eye.z - boxes[at + 2] - az) * az <=
        0
      )
        continue;
      for (let i = 0; i < 4; i++) {
        const [a, b, c] = corners[i];
        let y =
          boxes[at + 1] +
          a * boxes[at + 4] +
          b * boxes[at + 7] +
          c * boxes[at + 10];
        // Nothing under the water is reflected.
        if (flip !== null) y = Math.max(y, flip);
        project(
          boxes[at] + a * boxes[at + 3] + b * boxes[at + 6] + c * boxes[at + 9],
          y,
          boxes[at + 2] +
            a * boxes[at + 5] +
            b * boxes[at + 8] +
            c * boxes[at + 11],
        );
        poly.set(point, i * 3);
      }
      fill();
    }
  }

  /** Remember the boxes of one batch that look largest from `eye`. */
  function pick(boxes: Boxes, eye: T.Vector3) {
    for (let at = 0; at < boxes.length; at += STRIDE) {
      const dx = boxes[at] - eye.x,
        dz = boxes[at + 2] - eye.z,
        apart = dx * dx + dz * dz;
      if (apart > REACH * REACH) continue;
      const wide = Math.sqrt(
        boxes[at + 3] ** 2 +
          boxes[at + 5] ** 2 +
          boxes[at + 9] ** 2 +
          boxes[at + 11] ** 2,
      );
      const tall = boxes[at + 7];
      project(boxes[at], boxes[at + 1], boxes[at + 2]);
      const reach = wide + tall,
        w = point[2];
      if (w < -reach) continue;
      // Generous: the side planes are no steeper than the matrix rows.
      if (
        Math.abs(point[0]) > w + reach * lean[0] ||
        Math.abs(point[1]) > w + reach * lean[1]
      )
        continue;
      const size = (wide * tall) / Math.max(1, apart);
      if (size < 0.0015) continue;
      picks.push({ boxes, at, size });
    }
  }
  const lean = [0, 0];

  /**
   * Draw the buildings `viewProjection` can see.
   * @param viewProjection of the camera, without sub-pixel jitter
   * @param level water level to look into, as a mirror
   */
  function begin(
    viewProjection: T.Matrix4,
    eye: T.Vector3,
    level: number | null = null,
    nearest = 0.1,
  ) {
    view.set(viewProjection.elements);
    flip = level;
    near = nearest;
    for (let i = 0; i < 2; i++)
      lean[i] = Math.hypot(view[i], view[i + 4], view[i + 8]) + 1;
    picks.length = 0;
    const from =
      flip === null ? eye : { x: eye.x, y: 2 * flip - eye.y, z: eye.z };
    for (const blocker of blockers) {
      const visible = shown(blocker.mesh);
      if (visible === null) blockers.delete(blocker);
      else if (visible) {
        blocker.boxes ??= wallsOf(blocker.mesh);
        if (blocker.boxes.length) pick(blocker.boxes, eye);
        else blockers.delete(blocker);
      }
    }
    ready = picks.length > 0;
    if (!ready) return;
    if (picks.length > WALLS) {
      picks.sort((a, b) => b.size - a.size);
      picks.length = WALLS;
    }
    depth.fill(0);
    for (const { boxes, at } of picks) wall(boxes, at, from);
    for (let j = 0; j < down; j++)
      for (let i = 0; i < across; i++) {
        let least = Infinity;
        const x1 = Math.min(COLUMNS, (i + 1) * CELL),
          y1 = Math.min(ROWS, (j + 1) * CELL);
        for (let y = j * CELL; y < y1 && least > 0; y++)
          for (let x = i * CELL; x < x1; x++)
            least = Math.min(least, depth[y * COLUMNS + x]);
        coarse[j * across + i] = least;
      }
  }

  /**
   * Whether the world box lies wholly behind buildings. Anything past the
   * screen edge is ignored, unless `whole` asks about all of the box.
   */
  function hides(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    whole = false,
  ) {
    if (!ready) return false;
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity,
      closest = 0;
    for (let i = 0; i < 8; i++) {
      project(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0);
      const w = point[2];
      if (w < near) return false;
      const x = point[0] / w,
        y = point[1] / w;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      closest = Math.max(closest, 1 / w);
    }
    if (whole && (left < -1 || right > 1 || top < -1 || bottom > 1))
      return false;
    const a = Math.max(0, Math.floor((left / 2 + 0.5) * (COLUMNS - 1))),
      b = Math.min(COLUMNS - 1, Math.ceil((right / 2 + 0.5) * (COLUMNS - 1))),
      c = Math.max(0, Math.floor((top / 2 + 0.5) * (ROWS - 1))),
      d = Math.min(ROWS - 1, Math.ceil((bottom / 2 + 0.5) * (ROWS - 1)));
    if (a > b || c > d) return false; // off screen: the frustum decides
    for (let j = (c / CELL) | 0; j <= ((d / CELL) | 0); j++)
      for (let i = (a / CELL) | 0; i <= ((b / CELL) | 0); i++) {
        if (coarse[j * across + i] > closest) continue;
        const xe = Math.min(b, i * CELL + CELL - 1),
          ye = Math.min(d, j * CELL + CELL - 1);
        for (let y = Math.max(c, j * CELL); y <= ye; y++)
          for (let x = Math.max(a, i * CELL); x <= xe; x++)
            if (depth[y * COLUMNS + x] <= closest) return false;
      }
    return true;
  }

  return {
    begin,
    hides,
    hidesBox: ({ min, max }: T.Box3) =>
      hides(min.x, min.y, min.z, max.x, max.y, max.z),
    hidesSphere: ({ center: c, radius: r }: T.Sphere, whole?: boolean) =>
      hides(c.x - r, c.y - r, c.z - r, c.x + r, c.y + r, c.z + r, whole),
  };
}
