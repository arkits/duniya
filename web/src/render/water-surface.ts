// The stretch of water around the player, drawn close up.
//
// The open sea and the ponds are flat planes shaded to look like water. Near
// the player a finer patch takes their place: the same shader, but its
// vertices ride the swell and the ripples (physics/waves.ts), the bed shows
// through the shallows, and it can be seen from below. The planes leave a hole
// exactly where the patch is, so both share these uniforms.
//
//   const surface = createWaterSurface(scene, seaMaterial, { waves });
//   surface.shape(level, sample)   the square moved: ask about every corner
//   surface.update(t)              every frame
//   surface.hide()
import * as T from "three";
import { patchShader } from "./patch-shader.ts";
import { SWELL_GLSL } from "../physics/swell.ts";
import { SLOPE_SPAN, WAVE_SPAN } from "../physics/waves.ts";
import type { Waves } from "../physics/waves.ts";

/** What the water is like at a corner of the lattice. */
export interface Corner {
  wet: boolean; // water is drawn here, even where the ground hides it
  depth: number; // m of still water; negative on land
  cover: number; // 0..1, how far the beach's own surf mesh draws it
}

const LATTICE = 64; // corners along a side, less one
// The sea's own colour by day, about the middle of what atmosphere.ts mixes.
const DEPTHS = "vec3(.02,.068,.07)";
const DEEP = 6.4; // m that the depth channel spans
const texture = (bytes: Uint8Array<ArrayBuffer>, n: number) => {
  const t = new T.DataTexture(bytes, n, n, T.RGBAFormat);
  t.magFilter = t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
};
const still = () => texture(new Uint8Array([128, 128, 128, 0]), 1);

/** Shared by every material that draws water. */
export const waterUniforms = {
  ripples: { value: still() as T.Texture },
  bed: { value: still() as T.Texture },
  /** World corner of the square, 1 / its side, its still level. */
  square: { value: new T.Vector4(0, 0, 1, -1e6) },
  squareOn: { value: 0 },
  swellTime: { value: 0 },
  /** Someone in the water: the two ends of their body, and its girth. */
  bodyA: { value: new T.Vector4() },
  bodyB: { value: new T.Vector3() },
};

export const WATER_GLSL = `
uniform sampler2D ripples,bed;
uniform vec4 square,bodyA;
uniform vec3 bodyB;
uniform float squareOn,swellTime;
${SWELL_GLSL}
vec2 squareUv(vec2 p){return (p-square.xy)*square.z;}
/** 1 well inside the square, 0 at its edge. */
float squareFade(vec2 uv){
  vec2 q=abs(uv-.5);
  return squareOn*(1.-smoothstep(.4,.49,max(q.x,q.y)));
}
/** Depth in metres, whether there is water, and how far the surf covers it. */
vec3 bedAt(vec2 uv){
  vec4 b=texture2D(bed,(uv*${LATTICE}.+.5)/${LATTICE + 1}.);
  return vec3(b.r*${DEEP.toFixed(1)},b.g,b.b);
}
bool inSquare(vec3 w){
  vec2 uv=squareUv(w.xz);
  return squareOn>0.&&abs(w.y-square.w)<.7&&uv.x>=0.&&uv.x<=1.&&uv.y>=0.&&uv.y<=1.;
}
/** Height, slopes and froth of the ripples at a world point. */
vec4 ripplesAt(vec2 uv){
  vec4 r=texture2D(ripples,uv);
  // The middle of the range is 128 of 255.
  vec2 s=(r.gb-.50196)*2.00787;
  return vec4((r.r-.50196)*${WAVE_SPAN.toFixed(2)},s*abs(s)*${(SLOPE_SPAN / 2).toFixed(2)},r.a);
}
/** How clearly the swimmer shows through the water along a line of sight. */
float bodySight(vec3 at,vec3 ray){
  if(bodyA.w<=0.)return 0.;
  // Closest approach of the ray to the line from head to heels.
  vec3 d=bodyB-bodyA.xyz,r=at-bodyA.xyz;
  float b=dot(ray,d),e=dot(d,d),c=dot(ray,r),f=dot(d,r);
  float s=clamp((f-b*c)/max(e-b*b,.001),0.,1.);
  float t=max(b*s-c,0.);
  float miss=length(r+ray*t-d*s);
  return (1.-smoothstep(bodyA.w*.6,bodyA.w*1.5,miss))*.74*exp(-.75*t);
}
`;

/** Vertex shader of the patch: lift a still point onto the waves. */
export const WATER_LIFT = `
float waterLift(vec2 p){
  vec2 uv=squareUv(p);
  float edge=squareFade(uv);
  vec3 b=bedAt(uv);
  float h=swell(p,swellTime,0.).x*swellScale(square.w)*shoal(b.x)*(1.-b.z);
  // Duck below the surf mesh, which carries the same ripples.
  return edge*(h+ripplesAt(uv).x)-.16*b.z;
}`;

