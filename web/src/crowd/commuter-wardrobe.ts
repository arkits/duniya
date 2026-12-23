import { windTime } from "../render/breeze.ts";
import * as T from "three";
import { BODY_FIT, bodyBuild, bodyRadius, pickBodyType } from "./body-types.ts";
import { commuterFace, hairGrey, FACE_VERTEX, FACE_FRAGMENT } from "./faces.ts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { castFigureAsOne } from "./figure-shadow.ts";
import { commuterHair, CUTS, strandShader } from "./commuter-hair.ts";
import { PIECES } from "./crowd-outfits.ts";
import { shadeFabric } from "../player/fabric.ts";
import { patchShader } from "../render/patch-shader.ts";

// These skinned Fort pedestrians use a separate rig. Identify the isolated
// pieces of the formal jacket once, keeping the original skin weights and UVs.
const jackets = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
const matt = new T.DataTexture(new Uint8Array(4).fill(255), 1, 1);
matt.needsUpdate = true;
const straps = new WeakMap<T.BufferGeometry, T.BufferGeometry>();

// The original satchel strap spans the entire chest in one quad. Rebuild
// the front run around the jacket so the same landmarks can shape both.
function fittedStrap(source: T.BufferGeometry) {
  if (straps.has(source)) return straps.get(source);
  const g = source.clone();
  const { position, skinIndex, skinWeight, uv } = g.attributes;
  const keep = [];
  let sample;
  for (let i = 0; i < g.index!.count; i += 3) {
    const tri = g.index!.array.subarray(i, i + 3);
    const front = tri.find((j) => position.getZ(j) > 0);
    if (front === undefined) keep.push(...tri);
    else sample = front;
  }
  g.setIndex(keep);
  const path = new T.CatmullRomCurve3(
    [
      [0.162, 1.537, -0.136],
      [0.135, 1.555, -0.09],
      [0.126, 1.572, -0.012],
      [0.121, 1.558, 0.061],
      [0.101, 1.507, 0.106],
      [0.056, 1.421, 0.139],
      [-0.011, 1.316, 0.159],
      [-0.085, 1.204, 0.158],
      [-0.15, 1.127, 0.112],
      [-0.178, 1.104, 0.041],
      [-0.171, 1.104, -0.061],
      [-0.155, 1.104, -0.138],
    ].map((v) => new T.Vector3(...v)),
  );
  const band = new T.TubeGeometry(path, 44, 1, 8, false);
  const p = band.attributes.position;
  const joint = new T.BufferAttribute(
    new (skinIndex.array.constructor as Uint16ArrayConstructor)(p.count * 4),
    4,
  );
  const weight = new T.Float32BufferAttribute(new Float32Array(p.count * 4), 4);
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / 9);
    const t = ring / 44;
    const axis = path.getTangentAt(t);
    const across = new T.Vector3(1, 0, 0).lerp(
      new T.Vector3(0, 1, 0),
      T.MathUtils.smoothstep(t, 0.6, 0.88),
    );
    const normal = across.clone().cross(axis).normalize();
    across.crossVectors(axis, normal);
    const angle = ((i % 9) * Math.PI) / 4;
    const point = path
      .getPointAt(t)
      .addScaledVector(across, -0.023 * Math.cos(angle))
      .addScaledVector(normal, 0.007 * Math.sin(angle));
    p.setXYZ(i, point.x, point.y, point.z);
    // The strap and its rear anchors are bound to the same spine joint.
    joint.copyAt(i, skinIndex as T.BufferAttribute, sample!);
    weight.copyAt(i, skinWeight as T.BufferAttribute, sample!);
    (band.attributes.uv as T.BufferAttribute).copyAt(
      i,
      uv as T.BufferAttribute,
      sample!,
    );
  }
  band.setAttribute("skinIndex", joint);
  band.setAttribute("skinWeight", weight);
  band.computeVertexNormals();
  const fitted = mergeGeometries([g, band]);
  straps.set(source, fitted);
  return fitted;
}

