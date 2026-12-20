// Textures as sharp as at full resolution while the world is drawn smaller.
//
// The GPU picks a texture's mip level by the pixels being drawn, so at half
// the resolution signs and walls come out of a level half as fine, and no
// amount of frames put together brings that detail back. While the
// full-resolution anti-aliasing (post/taau.ts) is on, the main pass asks for
// the level that a full-size picture would have used.
//
// WebGL has no such setting on a texture, so the bias goes into the shaders.
// Every material shares the one array below: three copies the uniform for each
// material, but not a typed array in it.
import { ShaderChunk, ShaderLib } from "three";
import { patchShader } from "./patch-shader.ts";

const bias = new Float32Array(1);
const DECLARE =
  "#ifndef MIP_BIAS\n#define MIP_BIAS mipBias[0]\nuniform float mipBias[1];\n#endif\n";

// What shows fine detail: colour, relief and what glows (signs at night).
const SAMPLES = [
  ["map_pars_fragment", "map_fragment", "texture2D( map, vMapUv )"],
  [
    "normalmap_pars_fragment",
    "normal_fragment_maps",
    "texture2D( normalMap, vNormalMapUv )",
  ],
  [
    "emissivemap_pars_fragment",
    "emissivemap_fragment",
    "texture2D( emissiveMap, vEmissiveMapUv )",
  ],
] as const;

/** Pure: the edited chunks of three's shaders. */
export function biasedChunks(chunks: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [pars, main, sample] of SAMPLES) {
    out[pars] = DECLARE + chunks[pars];
    let text = chunks[main];
    // The relief is read in one of two places.
    for (const _ of text.split(sample).slice(1))
      text = patchShader(text, [sample, sample.replace(" )", ", MIP_BIAS )")]);
    if (text === chunks[main]) patchShader(text, [sample, sample]);
    out[main] = text;
  }
  return out;
}

let installed = false;
/** Call before any material compiles. */
export function patchMipBias() {
  if (installed) return;
  installed = true;
  Object.assign(ShaderChunk, biasedChunks(ShaderChunk));
  for (const { uniforms } of Object.values(ShaderLib))
    uniforms.mipBias = { value: bias };
}

/** Pure: the bias that makes up for drawing at this share of the size. */
export const biasFor = (scale: number) => Math.min(0, Math.log2(scale));

/** Draw with this bias. Reflections and shadows keep their own resolution. */
export function withMipBias(amount: number, draw: () => void) {
  bias[0] = amount;
  try {
    draw();
  } finally {
    bias[0] = 0;
  }
}
