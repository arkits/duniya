// The light of the street lamps: a pool on the ground under each one and a
// halo round its head. Hundreds are in view at night, far too many for real
// lights, so a tile draws all of its own in one instanced batch. By day the
// material is hidden and nothing is drawn.
import * as T from "three";

const REACH = [14, 10.5]; // m from the middle of the pool, along and across

/**
 * Both, in the frame of a post whose arm points along +Z.
 * @param floor m from the foot of the post up to the pool
 * @param up m from there to the lamp, and `out` along the arm
 */
export function glowGeometry(floor = 0.1, up = 7.5, out = 2.2) {
  const g = new T.BufferGeometry(),
    corners = [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
    ];
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        ...corners.flatMap(([u, v]) => [
          u * REACH[0],
          floor,
          out + v * REACH[1],
        ]),
        // The shader opens the halo towards the eye.
        ...corners.flatMap(() => [0, up, out]),
      ],
      3,
    ),
  );
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute([...corners, ...corners].flat(), 2),
  );
  g.setAttribute(
    "halo",
    new T.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1),
  );
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  return g;
}

const lit = { value: 0 };

export const glowMaterial = new T.ShaderMaterial({
  name: "lamp glow",
  uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), lit },
  fog: true,
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  visible: false,
  // Alpha multiplies what is already there, so the pool brings out the tar,
  // paint and paving instead of covering them. The colour is added to that.
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.SrcAlphaFactor,
  blendSrcAlpha: T.ZeroFactor,
  blendDstAlpha: T.OneFactor,
  vertexShader: `
    attribute float halo;
    uniform float fogDensity;
    varying vec2 st;varying float vHalo,clear;
    void main(){
      st=uv;vHalo=halo;
      vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
      if(halo>.5){
        // In front of the lamp, and never too small to see down the street.
        float d=length(mv.xyz);
        mv.xyz*=1.-min(.5,.4/d);
        mv.xy+=uv*max(.8,d*.0035);
      }
      float haze=fogDensity*length(mv.xyz);
      clear=exp(-haze*haze);
      gl_Position=projectionMatrix*mv;
      // A felled post has no size, but its halo still would.
      if(dot(instanceMatrix[1],instanceMatrix[1])<.01)gl_Position=vec4(2.,2.,2.,1.);
    }`,
  fragmentShader: `
    uniform float lit;
    varying vec2 st;varying float vHalo,clear;
    void main(){
      float k=1.-dot(st,st);
      if(k<=0.)discard;
      float power=lit*clear*k*k;
      if(vHalo>.5)gl_FragColor=vec4(vec3(1.,.66,.32)*power*k*k*.9,1.);
      else gl_FragColor=vec4(vec3(.28,.148,.054)*power,1.+2.5*power);
    }`,
});
/** @param evening 0 by day to 1 once the lamps are fully on */
export function lightLamps(evening: number) {
  lit.value = evening;
  glowMaterial.visible = evening > 0;
}

/**
 * Where the light of one lamp goes.
 * @param yaw which way its arm points
 * @param rise of the street, m per m along the post's own +X
 */
export function placeGlow(
  out: T.Matrix4,
  x: number,
  y: number,
  z: number,
  yaw: number,
  rise = 0,
) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  // A shear, so that the pool follows the slope and the head stays put.
  return out.set(c, 0, s, x, rise, 1, 0, y, -s, 0, c, z, 0, 0, 0, 1);
}