function everydayJacket(source: T.BufferGeometry) {
  if (jackets.has(source)) return jackets.get(source);
  const g = source.clone(),
    p = g.attributes.position,
    index = g.index!.array;
  const parent = Array.from({ length: p.count }, (_, i) => i);
  const root = (i: number): number =>
    parent[i] === i ? i : (parent[i] = root(parent[i]));
  const seams = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)]
      .map((x: number) => Math.round(x * 1000))
      .join();
    if (seams.has(key)) parent[i] = seams.get(key)!;
    seams.set(key, i);
  }
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 1; j < 3; j++) parent[root(index[i + j])] = root(index[i]);
  }
  const bounds = new Map();
  for (let i = 0; i < p.count; i++) {
    const id = root(i);
    if (!bounds.has(id)) bounds.set(id, new T.Box3());
    bounds.get(id).expandByPoint(new T.Vector3().fromBufferAttribute(p, i));
  }
  const part = new T.Float32BufferAttribute(new Float32Array(p.count), 1);
  for (let i = 0; i < p.count; i++) {
    const { min, max } = bounds.get(root(i));
    const flower = max.x < -0.08 && min.y > 1.34;
    const bow = min.y > 1.5 && min.z > 0.05;
    const shirt = min.y > 1.32 && max.y > 1.6;
    const cuff = Math.abs(min.x) > 0.32 && max.y < 1.14 && max.y - min.y > 0.06;
    const button = max.y - min.y < 0.035;
    part.setX(i, flower || bow ? -1 : shirt || cuff ? 1 : button ? 2 : 0);
  }
  g.setIndex(Array.from(index).filter((i: number) => part.getX(i) >= 0));
  g.setAttribute("panel", part);
  jackets.set(source, g);
  return g;
}

const fabrics = [
  [0x274252, 0xf2e7c9, 0x77614c],
  [0x8b4633, 0xe4ccb5, 0x343137],
  [0x978363, 0x36312d, 0x493e35],
  [0x355b4a, 0xf4eada, 0x303d4b],
  [0x374774, 0xc1cbd4, 0x202734],
  [0x603445, 0xeec889, 0x574d43],
  [0x5f7178, 0x232934, 0x273443],
  [0xc4a875, 0x343c44, 0x403126],
  [0x454040, 0x95b9b7, 0x413d3a],
];
const EYES = "0.,1.726,.107"; // between the pupils, at rest
const skin = [0xc69271, 0x925f47, 0xd29c78, 0xae7457, 0x885643, 0xc08661];
const capped = (id: number) => id % 5 === 2;

// What a jacket is sewn from: `section` is the panel and `cut` where on it.
// Lines finer than the pixels become the shade they average to, so that they
// neither shimmer nor change where the stand-in takes over (far-figure.ts).
const CLOTH = `
  vec3 cloth=diffuseColor.rgb;
  vec2 q=cut.xy;
  vec2 grain=fwidth(q);
  if(style<.5){
    vec2 line=abs(fract(q*17.)-.5);
    float check=1.-.25*(1.-smoothstep(.023,.068,min(line.x,line.y)));
    cloth*=mix(check,.957,smoothstep(.2,.45,17.*max(grain.x,grain.y)));
  }else if(style<1.5){
    float edge=abs(abs(cut.x)-.132);
    if(cut.y>1.31 && cut.z>.06 && edge<.071)cloth*=.65;
    if(cut.y>1.406 && cut.y<1.414 && edge<.065)cloth=shirt;
  }else if(style<2.5){
    float pin=.82+.18*smoothstep(.05,.16,abs(fract(q.x*64.)-.5));
    cloth*=mix(pin,.962,smoothstep(.2,.45,64.*grain.x));
  }else if(style<3.5){
    if(abs(cut.y-1.391)<.046)cloth=mix(cloth,shirt,.76);
    if(abs(cut.y-1.325)<.007)cloth=shirt;
  }
  vec3 insert=style>2.5?cloth:shirt;
  if(style>2.5 && abs(cut.x)<.011 && cut.z>.05)insert*=.63;
  diffuseColor.rgb=section>1.5?vec3(.19,.13,.068):section>.5?insert:cloth;
`;

