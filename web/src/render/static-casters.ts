// Shadows of the scenery that never moves.
//
// A street is hundreds of batches, one for every shape and finish. Shadow maps
// need neither, yet each batch was drawn again into both sun maps: some 200
// draws for the near one and 500 for the far one. Here every instance is baked
// into one position-only mesh per block, and the batches stop casting.
//
// Breakable props stay breakable. render/owned.ts reports each instance that
// is taken out or put back, and its triangles collapse or return.
import * as T from "three";
import { onPlaced } from "./owned.ts";
import { simplify, weld } from "./simplify.ts";

const BLOCK = 64; // m
// Smaller than this, a thing is lost in the far map (culling.ts drops it too).
const FINE = 0.36; // m, radius
const LOST = 0.025; // and in the near one

// Never coloured: the culling hook keeps it out of the camera and mirror.
// Transparent so that measuring and shooting code skips it like a decal.
const materials = new Map<T.Side, T.Material>();
function materialFor(side: T.Side) {
  if (!materials.has(side))
    materials.set(side, new T.MeshBasicMaterial({ transparent: true, side }));
  return materials.get(side)!;
}

interface Shape {
  indices: Uint32Array;
  points: Float32Array;
  radius: number;
}
/** Where the triangles of one instance went. */
interface Baked {
  index: T.BufferAttribute;
  start: number;
  base: number; // its first vertex
  shape: Shape;
}

/**
 * Positions alone, without the copies that only normals and UVs need.
 * @param scale of the largest instance
 */
async function shapeOf(
  geometry: T.BufferGeometry,
  scale: number,
): Promise<Shape> {
  const { index } = geometry,
    position = geometry.attributes.position as T.BufferAttribute;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const { radius } = geometry.boundingSphere!;
  let indices = index
    ? Uint32Array.from(index.array)
    : Uint32Array.from({ length: position.count }, (_, i) => i);
  let points = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    points[i * 3] = position.getX(i);
    points[i * 3 + 1] = position.getY(i);
    points[i * 3 + 2] = position.getZ(i);
  }
  // The simplification reduceScenery (culling.ts) gives the batches' shadows.
  // Façades and the like may shift by about a texel of the near map.
  const error = 0.03 * (radius < 1 ? radius : 1 / Math.max(1, scale));
  if (indices.length >= 240) {
    const low = await simplify(indices, points, { ratio: 0.25, error }).catch(
      () => null, // no WebAssembly under a strict content security policy
    );
    if (low) indices = low;
  }
  ({ indices, points } = compact(weld(indices, points, 1e-5 * radius || 1e-5)));
  return { indices, points, radius };
}

/** Drop the vertices no triangle uses. */
function compact({ indices, points }: Omit<Shape, "radius">) {
  const to = new Map<number, number>();
  for (const v of indices) if (!to.has(v)) to.set(v, to.size);
  const packed = new Float32Array(to.size * 3);
  for (const [v, i] of to) packed.set(points.subarray(v * 3, v * 3 + 3), i * 3);
  return { indices: indices.map((v) => to.get(v)!), points: packed };
}

function bakes(mesh: T.InstancedMesh) {
  const material = mesh.material as T.MeshStandardMaterial;
  return (
    mesh.isInstancedMesh &&
    mesh.visible &&
    mesh.castShadow &&
    mesh.userData.still &&
    !mesh.userData.prop && // fruit, which leaves its pile on its own
    !mesh.userData.whole &&
    !mesh.customDepthMaterial &&
    !Array.isArray(material) &&
    !material.alphaTest &&
    !material.alphaMap &&
    !material.displacementMap
  );
}

/**
 * Bake the shadows of the static batches directly under `root`. Call after
 * splitBatches, which marks them.
 * @returns the number of batches that no longer cast for themselves
 */
