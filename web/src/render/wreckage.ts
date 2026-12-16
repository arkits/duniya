// Draws the pieces of broken street furniture. Every piece keeps the geometry
// and material it had in the scenery, as instances in one moving batch per
// pair, so nothing is compiled or uploaded anew when something breaks.
//
//   const wreckage = createWreckage(scene);
//   const draw = wreckage.add(parts, pose);   parts as they stand in the
//                                             world, on a body posed there
//   draw.move(matrix)                         the body's new pose
//   draw.free()
//   wreckage.stock(part)                      have a batch ready for parts
//                                             that aren't in the scenery, so
//                                             its shader is compiled early
//   wreckage.flush()                          after a round of moves

import * as T from "three";
import type { Part } from "../physics/props.ts";

const ROOM = 32; // instances a batch starts with

interface Item {
  local: T.Matrix4;
  slot: number;
  batch: Batch;
}
interface Batch {
  mesh: T.InstancedMesh;
  items: Item[];
  dirty: boolean;
}

const _m = new T.Matrix4(),
  _c = new T.Color();

export function createWreckage(scene: T.Object3D) {
  const batches = new Map<string, Batch>();

  function meshFor(part: Part, room: number) {
    const mesh = new T.InstancedMesh(part.geometry, part.material, room);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Tinted only if the scenery was: anything else is another shader.
    if (part.color) {
      mesh.setColorAt(0, part.color);
      mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    }
    mesh.count = 0;
    mesh.name = "Wreckage";
    mesh.castShadow = mesh.receiveShadow = true;
    // Its instances go anywhere: no bounds to cull by.
    mesh.frustumCulled = false;
    mesh.userData.always = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  }
  function batchFor(part: Part) {
    const key = part.geometry.uuid + part.material.uuid + !!part.color;
    let batch = batches.get(key);
    if (!batch) {
      batch = { mesh: meshFor(part, ROOM), items: [], dirty: false };
      batches.set(key, batch);
    }
    const { mesh, items } = batch;
    if (items.length === mesh.instanceMatrix.count) {
      const bigger = meshFor(part, items.length * 2);
      bigger.instanceMatrix.array.set(mesh.instanceMatrix.array);
      bigger.instanceColor?.array.set(mesh.instanceColor!.array);
      mesh.removeFromParent();
      mesh.dispose();
      batch.mesh = bigger;
    }
    return batch;
  }

  return {
    batches,
    stock(part: Pick<Part, "geometry" | "material" | "color">) {
      batchFor({ ...part, matrix: _m });
    },
    add(parts: Part[], pose: T.Matrix4) {
      const back = pose.clone().invert();
      const items = parts.map((part) => {
        const batch = batchFor(part),
          slot = batch.items.length;
        const item = {
          local: new T.Matrix4().multiplyMatrices(back, part.matrix),
          slot,
          batch,
        };
        batch.items.push(item);
        batch.mesh.setMatrixAt(slot, part.matrix);
        if (part.color) batch.mesh.setColorAt(slot, part.color);
        batch.dirty = true;
        return item;
      });
      return {
        move(matrix: T.Matrix4) {
          for (const { local, slot, batch } of items) {
            batch.mesh.setMatrixAt(slot, _m.multiplyMatrices(matrix, local));
            batch.dirty = true;
          }
        },
        free() {
          // The last instance fills the gap.
          for (const item of items) {
            const { batch, slot } = item,
              last = batch.items.pop()!;
            if (last !== item) {
              batch.mesh.getMatrixAt(last.slot, _m);
              batch.mesh.setMatrixAt(slot, _m);
              if (batch.mesh.instanceColor) {
                batch.mesh.getColorAt(last.slot, _c);
                batch.mesh.setColorAt(slot, _c);
              }
              last.slot = slot;
              batch.items[slot] = last;
            }
            batch.dirty = true;
          }
          items.length = 0;
        },
      };
    },
    flush() {
      for (const batch of batches.values()) {
        if (!batch.dirty) continue;
        batch.dirty = false;
        const { mesh } = batch;
        mesh.count = batch.items.length;
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
