// The light of the street lamps: a halo round the head of each one and the
// light it throws on whatever stands below. Hundreds are in view at night, far
// too many for real lights, so a tile draws all of its own in one instanced
// batch. The scene shows the halos. post/lamplight.ts draws the same batches
// again as volumes, over the depth of the finished picture. By day the material
// is hidden and nothing is drawn.
import * as T from "three";
import { VIEW_POS_GLSL } from "./post/pass.ts";

const REACH = [14, 10.5]; // m from the middle of the light, along and across
const DEEP = 0.6, // m below the ground that a lamp still lights, and above it
  TALL = 5;

/**
 * Both, in the frame of a post whose arm points along +Z.
 * @param floor m from the foot of the post up to the ground
 * @param up m from there to the lamp, and `out` along the arm
 */
export function glowGeometry(floor = 0, up = 7.6, out = 2.2) {
  const box = new T.BoxGeometry(2, 1, 2).toNonIndexed(),
    corners = [
      [-1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
      [1, 1],
    ],
    position: number[] = [],
    place: number[] = [], // in the light: along, m above the ground, across
    halo: number[] = [];
  const { array } = box.attributes.position;
  for (let i = 0; i < array.length; i += 3) {
    const u = array[i],
      y = array[i + 1] > 0 ? TALL : -DEEP,
      v = array[i + 2];
    position.push(u * REACH[0], floor + y, out + v * REACH[1]);
    place.push(u, y, v);
    halo.push(0);
  }
  // The shader opens the halo towards the eye.
  for (const [u, v] of corners) {
    position.push(0, up, out);
    place.push(u, v, 0);
    halo.push(1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("place", new T.Float32BufferAttribute(place, 3));
  g.setAttribute("halo", new T.Float32BufferAttribute(halo, 1));
  g.userData.ground = new T.Vector2(floor, out);
  return g;
}

/** A batch as the scene last drew it. */
interface Lit {
  geometry: T.BufferGeometry;
  matrices: T.InstancedBufferAttribute;
  count: number;
  world: T.Matrix4;
}
/** Every batch drawn since this was last emptied. */
export const drawn: Lit[] = [];

const lit = { value: 0 };

export const glowMaterial = new T.ShaderMaterial({
  name: "lamp glow",
  uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), lit },
  fog: true,
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  visible: false,
  blending: T.AdditiveBlending,
  vertexShader: `
    attribute vec3 place;
    attribute float halo;
    uniform float fogDensity;
    varying vec2 st;varying float clear;
    void main(){
      st=place.xy;
      vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
      // In front of the lamp, and never too small to see down the street.
      float d=length(mv.xyz);
      mv.xyz*=1.-min(.5,.4/d);
      mv.xy+=st*max(.8,d*.0035);
      float haze=fogDensity*length(mv.xyz);
      clear=exp(-haze*haze);
      gl_Position=projectionMatrix*mv;
      // A felled post has no size, but its halo still would.
      if(halo<.5||dot(instanceMatrix[1],instanceMatrix[1])<.01)gl_Position=vec4(2.,2.,2.,1.);
    }`,
  fragmentShader: `
    uniform float lit;
    varying vec2 st;varying float clear;
    void main(){
      float k=1.-dot(st,st);
      if(k<=0.)discard;
      gl_FragColor=vec4(vec3(1.,.66,.32)*lit*clear*k*k*k*k*.9,1.);
    }`,
});
glowMaterial.onBeforeRender = (_r, _s, _c, geometry, object) => {
  const mesh = object as T.InstancedMesh;
  drawn.push({
    geometry: geometry as T.BufferGeometry,
    matrices: mesh.instanceMatrix,
    count: mesh.count,
    world: mesh.matrixWorld,
  });
};

/**
 * How much of the lamps reaches what is seen in each pixel, summed.
 * @param uniforms `depth` and `projInv` of the picture, and `fogDensity`
 */
export const lightMaterial = (
  uniforms: Record<string, T.IUniform>,
  defines: Record<string, string | undefined>,
) =>
  new T.ShaderMaterial({
    name: "lamp light",
    uniforms: { ...uniforms, lit },
    defines,
    // The far side of each volume, so that the eye may be inside.
    side: T.BackSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    vertexShader: `
    attribute float halo;
    uniform vec2 ground;
    flat varying mat4 toPost;
    void main(){
      mat4 post=modelViewMatrix*instanceMatrix;
      toPost=mat4(1.);
      gl_Position=vec4(2.,2.,2.,1.);
      if(halo>.5||dot(instanceMatrix[1],instanceMatrix[1])<.01)return;
      toPost=inverse(post);
      gl_Position=projectionMatrix*post*vec4(position,1.);
    }`,
    fragmentShader: `${VIEW_POS_GLSL}
    uniform highp sampler2D depth;
    uniform float lit,fogDensity;
    uniform vec2 ground;
    flat varying mat4 toPost;
    void main(){
      // The first pixel of each 2x2 block, as the composite expects.
      ivec2 pixel=ivec2(gl_FragCoord.xy)*2;
      float d=texelFetch(depth,pixel,0).r;
      if(nearness(d)<=1e-5)discard;
      vec3 vp=viewPosAt((vec2(pixel)+.5)/vec2(textureSize(depth,0)),d);
      vec3 p=(toPost*vec4(vp,1.)).xyz;
      float up=p.y-ground.x;
      vec2 st=vec2(p.x,p.z-ground.y)/vec2(${REACH[0].toFixed(1)},${REACH[1].toFixed(1)});
      float k=1.-dot(st,st);
      if(k<=0.||up<-${DEEP}||up>${TALL.toFixed(1)})discard;
      float haze=fogDensity*length(vp);
      k*=k*smoothstep(-${DEEP},-${DEEP / 2},up)*(1.-smoothstep(1.5,${TALL.toFixed(1)},up));
      gl_FragColor=vec4(lit*k*exp(-haze*haze));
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
  // A shear, so that the light follows the slope and the head stays put.
  return out.set(c, 0, s, x, rise, 1, 0, y, -s, 0, c, z, 0, 0, 0, 1);
}
