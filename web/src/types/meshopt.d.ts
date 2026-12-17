// three ships its copy of meshoptimizer without types.
declare module "three/addons/libs/meshopt_simplifier.module.js" {
  type Flag =
    | "LockBorder"
    | "Sparse"
    | "ErrorAbsolute"
    | "Prune"
    | "Permissive";
  type Result = [indices: Uint32Array<ArrayBuffer>, error: number];
  export const MeshoptSimplifier: {
    supported: boolean;
    ready: Promise<void>;
    simplify(
      indices: ArrayLike<number>,
      positions: ArrayLike<number>,
      stride: number,
      targetCount: number,
      targetError: number,
      flags?: Flag[],
    ): Result;
    simplifyWithAttributes(
      indices: ArrayLike<number>,
      positions: ArrayLike<number>,
      stride: number,
      attributes: ArrayLike<number>,
      attributeStride: number,
      attributeWeights: number[],
      vertexLock: Uint8Array | null,
      targetCount: number,
      targetError: number,
      flags?: Flag[],
    ): Result;
    compactMesh(
      indices: Uint32Array,
    ): [remap: Uint32Array, uniqueVertices: number];
  };
}
