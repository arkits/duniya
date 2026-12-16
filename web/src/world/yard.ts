// The Fort's breakable street furniture (physics/breakables.ts).
//
//   const yard = createYard(posts);
//   yard.declare(kind, x, z, shape, draw)   while the scene is built: what
//                                           `draw` puts in it is one prop
//   yard.owner                              the prop being drawn, or null;
//                                           note it with every instance
//   yard.gather(root)                       once the scene is batched: find
//                                           the instances that draw each prop
//   yard.near / take / mend                 see Yard in physics/props.ts

import type * as T from "three";
import { createGrid } from "../physics/grid.ts";
import { ownersOf } from "../physics/props.ts";
import { lift, lower } from "../render/owned.ts";
import type { Declare, Post, Prop, Yard } from "../physics/props.ts";

interface Span {
  mesh: T.InstancedMesh;
  index: number;
}

const WIDEST = 2.5; // m, half the largest footprint

export interface SceneYard extends Yard {
  declare: Declare;
  readonly owner: Prop | null;
  readonly props: Prop[];
  gather(root: T.Object3D): void;
}

export function createYard(posts: Post[]): SceneYard {
  const props: Prop[] = [],
    grid = createGrid<Prop>(8),
    spans = new Map<Prop, Span[]>();
  let owner: Prop | null = null;

  return {
    props,
    get owner() {
      return owner;
    },
    declare(kind, x, z, { w, d, h, yaw = 0, y = 0 }, draw) {
      const prop: Prop = { kind, x, y, z, yaw, w, d, h },
        first = posts.length,
        outer = owner;
      owner = prop;
      draw();
      owner = outer;
      for (let i = first; i < posts.length; i++) {
        posts[i][3] ??= y + h;
        posts[i][4] = prop;
      }
      props.push(prop);
      grid.insert(prop, x, z);
      return prop;
    },
    gather(root) {
      spans.clear();
      root.updateMatrixWorld();
      root.traverse((o) => {
        const mesh = o as T.InstancedMesh;
        const owners = mesh.isInstancedMesh && ownersOf(mesh);
        // Its chunks draw instead (render/culling.ts).
        if (!owners || mesh.userData.split) return;
        owners.forEach((prop, index) => {
          if (!prop) return;
          const list = spans.get(prop);
          if (list) list.push({ mesh, index });
          else spans.set(prop, [{ mesh, index }]);
        });
      });
    },
    near(x0, z0, x1, z1, fn) {
      grid.query(x0 - WIDEST, z0 - WIDEST, x1 + WIDEST, z1 + WIDEST, (prop) => {
        fn(prop);
      });
    },
    take: (prop) =>
      (spans.get(prop) ?? [])
        .map(({ mesh, index }) => lift(mesh, index))
        .filter((part) => part !== null),
    mend(prop) {
      for (const { mesh, index } of spans.get(prop) ?? []) lower(mesh, index);
    },
  };
}
