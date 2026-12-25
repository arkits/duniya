import { facadeAtlases } from "./facade-atlas.ts";
import { RELIEF, TOWER } from "./open/facade-relief.ts";
import {
  balconies,
  closedBays,
  frontRelief,
  HOOD,
  REVEAL,
  roofTerrace,
  terracePlan,
  tiledRoof,
} from "./fort-fronts.ts";
import type { FrontName } from "./fort-fronts.ts";
import { palmFrond } from "./trees.ts";
import { windDepth, windMaterial } from "../render/breeze.ts";
import { finished, inShader } from "../render/texture-budget.ts";
import { createGrid } from "../physics/grid.ts";
import { ownInstances } from "../physics/props.ts";
import { createYard } from "./yard.ts";
import { createFronts } from "./storefronts.ts";
import { tieSolids } from "./grounding.ts";
import { SEAWALL } from "../districts/seawall.ts";
import {
  pavements,
  kerbs,
  outerBlocks,
  perimeter,
  cutStrips,
  openBlocks,
} from "./fort-perimeter.ts";
import {
  AVENUES,
  COLUMNS,
  FORT,
  FRONT,
  KERB,
  ROWS,
  STREETS,
} from "./fort-plan.ts";
import { marketMaterials, marketStreet, plantMarketTrees } from "./market.ts";
import { POLE, seeThrough } from "../render/see-through.ts";
import { shopAwnings } from "./shop-fabric.ts";
import { teaHouseShell, teaCounter } from "./tea-house.ts";
import {
  AWNING_WALL,
  awningAt,
  shopAt,
  hasShopCrates,
  teaAwning,
  TEA_HOUSE,
} from "./shop-layout.ts";
import { shops } from "./architecture.ts";
import { ironCover, roadWear } from "./road-wear.ts";
import { streetDress } from "./street-dress.ts";
import { fortStands } from "./fort-stands.ts";
import { setupAtmosphere } from "../render/atmosphere.ts";
import { createCableMesh } from "../districts/sealink-cables.ts";
import * as T from "three";
import { FADE_GLSL } from "../render/weathering.ts";
import { patchShader } from "../render/patch-shader.ts";
import { glowGeometry, glowMaterial, placeGlow } from "../render/lamp-glow.ts";
import { createFortRoofs } from "./fort-roofs.ts";
import { avenueLamps, moreLamps, type FortLamp } from "./fort-lamps.ts";
import type { Post, Prop } from "../physics/props.ts";
import type { Batch, Face, Wire } from "../types/dressing.ts";
import type { architecture } from "./architecture.ts";
import { baySide } from "./street-layout.ts";
import type { Lot } from "./street-layout.ts";
import type { Exits, PlasterLot } from "./fort-perimeter.ts";
const V = T.Vector3,
  pi = Math.PI;
let seed = 714;
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
export const blocks: number[][] = [],
  roads = AVENUES;
// [x, z, optional radius, optional top, optional prop]. Most poles extend
// above head height. Posts of a prop that broke no longer stand (props.ts).
export const posts: Post[] = [];
export const yard = createYard(posts);
/** The Fort's shops, for what is driven into them. */
export const fronts = createFronts();
/** Its buildings, for whoever comes down on them. */
export const fortRoofs = createFortRoofs();
const TERRACES = [3, 26];
const terracePlans = TERRACES.map((seed) => terracePlan(seed));
// One entry per street-facing lot wall, for the signage and clutter layout.
export const frontage: Lot[] = [];
// Kerb stones alternate black and yellow; the paint is chipped and faded
// unevenly from one stone to the next.
const kerbYellow = [0xe9b244, 0xd9a945, 0xc9a75e, 0xe0ba5a, 0xb7a47d, 0xa59a86];
const kerbBlack = [0x292829, 0x343230, 0x45423d, 0x2e2d2c];
function kerbPaint(k: number, salt: number) {
  const h = Math.abs(Math.imul(k * 92821 + salt, 2654435761)) >>> 24;
  return k % 2
    ? kerbBlack[h % kerbBlack.length]
    : kerbYellow[h % kerbYellow.length];
}
// Street props are appended during scene assembly, including by fitJunctions.
// Index once, then each steering or collision probe visits only nearby props.
const streetGrid = createGrid<Post>(4);
let widest = 0.15;
function indexPosts() {
  if (streetGrid.size > posts.length) streetGrid.clear();
  while (streetGrid.size < posts.length) {
    const post = posts[streetGrid.size];
    streetGrid.insert(post, post[0], post[1]);
    widest = Math.max(widest, post[2] ?? 0.15);
  }
}

export function propHeight(x: number, z: number, r: number, feet: number) {
  indexPosts();
  const reach = r + widest;
  let support = 0;
  streetGrid.query(
    x - reach,
    z - reach,
    x + reach,
    z + reach,
    ([a, b, radius, top, prop]) => {
      if (
        !prop?.broken &&
        top! <= feet &&
        top! > support &&
        (x - a) ** 2 + (z - b) ** 2 < (r + radius!) ** 2
      )
        support = top!;
    },
  );
  return support;
}

function clearOfPosts(x: number, z: number, r: number, y: number) {
  indexPosts();
  const reach = r + widest;
  let clear = true;
  streetGrid.query(
    x - reach,
    z - reach,
    x + reach,
    z + reach,
    ([a, b, radius = 0.15, top = Infinity, prop]) => {
      if (
        y < top &&
        !prop?.broken &&
        (x - a) ** 2 + (z - b) ** 2 < (r + radius) ** 2
      ) {
        clear = false;
        return false;
      }
    },
  );
  return clear;
}

