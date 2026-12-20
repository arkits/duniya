// Point and spot lights that reach nothing cost next to nothing.
//
// The number of lights is compiled into every lit material, so the game keeps
// fixed pools of them: strobes, burning cars, the stalls on the beach. Most
// are off or far away at any moment, yet three works out the whole reflection
// of each one for every pixel and then multiplies it by black. three already
// knows which lights reach a pixel (`visible`), so ask before doing the work.
import { ShaderChunk } from "three";
import { patchShader } from "./patch-shader.ts";

const POINT_LIGHT =
  /(getPointLightInfo\( pointLight, geometryPosition, directLight \);[\s\S]*?)(RE_Direct\( directLight,)/;
const SPOT_LIGHT =
  /(getSpotLightInfo\( spotLight, geometryPosition, directLight \);[\s\S]*?)(RE_Direct\( directLight,)/;
const MARK = "/* duniya idle lights */";

/** Pure: the patched chunk, or null when three's text no longer matches. */
export function skipIdleLights(chunk: string): string | null {
  if (
    chunk.includes(MARK) ||
    !POINT_LIGHT.test(chunk) ||
    !SPOT_LIGHT.test(chunk)
  )
    return null;
  const guard = `$1${MARK} if ( directLight.visible ) $2`;
  return patchShader(chunk, [POINT_LIGHT, guard], [SPOT_LIGHT, guard]);
}

/** Call before any material compiles. */
export function patchIdleLights() {
  const patched = skipIdleLights(ShaderChunk.lights_fragment_begin);
  if (patched) ShaderChunk.lights_fragment_begin = patched;
  else if (!ShaderChunk.lights_fragment_begin.includes(MARK))
    console.warn("idle lights: patch did not apply, every light is worked out");
}