function fabric(
  s: T.WebGLProgramParametersWithUniforms,
  shirt: number,
  style: number,
) {
  s.uniforms.shirt = { value: new T.Color(shirt) };
  s.uniforms.style = { value: style };
  const vars = "varying vec3 cut; varying float section;\n";
  s.vertexShader =
    vars +
    "attribute float panel;\n" +
    patchShader(s.vertexShader, [
      "#include <begin_vertex>",
      "#include <begin_vertex>\ncut=position;section=panel;",
    ]);
  s.fragmentShader =
    vars +
    "uniform vec3 shirt;uniform float style;\n" +
    patchShader(s.fragmentShader, ["#include <color_fragment>", CLOTH]);
  shadeFabric(
    s,
    "vec2(cut.x + .64 * cut.z,cut.y) * 3. + style * .21",
    "1. - step(1.5,section)",
  );
}

// Frames and wool cap follow the head bone through the animation mixer.
const headwearShapes = new Map<number, T.BufferGeometry>();
function headwear(head: T.Object3D, id: number, colour: T.ColorRepresentation) {
  const geometry = headwearShape(id);
  if (!geometry) return;
  const piece = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color: capped(id) ? colour : 0x221815,
      roughness: 0.74,
    }),
  );
  piece.name = "Commuter headwear";
  piece.castShadow = true;
  piece.material.onBeforeCompile = fade;
  head.add(piece);
}
// Glasses, a cap or both, shared by everyone who wears the same.
function headwearShape(id: number) {
  const kind = (id % 3 === 1 ? 1 : 0) + (capped(id) ? 2 : 0);
  if (!kind) return null;
  if (headwearShapes.has(kind)) return headwearShapes.get(kind)!;
  const parts = [];
  if (id % 3 === 1) {
    for (const side of [-1, 1]) {
      parts.push(
        new T.TorusGeometry(0.0255, 0.0016, 5, 22)
          .scale(1.11, 0.79, 1)
          .translate(side * 0.033, 0.086, 0.118),
      );
      parts.push(
        new T.BoxGeometry(0.0024, 0.004, 0.112).translate(
          side * 0.066,
          0.091,
          0.062,
        ),
      );
    }
    parts.push(
      new T.BoxGeometry(0.013, 0.0024, 0.003).translate(0, 0.091, 0.12),
    );
  }
  if (capped(id)) {
    parts.push(
      new T.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(0.089, 0.075, 0.109)
        .translate(0, 0.137, 0.014),
    );
    parts.push(
      new T.CylinderGeometry(0.0915, 0.091, 0.036, 20, 1, true)
        .scale(1, 1, 1.22)
        .rotateX(-0.12)
        .translate(0, 0.131, 0.012),
    );
  }
  const geometry = mergeGeometries(parts);
  headwearShapes.set(kind, geometry);
  return geometry;
}
export function fade(shader: T.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = patchShader(shader.fragmentShader, [
    "#include <clipping_planes_fragment>",
    `#include <clipping_planes_fragment>
    float fade=smoothstep(80.,100.,length(vViewPosition));
    if(fade>0. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<fade) discard;`,
  ]);
}

// Use bind-pose landmarks, then add the offsets in character space so
// swinging arms stay outside the jacket. Preserve the fabric shader's key.
// Merged shadow casters fit only the vertices with `fitted` set.
export function fitMaterial(mat: T.Material, build: number[], merged = false) {
  const compile = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (s, renderer) => {
    compile.call(mat, s, renderer);
    s.uniforms.proportions = { value: build };
    s.vertexShader =
      BODY_FIT +
      "uniform vec4 proportions;\n" +
      (merged ? "attribute float fitted;\n" : "") +
      patchShader(s.vertexShader, [
        "#include <skinning_vertex>",
        `#include <skinning_vertex>
        transformed.xz+=${merged ? "fitted*" : ""}bodyDelta(position,1.874,proportions);`,
      ]);
  };
  mat.customProgramCacheKey = () =>
    key + (merged ? "-proportions-merged" : "-proportions");
}

// What a vertex of the stand-in shows besides its paint: the panel of the
// jacket it is on (0 to 2), the portrait, or nothing.
const PORTRAIT = 3,
  PLAIN = 4;
const isFace = (name: string) =>
  ["Wolf3D_Head", "EyeLeft", "EyeRight", "Wolf3D_Teeth"].includes(name);