// Streets out of the grid, as [x0, x1, z0, z1]; empty while it is closed.
let exits: Exits = [];
function inExit(x: number, z: number) {
  for (let i = 0; i < exits.length; i++) {
    const e = exits[i];
    if (x > e[0] && x < e[1] && z > e[2] && z < e[3]) return true;
  }
  return false;
}
function inBlock(x: number, z: number, r: number) {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (
      x > b[0] - r &&
      x < b[0] + b[2] + r &&
      z > b[1] - r &&
      z < b[1] + b[3] + r
    )
      return true;
  }
  return false;
}
export function canMove(
  { x, z, y = 0 }: { x: number; z: number; y?: number },
  r: number,
) {
  return (
    x > -12.7 + r &&
    ((x < FRONT.x - r && Math.abs(z) < FRONT.z - r) || inExit(x, z)) &&
    !inBlock(x, z, r) &&
    clearOfPosts(x, z, r, y)
  );
}
function canvas(
  size: number,
  draw: (c: CanvasRenderingContext2D, size: number) => void,
) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = finished(new T.CanvasTexture(c));
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const shade = new T.MeshBasicMaterial({
  map: canvas(128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#000d");
    g.addColorStop(0.55, "#0008");
    g.addColorStop(1, "#0000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }),
  transparent: true,
  depthWrite: false,
});
export function shadow(w: number, d: number) {
  const s = new T.Mesh(new T.PlaneGeometry(w, d), shade);
  s.rotation.x = -pi / 2;
  s.position.y = 0.033;
  // Stays on the road when a car rolls (physics/rollover.ts).
  s.userData.groundShadow = true;
  return s;
}
export async function world(
  scene: T.Scene,
  architecturePromise: ReturnType<typeof architecture> | Promise<null> | null,
  {
    staticBikes = true,
    plantTrees = plantMarketTrees,
    // { bounds, exits } joins the grid to the streamed map (world/open/).
    // Without it the perimeter is closed and backed by a distant skyline.
    open = null,
  }: {
    staticBikes?: boolean;
    plantTrees?: typeof plantMarketTrees;
    open?: {
      bounds: { x0: number; x1: number; z0: number; z1: number };
      exits: Exits;
      ocean?: any;
    } | null;
  } = {},
) {
  exits = open?.exits ?? [];
  const evening = { value: 0 };
  const shopsPromise = shops(new T.TextureLoader(), evening);
  const loader = new T.TextureLoader();
  const [wall, tar, tower, concrete, leaf, grain, palmBark, dusk, repair] =
    await Promise.all(
      [
        "b7d3",
        "asphalt",
        "tower",
        "concrete",
        "frond",
        "dcc6",
        "palm",
        "twilight",
        "patchwork",
      ].map(async (n) => {
        const t = await loader.loadAsync(
          "/" + n + ({ frond: ".png", tower: ".webp" }[n] ?? ".jpg"),
        );
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 8;
        return t;
      }),
    );
  const sun = setupAtmosphere(scene, {
    tar,
    dusk,
    evening,
    ocean: open?.ocean,
  });
  const [shopfront, place, neighbourhoods] = await Promise.all([
    shopsPromise,
    architecturePromise,
    facadeAtlases(),
  ]);
  const art = place ? await marketMaterials(loader, atlas) : null;
  const groups = new Map<string, Batch>(),
    cube = new T.BoxGeometry(),
    plane = new T.PlaneGeometry(),
    pole = new T.CylinderGeometry(0.5, 0.55, 1, 9);
  const base = seeThrough(
      new T.MeshStandardMaterial({ roughness: 0.82 }),
      POLE,
    ),
    dummy = new T.Object3D();
  // Overhead wires, drawn as pixel-clamped ribbons that fade out instead of
  // breaking up into shimmering dashes at distance (see sealink-cables.ts).
  const cables: Wire[] = [];
  /** @param rot about the vertical, or in full */
  function put(
    geo: T.BufferGeometry,
    mat: T.Material,
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rot: number | T.Quaternion = 0,
  ) {
    const key = geo.uuid + mat.uuid;
    if (!groups.has(key)) groups.set(key, { geo, mat, items: [] });
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, 0, 0);
    if (typeof rot === "number") dummy.rotation.y = rot;
    else dummy.quaternion.copy(rot);
    dummy.updateMatrix();
    groups
      .get(key)!
      .items.push([dummy.matrix.clone(), new T.Color(c), yard.owner]);
  }
  const noStrip = new T.Vector4(0, 0, 0, 0);
  // Project weathering in metres so elongated structures keep the same grain.
  for (const texture of [concrete, grain].map(inShader))
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
  function project(
    mat: T.MeshStandardMaterial,
    texture: T.Texture<HTMLImageElement>,
    snippet: string,
  ) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.scars = { value: repair };
      shader.uniforms.detail = { value: texture };
      shader.uniforms.storey = { value: mat.userData.storey };
      shader.uniforms.bleach = { value: mat.userData.bleach ?? 0.3 };
      shader.uniforms.strip = { value: mat.userData.strip ?? noStrip };
      shader.vertexShader =
        "varying vec3 metric;varying vec3 axis;\n" +
        patchShader(shader.vertexShader, [
          "#include <project_vertex>",
          `
        vec4 wp=vec4(transformed,1.);
        vec3 wn=objectNormal;
        #ifdef USE_INSTANCING
          wp=instanceMatrix*wp;
          wn=mat3(instanceMatrix)*wn;
        #endif
        axis=normalize(mat3(modelMatrix)*wn);
        metric=(modelMatrix*wp).xyz;
        #include <project_vertex>
      `,
        ]);
      shader.fragmentShader =
        "uniform sampler2D detail,scars;uniform float storey;uniform vec4 strip;uniform float bleach;varying vec3 metric;varying vec3 axis;\n" +
        FADE_GLSL +
        patchShader(shader.fragmentShader, [
          "#include <color_fragment>",
          `
        #include <color_fragment>
        vec2 coord=abs(axis.y)>.6?metric.xz:(abs(axis.x)>.6?metric.zy:metric.xy);
        ` + snippet,
        ]);
    };
    if (mat.roughnessMap === repair) {
      const projectRoad = mat.onBeforeCompile;
      const wear = roadWear();
      mat.onBeforeCompile = (shader) => {
        (projectRoad as (s: typeof shader) => void)(shader);
        shader.uniforms.roadWear = { value: wear };
        shader.uniforms.wetness = sun.userData.wet;
        shader.fragmentShader =
          "uniform float wetness;uniform sampler2D roadWear;\n" +
          shader.fragmentShader;
        shader.fragmentShader = patchShader(shader.fragmentShader, [
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          roughnessFactor=clamp(.59+roughnessFactor*.4+.13*grit+trench*mix(.09,-.136,fresh)-.108*seal-.28*oil,.32,.96);
          roughnessFactor*=1.-.42*wetness;
          diffuseColor.rgb*=1.-.22*wetness;`,
        ]);
      };
    }
    mat.customProgramCacheKey = () => snippet;
    return mat;
  }
  const rough = `
    vec3 dirt=texture2D(detail,coord*.27).rgb;
    diffuseColor.rgb*=clamp(.33+dirt*1.7,.22,1.13);
    diffuseColor.rgb*=.62+.38*smoothstep(0.,.53,metric.y);`;
  const masonry = project(
    new T.MeshStandardMaterial({ roughness: 0.93 }),
    concrete,
    rough,
  );
  // The same for parts baked with colours of their own.
  const joinery = project(
    new T.MeshStandardMaterial({
      color: 0xdedad2,
      roughness: 0.88,
      vertexColors: true,
    }),
    concrete,
    rough,
  );
  const marking = project(
    new T.MeshStandardMaterial({ roughness: 0.93 }),
    tar,
    `
    float wear=texture2D(detail,coord/6.9).r;
    float grit=texture2D(detail,coord*.81).r;
    // Chips leave the tar visible through the paint. Soften individual
    // flecks as they recede and retain the larger scuffs at crossings.
    float scuff=texture2D(scars,coord*.27).g;
    float aa=min(.063,fwidth(grit)*.44+fwidth(scuff)*.26);
    float coverage=smoothstep(.059-aa,.119+aa,.56*grit+.44*scuff);
    vec3 asphalt=vec3(2.3,2.1,1.87)*wear*.52;
    diffuseColor.rgb=mix(asphalt,diffuseColor.rgb,
      (.07+.71*coverage)*clamp(.68+1.47*(wear+grit),.5,1.));`,
  );
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: T.ColorRepresentation,
    r?: number | T.Quaternion,
  ) => put(cube, y < 0.026 ? marking : masonry, c, x, y, z, w, h, d, r);
  function beam(
    a: T.Vector3,
    b: T.Vector3,
    w: number,
    c: T.ColorRepresentation,
  ) {
    const delta = b.clone().sub(a),
      center = a.clone().lerp(b, 0.5);
    put(
      pole,
      base,
      c,
      center.x,
      center.y,
      center.z,
      w,
      delta.length(),
      w,
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), delta.normalize()),
    );
  }
  const surfaces = [];
  function atlas(
    t: T.Texture<HTMLImageElement>,
    x: number,
    y: number,
    w: number,
    h: number,
    storey = 0,
  ) {
    const map = t.clone();
    map.offset.set(x + 0.002, y + 0.002);
    map.repeat.set(w - 0.004, h - 0.004);
    map.needsUpdate = true;
    const mat = new T.MeshStandardMaterial({
      map,
      color: storey ? 0xeee8dc : 0xd8d4ce,
      bumpMap: map,
      bumpScale: 0.027,
    });
    if (!storey) return mat;
    mat.userData.storey = storey;
    // The panels repeat every nine metres. Project the rain and lime
    // wash continuously, with runoff beginning under each projecting ledge.
    return project(
      mat,
      concrete,
      `
      vec2 wallUV=coord+axis.zx*15.7;
      float plaster=texture2D(detail,wallUV*.21).g;
      float runoff=texture2D(detail,wallUV*vec2(1.12,.075)).g;
      float drop=mod(3.65-metric.y,storey);
      float damp=(1.-smoothstep(.02,.59+runoff*3.,drop))*
                 (1.-smoothstep(.037,.194,runoff));
      float lime=smoothstep(.165,.37,plaster)*.24;
      vec3 paint=diffuseColor.rgb;
      // Take one strong paint back to bare plaster, for the lot's own tint.
      vec3 bare=paint/max(diffuse*vColor.rgb,vec3(.001));
      paint*=mix(vec3(1.),strip.w/max(strip.rgb,vec3(.01)),step(.001,strip.w)*
        smoothstep(.94,.975,dot(normalize(bare+1e-4),normalize(strip.rgb+1e-4))));
      paint=faded(paint,bleach+lime);
      // Soot settles in broad patches and washes down in long thin streaks.
      float soot=texture2D(detail,wallUV*.037+.31).g;
      float streak=texture2D(detail,wallUV*vec2(.83,.021)+.57).g;
      paint*=1.-.3*(1.-smoothstep(.06,.15,soot));
      paint*=mix(vec3(1.),vec3(.66,.64,.6),1.-smoothstep(.055,.115,streak));
      diffuseColor.rgb=paint*(.965+lime)*(1.-damp*vec3(.39,.42,.45));`,
    );
  }
  for (let i = 0; i < 4; i++)
    surfaces.push(
      atlas(wall, (i % 2) * 0.5, Math.floor(i / 2) * 0.5, 0.5, 0.5, 3),
    );
  // Both top rows are three-storey period façades. Keep the shutters
  // and sill props on their actual window centres.
  const period = [4, 3, 4, 3, 4, 4, 3, 4].map((bays, index) => {
    const material = atlas(
      neighbourhoods[Math.floor(index / 4)],
      (index % 4) * 0.25 + 0.002,
      0.752,
      0.246,
      0.246,
      3,
    );
    material.userData.facadeBays = bays;
    return material;
  });
  // Plastered fronts, whose windows, hoods and condensers are cut in relief.
  const whole = new Map<T.Material, T.BufferGeometry>(),
    topFloor = new Map<T.Material, T.BufferGeometry>();
  const plaster = (
    name: FrontName,
    sheet: T.Texture<HTMLImageElement>,
    x: number,
    y: number,
    w: number,
    strip?: T.Vector4,
  ) => {
    const material = atlas(sheet, x, y, w, w, 3);
    material.vertexColors = true;
    material.userData.relief = true;
    material.color.setRGB(1.18, 1.13, 1.03);
    // At dusk some rooms put their lights on, each front its own.
    const weather = material.onBeforeCompile;
    material.onBeforeCompile = (shader) => {
      (weather as (s: typeof shader) => void)(shader);
      shader.uniforms.evening = evening;
      shader.vertexShader =
        "attribute float pane;varying float lamp;\n" +
        patchShader(shader.vertexShader, [
          "#include <begin_vertex>",
          `#include <begin_vertex>
          lamp=pane<.5?0.:fract(sin(dot(vec4(instanceMatrix[3].xyz,pane),vec4(12.99,78.23,37.72,9.17)))*437.58);`,
        ]);
      shader.fragmentShader =
        "uniform float evening;varying float lamp;\n" +
        patchShader(shader.fragmentShader, [
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance+=(.03+texture2D(map,vMapUv).rgb)*evening*step(.6,lamp)*
            mix(vec3(1.,.55,.22),vec3(.8,.92,.85),step(.9,lamp))*(1.+4.*fract(lamp*31.7));`,
        ]);
    };
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "lamps";
    material.userData.strip = strip;
    whole.set(material, frontRelief(name));
    topFloor.set(material, frontRelief(name, 1));
    return material;
  };
  const plastered = [
    // Pink, taken back to grey.
    plaster(
      "hooded",
      wall,
      0.5,
      0.5,
      0.5,
      new T.Vector4(0.638, 0.283, 0.223, 0.45),
    ),
    plaster("ochre", neighbourhoods[0], 0.252, 0.502, 0.246),
    plaster("grilled", neighbourhoods[0], 0.752, 0.502, 0.246),
    plaster("banded", wall, 0.5, 0, 0.5),
  ];
  plastered[3].color.setRGB(1.42, 1.12, 1);
  // Party walls carry the same photo flat, and need the colours it expects.
  plane.setAttribute(
    "color",
    new T.Float32BufferAttribute(new Float32Array(12).fill(1), 3),
  );
  const columns = [balconies(5), balconies(18), closedBays(7)],
    terraces = TERRACES.map(roofTerrace),
    tiles = tiledRoof();
  const LIMEWASH = [0xd2bf9c, 0xc4bba8, 0xcfc8b8, 0xbdae92, 0xbfc2ba, 0xcdb298];
  /** Which plaster a lot has, how high above whole panels it goes, and its roof. */
  function plasterLot(n: number, levels: number): PlasterLot {
    const odd = Math.imul(n + 11, 2654435761) >>> 8;
    const extra = [0, 1, 0, 2, 1][odd % 5],
      pitched = levels === 1 && odd % 3 === 0;
    return {
      material: plastered[odd % 4],
      tint: LIMEWASH[(odd >> 3) % LIMEWASH.length],
      extra: pitched ? 0 : extra,
      pitched,
      plan: (odd >> 7) % 5,
    };
  }
  /** The street side of a plastered lot, with any bays to one side of it. */
  function plasterFront(
    a: number,
    b: number,
    r: number,
    levels: number,
    { material, tint, extra, plan }: PlasterLot,
    bays: number,
  ) {
    const s = Math.sin(r),
      c = Math.cos(r);
    const panel = (geo: T.BufferGeometry, y: number, h: number) =>
      put(geo, material, tint, a + s * 6, y, b + c * 6, 11.98, h, 1, r);
    for (let n = 0; n < levels; n++)
      panel(whole.get(material)!, 8.15 + n * 9, 9);
    for (let n = 0; n < extra; n++)
      panel(topFloor.get(material)!, 5.15 + levels * 9 + n * 3, 3);
    // Most have a column of balconies, some with a closed one beside it.
    const stacks: [number, number][] = [
      [
        [4.5, 0],
        [1.5, 2],
      ],
      [[4.5, 2]],
      [[4.5, 1]],
      [
        [4.5, 2],
        [1.5, 1],
      ],
      [],
    ][plan] as [number, number][];
    for (const [along, kind] of stacks)
      for (let n = 0; n < levels; n++) {
        const u = along * bays;
        put(
          columns[kind],
          joinery,
          tint,
          a + s * 6 + c * u,
          3.7 + n * 9,
          b + c * 6 - s * u,
          1,
          1,
          1,
          r,
        );
      }
  }
  /**
   * The body of a lot. Above the shops it stands back behind plastered fronts,
   * which face the way of each yaw in `streets`.
   */
  function plasterShell(
    a: number,
    b: number,
    top: number,
    tint: number,
    streets: number[],
    wide = 11.97,
  ) {
    box(a, 1.825, b, wide, 3.65, wide, tint);
    let [w, d, x, z] = [wide, wide, a, b];
    for (const r of streets) {
      const s = Math.round(Math.sin(r)),
        c = Math.round(Math.cos(r));
      w -= Math.abs(s) * REVEAL;
      d -= Math.abs(c) * REVEAL;
      x -= (s * REVEAL) / 2;
      z -= (c * REVEAL) / 2;
    }
    box(x, (top + 3.65) / 2, z, w, top - 3.65, d, tint);
  }
  function roof(
    a: number,
    b: number,
    top: number,
    n: number,
    tint: number,
    pitched = false,
  ) {
    const yaw = pitched ? 0 : ((n % 7) * pi) / 2;
    if (pitched) fortRoofs.pitched(a, b, 12, top, 2);
    else fortRoofs.terrace(a, b, top, yaw, terracePlans[n % 2]);
    put(
      pitched ? tiles : terraces[n % 2],
      joinery,
      pitched ? 0xffffff : tint,
      a,
      top + 0.15,
      b,
      1,
      1,
      1,
      yaw,
    );
  }
  function ground(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    mat: T.MeshStandardMaterial,
  ) {
    const m = new T.Mesh(new T.PlaneGeometry(w, d), mat);
    if (mat === art?.pavement) {
      // Stone repeats every four metres, including on the long outer walks.
      const uv = m.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, (uv.getX(i) * w) / 56, (uv.getY(i) * d) / 68);
    }
    if (mat !== art?.pavement) {
      // The asphalt keeps its scale when the plane grows to the exits.
      const uv = m.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, (uv.getX(i) * w) / 245, (uv.getY(i) * d) / 540);
    }
    m.position.set(x, y, z);
    m.rotation.x = -pi / 2;
    m.receiveShadow = true;
    scene.add(m);
  }
  tar.wrapS = tar.wrapT = T.RepeatWrapping;
  tar.repeat.set(36, 78);
  repair.repeat.set(40, 87);
  repair.wrapS = repair.wrapT = T.MirroredRepeatWrapping;
  // Carry land out into the haze under all three rows of background
  // buildings. The western face meets the sea below its waterline.
  const { x0, x1, z0, z1 } = open?.bounds ?? {
    x0: FORT.x0,
    x1: FRONT.x + 4,
    z0: -FRONT.z - 6,
    z1: FRONT.z + 6,
  };
  if (open)
    put(
      cube,
      masonry,
      0x83796a,
      (x0 + x1) / 2,
      -1.54,
      (z0 + z1) / 2,
      x1 - x0,
      3,
      z1 - z0,
    );
  else put(cube, masonry, 0x83796a, 587, -1.54, 0, 1200, 3, 2400);
  ground(
    (x0 + x1) / 2,
    0,
    (z0 + z1) / 2,
    x1 - x0,
    z1 - z0,
    project(
      new T.MeshStandardMaterial({
        map: tar,
        bumpMap: repair,
        bumpScale: 0.027,
        roughnessMap: repair,
        roughness: 5.3,
        color: 0xaaa9a4,
      }),
      grain,
      `
      float grit=texture2D(detail,coord*.74).r;
      float fine=texture2D(detail,coord*2.3).r;
      float patchiness=texture2D(detail,coord*.046).r;
      float lane=min(abs(mod(metric.x+36.,72.)-36.),abs(mod(metric.z+42.,84.)-42.));
      vec3 scarsRGB=texture2D(scars,coord*.161).rgb;
      float debris=smoothstep(4.4,7.69,lane);
      // Bitumen base: mostly the asphalt photo with a little sun-bleached dust.
      vec3 exposed=mix(scarsRGB.rgb,scarsRGB.bgr,.38)*(.5+.2*debris);
      diffuseColor.rgb=mix(diffuseColor.rgb,exposed,.22+.12*debris);
      diffuseColor.rgb*=.8+.32*grit+.12*fine;
      diffuseColor.rgb*=.86+.3*patchiness;
      // Large resurfaced areas with crisp cut edges, lighter where older.
      float blob=patchiness+.05*grit+.03*fine;
      float worn=smoothstep(.47,.475,blob);
      diffuseColor.rgb*=mix(1.,1.16,worn);
      float rim=1.-smoothstep(.0,.006,abs(blob-.4725));
      // Stagger road cuts along each lane. Use a constant seed within each
      // cell so the shape cannot change as the detail texture changes mip.
      vec2 cellSize=vec2(3.45,5.2);
      vec2 st=coord/cellSize;
      st.y+=fract(floor(st.x)*.618034);
      vec3 seed=fract(floor(st).xyx*vec3(.1031,.103,.0973));
      seed+=dot(seed,seed.yzx+33.33);
      vec3 cut=fract((seed.xxy+seed.yzz)*seed.zyx);
      vec2 halfSize=vec2(.39,.53)+cut.xy*vec2(.92,1.54);
      vec2 offset=(cut.yz-.5)*(cellSize-2.*halfSize-.32);
      vec2 q=abs((fract(st)-.5)*cellSize-offset)-halfSize;
      // A 3 cm bitumen seal borders ragged aggregate. Integrate its width
      // over a pixel at grazing angles to keep distant seams stable.
      float edge=max(q.x,q.y)+clamp((grit-.26)*.14+(fine-.28)*.07,-.06,.10);
      vec2 footprint=fwidth(coord);
      float aa=max(.005,.5*mix(footprint.y,footprint.x,step(q.y,q.x)));
      float repairMask=step(.54,cut.z)*(1.-smoothstep(.16,.54,max(footprint.x,footprint.y)));
      float trench=repairMask*(1.-smoothstep(-aa,aa,edge));
      float seal=repairMask*(smoothstep(-aa,aa,edge+.018)-smoothstep(-aa,aa,edge-.015));
      float fresh=smoothstep(.71,.84,cut.z);
      vec3 tone=mix(vec3(1.24,1.21,1.18),vec3(.57,.61,.66),fresh);
      diffuseColor.rgb*=mix(vec3(1.),tone,trench);
      diffuseColor.rgb*=1.-.65*max(seal,rim*.65);
      // Polished wheel paths and oil drips down the centre of each lane.
      float track=smoothstep(.14,.64,abs(mod(lane+.14,1.86)-.93));
      diffuseColor.rgb*=mix(.82,1.,track);
      // Skew the wear tile against the street grid and break up the edges
      // with the underlying aggregate. Fresh repairs seal over older cracks.
      vec2 damage=texture2D(roadWear,(coord+vec2(.17*coord.y,-.17*coord.x))/19.7).rg;
      float oil=damage.g*smoothstep(.03,.19,grit+.05)*(.48+.52*track);
      diffuseColor.rgb*=1.-.71*damage.r*(1.-.82*trench);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.4,.43,.48),oil);
      diffuseColor.rgb*=.66+.34*smoothstep(.0,.79,abs(lane-8.));
      // Dust gathers in the channels at the edge of the road.
      diffuseColor.rgb+=vec3(.052,.035,.016)*debris*grit;
      // Years of sun bleach the binder and leave the grey-brown stone showing.
      diffuseColor.rgb=diffuseColor.rgb*vec3(2.8,2.48,2.12)+vec3(.012,.0104,.008)*(.6+grit);
    `,
    ),
  );
  // Road service covers, rainwater gratings and chipped steel edging.
  const cover = new T.CylinderGeometry(0.5, 0.5, 1, 40);
  const iron = ironCover();
  for (const avenue of roads)
    for (const j of ROWS)
      for (const side of [-1, 1]) {
        const x = avenue + side * 4.84,
          z = j * 84 + (side > 0 ? 27.4 : 54.9);
        put(
          cover,
          iron,
          0xffffff,
          x,
          0.009,
          z,
          0.79,
          0.021,
          0.79,
          0.27 * j + 0.42 * side,
        );
        for (const t of [16.1, 32, 48.3, 65]) {
          const a = avenue + side * 7.58,
            b = j * 84 + t;
          put(cube, masonry, 0x201e1c, a, 0.009, b, 0.48, 0.018, 0.95);
          for (const dir of [-1, 1])
            put(
              cube,
              masonry,
              0x6a6156,
              a + dir * 0.213,
              0.021,
              b,
              0.039,
              0.015,
              0.94,
            );
          for (let k = -6; k <= 6; k++)
            put(
              cube,
              masonry,
              0x514e49,
              a,
              0.021,
              b + k * 0.071,
              0.42,
              0.015,
              0.029,
            );
        }
      }
  const paint = 0xede5ce;
  // Markings run on through the exits. Leave the junctions clear. Zebras and
  // stop lines lie over the lines they cross.
  const cut = (strips: number[][]) => cutStrips(strips, exits);
  const reach = open ? FORT.z1 : KERB.z,
    between = (v: number) => Math.abs(v % 84) >= 10 && Math.abs(v % 84) <= 74;
  for (const x of roads) {
    for (const s of [-1, 1]) {
      const edge = x + s * 7.46;
      if (edge < 0 || edge > roads.at(-1)!)
        for (const [a, b, w, d] of cut([[edge, 0, 0.1, 2 * KERB.z]]))
          box(a, 0.011, b, w, 0.018, d, paint);
      else
        for (const j of ROWS)
          box(edge, 0.011, 84 * j + 42, 0.1, 0.018, 68, paint);
    }
    for (let z = 6 * Math.ceil((1 - reach) / 6); z < reach; z += 6) {
      if (!between(z)) continue;
      for (const l of [-3.75, 3.75])
        box(x + l, 0.012, z, 0.105, 0.014, 2.8, paint);
      for (const l of [-0.12, 0.12])
        box(x + l, 0.012, z, 0.09, 0.014, 6, 0xefbb56);
    }
    for (const z of STREETS)
      for (const s of [-1, 1])
        if (Math.abs(z + s * 9) < reach)
          for (let l = -6; l <= 6; l++)
            box(x + l, 0.013, z + s * 9, 0.52, 0.016, 2.35, paint);
  }
  for (const s of [-1, 1])
    for (const [a, b, w, d] of cut([
      [KERB.x / 2, s * (KERB.z - 0.54), KERB.x - 0.2, 0.1],
    ]))
      box(a, 0.011, b, w, 0.018, d, paint);
  for (const z of STREETS)
    for (let x = 10; x < (open ? FORT.x1 : roads.at(-1)!); x += 5)
      if (x % 72 > 9 && x % 72 < 63) box(x, 0.012, z, 2.7, 0.015, 0.125, paint);
  const hangAwning = art && shopAwnings(put);
  // Twin shades below the cinema hoarding. The iron stays pick up the
  // roller just behind the free scalloped edge, clear of the cart umbrellas.
  if (art) {
    const pitch = 0.24,
      depth = 1.61,
      height = 3.16;
    const lip = 54 + AWNING_WALL.offset + depth * Math.cos(pitch) - 0.035;
    const y = height - depth * Math.sin(pitch) - 0.024;
    for (const [z, dye, stripe] of [
      [22, 0xb13d22, 0xeeb75b],
      [18, 0xd98a20, 0xffdf94],
    ]) {
      const strips = Array.from({ length: 12 }, (_, i) => {
        const fabric = i % 2 ? stripe : dye;
        return { fabric, trim: fabric, drop: 0.21 };
      });
      box(60.21, height - 0.026, z, 0.38, 0.066, 3.93, 0x544741);
      hangAwning!(54, z, pi / 2, 0, { pitch, depth, height, strips });
      beam(new V(lip, y, z - 1.95), new V(lip, y, z + 1.95), 0.048, 0x423631);
      for (const side of [-1, 1]) {
        const end = z + side * 1.86;
        beam(new V(60.16, 3.53, end), new V(lip, y, end), 0.024, 0x423631);
        box(lip, y, end, 0.084, 0.084, 0.086, 0xae8141);
      }
    }
  }
  function faceAt(a: number, b: number, r: number): Face {
    return (u, v, t, w, h, d, c, m) =>
      put(
        m ? plane : cube,
        m || masonry,
        c,
        a + Math.sin(r) * t + Math.cos(r) * u,
        v,
        b + Math.cos(r) * t - Math.sin(r) * u,
        w,
        h,
        d,
        r,
      );
  }
  // Which façade a plot gets comes from its place in the sequence, and the
  // market's details are fitted to theirs. A block takes 40 numbers.
  const skip = (n: number) => {
    while (n--) rand();
  };
  for (const i of COLUMNS) {
    skip(i ? 80 : 40);
    for (const j of ROWS) {
      const x = i * 72 + 36,
        z = j * 84 + 42;
      blocks.push([x - 24, z - 30, 48, 60]);
      box(x, 0.052, z, 56, 0.106, 68, 0xb4a898);
      if (art) ground(x, 0.11, z, 55.98, 67.98, art.pavement);
      for (const s of [-1, 1]) {
        for (let k = -34; k < 34; k++)
          box(
            x + s * 28,
            0.1,
            z + k + 0.5,
            0.29,
            0.2,
            1,
            kerbPaint(k, x + z * 3),
          );
        for (let k = -28; k < 28; k++)
          box(
            x + k + 0.5,
            0.1,
            z + s * 34,
            1,
            0.2,
            0.29,
            kerbPaint(k, x + z * 3),
          );
      }
      for (let k = 0; k < 4; k++)
        for (let l = 0; l < 5; l++) {
          const a = x - 18 + k * 12,
            b = z - 24 + l * 12;
          // Reserve whole plots above the shop podium. Corners use four adjacent lots.
          const corner = k < 2 && l < 2 && (i === 0 || j % 2 === 0);
          const single = (k === 0 || k === 3) && l === 3;
          const tower = k >= 2 && l < 2 && i === 1 && j % 2 === 0;
          const imported = place && (corner || single || tower);
          if (place && corner && k === 0 && l === 0) {
            fortRoofs.pitched(x - 12, z - 18, 24, 24, 2.4);
            place(
              put,
              "residency",
              x - 12,
              z - 18,
              24,
              23,
              24,
              -pi / 2,
              j % 2 ? 0xc6bba8 : 0xd2cabb,
            );
          }
          if (place && single) {
            fortRoofs.pitched(a, b, 12, 17.9, 1);
            place(
              put,
              "chawl",
              a,
              b,
              12,
              17.85,
              12,
              k === 0 ? pi / 2 : -pi / 2,
              // Its paint is yellow; the sun has had most of it.
              new T.Color(0.68, 0.65, 0.78),
            );
          }
          if (place && tower && k === 2 && l === 0) {
            fortRoofs.pitched(x + 12, z - 18, 24, 47, 3.7);
            place(
              put,
              "hospital",
              x + 12,
              z - 18,
              24.02, // clear of the wall next door
              47,
              24,
              pi / 2,
              0xd6cdbd,
            );
          }
          const naturalLevels = 1 + Math.floor(rand() * 2.6);
          const heritage = art && i === 0 && k === 3 && l < 3 && j === 0;
          const levels = imported ? 0 : heritage ? 2 : naturalLevels,
            storeys = levels * 9 + 3.65;
          const style = Math.floor(rand() * 4);
          const cornerCafe =
            art && a === TEA_HOUSE.x + 6 && b === TEA_HOUSE.z + 3;
          const lotNumber = l + 5 * k + 20 * (j + 2) + 80 * i;
          const turn = l + k + j;
          const plastering =
            !imported &&
            !heritage &&
            !cornerCafe &&
            (style % 2 === 1 || (turn % 3 === 0 && turn % 9 !== 0)) &&
            plasterLot(lotNumber, levels);
          const height = storeys + (plastering ? plastering.extra * 3 : 0);
          const color = plastering
            ? plastering.tint
            : [0xc9bca5, 0xa9b1ae, 0xbda493, 0xbfb397][style];
          const streets = (
            [
              [k === 0, -pi / 2],
              [k === 3, pi / 2],
              [l === 0, pi],
              [l === 4, 0],
            ] as [boolean, number][]
          ).map(([valid, r]) => ({ valid, r }));
          // Keep the original four-bay fronts behind projecting balconies.
          // Use the same finish on every storey and return of a corner lot.
          const panel = plastering
            ? plastering.material
            : style % 2 === 0 && (k + l + i) % 3 !== 0
              ? period[(i + 2 * j + k + 3 * l + style + 8) % period.length]
              : surfaces[style];
          if (cornerCafe) {
            teaHouseShell(box, height, color);
            teaCounter(scene, box);
          } else if (plastering)
            plasterShell(
              a,
              b,
              height,
              color,
              streets.filter((s) => s.valid).map((s) => s.r),
            );
          else box(a, height / 2, b, 11.97, height, 11.97, color);
          box(a, height, b, 12.3, 0.31, 12.3, 0xd0c4b0);
          if (!imported)
            roof(
              a,
              b,
              height,
              lotNumber,
              color,
              plastering && plastering.pitched,
            );
          for (const { valid, r } of streets) {
            const bays = plastering ? baySide({ i, j, k, l, yaw: r }) : 0;
            const face = faceAt(a, b, r);
            if (valid && !(i === 0 && r === -pi / 2))
              frontage.push({
                a,
                b,
                yaw: r,
                height,
                levels,
                style,
                i,
                j,
                k,
                l,
                imported: imported as boolean,
                heritage: (heritage && r === pi / 2) as boolean,
                bays: plastering && plastering.plan < 4 ? bays : 0,
                relief: plastering ? HOOD : 0,
                pitched: plastering && plastering.pitched,
              });
            if (!valid) {
              for (let n = 1; n < levels; n++)
                face(
                  0,
                  8.15 + n * 9,
                  6,
                  11.98,
                  9,
                  1,
                  plastering ? color : 0xffffff,
                  panel,
                );
              continue;
            }
            if (plastering) plasterFront(a, b, r, levels, plastering, bays);
            for (let n = 0; n < levels; n++) {
              if (plastering) {
                face(0, 3.69 + n * 9, 6.14, 12, 0.19, 0.54, color);
                continue;
              }
              const gothic = heritage && r === pi / 2;
              face(
                0,
                8.15 + n * 9,
                6,
                11.98,
                9,
                1,
                0xffffff,
                gothic ? art.fort : art && turn % 3 === 0 ? art.market : panel,
              );
              if (gothic) {
                for (const u of [-5.92, -2, 2, 5.92]) {
                  face(u, 8.15 + n * 9, 6.09, 0.28, 9, 0.25, 0xa38662);
                  for (const y of [4, 6.1, 8.52, 10.62])
                    face(u, y + n * 9, 6.18, 0.43, 0.21, 0.46, 0xb09a7b);
                }
                for (const y of [3.88, 8.34, 12.51])
                  face(0, y + n * 9, 6.13, 12, 0.145, 0.47, 0xc1a684);
                continue;
              }
              face(0, 3.69 + n * 9, 6.14, 12, 0.19, 0.54, color);
            }
            for (let u of [-3, 3]) {
              const shop = shopAt(i, j, k, l, r, u);
              const cafe = cornerCafe && r === -pi / 2 && u === -3;
              const arcade = heritage && r === pi / 2 && l < 2;
              const junction =
                i < 2 && ((j === -1 && r === 0) || (j === 0 && r === pi));
              const canvas =
                art &&
                !arcade &&
                (junction ||
                  (r === pi / 2 && i < 2) ||
                  (r === -pi / 2 && i > 0)) &&
                (shop !== 2 || (i === 1 && j === 0 && r === -pi / 2));
              shopfront(
                face,
                u,
                shop,
                (u > 0 ? 1 : 0) + 3 * l + 2 * k + 7 * i + 11 * j,
                arcade as boolean,
                canvas as boolean,
                cafe ? TEA_HOUSE.depth : 0,
              );
              // The tea house is a room one can walk into.
              if (!arcade && !cafe) fronts.add(a, b, r, u, shop);
              if (canvas)
                hangAwning!(
                  a,
                  b,
                  r,
                  u,
                  cafe
                    ? teaAwning()
                    : awningAt(
                        (u > 0 ? 1 : 0) +
                          3 * l +
                          5 * k +
                          7 * i +
                          11 * j +
                          13 * shop,
                      ),
                );
              face(u, 0.174, 6.28, 5.72, 0.145, 0.58, 0xa6a099);
              if (hasShopCrates(shop)) {
                for (let q = 0; q < 3; q++) {
                  const cx = u - 2.25 + q * 0.67;
                  face(cx, 0.46, 6.47, 0.64, 0.46, 0.72, 0x886441);
                  for (let row = 0; row < 4; row++)
                    face(
                      cx,
                      0.292 + row * 0.113,
                      6.835,
                      0.62,
                      0.026,
                      0.02,
                      0x483827,
                    );
                }
              }
            }
            // The arcade has piers of its own.
            for (let u of heritage && r === pi / 2 && l < 2
              ? []
              : [-5.91, 0, 5.91])
              face(u, 1.4, 6.07, 0.15, 2.8, 0.29, color);
            face(-5.68, height * 0.5, 6.11, 0.095, height, 0.16, 0x63584b);
          }
        }
    }
  }
  blocks.push(...(open ? openBlocks(open.bounds, exits) : outerBlocks));
  for (const [x, z, w, d] of pavements(exits)) {
    box(x, 0.052, z, w, 0.106, d, 0xb4a898);
    if (art) ground(x, 0.11, z, w, d, art.pavement);
  }
  for (const [x, z, w, d] of kerbs(exits)) {
    const alongX = w > d;
    for (let k = 0; k < Math.max(w, d); k++)
      box(
        x + (alongX ? k + 0.5 - w / 2 : 0),
        0.1,
        z + (alongX ? 0 : k + 0.5 - d / 2),
        alongX ? 1 : w,
        0.2,
        alongX ? d : 1,
        kerbPaint(k, x + z * 3),
      );
  }
  const gardenTrees = perimeter({
    box,
    faceAt,
    shopfront,
    fronts,
    surfaces,
    art,
    frontage,
    exits,
    plaster: {
      lot: plasterLot,
      front: plasterFront,
      shell: plasterShell,
      roof,
    },
  });
  // Whole thirds of the photograph across each wall, and its eleven storeys as
  // often as they fit up it.
  tower.wrapS = tower.wrapT = T.RepeatWrapping;
  const highrise = new T.MeshStandardMaterial({ map: tower, color: 0xc3c3bc });
  const STOREY = 34 / 11;
  const spans = [0, 1, 2]
    .flatMap((k) =>
      RELIEF[TOWER + k]!.openings.flatMap((o) =>
        o.rects.slice(0, o.rects.length / 3),
      ).sort((a, b) => a[0] - b[0]),
    )
    .map(
      ([x0, x1, y0, y1]) =>
        `vec4(${[x0 / 1000, x1 / 1000, 1 - (y1 * 3) / 1000, 1 - (y0 * 3) / 1000].map((v) => v.toFixed(3))})`,
    );
  highrise.onBeforeCompile = (shader) => {
    shader.uniforms.evening = evening;
    shader.vertexShader =
      "varying vec3 cityPoint;varying vec4 cityWall;\n" +
      patchShader(shader.vertexShader, [
        "#include <project_vertex>",
        `
    cityPoint=(instanceMatrix*vec4(transformed,1.)).xyz;
    // Across the wall, its width, a seed, and whether it is a roof.
    float wide=abs(normal.x)>.5?length(instanceMatrix[2].xyz):length(instanceMatrix[0].xyz);
    cityWall=vec4(dot(position.xz,vec2(normal.z,-normal.x))+.5,wide,
      dot(instanceMatrix[3].xz,vec2(.71,.37))+dot(normal.xz,vec2(3.,5.)),abs(normal.y));
    #include <project_vertex>`,
      ]);
    shader.fragmentShader =
      `varying vec3 cityPoint;varying vec4 cityWall;uniform float evening;
      const vec4 SPANS[${spans.length}]=vec4[](${spans});
      vec3 cityPlace;vec2 cityBlur;\n` +
      patchShader(
        shader.fragmentShader,
        [
          "#include <map_fragment>",
          `
    {
      float x=cityWall.x*max(1.,floor(cityWall.y/11.3+.5)),y=cityPoint.y/${STOREY.toFixed(4)};
      cityPlace=vec3(mod(floor(x)+floor(cityWall.z),3.),fract(x),y);cityBlur=vec2(fwidth(x),fwidth(y))+.004;
      vec2 dx=vec2(dFdx(x)/3.,dFdx(y)/11.),dy=vec2(dFdy(x)/3.,dFdy(y)/11.);
      vec3 photo=textureGrad(map,vec2((cityPlace.x+cityPlace.y)/3.,y/11.),dx,dy).rgb;
      diffuseColor.rgb*=cityWall.w>.5?vec3(.3,.285,.26):photo*vec3(1.03,1.02,.93);
    }`,
        ],
        [
          "#include <emissivemap_fragment>",
          `
    #include <emissivemap_fragment>
    if(evening>0.&&cityWall.w<.5){
      float k=floor(cityPlace.y*4.);
      vec4 span=SPANS[int(cityPlace.x*4.+min(k,3.))];
      // The columns are not all as wide as each other.
      if(cityPlace.y>span.y+.03&&k<3.)span=SPANS[int(cityPlace.x*4.+ ++k)];
      else if(cityPlace.y<span.x-.03&&k>0.)span=SPANS[int(cityPlace.x*4.+ --k)];
      float rnd=fract(sin(dot(vec2(k+floor(cityWall.z*7.),floor(cityPlace.z)),vec2(83.51,19.13)))*7894.13);
      vec2 place=vec2(cityPlace.y,fract(cityPlace.z)),w=cityBlur;
      vec2 r=smoothstep(span.xz-w,span.xz+w,place)*(1.-smoothstep(span.yw-w,span.yw+w,place));
      float shade=dot(diffuseColor.rgb,vec3(.3,.59,.11));
      totalEmissiveRadiance+=mix(vec3(1.,.55,.2),vec3(.78,.86,1.),step(.82,fract(rnd*57.)))
        *evening*evening*r.x*r.y*step(rnd,.4)*(.08+3.*min(shade,.33))*(.6+.9*fract(rnd*31.));
    }`,
        ],
      );
  };
  function towerBlock(x: number, z: number, n: number, w: number) {
    const tier = Math.abs(Math.floor(x * 17 + z)) % 4;
    const paint = [0xe6dbca, 0xc5ccce, 0xd4bfb5, 0xfff7e8][tier];
    fortRoofs.tower(x, z, w, n * 34, tier);
    for (let i = 0; i < n; i++) {
      put(cube, highrise, paint, x, i * 34 + 17, z, w, 34, w);
      if (tier < 2) {
        for (let j = 0; j < 5; j++) {
          const floor = (i * 11 + 1 + 2 * j) * STOREY;
          box(x, floor, z, w + 0.91, 0.43, w + 0.91, 0xcfc3ae);
          box(x, floor - 0.43, z, w + 0.19, 0.47, w + 0.19, 0x4a4842);
        }
      }
    }
    const s = tier % 2 ? -1 : 1;
    box(
      x + s * w * 0.46,
      n * 17 + 1.25,
      z - w * 0.19,
      w * 0.16,
      n * 34 + 2.5,
      w * 0.28,
      0x948c83,
    );
    if (tier === 2) {
      for (let i = 0; i < 4; i++)
        box(
          x - w * 0.39 + i * w * 0.26,
          n * 17,
          z,
          w * 0.043,
          n * 34 + 1.9,
          w + 0.7,
          0xc3bba8,
        );
    }
    if (tier === 3) {
      put(cube, highrise, paint, x, n * 34 + 5, z, w * 0.76, 10, w * 0.75);
      box(x, n * 34 + 10.5, z, w * 0.81, 0.83, w * 0.8, 0xb1aea6);
    }
    box(x, n * 34, z, w + 0.48, 0.8, w + 0.48, 0xd6cebc);
    box(x, n * 34 + 1.8, z, w * 0.65, 3.35, w * 0.68, 0x94938e);
  }
  for (let i = 0; i < 66; i++) {
    const site = Math.floor(i / 2);
    const x = (site % 11) * 30 + 8 + rand() * 7,
      z =
        (i % 2 ? -1 : 1) *
        (FRONT.z + 35 + Math.floor(site / 11) * 36 + rand() * 11),
      h = rand() * 88 + 25;
    if (open) continue; // the real skyline is out there
    if (z < 0 && x < FRONT.x - 48)
      put(cube, highrise, 0xffffff, x, 11, z, 21, 22, 21);
    else towerBlock(x, z, Math.ceil(h / 34), 21);
  }
  for (const j of ROWS) {
    towerBlock(35, j * 84 + 47, j % 2 ? 2 : 1, 9);
    towerBlock(108, j * 84 + 48, j % 3 ? 2 : 3, 10);
    if (!open) towerBlock(FRONT.x + 37, j * 84 + 51, 2, 32);
  }
  // Promenade and seawall
  for (const side of [-1, 1])
    box(-10.6, 0.066, (side * FORT.z1) / 2, 5.3, 0.13, FORT.z1, 0xd0bfa5);
  {
    const [from, to] = SEAWALL;
    box(-13, 0.42, (from + to) / 2, 0.62, 0.84, to - from, 0x94877a);
    box(-13, 0.88, (from + to) / 2, 0.75, 0.12, to - from, 0xe3d4b8);
  }
  for (let z = 0.5 - FORT.z1; z < FORT.z1; z++) {
    box(-8, 0.099, z, 0.32, 0.2, 1, Math.floor(z) % 2 ? 0x222227 : 0xffbd33);
    box(-10.53, 0.135, z, 4.8, 0.009, 0.019, 0x92877b);
  }
  // Layered coconut fronds
  const frond = palmFrond();
  const green = new T.MeshStandardMaterial({
    map: leaf,
    side: T.DoubleSide,
    alphaTest: 0.32,
    roughness: 0.8,
  });
  windMaterial(green);
  const trunk = new T.CylinderGeometry(0.124, 0.21, 1, 12, 30);
  const trunkPos = trunk.attributes.position;
  for (let i = 0; i < trunkPos.count; i++) {
    const t = trunkPos.getY(i) + 0.5;
    trunkPos.setX(i, trunkPos.getX(i) + 0.78 * t * t);
  }
  trunk.computeVertexNormals();
  palmBark.wrapT = T.RepeatWrapping;
  palmBark.repeat.y = 5.5;
  const bark = new T.MeshStandardMaterial({
    map: palmBark,
    bumpMap: palmBark,
    bumpScale: 0.035,
    roughness: 0.94,
  });
  function palm(x: number, z: number) {
    const h = 4.65 + rand() * 3.6;
    const bend = rand() * Math.PI * 2;
    const shape = { w: 0.42, d: 0.42, h, yaw: bend };
    yard.declare("palm", x, z, shape, () => drawPalm(x, z, h, bend));
  }
  function drawPalm(x: number, z: number, h: number, bend: number) {
    posts.push([x, z]);
    put(trunk, bark, 0xe1d5c4, x, h / 2, z, 1, h, 1, bend);
    const crownX = x + 0.78 * Math.cos(bend),
      crownZ = z - 0.78 * Math.sin(bend);
    for (let i = 0; i < 21; i++) {
      const l = 2.8 + rand() * 1.9;
      put(
        frond,
        green,
        [0xb3c6a4, 0x94ab8c, 0xeee5c9, 0xb6c397][i % 4],
        crownX,
        h - 0.07,
        crownZ,
        1.45,
        1.35,
        l,
        new T.Quaternion().setFromEuler(
          new T.Euler(
            (i / 21 - 0.61) * 1.38,
            i * 2.4,
            rand() * 0.5 - 0.25,
            "YXZ",
          ),
        ),
      );
    }
  }
  for (let z = -197; z < FORT.z1; z += 14) {
    palm(-9.23, z);
    if (Math.abs(z % 84) > 10 && Math.abs(z % 84) < 74) palm(8.8, z + 1);
  }
  const bulb = new T.MeshStandardMaterial({ emissive: 0xffcf87 });
  bulb.onBeforeCompile = (shader) => {
    shader.uniforms.evening = evening;
    shader.fragmentShader =
      "uniform float evening;\n" +
      patchShader(shader.fragmentShader, [
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance*=4.*evening;",
      ]);
  };
  const lit: [T.Matrix4, Prop | null][] = [];
  function streetLamp({ x, z, arm: [u, v] }: FortLamp) {
    const shape = { w: 0.26, d: 0.26, h: 7.8 };
    const prop = yard.declare("fortLamp", x, z, shape, () => {
      const a = x + 2 * u,
        b = z + 2 * v,
        [w, d] = u ? [1, 0.39] : [0.39, 1];
      posts.push([x, z]);
      beam(new V(x, 0, z), new V(x, 7, z), 0.132, 0x464747);
      beam(new V(x, 6.98, z), new V(a, 7.76, b), 0.1, 0x555453);
      box(a, 7.73, b, w, 0.16, d, 0x31363a);
      put(cube, bulb, 0xffedbc, a, 7.63, b, 0.83 * w, 0.04, 0.82 * d);
    });
    lit.push([
      placeGlow(new T.Matrix4(), x, 0, z, Math.atan2(u, v)),
      prop ?? null,
    ]);
  }
  avenueLamps().forEach(streetLamp);
  // Direction boards and suspended cables on the market side
  function sign(lines: string[]) {
    const map = canvas(1024, (c) => {
      c.fillStyle = "#045760";
      c.fillRect(0, 0, 1024, 1024);
      c.strokeStyle = "#fff";
      c.lineWidth = 12;
      c.strokeRect(14, 25, 996, 974);
      c.fillStyle = "#fff";
      c.font = "bold 132px Arial";
      c.fillText(lines[0], 64, 378, 735);
      c.font = "bold 144px Arial";
      c.fillText(lines[1], 64, 799, 735);
      c.lineWidth = 24;
      c.beginPath();
      c.moveTo(898, 805);
      c.lineTo(898, 212);
      c.lineTo(817, 395);
      c.moveTo(898, 212);
      c.lineTo(977, 395);
      c.stroke();
    });
    map.anisotropy = 8;
    return new T.MeshStandardMaterial({
      map,
      color: 0xd8d4ce,
      bumpMap: map,
      bumpScale: 0.027,
    });
  }
  const signs = [
    sign(["बांद्रा", "BANDRA"]),
    sign(["वरळी", "WORLI"]),
    sign(["दादर", "DADAR"]),
  ];
  for (const i of ROWS) {
    const z = i * 84 + 11;
    yard.declare("gantry", 8.3, z, { w: 0.2, d: 0.2, h: 6.2 }, () => {
      beam(new V(8.3, 0, z), new V(8.3, 6, z), 0.18, 0x343b40);
      beam(new V(8.3, 5.65, z), new V(4.37, 5.65, z), 0.12, 0x333b40);
      box(6.24, 5.33, z, 3.72, 1.64, 0.12, 0x484d4b);
      put(
        plane,
        signs[(i + 3) % 3],
        0xffffff,
        6.24,
        5.33,
        z + 0.068,
        3.7,
        1.63,
        1,
      );
    });
    for (let n = 0; n < 3; n++) {
      const b = z + 5 + n * 21;
      beam(new V(8.22, 0, b), new V(8.22, 7.25, b), 0.126, 0x4a4846);
      box(8.22, 7, b, 1.06, 0.083, 0.083, 0x3c3532);
      for (let wire = 0; wire < 3; wire++)
        cables.push({
          a: [7.85 + wire * 0.36, 7.04, b],
          b: [7.85 + wire * 0.36, 7.04, b + 21],
          r: 0.011,
          sag: 1 + wire * 0.18,
        });
    }
    for (let k = 0; k < 3; k++) {
      const b = z + k * 18 + 6;
      const shape = { w: 0.54, d: 2, h: 0.98, y: 0.131 };
      yard.declare("bench", -11.789, b, shape, () => {
        for (let s of [-1, 1]) {
          box(-11.8, 0.315, b + s * 0.79, 0.51, 0.43, 0.11, 0x383933);
          box(-12, 0.66, b + s * 0.79, 0.07, 0.9, 0.08, 0x353939);
        }
        for (let u = 0; u < 4; u++)
          box(-12 + u * 0.14, 0.56, b, 0.117, 0.087, 2, 0x874625);
        for (let u = 0; u < 3; u++)
          box(-12, 0.77 + u * 0.14, b, 0.065, 0.112, 2, 0x834529);
      });
    }
  }
  tieSolids(yard.props);
  if (art) {
    const trees = marketStreet({
      box,
      beam,
      put,
      base,
      plane,
      shade,
      posts,
      art,
      declare: yard.declare,
    });
    await plantTrees(trees.concat(gardenTrees), put, {
      posts,
      declare: yard.declare,
    });
    streetDress({
      put,
      beam,
      base,
      plane,
      shade,
      posts,
      art,
      frontage,
      staticBikes,
      cables,
      declare: yard.declare,
    });
  }
  moreLamps(posts).forEach(streetLamp);
  if (art)
    fortStands({
      put,
      base,
      plane,
      shade,
      print: art.print,
      posts,
      props: yard.props,
      declare: yard.declare,
    });
  const glow = new T.InstancedMesh(
    glowGeometry(0, 7.62, 2),
    glowMaterial,
    lit.length,
  );
  lit.forEach(([m], i) => glow.setMatrixAt(i, m));
  ownInstances(
    glow,
    lit.map(([, prop]) => prop),
  );
  glow.name = "FortLampGlow";
  scene.add(glow);
  for (const { geo, mat, items } of groups.values()) {
    // Split dense batches (including the few, detailed trees) so shadow
    // and reflection cameras can skip geometry on distant blocks.
    const split =
      items.length >= 420 ||
      geo.attributes.position.count * items.length > 24000;
    const cells = new Map<number, Batch["items"]>();
    for (const item of items) {
      const e = item[0].elements;
      const key = !split
        ? 0
        : Math.floor((e[12] + 10) / 84) + 20 * Math.floor(e[14] / 84);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(item);
    }
    for (const cell of cells.values()) {
      const mesh = new T.InstancedMesh(geo, mat, cell.length);
      cell.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c);
      });
      ownInstances(
        mesh,
        cell.map((item) => item[2]),
      );
      if (geo.userData.prop) mesh.userData.prop = geo.userData.prop;
      if (geo.attributes.flex) mesh.customDepthMaterial = windDepth;
      // What is on a roof only shades that roof, which the street cannot see.
      mesh.castShadow = geo !== plane && !terraces.includes(geo);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
  if (cables.length)
    scene.add(
      createCableMesh(
        cables,
        new T.MeshStandardMaterial({
          color: 0x222120,
          roughness: 0.6,
          side: T.DoubleSide,
        }),
      ),
    );
  return sun;
}
