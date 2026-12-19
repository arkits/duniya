// One of each thing that stands only in a few corners of the map.
//
// The first smoke, gull or monkey of a drive needs a shader that nothing else
// uses, and compiling it stalls the game. Whoever builds such things also
// gives samples of them, which the loading screen prepares (render/warm-up.ts).
// They are never part of the scene.
import * as T from "three";

/** A mesh that needs the same shaders as the real ones. */
export function sampleOf(
  geometry: T.BufferGeometry,
  material: T.Material,
  {
    tinted = false,
    shadow = false,
    depth,
  }: {
    /** It has instance colours. */
    tinted?: boolean;
    shadow?: boolean;
    /** What casts its shadow, when that isn't the usual. */
    depth?: T.Material;
  } = {},
) {
  const mesh = new T.InstancedMesh(geometry, material, 1);
  if (tinted) mesh.setColorAt(0, new T.Color());
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  if (depth) mesh.customDepthMaterial = depth;
  return mesh;
}

/** Gives `build` a `samples()` of what it makes. */
export const withSamples = <F extends object>(
  build: F,
  samples: () => T.Mesh[],
) => Object.assign(build, { samples });