export function createWaterSurface(
  scene: T.Scene,
  sea: T.ShaderMaterial,
  { waves, low = false }: { waves: Waves; low?: boolean },
) {
  const u = waterUniforms,
    n = waves.cells,
    side = LATTICE + 1,
    step = waves.span / LATTICE;
  const bytes = new Uint8Array(n * n * 4).fill(128);
  for (let k = 3; k < bytes.length; k += 4) bytes[k] = 0;
  const bedBytes = new Uint8Array(side * side * 4);
  u.ripples.value = texture(bytes, n);
  u.bed.value = texture(bedBytes, side);
  u.square.value.z = 1 / waves.span;

  const material = sea.clone();
  // clone() copies the uniforms. Share the live ones instead.
  material.uniforms = sea.uniforms;
  material.defines = { ...sea.defines, PATCH: "" };
  material.transparent = true;
  material.side = T.DoubleSide;
  // One pass: the surface hides nothing of itself that matters.
  material.forceSinglePass = true;
  const segments = low ? 96 : 192;
  const patch = new T.Mesh(
    new T.PlaneGeometry(waves.span, waves.span, segments, segments).rotateX(
      -Math.PI / 2,
    ),
    material,
  );
  patch.name = "water patch";
  patch.frustumCulled = false;
  patch.renderOrder = 1;
  patch.userData.always = true;

  // A bed for the places whose ground was never drawn under water. Where it
  // was, this one lies just below it.
  const ground = new T.PlaneGeometry(
    waves.span,
    waves.span,
    LATTICE,
    LATTICE,
  ).rotateX(-Math.PI / 2);
  const sand = new T.MeshStandardMaterial({ color: 0x8d7c5c, roughness: 1 });
  sand.onBeforeCompile = (shader) => {
    shader.uniforms.square = u.square;
    shader.uniforms.evening = sea.uniforms.evening;
    shader.vertexShader =
      "varying vec3 vBed;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBed=(modelMatrix*vec4(position,1.)).xyz;",
      ]);
    shader.fragmentShader =
      `varying vec3 vBed;uniform vec4 square;uniform float evening;
      float bedHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float bedNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(bedHash(i),bedHash(i+vec2(1,0)),f.x),mix(bedHash(i+vec2(0,1)),bedHash(i+1.),f.x),f.y);}\n` +
      patchShader(
        shader.fragmentShader,
        [
          "#include <color_fragment>",
          `#include <color_fragment>
        vec2 bp=vBed.xz;
        float drift=bedNoise(bp*.35)+.5*bedNoise(bp*.9+3.);
        float rib=.5+.5*sin(bp.x*9.+3.4*bedNoise(bp*.8)+2.*drift);
        float weed=smoothstep(.52,.78,bedNoise(bp*.22+9.)*.7+.4*bedNoise(bp*1.9));
        diffuseColor.rgb*=.62+.2*rib+.3*drift;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.11,.05),weed*.7);
        diffuseColor.rgb*=.86+.28*bedNoise(bp*13.);`,
        ],
        [
          // Seen from the air it fades into the water's own colour with depth.
          // (Under water post/composite.ts does that for everything.)
          "#include <opaque_fragment>",
          `#include <opaque_fragment>
        if(cameraPosition.y>square.w){
          float way=max(square.w-vBed.y,0.)*1.25;
          gl_FragColor.rgb=mix(${DEPTHS}*(1.-evening*.76),gl_FragColor.rgb,exp(-.95*way)*(1.-smoothstep(1.4,2.4,way)));
        }`,
        ],
      );
  };
  const bottom = new T.Mesh(ground, sand);
  bottom.name = "water bed";
  bottom.frustumCulled = false;
  bottom.userData.always = true;
  bottom.receiveShadow = true;
  // A group that is never hidden, so precompile.ts finds what is in it.
  const group = new T.Group();
  group.name = "water";
  group.add(patch, bottom);
  scene.add(group);

  let wasLive = false;
  return {
    group,
    lattice: LATTICE,
    step,
    shape(level: number, corners: Corner[]) {
      const at = ground.attributes.position;
      for (let k = 0; k < corners.length; k++) {
        const { wet, depth, cover } = corners[k];
        bedBytes[4 * k] = Math.max(0, Math.min(255, (depth / DEEP) * 255));
        bedBytes[4 * k + 1] = wet ? 255 : 0;
        bedBytes[4 * k + 2] = 255 * cover;
        bedBytes[4 * k + 3] = 255;
        // Up the foot of a quay, but never through the surface.
        // In deep water it lies over whatever was drawn, so that its murk
        // hides that bed from above.
        const over = T.MathUtils.smoothstep(depth, 1.1, 1.7);
        at.setY(k, wet ? -Math.max(0.35, depth + 0.07 - 0.12 * over) : -0.6);
      }
      at.needsUpdate = true;
      ground.computeVertexNormals();
      u.bed.value.needsUpdate = true;
      u.square.value.set(waves.x0, waves.z0, 1 / waves.span, level);
      const x = waves.x0 + waves.span / 2,
        z = waves.z0 + waves.span / 2;
      patch.position.set(x, level, z);
      bottom.position.set(x, level, z);
      u.squareOn.value = 1;
      patch.visible = bottom.visible = true;
      wasLive = true;
    },
    update(t: number) {
      u.swellTime.value = t;
      if (!u.squareOn.value || !(waves.live || wasLive)) return;
      waves.write(bytes);
      u.ripples.value.needsUpdate = true;
      wasLive = waves.live;
    },
    /** Who shows through: the ends of their body. `girth` 0: nobody. */
    body(head: T.Vector3 | null, feet?: T.Vector3, girth = 0.31) {
      if (!head) return void (u.bodyA.value.w = 0);
      u.bodyA.value.set(head.x, head.y, head.z, girth);
      u.bodyB.value.copy(feet!);
    },
    hide() {
      u.squareOn.value = 0;
      patch.visible = bottom.visible = false;
    },
  };
}
export type WaterSurface = ReturnType<typeof createWaterSurface>;
