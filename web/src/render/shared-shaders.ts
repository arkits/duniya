// Fewer shaders for the same picture.
//
// WebKit throws out its least recently used pipelines once it holds 96, and a
// street goes through them in the same order every frame: with one more than
// that, each is gone by the time it comes round again. Building them anew was
// up to half the work of drawing the Fort. So what makes no difference to the
// picture must not make a shader, or a vertex layout, of its own either.
import {
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  MeshStandardMaterial,
} from "three";
import {
  moment,
  parkLights,
  rememberLights,
  skipRepeats,
} from "./steady-uniforms.ts";
import type {
  BufferGeometry,
  InstancedBufferGeometry,
  InstancedMesh,
  Material,
  Object3D,
  Side,
  WebGLRenderer,
} from "three";

/** Pure: whether a draw would leave no trace. */
export function isEmpty(object: Object3D, geometry: BufferGeometry) {
  return (
    (object as InstancedMesh).count === 0 ||
    (geometry as InstancedBufferGeometry).instanceCount === 0 ||
    geometry.drawRange.count === 0
  );
}

/** Pure: whether a shader for both sides would draw `m` the same. */
function eitherWay(m: any) {
  return (
    m.side !== DoubleSide &&
    (m.isMeshDepthMaterial || m.isMeshStandardMaterial || m.isMeshBasicMaterial)
  );
}

/**
 * Run `work` with the shader that a material seen from both sides has. On
 * either side alone it gives the same colours.
 */
export function asBothSides<R>(materials: Iterable<Material>, work: () => R) {
  const changed: [material: Material, side: Side][] = [];
  for (const m of materials)
    if (eitherWay(m)) {
      changed.push([m, m.side]);
      m.side = DoubleSide;
    }
  try {
    return work();
  } finally {
    for (const [m, side] of changed) m.side = side;
  }
}

const white = new Color(1, 1, 1);
/** Tint a plain batch white, so that it has the shader of the tinted ones. */
export function whiten(mesh: InstancedMesh<any, any>) {
  if (!mesh.instanceColor) mesh.setColorAt(0, white);
  return mesh;
}

/**
 * Give what is painted vertex by vertex one format of colours, whichever way
 * it was modelled. Nothing solid uses their alpha.
 */
export function plainColors({ geometry, material }: Object3D) {
  const { color } = geometry.attributes;
  if (
    !color ||
    !(material instanceof MeshStandardMaterial) ||
    material.transparent ||
    (color.itemSize === 3 && color.array instanceof Float32Array)
  )
    return;
  const out = new Float32BufferAttribute(color.count * 3, 3);
  for (let i = 0; i < color.count; i++)
    out.setXYZ(i, color.getX(i), color.getY(i), color.getZ(i));
  geometry.setAttribute("color", out);
}

const roomy = new WeakMap<InstancedBufferAttribute, InstancedBufferAttribute>();
/**
 * The same matrices with room for a second. In a buffer of just one, the last
 * columns lie less than a whole step from its end, for which WebKit steps
 * differently and so builds another pipeline.
 */
export function withRoom(matrices: InstancedBufferAttribute) {
  let wide = roomy.get(matrices);
  if (!wide) {
    const array = new Float32Array(32);
    array.set(matrices.array);
    wide = new InstancedBufferAttribute(array, 16);
    // Owners go by this to tell when a batch is full.
    (wide as { count: number }).count = 1;
    wide.setUsage(matrices.usage);
    roomy.set(matrices, wide);
  }
  return wide;
}

/** @param skips whether to leave out what three is about to draw */
export function shareShaders(
  renderer: WebGLRenderer,
  skips: (object: Object3D, material: Material) => boolean = () => false,
) {
  const { state, render } = renderer,
    { setMaterial } = state,
    draw = renderer.renderBufferDirect;
  let side: Side | null = null, // of the material being drawn
    depth = 0, // of renders within renders
    parked = false; // the lights that are off, since this render began
  skipRepeats(renderer.getContext() as WebGL2RenderingContext);
  const steady = new WeakSet(); // programs that keep the lights they have
  const cramped = new Set<InstancedMesh>(); // batches of one, to be given room
  // three uploads the matrices of a batch once, as a render begins, and draws
  // them several times: in each shadow map, then in view. Matrices exchanged in
  // between have no buffer yet, and three leaves them out of that vertex layout
  // for good: whoever was shot vanished, or blacked out half the screen.
  renderer.render = (...args) => {
    if (!depth) {
      for (const batch of cramped)
        batch.instanceMatrix = withRoom(batch.instanceMatrix);
      cramped.clear();
    }
    depth++;
    moment.now++;
    parked = false;
    try {
      render.apply(renderer, args);
    } finally {
      depth--;
      moment.now++;
      parked = false;
    }
  };
  // three picks the shader first. Only then does it ask which faces to skip.
  state.setMaterial = (material, ...rest) => {
    if (side !== null) material.side = side;
    side = null;
    setMaterial(material, ...rest);
  };
  renderer.renderBufferDirect = (...args) => {
    const [camera, , geometry, material, object] = args;
    if (isEmpty(object, geometry) || skips(object, material)) return;
    const batch = object as InstancedMesh,
      colors = batch.instanceColor,
      { morphAttributes } = geometry;
    if (!parked) parked = parkLights(renderer, camera, material);
    if ((material as any).isMeshDepthMaterial) {
      // Something solid casts the same shadow whatever is painted on it.
      if (!(material.alphaTest > 0) && material !== object.customDepthMaterial)
        (material as any).map = null;
      if (colors) batch.instanceColor = null;
      // Nor does it show in a shadow that a face moves.
      if ((object as Object3D).isSkinnedMesh) geometry.morphAttributes = {};
    }
    if (eitherWay(material)) {
      const own = (side = material.side);
      material.side = DoubleSide;
      draw(...args);
      material.side = own;
      side = null;
    } else draw(...args);
    const { currentProgram } = renderer.properties.get(material) as any;
    if (currentProgram && !steady.has(currentProgram)) {
      steady.add(currentProgram);
      rememberLights(currentProgram.getUniforms());
    }
    if (colors) batch.instanceColor = colors;
    geometry.morphAttributes = morphAttributes;
    if (batch.isInstancedMesh && batch.instanceMatrix.array.length === 16)
      cramped.add(batch);
  };
}