/** The same, for each vertex of one piece of a dressed commuter. */
export function shownOn(mesh: T.Object3D): (vertex: number) => number {
  const { panel } = mesh.geometry.attributes;
  if (panel) return (i) => panel.getX(i);
  return () => (isFace(mesh.name) ? PORTRAIT : PLAIN);
}

/** Pattern and portrait on a merged copy of a commuter (far-figure.ts). */
export function dressStandIn(
  s: T.WebGLProgramParametersWithUniforms,
  { shirt, style, face, tone, faceAtlas }: Looks,
) {
  s.uniforms.shirt = { value: shirt };
  s.uniforms.style = { value: style };
  s.uniforms.faceAtlas = { value: faceAtlas };
  s.uniforms.faceId = { value: faceAtlas ? face : 0 };
  s.uniforms.windTime = windTime;
  s.uniforms.complexion = { value: tone };
  const vars = "varying vec3 cut;flat varying float section;\n";
  s.vertexShader =
    vars +
    "attribute float shown;uniform float faceId;varying vec3 vPortrait;flat varying float vFaceId;\n" +
    patchShader(s.vertexShader, [
      "#include <begin_vertex>",
      `#include <begin_vertex>
      cut=position;section=shown;
      vPortrait=position-vec3(${EYES});
      vFaceId=shown>${PORTRAIT - 0.5} && shown<${PORTRAIT + 0.5}?faceId:0.;`,
    ]);
  s.fragmentShader =
    vars +
    "uniform vec3 shirt;uniform float style;uniform vec3 complexion;\n" +
    FACE_FRAGMENT +
    // Once the paint and the atlas are on.
    patchShader(s.fragmentShader, [
      "#include <roughnessmap_fragment>",
      `if(section<${PORTRAIT - 0.5}){${CLOTH}}
      else diffuseColor.rgb=portrait(diffuseColor.rgb,complexion*.73,vFaceId*.37+complexion.g,0.);
      #include <roughnessmap_fragment>`,
    ]);
}

/** What the materials of a commuter keep to their shaders. */
export interface Looks {
  shirt: T.Color;
  style: number;
  face: number;
  tone: T.Color;
  faceAtlas: T.Texture | null;
}

/** What a uniform is made of, instead of the everyday wardrobe. */
export interface Uniform {
  coat: number;
  shirt: number;
  pants: number;
  shoes: number;
  style: number;
  headwear?: (head: T.Object3D) => T.Object3D;
}

