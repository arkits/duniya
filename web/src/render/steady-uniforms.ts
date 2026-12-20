// Nothing is sent to a shader that it already has.
//
// three remembers the last value of every uniform but for arrays, which it
// sends again with each change of material: the matrices of the shadow maps
// alone some 400 times a frame. And it works out where each light is from the
// camera even when the light is off, so a street by day still sent the places
// of a dozen dark lamps to every shader, twice with the puddles.
import type { Camera, Material, WebGLRenderer } from "three";

type Values = ArrayLike<number>;
const sent = new WeakMap<WebGLUniformLocation, Float32Array>();

/** Whether `values` differ from the last ones for `at`, which they replace. */
export function isNews(at: WebGLUniformLocation | null, values: Values) {
  if (!at) return false;
  const last = sent.get(at);
  if (last?.length !== values.length) {
    sent.set(at, Float32Array.from(values));
    return true;
  }
  let i = 0;
  while (i < last.length && last[i] === values[i]) i++;
  if (i === last.length) return false;
  for (; i < last.length; i++) last[i] = values[i];
  return true;
}

/** Leave out arrays of numbers that a program has already. */
export function skipRepeats(gl: WebGL2RenderingContext) {
  for (const name of ["uniform1fv", "uniform3fv", "uniform4fv"] as const) {
    const send = gl[name];
    gl[name] = function (at: WebGLUniformLocation | null, values: Values) {
      if (isNews(at, values)) send.call(gl, at, values as Float32List);
    } as unknown as typeof send;
  }
  const send = gl.uniformMatrix4fv;
  gl.uniformMatrix4fv = function (at: any, flip: any, values: Values) {
    // A single one changes nearly every time, and three checks those.
    if (values.length === 16 || isNews(at, values))
      send.call(gl, at, flip, values as Float32List);
  } as unknown as typeof send;
}

interface Triple {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): unknown;
}
interface Placed {
  color: { r: number; g: number; b: number; setRGB: Triple["set"] };
  position: Triple;
  direction?: Triple;
  /** Nothing further off gets any of its light. 0 is no limit. */
  distance: number;
  /** Whether it is parked. */
  dark?: boolean;
}

/**
 * Pure: whether a light lights nothing in view.
 * @param position from the camera, which looks along -z
 * @param projection the elements of the camera's matrix
 */
export function lightsNothing(
  { color, position: { x, y, z }, distance }: Placed,
  projection: readonly number[],
) {
  if (!color.r && !color.g && !color.b) return true;
  if (!distance) return false;
  // How far it is outside each side of the view.
  const [right, up, skewX, skewY] = [0, 5, 8, 9].map((i) => projection[i]);
  for (const [at, slope, skew] of [
    [x, right, skewX],
    [y, up, skewY],
  ])
    for (const side of [1, -1]) {
      const back = 1 + side * skew;
      if (side * slope * at + back * z > distance * Math.hypot(slope, back))
        return true;
    }
  return false;
}

/** Keep the lights that light nothing in one place, wherever that looks from. */
export function parkIdle(
  lights: readonly Placed[] | undefined,
  projection: readonly number[],
) {
  if (lights)
    for (const light of lights)
      if ((light.dark = lightsNothing(light, projection))) {
        light.color.setRGB(0, 0, 0);
        light.position.set(0, 0, 0);
        light.direction?.set(0, 0, 1);
      }
}

/**
 * Call as the first lit material of a render is about to be drawn: three has
 * placed the lights by then but not sent them. False if `material` has none.
 */
export function parkLights(
  renderer: WebGLRenderer,
  camera: Camera,
  material: Material,
) {
  const { uniforms, needsLights } = renderer.properties.get(material) as {
    uniforms?: Record<string, { value: Placed[] }>;
    needsLights?: boolean;
  };
  if (!needsLights || !uniforms) return false;
  const { elements } = camera.projectionMatrix;
  parkIdle(uniforms.pointLights?.value, elements);
  parkIdle(uniforms.spotLights?.value, elements);
  return true;
}

/** What three keeps for a uniform of a program, or for one light of many. */
interface Uniform {
  id: string | number;
  seq?: Uniform[];
  setValue(gl: unknown, value: any, textures?: unknown): void;
}
/** Counts up whenever lights or shadow maps may have moved. */
export const moment = { now: 0 };

/**
 * Make a program remember the lights it has. three works through the list of
 * them, and lays out the matrices of the shadow maps anew, for each material.
 */
export function rememberLights({ seq }: { seq: Uniform[] }) {
  for (const uniform of seq) {
    if (
      uniform.id === "directionalShadowMatrix" ||
      uniform.id === "spotLightMatrix"
    ) {
      const { setValue } = uniform;
      let sent = -1;
      uniform.setValue = function (...args) {
        if (sent === moment.now) return;
        sent = moment.now;
        setValue.apply(this, args);
      };
    }
    if (uniform.id === "pointLights" || uniform.id === "spotLights")
      for (const each of uniform.seq ?? []) {
        const { setValue } = each;
        let dark = false;
        each.setValue = function (gl, light: Placed, textures) {
          if (dark && light.dark) return;
          dark = !!light.dark;
          setValue.call(this, gl, light, textures);
        };
      }
  }
}
