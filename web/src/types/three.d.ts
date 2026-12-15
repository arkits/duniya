import type { BufferGeometry, Skeleton } from "three";

declare module "three" {
  // traverse() and getObjectByName() hand out plain Object3Ds, which the code
  // narrows with `if (o.isMesh)`. TypeScript cannot follow that check, so the
  // mesh fields are declared here, loosely, for every object.
  interface Object3D {
    isMesh?: boolean;
    isSkinnedMesh?: boolean;
    isInstancedMesh?: boolean;
    geometry?: BufferGeometry | any;
    material?: any;
    skeleton?: Skeleton | any;
  }
}
