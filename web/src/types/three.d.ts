import type {
  AnimationActionLoopStyles,
  BufferGeometry,
  Object3D,
  Skeleton,
} from "three";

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
    morphTargetDictionary?: any;
    morphTargetInfluences?: any;
    isLight?: boolean;
    isDirectionalLight?: boolean;
    isBone?: boolean;
    isPoints?: boolean;
    isLine?: boolean;
    isSprite?: boolean;
    isScene?: boolean;
    isPerspectiveCamera?: boolean;
  }
  interface AnimationAction {
    // LoopOnce needs no count.
    setLoop(mode: AnimationActionLoopStyles): this;
  }
  interface InstancedMesh {
    // Only the weights are read.
    setMorphAt(
      index: number,
      object: { morphTargetInfluences: number[] },
    ): void;
  }
}