// kit dresses a uniform instead of the everyday wardrobe:
//   { coat, shirt, pants, shoes, style, headwear(head) }
export function dressCommuter(
  root: T.Object3D,
  id: number,
  faceAtlas: T.Texture,
  type = pickBodyType((id * 0.618034 + 0.23) % 1),
  kit: Uniform | null = null,
) {
  const face = commuterFace(id);
  const tone = new T.Color(skin[id % skin.length]);
  tone.multiply(new T.Color(0.86, 0.94, 1.04));
  const [coat, shirt, pants] = kit
    ? [kit.coat, kit.shirt, kit.pants]
    : fabrics[(id * 7) % fabrics.length];
  const style = kit?.style ?? id % 5;
  const stature = (1.54 + ((id * 17) % 37) / 100) / 1.874;
  root.userData.bodySeed = (id * 0.754877 + 0.31) % 1;
  const build = bodyBuild(type, root.userData.bodySeed);
  root.userData.bodyType = type;
  root.userData.build = build;
  root.userData.radius = bodyRadius(build);
  root.userData.looks = {
    shirt: new T.Color(shirt),
    style,
    face,
    tone,
    faceAtlas,
  } satisfies Looks;
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  fitMaterial(depth, build);
  const frame = ((id * 13) % 19) / 18;
  root.scale.set(stature * (0.98 + 0.04 * frame), stature, stature);
  const head = root.getObjectByName("Head")!;
  head.scale.multiply(
    new T.Vector3(
      0.96 + 0.08 * frame,
      0.95 + (id % 4) * 0.032,
      0.98 + 0.04 * frame,
    ),
  );
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const pack = o.parent!.name === "Daypack";
    if (pack && (kit || id % 4 !== 0)) {
      o.visible = false;
      return;
    }
    const mat = (o.material = o.material.clone());
    mat.onBeforeCompile = fade;
    if (o.name === "Wolf3D_Head" || o.name === "Wolf3D_Body") {
      // Compensate for the complexion already painted into the base map.
      mat.color.copy(tone).multiply(new T.Color(1.55, 3.14, 3.62));
    }
    if (o.name === "Wolf3D_Body")
      // As matt all over as before, with the shader of the clothes.
      mat.roughnessMap = mat.metalnessMap = matt;
    if (pack && o.name === "Cube") {
      o.geometry = fittedStrap(o.geometry);
    } else if (o.name === "Wolf3D_Outfit_Top") {
      o.geometry = everydayJacket(o.geometry);
      mat.map = null;
      mat.normalMap = null;
      mat.metalness = 0;
      mat.roughness = 0.81;
      mat.color.set(coat);
      mat.onBeforeCompile = (s: T.WebGLProgramParametersWithUniforms) => {
        fade(s);
        fabric(s, shirt, style);
      };
    } else if (o.name.includes("Bottom")) mat.color.set(pants);
    else if (o.name.includes("Footwear"))
      mat.color.set(kit?.shoes ?? (id % 2 ? 0x815537 : 0x39312e));
    else if (face && faceAtlas && isFace(o.name)) {
      mat.onBeforeCompile = (s: T.WebGLProgramParametersWithUniforms) => {
        fade(s);
        s.uniforms.faceAtlas = { value: faceAtlas };
        s.uniforms.faceId = { value: face };
        s.uniforms.windTime = windTime;
        s.uniforms.complexion = { value: tone };
        s.vertexShader =
          FACE_VERTEX +
          "uniform float faceId;\n" +
          patchShader(
            s.vertexShader,
            [
              "#include <morphnormal_vertex>",
              `#include <morphnormal_vertex>
           vec3 faceOffset=fitFace(position,vec3(${EYES}),0.,faceId,objectNormal);`,
            ],
            [
              "#include <begin_vertex>",
              "#include <begin_vertex>\n transformed+=faceOffset;",
            ],
          );
        s.fragmentShader =
          FACE_FRAGMENT +
          "uniform vec3 complexion;\n" +
          patchShader(s.fragmentShader, [
            "#include <color_fragment>",
            `#include <color_fragment>
           diffuseColor.rgb=portrait(diffuseColor.rgb,complexion*.73,vFaceId*.37+complexion.g,0.);`,
          ]);
      };
    } else if (o.name === "Curls") {
      // Under a cap it is cut short, or it would come through.
      const cut = (kit ? kit.headwear : capped(id))
          ? 0
          : Math.floor(id * 2.472136) % CUTS.length,
        { full, simple } = commuterHair(
          (root.getObjectByName("Wolf3D_Head") as T.SkinnedMesh).geometry,
          o.geometry,
          cut,
        );
      o.geometry = full;
      o.userData.simple = simple;
      mat.side = T.DoubleSide;
      mat.map = mat.normalMap = null;
      mat.metalness = 0;
      mat.roughness = 0.78;
      const grey = hairGrey(face, id % 7 === 3 ? 0.55 : 0);
      // What it comes to from afar, where strands don't show.
      mat.color.setRGB(0.012, 0.009, 0.0075);
      mat.color.lerp(new T.Color(0.3, 0.285, 0.265), grey);
      mat.onBeforeCompile = (s: T.WebGLProgramParametersWithUniforms) => {
        fade(s);
        strandShader(s, {
          grey,
          seed: (id * 0.618034) % 1,
          wavy: CUTS[cut] === PIECES.curls,
        });
      };
    } else if (pack && o.name === "Cube_1") mat.color.set(shirt);
    if (
      pack ||
      o.name === "Wolf3D_Body" ||
      o.name.startsWith("Wolf3D_Outfit_")
    ) {
      fitMaterial(mat, build);
      o.customDepthMaterial = depth;
    }
  });
  if (kit) kit.headwear?.(head);
  else headwear(head, id, pants);
  const outline = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
  });
  fitMaterial(outline, build, true);
  castFigureAsOne(root, (o) => o.customDepthMaterial === depth, outline);
}