export async function mergeCasters(root: T.Object3D): Promise<number> {
  const batches: T.InstancedMesh[] = [];
  for (const top of root.children)
    for (const mesh of top.userData.split ? top.children : [top])
      if (bakes(mesh as T.InstancedMesh)) batches.push(mesh as T.InstancedMesh);

  const matrix = new T.Matrix4(),
    column = new T.Vector3();
  const largest = () => {
    let scale = 0;
    for (let k = 0; k < 3; k++)
      scale = Math.max(scale, column.setFromMatrixColumn(matrix, k).length());
    return scale;
  };
  const scales = new Map<T.BufferGeometry, number>();
  for (const mesh of batches)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const scale = Math.max(scales.get(mesh.geometry) ?? 0, largest());
      scales.set(mesh.geometry, scale);
    }
  const shapes = new Map<T.BufferGeometry, Shape>();
  for (const [geometry, scale] of scales)
    shapes.set(geometry, await shapeOf(geometry, scale));

  // Sort the instances into blocks, then fill each block in one go.
  interface Item {
    mesh: T.InstancedMesh;
    i: number;
    shape: Shape;
    matrix: T.Matrix4;
  }
  const blocks = new Map<
    string,
    { side: T.Side; fine: boolean; items: Item[] }
  >();
  root.updateWorldMatrix(true, true);
  for (const mesh of batches) {
    const shape = shapes.get(mesh.geometry)!,
      { side } = mesh.material as T.Material;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      const size = shape.radius * largest();
      if (size < LOST) continue;
      const fine = size < FINE,
        e = matrix.elements,
        key = [
          Math.floor(e[12] / BLOCK),
          Math.floor(e[14] / BLOCK),
          side,
          fine,
        ].join();
      if (!blocks.has(key)) blocks.set(key, { side, fine, items: [] });
      blocks.get(key)!.items.push({ mesh, i, shape, matrix: matrix.clone() });
    }
  }

  const baked = new Map<T.InstancedMesh, Map<number, Baked>>(
    batches.map((mesh) => [mesh, new Map()]),
  );
  for (const { side, fine, items } of blocks.values()) {
    const points = new Float32Array(
        items.reduce((n, { shape }) => n + shape.points.length, 0),
      ),
      list = new Uint32Array(
        items.reduce((n, { shape }) => n + shape.indices.length, 0),
      ),
      index = new T.BufferAttribute(list, 1),
      position = new T.BufferAttribute(points, 3);
    let vertex = 0,
      start = 0;
    for (const {
      mesh,
      i,
      shape,
      matrix: { elements: e },
    } of items) {
      const from = shape.points;
      for (let v = 0; v < from.length; v += 3) {
        const x = from[v],
          y = from[v + 1],
          z = from[v + 2],
          to = vertex * 3 + v;
        points[to] = e[0] * x + e[4] * y + e[8] * z + e[12];
        points[to + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        points[to + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      const entry = { index, start, base: vertex, shape };
      write(entry, true);
      baked.get(mesh)!.set(i, entry);
      vertex += from.length / 3;
      start += shape.indices.length;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", position);
    geometry.setIndex(index);
    const caster = new T.Mesh(geometry, materialFor(side));
    caster.name = "Block shadow";
    caster.castShadow = true;
    caster.matrixAutoUpdate = false;
    Object.assign(caster.userData, {
      still: true,
      shadowOnly: true,
      groundShadow: true,
      nearOnly: fine,
    });
    root.add(caster);
  }

  for (const mesh of batches) {
    mesh.userData.shadowedBy = true;
    onPlaced(mesh, (i, there) => {
      const entry = baked.get(mesh)!.get(i);
      if (!entry) return;
      write(entry, there);
      entry.index.addUpdateRange(entry.start, entry.shape.indices.length);
      entry.index.needsUpdate = true;
    });
  }
  return batches.length;
}

function write({ index, start, base, shape }: Baked, there: boolean) {
  const { indices } = shape,
    list = index.array;
  for (let k = 0; k < indices.length; k++)
    list[start + k] = base + (there ? indices[k] : 0);
}
