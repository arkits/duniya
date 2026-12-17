// Point lights that reach nothing cost next to nothing.
//
// The number of lights is compiled into every lit material, so the game keeps
// fixed pools of them: strobes, burning cars, the stalls on the beach. Most
// are off or far away at any moment, yet three works out the whole reflection
// of each one for every pixel and then multiplies it by black. three already
// knows which lights reach a pixel (`visible`), so ask before doing the work.
import { ShaderChunk } from "three";

const POINT_LIGHT =
  /(getPointLightInfo\( pointLight, geometryPosition, directLight \);[\s\S]*?)(RE_Direct\( directLight,)/;
const MARK = "/* duniya idle lights */";

/** Pure: the patched chunk, or null when three's text no longer matches. */
export function skipIdleLights(chunk: string): string | null {
  if (chunk.includes(MARK) || !POINT_LIGHT.test(chunk)) return null;
  return chunk.replace(
    POINT_LIGHT,
    (_, before, call) => `${before}${MARK} if ( directLight.visible ) ${call}`,
  );
}

/** Call before any material compiles. */
export function patchIdleLights() {
  const patched = skipIdleLights(ShaderChunk.lights_fragment_begin);
  if (patched) ShaderChunk.lights_fragment_begin = patched;
  else if (!ShaderChunk.lights_fragment_begin.includes(MARK))
    console.warn("idle lights: patch did not apply, every light is worked out");
}
