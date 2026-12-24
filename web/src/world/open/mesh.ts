// Meshes for the streamed map. One kit holds the shared materials and
// geometry; build() turns a decoded tile into a group, retire() frees it.
import { JUHU_SURF, WORLI_ROAD } from "./surf.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import { DISPLAY_SHADER } from "../shop-displays.ts";
import { SHOP_BAYS, washOf } from "../storefronts.ts";
import { SAND_PRINTS } from "../../render/sand.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  CELL,
  CELLS,
  COVER,
  FOOTPATH,
  FORT,
  RANGE,
  STYLE,
  TILE,
} from "./geo.ts";
import { coverAt, groundAt, heightAt } from "./tile.ts";
import { KERB } from "./streets.ts";
import { FADE_GLSL, WEATHER_GLSL } from "../../render/weathering.ts";
import { shineThrough } from "../../render/leaf-light.ts";
import { windDepth, windMaterial, windTime } from "../../render/breeze.ts";
import { createGroundCover } from "./groundcover.ts";
import { reduceScenery } from "../../render/culling.ts";
import { hideBehind } from "../../render/occlusion.ts";
import {
  createFacades,
  FACADE,
  SHED_ROOFS,
  SHED_WALLS,
  shopLook,
} from "./facades.ts";
import {
  ATLAS,
  DEEPEST,
  HOME,
  PANEL,
  RELIEF,
  ROOM,
  SHACK,
  SHEET,
  TOWER,
  roomWalls,
} from "./facade-relief.ts";
import { createSkyline, skylineShader } from "./skyline-mesh.ts";
import { createDetails, detailShader, hipped } from "./details.ts";
import { createMonuments, monumentShader, workshop } from "./monuments.ts";
import { VEHICLES, grime, railwayOf, vehicleOf } from "./rail-net-mesh.ts";
import { netIn } from "./rail-net.ts";
import { CRAFT } from "./light-aircraft.ts";
import { parkedIn, type Parked } from "./juhu-airfield.ts";
import { tarmacOf } from "./juhu-mesh.ts";
import { createFlock } from "./flamingos.ts";
import { createFlora } from "./flora.ts";
import { createFauna } from "./fauna.ts";
import { createPlumes } from "./plumes.ts";
import { createGulls } from "./gulls.ts";
import { createWaterLife } from "./water-models.ts";
import { LANDMARKS } from "./landmarks.ts";
import { POLE, seeThrough } from "../../render/see-through.ts";
import {
  glowGeometry,
  glowMaterial,
  placeGlow,
} from "../../render/lamp-glow.ts";
import { PARAPET_TOP } from "./decks.ts";
import { drawSignal, lampColors, signalShapes } from "../signal-post.ts";
import { SIGNAL_LIGHTS } from "../signal-cycle.ts";
import { across, paving } from "./road-mesh.ts";
import { CAST, moulding } from "./deck-mesh.ts";
import { finish } from "./steps.ts";
import type { Steps } from "./steps.ts";
import { MODELS } from "./wires.ts";
import { poleModels } from "./pole-mesh.ts";
import {
  cableGeometry,
  cableLook,
  cableMesh,
} from "../../districts/sealink-cables.ts";
import { whiten } from "../../render/shared-shaders.ts";
import { patchShader, type Edit } from "../../render/patch-shader.ts";
import { ownInstances } from "../../physics/props.ts";
import { hideBroken } from "../../render/owned.ts";
import type { Streets, Tile, Tree } from "../../types/open-world.ts";
import type { Prop } from "../../physics/props.ts";
import type { Shelf } from "../../physics/shelves.ts";

type TextureName =
  | "relief"
  | "asphalt"
  | "facade"
  | "neighbourhoods"
  | "neighbourhoods2"
  | "tower"
  | "sprays"
  | "frond"
  | "groundcover"
  | "floor"
  | "print"
  | "districts"
  | "frontages"
  | "displays"
  | "hoardings"
  | "boards";
export interface KitOptions {
  textures: Record<TextureName, T.Texture> & {
    wear?: T.Texture;
    bark?: T.Texture;
  };
  streets: Streets;
  seaMaterial: T.ShaderMaterial;
  low?: boolean;
  /** s, for the traffic lights. */
  clock?: T.IUniform<number>;
}

const BLOCK = 4; // tiles along a block of distant ground
const SUNK = 3; // buildings continue below ground on slopes
const PLAIN = 6; // roof structures: one past the last STYLE
const SKIRT: Record<number, number> = { 1: 1.5, 2: 4, 8: 14 }; // drop below the edge, by grid step

// Linear RGB of each ground cover.
const GROUND: Record<number, Vec3> = {
  [COVER.sea]: [0.12, 0.11, 0.085],
  [COVER.urban]: [0.25, 0.215, 0.17],
  [COVER.forest]: [0.075, 0.1, 0.035],
  [COVER.park]: [0.12, 0.17, 0.055],
  [COVER.mangrove]: [0.085, 0.1, 0.05],
  [COVER.lake]: [0.1, 0.09, 0.06],
  [COVER.beach]: [0.5, 0.41, 0.28],
  // Grass round the tarmac, which juhu-mesh.ts lays.
  [COVER.runway]: [0.13, 0.155, 0.06],
  [COVER.rail]: [0.15, 0.13, 0.115],
};

const indices = new Map<number, T.BufferAttribute>();
/** Triangles of an n x n cell patch followed by its four skirts. */
function patchIndex(n: number) {
  if (indices.has(n)) return indices.get(n);
  const side = n + 1,
    list = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * side + i,
        b = a + 1,
        c = a + side,
        d = c + 1;
      list.push(a, c, b, b, c, d);
    }
  let at = side * side;
  const edge = (from: number, stride: number) => {
    for (let k = 0; k < n; k++) {
      const a = from + k * stride,
        b = a + stride,
        c = at + k,
        d = c + 1;
      // Both faces: a skirt is seen from whichever side has the gap.
      list.push(a, b, c, b, d, c, a, c, b, b, c, d);
    }
    at += side;
  };
  edge(0, 1);
  edge(side * n, 1);
  edge(0, side);
  edge(n, side);
  const index = new T.BufferAttribute(new Uint16Array(list), 1);
  indices.set(n, index);
  return index;
}

/**
 * Ground patch of n x n cells. height(i, j) also answers one step outside the
 * patch, so normals match across tile edges.
 */
function patch(
  n: number,
  spacing: number,
  height: (i: number, j: number) => number,
  cover: (i: number, j: number) => number,
  drop: number,
) {
  const side = n + 1,
    count = side * side + side * 4,
    position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    color = new Float32Array(count * 3);
  for (let j = 0, k = 0; j < side; j++)
    for (let i = 0; i < side; i++, k += 3) {
      position[k] = i * spacing;
      position[k + 1] = height(i, j);
      position[k + 2] = j * spacing;
      const dx = (height(i - 1, j) - height(i + 1, j)) / (2 * spacing),
        dz = (height(i, j - 1) - height(i, j + 1)) / (2 * spacing),
        l = Math.hypot(dx, 1, dz);
      normal[k] = dx / l;
      normal[k + 1] = 1 / l;
      normal[k + 2] = dz / l;
      const c = cover(i, j),
        tint = GROUND[c],
        // Bare rock and laterite show through on the steeper hillsides.
        bare =
          c === COVER.forest
            ? Math.min(0.75, Math.max(0, 5.5 * (1 - 1 / l) - 0.12))
            : 0;
      color[k] = tint[0] + (0.23 - tint[0]) * bare;
      color[k + 1] = tint[1] + (0.165 - tint[1]) * bare;
      color[k + 2] = tint[2] + (0.105 - tint[2]) * bare;
    }
  let at = side * side * 3;
  const edge = (from: number, stride: number) => {
    for (let k = 0; k < side; k++, at += 3) {
      const v = (from + k * stride) * 3;
      for (let q = 0; q < 3; q++) {
        position[at + q] = position[v + q];
        normal[at + q] = normal[v + q];
        color[at + q] = color[v + q];
      }
      position[at + 1] -= drop;
    }
  };
  edge(0, 1);
  edge(side * n, 1);
  edge(0, side);
  edge(n, side);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("normal", new T.BufferAttribute(normal, 3));
  g.setAttribute("color", new T.BufferAttribute(color, 3));
  g.setIndex(patchIndex(n)!);
  return g;
}

// Patch a standard material's shader: `vertex` runs after the position is
// known, `color` replaces the diffuse colour, `rough` adjusts roughness.
function shade(
  material: T.MeshStandardMaterial,
  name: string,
  {
    pars = "",
    vertex,
    head = "",
    color,
    rough = "",
    normal = "",
  }: {
    pars?: string;
    vertex: string;
    head?: string;
    color: string;
    rough?: string;
    normal?: string;
  },
  uniforms: Record<string, T.IUniform>,
  edits: () => Edit[] = () => [],
) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader =
      pars +
      "\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" + vertex,
      ]);
    s.fragmentShader =
      head +
      "\n" +
      patchShader(
        s.fragmentShader,
        ["#include <color_fragment>", "{" + color + "}"],
        [
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\n" + rough,
        ],
      );
    s.fragmentShader = patchShader(s.fragmentShader, ...edits());
    if (normal)
      s.fragmentShader = patchShader(s.fragmentShader, [
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\n" + normal,
      ]);
  };
  material.customProgramCacheKey = () => "open-" + name;
  return material;
}

export const NOISE = `
float oHash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float oNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(oHash(i),oHash(i+vec2(1,0)),f.x),mix(oHash(i+vec2(0,1)),oHash(i+1.),f.x),f.y);}`;

// One cell per shop. Use derivatives from before wrapping, so mipmaps do
// not blur at a bay boundary or sample the sign in the next cell.
const FRONTAGES = `
uniform sampler2D fronts;
vec3 oFront(float id,vec2 uv,vec2 dx,vec2 dy){
  vec2 cell=vec2(mod(id,4.),3.-floor(id*.25));
  return textureGrad(fronts,(cell+.012+.976*uv)*.25,dx*.244,dy*.244).rgb;
}`;

// The openings in the facade photographs have depth. facade-relief.png holds
// how far back each point stands and how far the edge of its opening is, so
// the sight line can take steps that never pass through a wall. Positions are in
// photographs, across and up; what lies between them is in metres.
const EVEN = [0.25, 0.5, 0.75, 2];
/** GLSL that puts the dividing walls of `photo` in `at`, four at the most. */
const ROOM_WALLS = Object.entries(RELIEF)
  .map(([id, relief]) => {
    const at = [...roomWalls(relief).map((x) => x / 1000), 2, 2, 2].slice(0, 4);
    if (at.every((x, i) => Math.abs(x - EVEN[i]!) < 0.03)) return "";
    return `if(photo==${id}.)at=vec4(${at.map((x) => x.toFixed(3))});`;
  })
  .join("");
const OPENINGS_GLSL = `
uniform sampler2D reliefMap;
// The photograph and how far it is shifted up, the metres and the storeys that
// it shows, and the place in it that is seen.
vec2 oPhoto=vec2(-1.,0.);vec3 oShows=vec3(${PANEL.wide.toFixed(1)},${PANEL.high.toFixed(1)},3.);vec2 oSeen;
vec3 oOpening(vec2 q,float lod){
  const float pad=4./256.;
  vec2 panel=pad+(1.-2.*pad)*fract(q+vec2(0.,oPhoto.y));
  vec2 cell=vec2(mod(oPhoto.x,${ATLAS.columns}.),${ATLAS.rows - 1}.-floor((oPhoto.x+.5)/${ATLAS.columns}.));
  return textureLod(reliefMap,(cell+panel)/vec2(${ATLAS.columns}.,${ATLAS.rows}.),lod).rgb;
}`;
const RELIEF_GLSL = `
float oIn=0.,oSky=1.,oFloor=0.,oDepthOf=0.,oLod=0.;vec2 oPerMetre;
vec3 oStanding(vec2 q){
  return oOpening(q,oLod)*vec3(${DEEPEST.toFixed(3)}*oDepthOf,${ROOM.toFixed(1)},1.);
}
vec2 oLook(vec2 q,vec2 slant){
  // Along a wall seen edge on there is nothing to make out.
  slant*=min(1.,7./length(slant));
  vec2 go=slant*oPerMetre;
  float lean=length(go*oShows.xy);
  vec3 here=oStanding(q);
  for(int i=0;i<7&&here.x>oIn+.004;i++){
    oIn=min(here.x,oIn+(here.y+.006)/max(lean,.001));
    here=oStanding(q+go*oIn);
  }
  oSky=here.z;
  q+=go*oIn;
  // The sides of the tower's balconies are of the pier or slab next to them.
  // The edge itself is ragged in the photograph.
  if(oPhoto.x>${TOWER - 1}.5&&oIn>.04&&(here.y<.07||here.x>oIn+.05)){
    // Looking down on one, that is its floor.
    if(go.y<0.&&oStanding(q+vec2(go.x*.1/max(lean,.001),.07*oPerMetre.y)).x>.6*oIn)oFloor=1.;
    q+=go*.14/max(lean,.001);
    oSky=1.-.75*oIn;
  }
  return q;
}
// Whether the sun gets in past the edges of the opening. It has no sharper
// an edge than the depth map.
float oSun(vec3 out_,vec3 sun){
  vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz;
  float rise=dot(sun,out_);
  if(rise<.02)return 1.;
  vec2 go=vec2(dot(sun,normalize(cross(up,out_))),dot(sun,up))/rise;
  go*=oPerMetre*oIn*min(1.,6./length(go));
  float lit=1.;
  for(int i=1;i<4;i++){
    float t=float(i)*.3-.2;
    lit=min(lit,1.-smoothstep(.0,.05,oIn*(1.-t)-oStanding(oSeen+go*t).x-.02));
  }
  return lit;
}`;

/** A list of colours as light, for GLSL. */
const lights = (name: string, colours: number[]) =>
  `const vec3 ${name}[${colours.length}]=vec3[](${colours
    .map((hex) => {
      const { r, g, b } = new T.Color(hex);
      return `vec3(${[r, g, b].map((c) => c.toFixed(3))})`;
    })
    .join()});`;
// Corrugated sheet, a strip of steel windows in each bay under the eaves, and
// a masonry foot. Tall sheds have a second row of windows.
const SHEDS_GLSL = `${lights("oShedWalls", SHED_WALLS)}${lights("oShedRoofs", SHED_ROOFS)}
vec3 oSheeting(vec3 skin,float u,float v,float seed,float fp,out float rib){
  vec2 sheet=floor(vec2(u/.92,v/2.7));
  float own=oHash(sheet+seed*57.),down=fract(v/2.7);
  float fine=1.-smoothstep(.03,.13,fp);
  rib=mix(.5,.5+.5*cos(u*41.888),fine);
  skin*=.84+.3*own;
  // Some have been replaced, others should be.
  skin=mix(skin,vec3(.4,.41,.4),.8*step(.94,own));
  float run=oNoise(vec2(u*2.7,v*.23)+seed*70.)*.62+oNoise(vec2(u*11.,v*.9)+seed*9.)*.38;
  float rust=smoothstep(.6,.86,run+.17*down*down+.3*step(own,.03));
  skin=mix(skin,vec3(.17,.075,.035)*(.7+.6*own),.8*rust);
  skin*=.74+.42*rib;
  float seam=smoothstep(.965,.985,down)+.6*step(fract(u/.92),.03);
  return skin*(1.-.42*fine*min(1.,seam));
}`;

/** GLSL that moves `q`, a place in a photograph, to what is seen there. */
const lookIn = (
  low: boolean,
  when: string,
  photo: string,
  perMetre: string,
) => `
          if(!roof&&${when})oPhoto=${photo};
          ${
            low
              ? ""
              : `if(oPhoto.x>=0.&&fp<.13){
            oDepthOf=1.-smoothstep(.06,.13,fp);
            oPerMetre=${perMetre};
            oLod=clamp(log2(fp*12.),0.,2.);
            q=oLook(q,vec2(dot(vRay.xz,vec2(vSide.z,-vSide.x)),vRay.y)/max(-dot(vRay,vSide),.001));
          }`
          }
          oSeen=q;`;

function materials(
  {
    asphalt,
    facade,
    neighbourhoods,
    neighbourhoods2,
    relief,
    tower,
    sprays,
    frond,
    floor,
    print,
    districts,
    frontages,
    displays,
    hoardings,
    boards,
    wear,
    bark: barkMap,
  }: KitOptions["textures"],
  evening: T.IUniform<number>,
  wetness: T.IUniform<number>,
  low: boolean,
) {
  const maps = {
    wearMap: { value: wear ?? null },
    asphaltMap: { value: asphalt },
    floorMap: { value: floor },
    streetPrint: { value: print },
    districtMap: { value: districts },
    facadeMap: { value: facade },
    neighbourhoodMap: { value: neighbourhoods },
    neighbourhoodMap2: { value: neighbourhoods2 },
    reliefMap: { value: relief },
    towerMap: { value: tower },
    fronts: { value: frontages },
    displays: { value: displays },
  };
  const world = `vAt=(modelMatrix*vec4(transformed,1.)).xyz;`;
  // Interpolate courtyard distances on the ground itself so paving follows
  // the same slopes and tile seams as the player, including the overview.
  const paving: Record<string, number> = {
    planetarium: 1,
    basilica: 2,
    tower: 3,
    pagoda: 4,
    antilia: 4,
    kanheri: 5,
    bandraStation: 6,
  };
  const courts = LANDMARKS.filter((s) => paving[s.id])
    .map((s) => {
      return `{
      vec2 offset=vAt.xz-vec2(${s.x.toFixed(3)},${s.z.toFixed(3)});
      if(dot(offset,offset)<65536.){
        vec2 axis=vec2(${Math.sin(s.sight.yaw).toFixed(6)},${Math.cos(s.sight.yaw).toFixed(6)});
        vPaving=${paving[s.id]}.;
        vCourt=vec4(dot(offset,vec2(axis.y,-axis.x)),dot(offset,axis),${s.yard.toFixed(1)},${s.approach.toFixed(2)});
      }
    }`;
    })
    .join("\n");
  const ground = shade(
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    "ground",
    {
      pars: "varying vec3 vAt;varying vec4 vCourt;varying float vPaving;",
      vertex: world + "vCourt=vec4(0.);vPaving=0.;" + courts,
      head: `uniform sampler2D asphaltMap,floorMap;varying vec3 vAt;varying vec4 vCourt;varying float vPaving;${NOISE}${SAND_PRINTS}${JUHU_SURF}uniform float windTime;float wetFilm;vec2 sandSlope;`,
      color: `
        vec3 base=vColor.rgb;
        float grain=texture2D(asphaltMap,vAt.xz/3.1).g;
        float patches=oNoise(vAt.xz*.045)*.6+oNoise(vAt.xz*.21)*.4;
        float green=smoothstep(.005,.05,base.g-base.r);
        base*=mix(.72+1.5*grain,.55+.9*patches+.9*grain,green);
        // Dry grass between the trees, trodden earth between the buildings.
        float litter=oNoise(vAt.xz*1.45);
        base=mix(base,base*vec3(1.9,1.27,.7),green*smoothstep(.4,.8,patches+.18*litter));
        base*=mix(1.,.46+.55*litter+1.85*grain,green);
        // Leaf litter follows the ground, breaking up the light and shade
        // under the canopy. Shift the pattern gently to hide the repeat.
        vec3 leaves=texture2D(floorMap,vAt.xz*.22+patches*.43).rgb;
        float wood=smoothstep(.001,.018,vColor.g-vColor.r);
        vec3 soil=leaves*vec3(.78,1.12,.81)*(.56+.87*patches+.34*litter);
        base=mix(base,soil,wood*.76);
        // Open plots: cracked paving, dust, and weeds where nobody walks.
        float plot=(1.-green)*step(.16,vColor.r)*step(vColor.r,.3);
        float tread=oNoise(vAt.xz*.083+41.),fp=fwidth(vAt.x)+fwidth(vAt.z);
        vec2 slab=abs(fract(vAt.xz/1.9)-.5);
        float joint=smoothstep(.475,.495,max(slab.x,slab.y))*(1.-smoothstep(.05,.3,fp));
        vec3 paved=vec3(.27,.245,.21)*(.8+.5*grain)*(1.-.35*joint)*(.86+.28*oHash(floor(vAt.xz/1.9)));
        vec3 weeds=vec3(.13,.16,.06)*(.55+1.4*grain);
        vec3 dust=vec3(.31,.235,.155)*(.7+.8*grain);
        // Beside a railway: spilt ballast, oil and scrub that nobody cuts.
        float verge=(1.-green)*smoothstep(.1,.125,vColor.r)*(1.-smoothstep(.152,.17,vColor.r));
        vec3 scree=vec3(.2,.168,.135)*(.45+1.3*grain)*(.75+.5*oHash(floor(vAt.xz*5.)));
        scree=mix(scree,vec3(.115,.15,.05)*(.5+1.5*grain),smoothstep(.4,.62,patches+.22*litter-.05));
        base=mix(base,scree,verge);
        vec3 yard=mix(dust,weeds,smoothstep(.43,.69,patches+.45*grain));
        yard*=.59+1.6*grain+.41*litter;
        yard=mix(yard,paved,smoothstep(.46,.54,tread));
        base=mix(base*mix(1.,.82+.36*patches,1.-green),yard,plot);
        // Blades, twigs and pebbles, and tussocks wide enough to see from
        // further off, both over their own average so the colour stays. The
        // woods have their litter already, and paving and sand have neither.
        float rough_=step(vColor.r,.37)*(1.-wood*(1.-plot))*(1.-plot*smoothstep(.46,.54,tread));
        vec3 strewn=leaves/(textureLod(floorMap,vAt.xz*.22,8.).rgb+.01);
        float tussock=texture2D(asphaltMap,vAt.zx*.043+patches*.2).g/(textureLod(asphaltMap,vAt.zx,9.).g+.004);
        base*=mix(vec3(1.),clamp(strewn,.3,2.2)*mix(1.,clamp(tussock,.5,1.6),.55),.75*rough_);
        wetFilm=0.;
        sandSlope=vec2(0.);
        // The wet strip reflects the sky. Higher up, let the low sun
        // catch the rims of the footprints and wind-blown ridges.
        if(vColor.r>.37){
          float dry=smoothstep(-1.29,.26,vAt.y+.17*(patches-.5));
          float closeSand=1.-smoothstep(.06,.24,fp);
          float ridge=sin(vAt.x*21.+vAt.z*4.+7.*litter+4.*oNoise(vAt.xz*3.));
          base*=vec3(1.,.92,.79)*mix(.53,1.,dry)*(.78+1.34*grain);
          wetFilm=.64*pow(1.-dry,2.);
          if(closeSand>0.){
            vec3 foot=footprints(vAt.xz)*closeSand*dry;
            base*=1.+clamp(.75*foot.x,-.57,.24);
            sandSlope=-foot.yz*.046+vec2(.071,.015)*ridge*closeSand*dry;
            // Paired ruts turn in towards the parasols, with a raised
            // lip either side of each wheel and patches scuffed away.
            vec2 beach=beachFrame(vAt.xz);
            if(abs(beach.y)<39. && abs(beach.x)<8.){
              float centre=beach.x+1.65+1.35*sin(.18*beach.y)-.005*beach.y*beach.y;
              float rut=abs(centre)-.54+.023*(litter-.5);
              float trace=closeSand*smoothstep(.19,.67,litter+.15*grain)
                *(1.-smoothstep(29.,39.,abs(beach.y)));
              float groove=exp(-rut*rut*284.);
              base*=1.-.34*trace*groove;
              sandSlope-=vec2(.95,-.305)*sign(centre)*rut*groove*trace*9.;
            }
          }
        }
        // The beach cover blends into sea-bed colours at the last row
        // of terrain vertices. Follow the actual height through that blend.
        if(vAt.y<-.52){
          vec2 beach=beachFrame(vAt.xz);
          if(abs(beach.y)<48. && abs(beach.x+20.)<10.){
            float reach=(1.-smoothstep(32.,48.,abs(beach.y)))*(1.-smoothstep(6.,10.,abs(beach.x+20.)));
            float phase=breakerPhase(vec2(-20.8,beach.y),windTime);
            float height=vAt.y-(${SEA_LEVEL})+.07*(litter-.5);
            float rim=height-.17-.141*cos(phase+.94);
            wetFilm=max(wetFilm,reach*(1.-smoothstep(.0,.42,rim)));
            float bubbles=oNoise(vAt.xz*5.-windTime*.74);
            float line=(1.-smoothstep(.009,.09,abs(rim)))*(.25+.69*bubbles);
            base=mix(base,vec3(.115,.15,.148),reach*(1.-smoothstep(-.09,.06,rim)));
            base=mix(base,vec3(.89,.87,.8),line*reach);
          }
        }
        if(vCourt.z>1. && vCourt.y<1.25*vCourt.w && abs(vCourt.x)<1.25*vCourt.z){
          float dist=length(vCourt.xy)/vCourt.z;
          float walk=abs(vCourt.x);
          float ends=smoothstep(0.,4.,vCourt.y)*(1.-smoothstep(vCourt.w+3.,vCourt.w+8.,vCourt.y));
          float path=ends*(1.-smoothstep(4.4,4.55,walk));
          vec2 q=vCourt.xy*vec2(1.45,1.9);
          float band=mix(step(.84,fract(dist*4.)),step(3.62,walk)*step(walk,4.07),path);
          vec3 tile;
          if(vPaving<1.5){
            q=vCourt.xy*1.32;
            float trim=step(2.26,walk)*step(walk,3.05);
            tile=mix(vec3(.43,.382,.33),vec3(.36,.194,.144),trim);
            if(vCourt.y>23.&&vCourt.y<28.){
              tile=mix(vec3(.082,.078,.074),vec3(.53,.49,.416),step(walk,1.96)*step(.47,fract(vCourt.y*1.6)));
            }
          }else if(vPaving<2.5){
            // Alternating stone diamonds inside the church border.
            q=vec2(q.x+q.y,q.x-q.y)*.62;
            tile=mix(vec3(.43,.38,.29),vec3(.26,.2,.16),mod(floor(q.x)+floor(q.y),2.));
            tile=mix(tile,vec3(.12,.08,.055),band);
          }else if(vPaving<3.5){
            // Large concrete panels and a painted apron edge.
            q=vCourt.xy*.27;
            float wet=path*smoothstep(.26,.68,patches*.48+litter*.52);
            wetFilm=max(wetFilm,wet);
            tile=mix(vec3(.124,.131,.151),vec3(.68,.42,.065),path*step(abs(walk-3.8),.085));
            tile*=1.-.42*wet;
            vec2 lamp=vec2(walk-4.7,mod(vCourt.y+2.,16.)-8.);
            tile+=wet*vec3(.69,.45,.23)*exp(-2.*lamp.x*lamp.x-.095*lamp.y*lamp.y);
          }else if(vPaving>5.5){
            // Fan out into a brick forecourt in front of the station.
            q=vCourt.xy*vec2(2.,3.5);
            q.x+=.5*mod(floor(q.y),2.);
            tile=mix(vec3(.31,.188,.126),vec3(.18,.126,.09),step(.84,fract(q.y/14.)));
            // Worn asphalt pull-in with a faded yellow edge and bay stripes.
            float apron=smoothstep(20.,20.23,vCourt.y)*(1.-smoothstep(46.,48.,vCourt.y));
            apron*=smoothstep(-2.64,-2.55,vCourt.x)*(1.-smoothstep(10.,10.5,vCourt.x));
            path=max(path,apron);
            float paint=max(step(abs(vCourt.x+2.29),.058),step(abs(mod(vCourt.y-21.,3.62)-.06),.051)*step(5.,walk));
            float centre=step(abs(vCourt.x-1.68),.064)*step(.48,fract(vCourt.y*.23));
            vec3 tar=texture2D(asphaltMap,vAt.xz/6.9).rgb*vec3(.82,.8,.77);
            tar*=(.55+.58*patches+.81*grain)*(.86+.23*litter);
            float track=abs(fract((vCourt.x-.2)*.58)-.5);
            tar*=.78+.22*smoothstep(.035,.16,track+.07*litter);
            tar+=vec3(.33,.319,.28)*centre*(.41+.57*patches);
            tile=mix(tile,mix(tar,vec3(.68,.442,.112),paint*(.42+.46*litter)),apron);
            q=mix(q,vec2(.5),apron);
          }else if(vPaving>4.5){
            // A trail of packed earth and worn flagstones, with ragged edges.
            float edge=walk+.7*litter+patches;
            // The path opens into a basalt apron right up to the loop pavement.
            float apron=smoothstep(31.,40.,vCourt.y);
            float width=mix(2.32,10.6,apron);
            float margin=width-walk-(1.-apron)*(.36*litter+.3*patches);
            path=smoothstep(0.,4.,vCourt.y)*(1.-smoothstep(53.,54.,vCourt.y))*smoothstep(-.16,.15,margin);
            // The paving continues sideways beneath both colonnades.
            dist=max(edge/16.7,abs(vCourt.y-12.)/5.8);
            q=vCourt.xy*vec2(1.33,1.67)+.08*litter;
            q.x+=.5*mod(floor(q.y),2.);
            tile=mix(dust,vec3(.29,.23,.164),smoothstep(.28,.78,patches));
            tile=mix(tile,vec3(.214,.178,.145),apron);
            float trim=step(.15,margin)*step(margin,.52);
            tile=mix(tile,vec3(.46,.33,.191),trim*.78);
          }else{
            // Rose inlays cross the square marble walk at each garden.
            q=vCourt.xy*.93;
            float crosswalk=abs(mod(vCourt.y,22.)-3.);
            float diamond=abs(walk+crosswalk-1.57);
            float inlay=max(step(abs(walk-3.34),.22),max(step(crosswalk,.21),step(diamond,.16)));
            tile=mix(vec3(.57,.48,.365),vec3(.31,.141,.096),inlay);
          }
          float seam=smoothstep(.45,.495,max(abs(fract(q.x)-.5),abs(fract(q.y)-.5)));
          tile*=(.74+.37*oHash(floor(q))+.6*grain)*(1.-.48*seam*(1.-smoothstep(.05,.4,fp)));
          if(vPaving<4.5)base=mix(base,weeds*(.58+.84*litter),ends*(1.-smoothstep(8.,10.,walk)));
          base=mix(base,tile,max(path,1.-smoothstep(1.08,1.16,dist)));
        }
        diffuseColor.rgb=base;`,
      rough: "roughnessFactor=mix(roughnessFactor,.16,wetFilm);",
      normal:
        "normal=normalize(normal+(viewMatrix*vec4(sandSlope.x,0.,sandSlope.y,0.)).xyz);",
    },
    { ...maps, windTime },
  );
  const road = shade(
    new T.MeshStandardMaterial({ roughness: 0.9 }),
    "road",
    {
      pars: "attribute vec4 lane;attribute vec2 crossings;varying vec2 vCross;varying vec4 vLane;varying vec3 vAt;",
      vertex:
        "vLane=lane;vCross=vec2(lane.y-crossings.x,crossings.y-lane.y);" +
        world,
      head: `uniform float wetness;uniform sampler2D asphaltMap,wearMap;varying vec2 vCross;varying vec4 vLane;varying vec3 vAt;${NOISE}
        ${WORLI_ROAD}
        float rPolish=0.;vec2 rSlope=vec2(0.);
        // A painted line centred on x = 0, w wide, filtered to the pixel.
        float oLine(float x,float w){float a=fwidth(x)+.012;
          return clamp((w*.5-abs(x))/a+.5,0.,1.)*min(1.,w/a);}`,
      color: `
        // Under a flyover the width carries how much of the middle is its own.
        float core=floor(vLane.z/100.+.001)/10.,half_=vLane.z-1000.*core;
        float a=abs(vLane.x),side_=a-core,s=vLane.y,fp=fwidth(s)+fwidth(vLane.x);
        // How far off the mouth of a side street is. Nothing that follows the
        // lanes may reach it: past there the ground is another street's.
        float open_=vLane.w;
        // Aggregate, from a photograph at two scales and angles so that no
        // stain in it repeats. Divided by its own blur, it keeps only the grain.
        vec2 at=vAt.xz,at2=mat2(.8,.6,-.6,.8)*at/4.3+.37;
        float mixed=smoothstep(.36,.64,oNoise(at*.23+31.));
        vec3 grain=mix(texture2D(asphaltMap,at/6.9).rgb/(textureLod(asphaltMap,at/6.9,6.).rgb+.012),
          texture2D(asphaltMap,at2).rgb/(textureLod(asphaltMap,at2,6.).rgb+.012),mixed);
        grain=mix(vec3(dot(grain,vec3(.34))),grain,.35);
        float fine=texture2D(asphaltMap,at*.46).g;
        float worn=oNoise(at*vec2(.11,.13)),streak=oNoise(vec2(vLane.x*2.3,s*.11)),
          blot=oNoise(at*.63+3.);
        // Sun-bleached bitumen, a little different from one stretch to the next.
        vec3 base=vec3(.182,.169,.15)*grain*(.7+.42*worn+.2*blot)*(.5+2.5*fine);
        float lanes=half_<5.9?1.:half_>10.&&core<.1?3.:2.,width=(half_-core-1.)/lanes;
        // Fort's streets are darker and smoother. Meet them without a seam.
        vec2 outside=max(vec2(0.),abs(at-vec2(${((FORT.x0 + FORT.x1) / 2).toFixed(1)},0.))-vec2(${((FORT.x1 - FORT.x0) / 2).toFixed(1)},${FORT.z1.toFixed(1)}));
        float gone=length(outside);
        float fort=1.-smoothstep(0.,70.,gone+30.*(worn-.5)*smoothstep(0.,30.,gone));
        base*=mix(vec3(1.),vec3(.85,.82,.8),fort);
        rPolish+=.12*fort;
        // Tyres polish two dark bands into each lane, and engines drip between
        // them. Both are lost where traffic turns.
        float within=(fract((side_-.35)/width)-.5)*width;
        float follow=smoothstep(.4,4.5,open_)*step(a,half_-.7)*smoothstep(.1,.5,side_);
        float track=smoothstep(.42,.05,abs(abs(within)-.78));
        base*=1.-.27*track*follow*(.45+.75*streak);
        base*=1.-.17*smoothstep(.36,.0,abs(within))*follow*smoothstep(.35,.8,streak);
        base*=1.-.13*(1.-follow)*smoothstep(.3,.8,oNoise(at*.34+7.))*step(open_,4.5);
        rPolish=.12*track*follow;
        // Trenches dug for pipes and filled again, square to the street, with a
        // line of tar round each.
        vec2 plot=vec2(vLane.x/3.1,s/12.7+floor(vLane.x/3.1)*.381),cell=floor(plot);
        float die=oHash(cell+half_),die2=oHash(cell.yx+17.3);
        vec2 size=vec2(.42+.9*die2,.8+3.6*fract(die*7.3));
        vec2 q=abs((fract(plot)-.5)*vec2(3.1,12.7)-(vec2(die2,fract(die*13.7))-.5)*(vec2(2.8,12.)-2.*size))-size;
        float edge=max(q.x,q.y)+.05*(fine-.3);
        float dug=step(.5,die)*smoothstep(2.,3.4,open_)*step(a,half_-.5)*(1.-smoothstep(.3,1.2,fp));
        float fill=dug*clamp(.5-edge/(fp+.004),0.,1.);
        float seal=dug*clamp((.028-abs(edge))/(fp+.004)+.5,0.,1.)*min(1.,.056/(fp+.004));
        base*=mix(vec3(1.),die2>.45?vec3(.6,.62,.66):vec3(1.3,1.26,1.2),fill);
        base*=1.-.62*seal;
        // Cracks and oil, scattered at an angle to the grid.
        vec2 harm=texture2D(wearMap,(at+vec2(.31,-.31)*at.yx)/17.3).rg;
        harm*=smoothstep(.3,.62,oNoise(at*.085+51.));
        base*=1.-.66*harm.r*(1.-.85*fill);
        base*=mix(vec3(1.),vec3(.45,.47,.51),harm.g*(.35+.65*(1.-track*follow)));
        rPolish+=.2*harm.g-.05*fill;
        // Slopes of the grain, to catch a low sun close by.
        vec2 tip=vec2(texture2D(asphaltMap,(at+vec2(.012,0.))*.46).g,texture2D(asphaltMap,(at+vec2(0.,.012))*.46).g);
        rSlope=(fine-tip)*1.5*(1.-smoothstep(.012,.06,fp))*step(a,half_);
        // Paint wears off the crown of the stones first.
        float paint=oLine(a-half_+.55,.13);
        float dash=smoothstep(0.,.25,abs(fract(s/9.)-.5)-.16)*step(fp,2.5)*step(4.2,open_);
        for(float k=1.;k<3.;k++)if(k<lanes)paint=max(paint,oLine(side_-k*width-.35,.12)*dash);
        float middle=half_>7.?oLine(side_-.2,.13):oLine(a,.14)*smoothstep(0.,.25,abs(fract(s/6.)-.5)-.2);
        float chip=smoothstep(.14,.4,worn*.3+blot*.3+streak*.2-fine*.75+.08);
        float keep=step(.6,open_)*(.16+.72*chip);
        // Local metres from the nearer zebra. The sign of the lane flips
        // between the two ends of the street (left-hand traffic).
        bool start=abs(vCross.x)<abs(vCross.y);
        float approach=start?vCross.x:vCross.y;
        float incoming=(start?1.:-1.)*vLane.x;
        // Paved between the piers, but for the way across at a junction.
        float island=step(.1,core)*smoothstep(.05,-.05,side_)*smoothstep(2.5,3.,open_)*smoothstep(3.6,4.,abs(approach));
        vec2 paver=vec2(a/.42,s/.42+.5*floor(a/.42));
        float laid=1.-smoothstep(.43,.49,max(abs(fract(paver.x)-.5),abs(fract(paver.y)-.5)))*(1.-smoothstep(.1,.5,fp))*.5;
        base=mix(base,vec3(.215,.2,.175)*(.6+.35*worn+1.1*fine)*(.85+.3*oHash(floor(paver)))*laid,island);
        float zone=1.-smoothstep(2.5,2.8,abs(approach));
        float stripe=oLine(fract(a)-.5,.52);
        float zebra=stripe*oLine(approach,3.)*step(a,half_-.32);
        float stopBar=oLine(approach-2.5,.32)*step(.35,incoming)*step(a,half_-.4);
        paint=max(paint*(1.-zone),max(zebra,stopBar));
        middle*=1.-zone;
        base=mix(base,vec3(.68,.65,.57),paint*keep);
        base=mix(base,vec3(.74,.47,.1),middle*keep);
        rPolish+=.16*max(paint,middle)*keep;
        rSlope*=1.-.6*max(paint,middle)*keep;
        // Dust settles in the gutter, in drifts.
        float drift=1.-smoothstep(.04,.45+1.1*blot*(.5+streak),half_-a);
        base=mix(base,vec3(.19,.165,.13)*(.75+.8*fine),.5*drift*smoothstep(0.,1.6,open_)*step(a,half_));
        // Slotted storm drains in the gutter, away from junctions.
        float drain=abs(mod(s+4.,18.)-9.);
        float grate=oLine(a-half_+.32,.46)*(1.-smoothstep(.44,.49,drain));
        float slot=oLine(mod(s,.095)-.0475,.052);
        base=mix(base,vec3(.105,.10,.087)*(1.-.86*slot),grate*step(1.5,open_));
        // Cast-iron inspection covers with a recessed rim and a hatched lid.
        vec2 lid=vec2(a-half_+1.9,mod(s+step(0.,vLane.x)*21.,43.)-21.5);
        float r=length(lid);
        if(half_>5.9 && r<.52 && abs(approach)>3. && open_>2.6){
          float hatch=step(.32,fract((lid.x+lid.y)*12.))*step(.32,fract((lid.x-lid.y)*12.));
          float cap=mix(.047,.092,hatch*step(r,.32))+.07*step(.37,r);
          base=mix(base,vec3(cap)*vec3(1.06,.94,.85),(1.-smoothstep(.4,.44,r))*(1.-smoothstep(.05,.24,fp)));
        }
        // Painted kerb, then paving slabs.
        float stone=mix(step(.5,fract(s*.5)),.5,smoothstep(.4,1.4,fp));
        // Paint flakes off in chips a few centimetres across, most of them along
        // the edge that wheels scrape. Too small to see far off, they fade out.
        float flake=.55*oNoise(vec2(s*17.,a*23.)+71.)+.45*oNoise(vec2(s*41.,a*53.)+13.)+.5*(fine-.25);
        float scrape=.1*smoothstep(.13,.04,a-half_)+.16*(oNoise(vec2(s*1.3,a*2.)+29.)-.5);
        float chipped=mix(smoothstep(.66,.74,flake+scrape),.08,smoothstep(.012,.05,fp));
        vec3 kerb=mix(mix(vec3(.045),vec3(.63,.4,.08),stone),vec3(.2,.185,.165),.75*chipped)*(.7+.5*fine+.3*worn);
        kerb*=1.-.6*oLine(fract(s+.5)-.5,.03);
        vec2 block=vec2((a-half_-.3)/.45,s/.66);
        block.y+=.5*mod(floor(block.x),2.);
        vec2 slab=abs(fract(block)-.5);
        float joint=smoothstep(.465,.49,max(slab.x,slab.y))*(1.-smoothstep(.1,.5,fp));
        float brick=oHash(floor(block));
        vec3 paving=mix(vec3(.32,.285,.24),vec3(.32,.15,.095),step(7.,half_)*step(.3,brick));
        paving*=(.6+.28*worn+1.4*fine)*(.72+.44*brick)*(1.-.55*joint);
        // Amber tactile slabs mark both landings. Filter the raised dots at distance.
        float landing=oLine(approach,3.)*oLine(a-half_-1.,.9);
        vec2 studs=fract(vec2(a,s)/.09)-.5;
        float bump=(1.-smoothstep(.16,.29,length(studs)))*(1.-smoothstep(.025,.10,fp));
        paving=mix(paving,vec3(.69,.355,.045)*(.7+fine+.37*bump-.24*joint),landing);
        base=a>half_+.3?paving:a>half_+.004?kerb:base;
        // Shallow puddles collect by the gutter and between the tracks.
        // Keep aggregate, lane paint and drains legible through the film.
        vec2 shore=worliFrame(vAt.xz);
        wetRoad=0.;
        roadReflection=vec3(0.);
        if(a<half_ && abs(shore.y)<134. && abs(shore.x+17.)<18.){
          float apron=(1.-smoothstep(81.,134.,abs(shore.y)))*(1.-smoothstep(11.,18.,abs(shore.x+17.)));
          float puddle=oNoise(vec2(a*.85,s*.23))*.61+oNoise(vAt.xz*.8)*.32+.07*oNoise(vAt.xz*4.6);
          float gutter=smoothstep(half_-2.4,half_-.52,a);
          wetRoad=apron*(.36+.64*smoothstep(.57,.65,puddle+.18*gutter+.07*fine));
          base*=1.-.59*wetRoad;
          roadReflection=wetFronts(vAt,shore,fine*2.4)*wetRoad*wetRoad;
        }
        diffuseColor.rgb=base*(1.-.22*wetness);
        wetRoad=max(wetRoad,.72*wetness);`,
      rough:
        "roughnessFactor=mix(roughnessFactor-rPolish,.26,wetRoad);totalEmissiveRadiance+=roadReflection;",
      normal:
        "normal=normalize(normal+(viewMatrix*vec4(rSlope.x,0.,rSlope.y,0.)).xyz);",
    },
    { ...maps, wetness },
  );
  const city = shade(
    new T.MeshStandardMaterial({ roughness: 0.88 }),
    "city",
    {
      // Low three bits are the building style, the rest select a wall
      // (zero keeps the old material). Seed and tint still drive the shops.
      pars: "varying vec3 vIn,vSize,vSide,vLook,vRay;",
      vertex: `
        vSize=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vIn=position*vSize;vIn.y-=${SUNK.toFixed(1)};vSide=normal;vLook=instanceColor;
        // From the eye to here, in the building's own frame.
        vRay=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz-cameraPosition;
        vRay=vec3(dot(vRay,instanceMatrix[0].xyz),dot(vRay,instanceMatrix[1].xyz),dot(vRay,instanceMatrix[2].xyz))/vSize;`,
      head: `uniform sampler2D facadeMap,towerMap,neighbourhoodMap,neighbourhoodMap2;${FRONTAGES}
        ${OPENINGS_GLSL}${low ? "" : RELIEF_GLSL}
        uniform float evening;varying vec3 vIn,vSize,vSide,vLook,vRay;float oPane=0.,oSunlit=1.,oRelief=0.,oNear=0.;vec3 oLit=vec3(0.);${NOISE}${SHOP_BAYS}${DISPLAY_SHADER}
        uniform sampler2D asphaltMap;${WEATHER_GLSL}${FADE_GLSL}${SHEDS_GLSL}`,
      color: `
        float look=floor(vLook.x+.5),style=mod(look,8.),wall=floor(look/8.)-1.;
        float local=floor(vLook.z*.5+.25),tint=vLook.z-local*2.;
        float seed=floor(vLook.y*255.+.5)/255.;
        bool roof=abs(vSide.y)>.5;
        float across=dot(vIn.xz,vec2(vSide.z,-vSide.x));
        float u=across+seed*61.;
        float v=vIn.y;
        float wide=floor((abs(vSide.x)>.5?vSize.z:vSize.x)*2.+.5)*.5;
        vec3 paint=oTint(tint),base=paint*.5;
        // How much bare plaster shows, for the grain laid over it below. The
        // photographs bring some of their own.
        float bare=.42;
        // How much a window without a photograph glows when its lamps are on,
        // and how much light falls on the wall from a shop or a lamp.
        float glow=0.,spill=0.;
        float fp=fwidth(u)+fwidth(v),height=floor(vSize.y+.5)-${SUNK.toFixed(1)};
        float bayCount=oBays(wide);
        float bay=(across/wide+.5)*bayCount;
        float storey=oStorey(height);
        vec2 shop=vec2(bay,v/storey);
        vec2 sx=dFdx(shop),sy=dFdy(shop);
        vec2 room=vec2((across/wide+.5)*floor(wide/${HOME.wide}+.5),v/height*max(1.,floor(height/${HOME.high}+.5)));
        vec2 rx=dFdx(room)*.5,ry=dFdy(room)*.5;
        bool block=wall<0.&&style>1.5&&style<2.5;
        if(wall>=0.||block){
          // Whole panels across each wall. Each cell has three storeys.
          // Align the first sill above the shop cornice. On short houses
          // and workshops run the windows all the way to the ground.
          float start=style<2.5&&height>=6.?3.65:0.;
          float floors=max(1.,floor((height-start)/3.+.5));
          float panels=max(1.,floor(wide/(style>2.5&&style<3.5?9.:12.)+.5));
          float x=across/wide+.5;
          if(fract(seed*5.+vSide.x*.25+vSide.z*.45)<.5)x=1.-x;
          float row=v<start&&start>0.?v/start-1.:(v-start)*floors/(height-start);
          vec2 q=vec2(x*panels,row/3.);
          // Shift by whole floors so plants and laundry vary between panels.
          // Gradients stay continuous across both the shift and the wrap.
          float tile=mod(wall,16.);
          // Ribbon windows and architectural bands must run uninterrupted.
          bool stagger=(tile>=3.&&tile<8.)||tile>=14.||wall==2.;
          float shift=floor(fract(seed*11.)*3.)+(stagger?floor(q.x):0.);
          // The old tower block has thirds of a wide photograph instead.
          float third=mod(floor(q.x)+floor(seed*7.),3.);
          if(block)shift=floor(fract(seed*11.)*11.);
          oNear=roof?0.:1.-smoothstep(.1,.24,fp);
          vec2 dx=dFdx(q),dy=dFdy(q);
          ${low ? "" : "// Look into the windows and balconies, further off less and less."}
          ${lookIn(low, "v>start", `vec2(block?${TOWER}.+third:wall,shift/3.)`, "vec2((x==across/wide+.5?panels:-panels)/wide,floors/(3.*(height-start)))")}
          vec2 panel=fract(q+vec2(0.,shift/3.));
          vec2 cell=vec2(mod(tile,4.),3.-floor(tile*.25));
          const float pad=8./512.,scale=(1.-2.*pad)*.25;
          vec2 uv=(cell+pad)*.25+scale*panel;
          if(block){
            uv=vec2((third+panel.x)/3.,fract((q.y*3.+shift)/11.));
            dx*=vec2(1./3.,3./11.);dy*=vec2(1./3.,3./11.);
            base=textureGrad(towerMap,uv,dx,dy).rgb*vec3(1.03,1.02,.93);
            ${low ? "" : "base=mix(base,vec3(.2,.18,.16),oFloor);"}
          }else{
            dx*=scale;dy*=scale;
            base=wall<16.?textureGrad(neighbourhoodMap,uv,dx,dy).rgb
                          :textureGrad(neighbourhoodMap2,uv,dx,dy).rgb;
          }
          if(oNear>0.)oRelief=sqrt(dot(base,vec3(.3,.59,.11)));
          base*=mix(vec3(1.),paint*1.18,.68)*(.9+.2*fract(seed*17.));
          ${
            low
              ? ""
              : `// Panes of the modern blocks mirror the sky, above a row of
          // buildings across the street. No two hang quite alike.
          if(oPhoto.x>=0.&&(block||tile>=8.&&tile<12.)){
            float deep=${DEEPEST.toFixed(1)}*oOpening(oSeen,clamp(log2(fp*12.),0.,5.)).r;
            oPane=smoothstep(.03,.09,deep)*(1.-smoothstep(.45,.6,deep));
            if(oPane>0.){
              float hang=oHash(floor(oSeen*vec2(4.,3.))+seed*53.)-.5;
              float beyond=45./max(-dot(vRay,vSide),.05);
              float side=across+beyond*dot(vRay.xz,vec2(vSide.z,-vSide.x))+3.*hang;
              float lot=floor(side/19.+seed*9.);
              float ridge=v+beyond*vRay.y+5.*hang-10.-48.*oHash(vec2(lot,seed*31.));
              oPane*=mix(.2+.2*oHash(vec2(lot,7.)),1.+.3*hang,smoothstep(-1.,1.,ridge));
              base*=1.-.3*oPane;
            }
          }`
          }
        }else if(style<1.5||style>4.5&&style<5.5){
          // Photographed street fronts: four buildings to the sheet.
          vec2 q=vec2(u/12.,(v-3.65)/9.);
          vec2 pick=vec2(style<.5?0.:step(.3,seed),step(.5,fract(seed*7.3)));
          vec2 gx=dFdx(q)*.496,gy=dFdy(q)*.496;
          ${lookIn(low, "true", `vec2(${SHEET}.+pick.x+2.*(1.-pick.y),0.)`, `vec2(1./12.,1./9.)`)}
          vec2 uv=(pick+.004+.992*fract(q))*.5;
          base=textureGrad(facadeMap,uv,gx,gy).rgb;
          float grey=dot(base,vec3(.3,.59,.11));
          base=mix(base,grey*paint*1.55,.46)*.98;
        }else if(style<3.5){
          // Patchwork of weathered plaster, railings, sheet metal and laundry.
          vec2 cell=floor(room);
          float pick=oHash(cell+seed*91.);
          float photo=floor(3.*pick);
          vec2 q=room*.5;
          oShows=vec3(${(2 * HOME.wide).toFixed(1)},${(2 * HOME.high).toFixed(1)},2.);
          ${lookIn(low, "true", `vec2(${SHACK}.+photo,0.)`, `.5*vec2(floor(wide/${HOME.wide}+.5)/wide,max(1.,floor(height/${HOME.high}+.5))/height)`)}
          vec3 wall=oFront(12.+photo,fract(q),rx,ry);
          vec3 sheet=mix(vec3(.11,.23,.34),vec3(.41,.19,.09),pick);
          float rib=(1.-smoothstep(.02,.16,fp))*(.5+.5*sin(u*42.));
          float trim=step(fract(room.y),.15)+step(fract(room.x),.06);
          base=mix(wall*(.8+sheet),sheet*(.8-.32*rib),min(1.,trim)*.8);
        }else if(style<4.5){
          float rib;
          base=oSheeting(oShedWalls[int(mod(seed*255.+.5,${SHED_WALLS.length}.))],u,v,seed,fp,rib);
          bare=.12;
          oNear=roof?0.:1.-smoothstep(.05,.13,fp);
          oRelief=.5+.22*rib;
          float foot=smoothstep(1.12-fp,1.12+fp,v);
          base=mix(paint*vec3(.36,.34,.3),base,foot);
          oRelief=mix(.5,oRelief,foot);
          bare=mix(1.,bare,foot);
          // Across the bay and down from the eaves, in metres.
          float bayWide=wide/bayCount,rows=height>10.5?2.:1.;
          float down=height-.85-v,row=clamp(floor(down/3.1),0.,rows-1.);
          room=vec2(floor(bay)+37.*row,row);
          float kind=oHash(room+seed*83.+vSide.xz*5.);
          vec2 at=vec2((fract(bay)-.5)*bayWide,down-3.1*row-.62),half_=vec2(.37*bayWide,.62);
          float edge=max(abs(at.x)-half_.x,abs(at.y)-half_.y);
          if(!roof&&kind>.1&&edge<.1){
            // The steel round it, then the glass some way back.
            base=vec3(.2,.21,.21);
            oRelief=.75;
            float open=1.-smoothstep(-fp,fp,edge+.02);
            ${
              low
                ? ""
                : `vec2 slant=vec2(dot(vRay.xz,vec2(vSide.z,-vSide.x)),-vRay.y)/max(-dot(vRay,vSide),.001);
            at+=slant*min(.17,.5/length(slant));`
            }
            float inside=max(abs(at.x)-half_.x,abs(at.y)-half_.y);
            vec2 grid=(at/half_*.5+.5)*vec2(floor(half_.x*4.+.5),3.);
            float pane=oHash(floor(grid)+room*7.+seed*29.);
            vec2 bar=abs(fract(grid)-.5);
            float steel=smoothstep(.45-2.*fp,.45+2.*fp,max(bar.x,bar.y))*(1.-smoothstep(.1,.3,fp));
            // Dirty, painted over, or gone.
            vec3 glass=mix(vec3(.05,.062,.062),vec3(.2,.22,.2),smoothstep(.55,.95,pane))*(.7+.6*oNoise(at*3.+seed*50.));
            glass*=mix(.25,1.,step(.045,pane));
            float clean=step(.045,pane)*(1.-smoothstep(.5,.7,pane));
            if(kind<.24){
              // Louvres instead.
              float slat=fract(at.y*7.);
              steel=0.;clean=0.;
              glass=vec3(.17,.18,.18)*mix(.62,.25+.9*slat,1.-smoothstep(.04,.12,fp));
            }
            glass=mix(glass,vec3(.13,.13,.125),steel);
            glass*=.45+.55*smoothstep(-half_.y,-half_.y+.5,at.y);
            // The sides of the hole.
            glass=mix(glass,vec3(.16,.165,.16),step(0.,inside));
            base=mix(base,glass,open);
            oRelief=mix(oRelief,.5,open);
            bare=0.;
            float seen=open*(1.-step(0.,inside));
            oPane=.1*clean*seen*(1.-steel);
            glow=seen*(1.-.85*steel)*(kind<.24?.1:.34+.5*pane);
          }
        }else base=vec3(.34,.32,.29);
        if(!roof)base=faded(base,.18);
        // The bake points local +Z at the street. Shops occupy whole bays
        // here. Tower podiums wrap in glass; workshops get a loading door.
        if(!roof&&v<storey+.13){
          float id=oShop(style,seed,bay,bayCount,vSide);
          // A lamp over each door, brightest just below it.
          vec2 lamp=vec2((fract(bay)-.5)*wide/bayCount,v-storey);
          // Bays without one are lit from those to either side.
          if(id<-.5)lamp.x=wide/bayCount-abs(lamp.x);
          float pool=exp(-.34*dot(lamp,lamp))*(1.-smoothstep(-.25,.1,lamp.y));
          if(style>3.5&&style<4.5&&vSide.z>.5)spill=.8*pool;
          if(id>-.5){
            vec2 uv=vec2(fract(bay),clamp(shop.y,0.,1.));
            vec3 retail=id==11.?oFront(id,uv,sx,sy):shopDisplay(id,local,seed,bay,uv,sx,sy);
            if(id>=8.)retail*=paint*1.15;
            oNear=oPane=glow=0.;
            // Not the windows of the photograph behind it. The relief stays, as
            // a step in it would show as a line round the shop.
            oPhoto.x=-1.;
            ${low ? "" : "oIn=0.;"}
            bare=step(.47,abs(uv.x-.5));
            // Closed ones have no light behind them.
            spill=id<7.5||id==10.?1.-.6*bare:(style>3.5?1.9:.9)*pool;
            base=mix(retail,paint*vec3(.4,.375,.33),bare);
            if(v<0.||v>storey){
              base=paint*vec3(.32,.3,.27);
              bare=1.;
              spill*=.4;
            }
          }
        }
        if(evening>0.&&!roof){
          // Dusk over Chowpatty: some rooms have their lights on.
          float shade=dot(base,vec3(.3,.59,.11)),glass=glow;
          bool office=false;
          if(oPhoto.x>=0.){
            // Where the openings are known, their curtains and blinds glow
            // too, the grime on the wall does not, and no lamp is shared.
            float photo=oPhoto.x;
            vec4 at=vec4(${EVEN.map((x) => x.toFixed(2))});
            ${ROOM_WALLS}
            room=vec2(floor(oSeen.x)*5.+dot(step(at,vec4(fract(oSeen.x))),vec4(1.)),oSeen.y*oShows.z);
            float pane=smoothstep(.02,.08,oOpening(oSeen,clamp(log2(fp*12.),0.,5.)).r);
            ${low ? "" : "if(oIn>.02)pane=1.;"}
            glass=pane*(.07+2.7*min(shade,.33));
            office=photo==${FACADE.glass}.||photo==${FACADE.ribbon}.||photo==${FACADE.fins}.;
          }
          vec2 cell=floor(room);
          float who=oHash(cell+seed*191.+vSide.xz*7.);
          float on=step(who,.34+.2*fract(seed*23.));
          vec3 bulb=mix(vec3(1.,.55,.2),vec3(.78,.86,1.),step(.82,fract(who*57.)));
          float tinge=.32;
          if(office){
            // Whole floors work late, under white tubes.
            float late=oHash(vec2(cell.y,seed*173.));
            on=step(who,late<.36?.88:.08);
            bulb=mix(vec3(1.,.84,.6),vec3(.84,.94,1.),step(.4,fract(late*37.)));
            tinge=.1;
            ${
              low
                ? ""
                : `// From below, the ceiling shows between the blinds.
            float rise=vRay.y/max(-dot(vRay,vSide),.001);
            float back=(1.-fract(oSeen.y*3.))*3./max(rise,.001);
            float open=glass*(1.-smoothstep(5.,8.,back))*(1.-smoothstep(.12,.24,shade));
            if(open>0.){
              vec2 at=vec2(across+back*dot(vRay.xz,vec2(vSide.z,-vSide.x))/max(-dot(vRay,vSide),.001),back);
              vec2 off=abs(fract(at/vec2(1.9,2.3))-.5)*vec2(1.9,2.3)-vec2(.14,.62);
              float soft=.03+fp*(1.+2./max(rise,.2));
              float tube=(1.-smoothstep(-soft,soft,off.x))*(1.-smoothstep(-soft,soft,off.y));
              glass=mix(glass,(.26+1.6*tube)*(1.-.07*back),smoothstep(0.,.1,open));
            }`
            }
          }
          // Too far off to make out a window, the wall glows as a whole.
          float near=1.-smoothstep(.5,1.6,fp);
          oLit=bulb*mix(style<3.5||style>4.5&&style<5.5?.06*step(storey,v):.09*step(.001,glow),on*1.15*glass*(.55+.9*fract(who*31.)),near);
          // By its own colours: washing and curtains are not all of one shade.
          oLit*=evening*evening*mix(vec3(1.),base/max(shade,.02),tinge*near);
          oLit+=evening*evening*spill*base*vec3(1.35,1.05,.7);
        }
        if(!roof){
          // Monsoon streaks, and grime where the wall meets the ground.
          float damp=oNoise(vec2(u*.9,v*.07+seed*40.));
          base*=.78+.34*damp;
          vec2 on=vec2(u,v);
          float grit=clamp(wGrain(on*.55),.35,1.8)-1.,blotch=clamp(wGrain(on*.061+.37),.4,1.7)-1.;
          base*=1.+bare*(.3*grit+.34*blotch);
          base*=.62+.38*smoothstep(0.,2.2,v);
          base*=.7+.3*smoothstep(0.,1.6,height-v);
        }else{
          float n=oNoise(vIn.xz*.6+seed*80.),e=min(vSize.x*.5-abs(vIn.x),vSize.z*.5-abs(vIn.z));
          vec3 slab=mix(vec3(.3,.285,.26),vec3(.42,.39,.34),seed);
          if(style>2.5&&style<3.5)slab=seed<.36?vec3(.05,.17,.42):seed<.7?vec3(.27,.17,.11):vec3(.32,.33,.34);
          if(style>3.5&&style<4.5)slab=oShedRoofs[int(mod(seed*255.+.5,${SHED_ROOFS.length}.))]*(1.-.16*(1.-smoothstep(.05,.5,fp))*step(.5,fract(vIn.x*.9)));
          if(style>4.5&&style<5.5)slab=vec3(.4,.16,.085)*(1.-.2*step(.5,fract(vIn.z*2.2))*step(fp,.4));
          base=slab*(.68+.5*n);
          if(style<2.5)base=mix(base,vec3(.46,.42,.36),step(e,.3));
        }
        ${low ? "" : "if(oIn>.05)base*=mix(1.,oSky,.6);"}
        diffuseColor.rgb=base;`,
      rough: `roughnessFactor=mix(roughnessFactor,.07,min(1.,4.*oPane));
        totalEmissiveRadiance+=oLit;`,
      // Ledges and sills stand out as far as they are bright. The dark of a
      // window is a room, and stays flat.
      normal: `
        ${
          low
            ? ""
            : `
        #if NUM_DIR_LIGHTS > 0
          if(oIn>.05)oSunlit=oSun(normal,directionalLights[0].direction);
        #endif`
        }
        // Next to a shop the other pixels would not come by here, so ask now.
        vec3 X=dFdx(-vViewPosition),Y=dFdy(-vViewPosition);
        vec2 climb=vec2(dFdx(oRelief),dFdy(oRelief));
        if(oNear>0.){
          vec3 tx=cross(Y,normal),ty=cross(normal,X);
          vec3 rise=(tx*climb.x+ty*climb.y)/(dot(X,tx)+sign(dot(X,tx))*1.e-7);
          rise*=.085;
          normal=normalize(normal-oNear*(1.-min(1.,4.*oPane))*smoothstep(.15,.4,oRelief)*rise*min(1.,.7/max(.001,length(rise))));
        }`,
    },
    { ...maps, evening },
    () =>
      low
        ? []
        : [
            [
              "#include <lights_physical_fragment>",
              `#include <lights_physical_fragment>
              material.specularColor=material.specularColorBlended=mix(material.specularColor,vec3(.24,.28,.3),oPane);`,
            ],
            [
              "#include <lights_fragment_begin>",
              // As it is when the shader is compiled: other modules have edited
              // the chunk by then.
              patchShader(T.ShaderChunk.lights_fragment_begin, [
                "getDirectionalLightInfo( directionalLight, directLight );",
                "getDirectionalLightInfo( directionalLight, directLight );directLight.color*=oSunlit;",
              ]),
            ],
          ],
  );
  const LEAF = `
        float n=oNoise(vAt.xz*3.1+vAt.y*2.3)*.6+oNoise(vAt.zy*7.3+vAt.x*3.)*.4;`;
  const leafy = {
    pars: "varying vec3 vAt,vLeaf;varying float vUp;",
    vertex: `vLeaf=instanceColor;vUp=position.y;
        vAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`,
  };
  // Canopies from afar are a lump; close by, sprays of photographed leaves.
  const leaves = shade(
    new T.MeshStandardMaterial({ roughness: 0.9 }),
    "leaves",
    {
      ...leafy,
      head: `varying vec3 vAt,vLeaf;varying float vUp;${NOISE}`,
      color: `${LEAF}
        diffuseColor.rgb=vLeaf*(.35+1.15*n)*(.5+.5*smoothstep(-.8,.7,vUp));`,
    },
    {},
  );
  const sprigs = shade(
    new T.MeshStandardMaterial({
      map: sprays,
      alphaTest: 0.36,
      side: T.DoubleSide,
      roughness: 0.78,
    }),
    "sprigs",
    {
      pars: leafy.pars + "attribute float depth;varying float vDepth;",
      vertex: leafy.vertex + "vDepth=depth;",
      head: `varying vec3 vAt,vLeaf;varying float vUp,vDepth;${NOISE}`,
      color: `${LEAF}
        float leaf=dot(diffuseColor.rgb,vec3(.3,.59,.11));
        vec3 pigment=vLeaf;
        // Young leaves at the tips are yellower, old ones inside bluer.
        pigment*=mix(vec3(1.06,1.04,.84),vec3(.66,.8,.95),smoothstep(.05,.7,vDepth+.5*(n-.5)));
        if(vMapUv.y<.5&&vMapUv.x>.5&&vLeaf.r>.129)
          pigment=vLeaf.r>.29?vec3(.74,.03,.21):vLeaf.r>.138?vec3(.95,.125,.028):vec3(.94,.6,.045);
        else if(vLeaf.r>.29)pigment=vec3(.09,.17,.04);
        diffuseColor.rgb=pigment*(.2+2.75*leaf)*(.66+.6*n)*(1.12-.74*vDepth);`,
      // A tuft is lit by which way it faces, whichever side of a card shows.
      normal: "normal*=faceDirection;",
    },
    {},
  );
  shineThrough(sprigs, "1.-.8*vDepth");
  const palmLeaves = windMaterial(
    new T.MeshStandardMaterial({
      map: frond ?? null,
      side: T.DoubleSide,
      alphaTest: 0.42,
      roughness: 0.93,
    }),
    true,
  );
  // The lamp posts, whose heads come on at dusk.
  const metal = shade(
    new T.MeshStandardMaterial({
      color: 0x4a4d4c,
      roughness: 0.6,
      metalness: 0.3,
    }),
    "lamp",
    {
      pars: "varying float vBulb;",
      vertex: "vBulb=step(7.5,position.y)*step(1.75,position.z);",
      head: "uniform float evening;varying float vBulb;",
      color: "",
      rough: "totalEmissiveRadiance+=vBulb*evening*vec3(3.4,2.1,1.);",
    },
    { evening },
  );
  const bark = shade(
    new T.MeshStandardMaterial({
      map: barkMap ?? null,
      bumpMap: barkMap ?? null,
      bumpScale: 1.6,
      roughness: 0.95,
    }),
    "bark",
    {
      pars: "varying vec3 vAt;",
      vertex: "vAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;",
      head: `varying vec3 vAt;${NOISE}`,
      color: `
      // Lichen in pale patches, moss low down.
      float patches=oNoise(vAt.xz*3.+vAt.y*1.1);
      diffuseColor.rgb*=.62+.62*patches;
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.9,1.,.78),smoothstep(.5,.8,oNoise(vAt.zx*2.3+vAt.y*.7)));`,
    },
    {},
  );
  // Bridges and flyovers: cast in lengths, and streaked by the rains.
  const concrete = shade(
    new T.MeshStandardMaterial({
      color: 0xa9a294,
      roughness: 0.92,
      side: T.DoubleSide,
    }),
    "concrete",
    {
      pars: "varying vec3 vAt;",
      vertex: world,
      head: `varying vec3 vAt;${NOISE}`,
      color: `
        float run=vAt.x*.73+vAt.z*.68,fp=fwidth(run)+fwidth(vAt.y);
        float stain=oNoise(vec2(run*1.7,vAt.y*.22))*.6+oNoise(vec2(run*5.1,vAt.y*.6)+9.)*.4;
        float patch_=oNoise(vAt.xz*.31+vAt.y*.4);
        float pits=oHash(floor(vec2(run,vAt.y+vAt.x*.3)*23.));
        diffuseColor.rgb*=(.66+.4*patch_+.2*smoothstep(.3,.7,stain))*mix(1.,.95+.1*pits,1.-smoothstep(.02,.09,fp));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.12,.1),.34*smoothstep(.58,.8,stain));`,
    },
    {},
  );
  // Flyovers. `mould` is how far along and how far up a point is, and which
  // part of one it belongs to (deck-mesh.ts).
  const flyover = shade(
    new T.MeshStandardMaterial({ color: 0xa9a294, roughness: 0.92 }),
    "flyover",
    {
      pars: "attribute vec3 mould;varying vec3 vCast;varying vec3 vAt;",
      vertex: "vCast=mould;" + world,
      head: `uniform sampler2D asphaltMap;varying vec3 vCast;varying vec3 vAt;${NOISE}
        float fSheen=0.;
        float fLine(float x,float w){float a=fwidth(x)+.004;
          return clamp((w*.5-abs(x))/a+.5,0.,1.)*min(1.,w/a);}
        bool is(float part){return abs(vCast.z-part)<.5;}`,
      color: `
        float s=vCast.x,h=vCast.y,fp=fwidth(s)+fwidth(h);
        float near_=1.-smoothstep(.02,.12,fp);
        vec2 at=vec2(s+vAt.x*.37+vAt.z*.41,vAt.y);
        float grain=texture2D(asphaltMap,vec2(s,h)*.37+vAt.xz*.11).g;
        float cloud=oNoise(vec2(s*.21,h*.5)+vAt.xz*.07);
        // Rain runs down from the top of a wall and leaves streaks.
        float streak=oNoise(vec2(at.x*3.7,h*.16))*.45+oNoise(vec2(at.x*13.,h*.5)+9.)*.55;
        vec3 base=diffuseColor.rgb*(.74+.34*cloud)*(.82+.62*grain);
        base=mix(base,vec3(.13,.118,.098),.34*smoothstep(.56,.86,streak));
        float chip=oNoise(vec2(s*9.,h*11.)+vAt.xz)*.6+oNoise(vec2(s*27.,h*31.))*.4;
        vec3 yellow=vec3(.62,.4,.06),black=vec3(.035);
        if(is(${CAST.girder}.)){
          // Cast in lengths, against boards.
          float seam=fLine((fract(s/3.)-.5)*3.,.035);
          base*=1.-.5*seam;
          base*=1.-.1*fLine((fract(h/.3)-.5)*.3,.014)*near_;
          base*=.93+.14*oHash(vec2(floor(s/3.),3.));
        }else if(is(${CAST.panels}.)){
          // Precast panels of a retaining wall, each half a course up from
          // the last, with a raised border.
          float row=floor(s/1.5);
          vec2 p=vec2(s/1.5-row,fract((h+.75*mod(row,2.))/1.5));
          float tall=floor((h+.75*mod(row,2.))/1.5);
          vec2 d=.5-abs(p-.5);
          float rim=min(d.x,d.y)*1.5,w=fwidth(s)+fwidth(h);
          base*=.84+.3*oHash(vec2(row,tall));
          float groove=1.-smoothstep(.014,.03+w,rim);
          float bevel=smoothstep(.03,.05,rim)*(1.-smoothstep(.05,.08+w,rim));
          float lit=p.y>.5?-1.:1.;
          base*=1.-.72*groove*(1.-smoothstep(.1,.6,w));
          base*=1.+.16*bevel*lit*near_;
          // Weep holes, and the damp below them.
          vec2 hole=vec2((p.x-.5)*1.5,(p.y-.3)*1.5);
          base*=1.-.8*(1.-smoothstep(.035,.05+w,length(hole)))*near_;
          base*=1.-.3*smoothstep(.12,.0,abs(hole.x))*step(hole.y,0.)*smoothstep(-.5,0.,hole.y)*near_;
          // Splashed by the traffic, with tufts of moss at the foot.
          float splash=1.-smoothstep(.2,1.1+.5*cloud,h);
          base=mix(base,vec3(.12,.1,.075),.5*splash);
        }else if(is(${CAST.barrier}.)){
          base*=1.-.6*fLine((fract(s/4.)-.5)*4.,.025);
          // Tyres and bumpers rub along it.
          float rub=oNoise(vec2(s*.5,h*9.)+3.)*.55+oNoise(vec2(s*2.3,h*34.)+7.)*.45;
          rub=smoothstep(.56,.78,rub)*smoothstep(.35,.65,oNoise(vec2(s*.09,2.)));
          base=mix(base,vec3(.05),.6*rub*smoothstep(.1,.2,h)*(1.-smoothstep(.4,.6,h)));
          base*=1.-.35*(1.-smoothstep(0.,.14,abs(h)));
          // Reflectors.
          vec2 r=vec2((fract(s/8.+.25)-.5)*8.,h-.6);
          float stud=step(abs(r.x),.075)*step(abs(r.y),.045);
          base=mix(base,vec3(.8,.3,.03),stud);
          fSheen=.5*stud;
        }else if(is(${CAST.hazard}.)){
          float w=fp/.9,t=abs(fract((s+h)/.9)-.5);
          vec3 paint=mix(yellow,black,smoothstep(.25-w,.25+w,t));
          base=mix(base,paint*(.7+.7*grain),.92*smoothstep(.2,.3,chip+.04));
          fSheen=.2;
        }else if(is(${CAST.steel}.)){
          base=mix(vec3(.3,.32,.33),vec3(.2,.1,.05),.6*smoothstep(.58,.75,chip))*(.75+.5*cloud);
          fSheen=.45;
        }else if(is(${CAST.joint}.)){
          base=vec3(.03)*(.8+.6*grain)+vec3(.09)*fLine(abs(s)-.07,.022);
          fSheen=.25;
        }else if(is(${CAST.pier}.)){
          // Rings of the formwork, the holes of its ties, and a painted band.
          base*=1.-.34*fLine((fract(h/1.2)-.5)*1.2,.02);
          vec2 tie=vec2((fract(s/.8)-.5)*.8,(fract(h/1.2+.25)-.5)*1.2);
          base*=1.-.5*(1.-smoothstep(.02,.035,length(tie)))*near_;
          float w=fp/.8,t=abs(fract((s+h)/.8)-.5);
          vec3 paint=mix(yellow,black,smoothstep(.25-w,.25+w,t));
          float band=smoothstep(.55-fp,.55+fp,h)*(1.-smoothstep(1.45-fp,1.45+fp,h));
          base=mix(base,paint*(.7+.7*grain),.9*band*smoothstep(.22,.34,chip+.04));
          base=mix(base,vec3(.12,.1,.075),.45*(1.-smoothstep(.3,1.,h+cloud*.4)));
        }else if(is(${CAST.chevron}.)){
          // Pointing up the road, in black on reflective yellow.
          float v=fract((h*1.35+abs(s)*.9)*1.5),w=fwidth(h)*2.+.01;
          float arrow=smoothstep(.5-w,.5+w,v)*(1.-smoothstep(1.-w,1.,v));
          base=mix(vec3(.85,.52,.04),vec3(.02),arrow);
          float rim=max(abs(s)*2.,abs(h-.5)*2.);
          base=mix(base,vec3(.02),step(.93,rim));
          fSheen=.5;
        }else if(is(${CAST.marker}.)){
          float band=step(.3,h)*step(h,.42)+step(.52,h)*step(h,.64);
          base=mix(vec3(.72,.16,.03),vec3(.75),band)*(.8+.4*cloud);
          fSheen=.4;
        }else{
          // A painted kerb.
          float stone=mix(step(.5,fract(s)),.5,smoothstep(.25,.9,fp));
          base=mix(base,mix(black,yellow,stone)*(.7+.7*grain),.9*smoothstep(.24,.36,chip+.05));
          base=mix(base,vec3(.12,.1,.075),.5*(1.-smoothstep(0.,.12,h)));
        }
        diffuseColor.rgb=base;`,
      rough: "roughnessFactor-=fSheen;",
    },
    maps,
  );
  const monument = shade(
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      side: T.DoubleSide,
    }),
    "monument",
    {
      ...monumentShader,
      head:
        monumentShader.pars +
        NOISE +
        "uniform sampler2D boards,asphaltMap;vec3 glow;" +
        WEATHER_GLSL,
    },
    {
      boards: { value: boards },
      asphaltMap: maps.asphaltMap,
      breeze: windTime,
    },
  );
  const detail = shade(
    new T.MeshStandardMaterial({ roughness: 0.82 }),
    "detail",
    {
      ...detailShader,
      head:
        detailShader.pars +
        NOISE +
        FRONTAGES +
        DISPLAY_SHADER +
        "uniform sampler2D asphaltMap;" +
        WEATHER_GLSL,
    },
    maps,
  );
  const skyline = shade(
    new T.MeshStandardMaterial({ roughness: 0.84 }),
    "skyline",
    {
      ...skylineShader,
      head: skylineShader.pars + NOISE + "uniform sampler2D hoardings;",
    },
    { hoardings: { value: hoardings } },
  );
  return {
    skyline,
    ground,
    road,
    city,
    leaves,
    sprigs,
    metal: seeThrough(metal, POLE),
    bark: seeThrough(bark, POLE),
    concrete,
    flyover,
    detail,
    monument,
    palmLeaves,
  };
}

/** Grows typed vertex data for one merged mesh. */
function soup() {
  const position: number[] = [],
    normal: number[] = [],
    index: number[] = [];
  return {
    vertex(
      x: number,
      y: number,
      z: number,
      nx: number,
      ny: number,
      nz: number,
    ) {
      position.push(x, y, z);
      normal.push(nx, ny, nz);
      return position.length / 3 - 1;
    },
    tri: (a: number, b: number, c: number) => index.push(a, b, c),
    geometry() {
      if (!index.length) return null;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
      g.setIndex(index);
      return g;
    },
  };
}

/** A traffic light: its painted metal, and all its lenses as one shape. */
function signalModel(clock: T.IUniform<number>) {
  const shapes = signalShapes(),
    solid: T.BufferGeometry[] = [],
    lenses: T.BufferGeometry[] = [],
    frame = new T.Object3D(),
    tone = new T.Color();
  drawSignal(
    (shape, finish, tint, x, y, z, w = 1, h = 1, d = 1, rx = 0, rz = 0) => {
      frame.position.set(x, y, z);
      frame.rotation.set(rx, 0, rz);
      frame.scale.set(w, h, d);
      frame.updateMatrix();
      const lens = finish === "lens",
        shared = shapes[shape],
        g = (
          shared.index ? shared.toNonIndexed() : shared.clone()
        ).applyMatrix4(frame.matrix),
        n = g.attributes.position.count,
        color = new Float32Array(n * 3);
      tone.set(tint);
      for (let k = 0; k < n; k++)
        if (lens) color[k * 3] = lampColors.indexOf(tint);
        else tone.toArray(color, k * 3);
      g.deleteAttribute("uv");
      g.setAttribute(lens ? "lens" : "color", new T.BufferAttribute(color, 3));
      (lens ? lenses : solid).push(g);
    },
  );
  const glow = new T.MeshBasicMaterial();
  glow.onBeforeCompile = (s) => {
    s.uniforms.signalClock = clock;
    s.vertexShader =
      "attribute vec3 lens;varying vec3 vLight;uniform float signalClock;\n" +
      SIGNAL_LIGHTS +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING_COLOR
        // Knocked over, it has no supply: render/owned.ts dims the colour.
        vLight=signalLight(lens.x,instanceColor.g,signalClock+instanceColor.r*64.,instanceColor.b);
        #else
        vLight=signalLight(lens.x,0.,0.,0.);
        #endif`,
      ]);
    s.fragmentShader =
      "varying vec3 vLight;\n" +
      patchShader(s.fragmentShader, [
        "#include <color_fragment>",
        "diffuseColor.rgb=vLight;",
      ]);
  };
  glow.customProgramCacheKey = () => "open-signal";
  return {
    post: mergeGeometries(solid),
    lights: mergeGeometries(lenses),
    paint: seeThrough(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.47,
        metalness: 0.45,
      }),
      POLE,
    ),
    glow: seeThrough(glow, POLE),
  };
}

/**
 * A tree top one unit tall with the ground at y = 0: leaf sprays from the
 * Fort's sheet, set in tufts over a few billows. Normals point out of the
 * billow and the crown, so light rolls over them as over one soft mass, and
 * `depth` tells how far inside the crown a leaf is, where little light gets.
 */
function canopy(sprays: number, every = 4) {
  const position: number[] = [],
    normal: number[] = [],
    uv: number[] = [],
    depth: number[] = [],
    index: number[] = [];
  const random = (k: number) => {
    const v = Math.sin(k * 127.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const middle = new T.Vector3(0, 0.6, 0),
    heart = new T.Vector3(),
    out = new T.Vector3(),
    side = new T.Vector3(),
    point = new T.Vector3(),
    n = new T.Vector3();
  const billows = sprays > 20 ? 7 : 3;
  for (let k = 0; k < sprays; k++) {
    const lobe = k % billows,
      ring = Math.ceil((sprays - lobe) / billows),
      share = (Math.floor(k / billows) + 0.5) / ring,
      turn = k * 2.39996,
      // The top billow is a dome. The others also hang down a little.
      rise = (lobe ? -0.62 : -0.2) + (lobe ? 1.5 : 1.18) * share,
      flat = Math.sqrt(Math.max(0.04, 1 - Math.min(1, rise * rise)));
    const around =
        (lobe * 2 * Math.PI) / (billows - 1) + random(lobe + 9) * 0.5,
      reach = lobe ? 0.2 + 0.05 * random(lobe + 3) : 0;
    heart.set(
      Math.cos(around) * reach,
      lobe ? 0.52 + 0.15 * random(lobe + 21) : 0.74,
      Math.sin(around) * reach,
    );
    out.set(Math.cos(turn) * flat, rise, Math.sin(turn) * flat).normalize();
    side
      .set(-out.z, 0, out.x)
      .normalize()
      .applyAxisAngle(out, (random(k) - 0.5) * 2.6);
    const from = 0.01 + 0.06 * random(k + 70),
      length = 0.2 + 0.075 * random(k + 140),
      wide = length * 0.6,
      flower = sprays > 20 && k > 12 && k % every < 1,
      // Blossom or broad leaves: tiles of tree-texture.mjs.
      tile = flower ? 3 : 0,
      base = position.length / 3;
    for (const v of [0, 1])
      for (const u of [0, 1]) {
        point
          .copy(heart)
          .addScaledVector(out, from + length * v)
          .addScaledVector(side, (u - 0.5) * 2 * wide);
        point.y -= 0.045 * v;
        n.copy(point).sub(middle).normalize().multiplyScalar(0.75);
        n.addScaledVector(out, 0.7);
        n.y += 0.25;
        n.normalize();
        position.push(...point);
        normal.push(...n);
        uv.push(((tile % 2) + u) / 2, (1 - Math.floor(tile / 2) + v) / 2);
        const open = point.distanceTo(middle) / 0.42;
        depth.push(
          Math.max(0, Math.min(1, 1.25 - open - 0.55 * (point.y - 0.6))),
        );
      }
    index.push(base, base + 1, base + 3, base, base + 3, base + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setAttribute("depth", new T.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  return g;
}

/** Repeats the bark round a stem and along it. */
function tileUv(
  { attributes: { uv } }: T.BufferGeometry,
  x: number,
  y: number,
) {
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * x, uv.getY(i) * y);
}

/**
 * A trunk one unit tall that flares into its roots and forks into the billows
 * of canopy(). Fluted, so that it never shows the outline of a prism.
 */
function trunkGeometry(low: boolean) {
  const limb = (
    path: Vec3[],
    radii: number[],
    sides: number,
    flare = 0,
  ): T.BufferGeometry => {
    const g = new T.CylinderGeometry(1, 1, 1, sides, path.length - 1, true),
      { position, uv } = g.attributes,
      rows = path.length - 1;
    for (let i = 0; i < position.count; i++) {
      const row = rows - Math.floor(i / (sides + 1)),
        a = ((i % (sides + 1)) / sides) * 2 * Math.PI,
        [x, y, z] = path[row],
        foot = row === 0 ? flare : 0,
        r = radii[row] * (1 + (0.09 + foot) * Math.sin(3 * a + 1.3 * row));
      position.setXYZ(i, x + r * Math.sin(a), y, z + r * Math.cos(a));
      uv.setXY(i, ((i % (sides + 1)) / sides) * (sides > 6 ? 3 : 1), y * 5);
    }
    g.computeVertexNormals();
    // The seam up the back: both edges face the same way.
    const { normal } = g.attributes;
    for (let row = 0; row <= rows; row++) {
      const a = row * (sides + 1),
        b = a + sides,
        n = new T.Vector3()
          .fromBufferAttribute(normal, a)
          .add(new T.Vector3().fromBufferAttribute(normal, b))
          .normalize();
      normal.setXYZ(a, n.x, n.y, n.z);
      normal.setXYZ(b, n.x, n.y, n.z);
    }
    return g;
  };
  return mergeGeometries([
    limb(
      [
        [0, 0, 0],
        [0.004, 0.09, 0],
        [0.02, 0.32, 0.012],
        [0.005, 0.56, 0.03],
        [-0.02, 0.8, 0.01],
        [0, 1.06, 0],
      ],
      [0.125, 0.079, 0.063, 0.06, 0.037, 0.012],
      low ? 6 : 9,
      0.13,
    ),
    ...[0.4, 1.9, 3.3, 5].map((a, i) => {
      const x = Math.cos(a),
        z = Math.sin(a),
        y = 0.46 + 0.055 * i;
      return limb(
        [
          [0, y, 0.02],
          [x * 0.2, y + 0.19, z * 0.2],
          [x * 0.47, y + 0.3, z * 0.47],
        ],
        [0.047, 0.034, 0.011],
        low ? 3 : 5,
      );
    }),
  ]);
}

/** Height of a tree from its canopy radius. */
const tall = (t: Tree) => t.size * 2.1;

export function createKit({
  textures,
  streets,
  seaMaterial,
  low = false,
  clock = { value: 0 },
}: KitOptions) {
  const evening: T.IUniform<number> = seaMaterial?.uniforms?.evening ?? {
    value: 0,
  };
  const mats = materials(
    textures,
    evening,
    seaMaterial?.uniforms?.wet ?? { value: 0 },
    low,
  );
  const flock = createFlock();
  const moorings = createWaterLife(streets, low);
  /** The stalls of all the tiles drawn now, and what is on them. */
  const shelves = new Set<Shelf>();
  const monuments = createMonuments(mats.monument, shelves);
  const groundCover = createGroundCover(textures.groundcover, streets, low);
  const facadeFor = createFacades(streets);
  const skyline = createSkyline(mats.skyline);
  const details = createDetails(
    facadeFor,
    mats.detail,
    low ? 95 : 155,
    groundCover,
    low ? 36 : 65,
    shelves,
  );
  const block = new T.BoxGeometry().translate(0, 0.5, 0);
  const crown = canopy(low ? 35 : 56);
  // Distant canopies need a round lighting response more than extra faces.
  const bush = new T.IcosahedronGeometry(1, 0);
  bush.setAttribute("normal", bush.attributes.position.clone());
  const lump = new T.IcosahedronGeometry(1, 1);
  lump.setAttribute("normal", lump.attributes.position.clone());
  const shrub = canopy(12);
  const flora = createFlora(
    mats.palmLeaves,
    mats.sprigs,
    canopy(42, 1.5),
    shrub,
    low,
    seaMaterial?.uniforms,
  );
  const fauna = createFauna(),
    plumes = createPlumes(low),
    gulls = createGulls(low);
  const trunk = trunkGeometry(low);
  // Fold a low-poly frond along its rib. All fronds in a crown share an
  // instance, using the same cutout texture as the Fort palms.
  const palmTop = mergeGeometries(
    Array.from({ length: low ? 10 : 15 }, (_, i) => {
      const blade = new T.PlaneGeometry(1, 1, 2, low ? 3 : 5);
      const { position, uv } = blade.attributes;
      const flex = new Float32Array(position.count);
      const rise = 0.2 + (0.8 * ((i * 7) % 15)) / 15,
        length = 2.9 + 0.46 * Math.sin(i * 23);
      for (let j = 0; j < position.count; j++) {
        const t = 0.5 - position.getY(j),
          x = position.getX(j);
        uv.setXY(j, t, x + 0.5);
        flex[j] = 0.35 * t * t;
        position.setXYZ(
          j,
          x * 1.45,
          length * (t * rise - t * t * 0.92) - Math.abs(x) * 0.42,
          t * length,
        );
      }
      blade.setAttribute("flex", new T.BufferAttribute(flex, 1));
      blade.computeVertexNormals();
      return blade.rotateY(i * 2.4).translate(0.6, 7.9, 0);
    }),
  );
  const palmStem = new T.CylinderGeometry(
    0.117,
    0.217,
    8.6,
    7,
    6,
    true,
  ).translate(0, 3.7, 0);
  const stem = palmStem.attributes.position;
  for (let i = 0; i < stem.count; i++)
    stem.setX(i, stem.getX(i) + 0.6 * (stem.getY(i) / 8) ** 2);
  tileUv(palmStem, 1, 5);
  palmStem.computeVertexNormals();
  const roots = mergeGeometries(
    Array.from({ length: 5 }, (_, k) =>
      new T.CylinderGeometry(0.039, 0.091, 1.48, 4, 1, true)
        .rotateZ(0.65)
        .translate(0.43, 0.4, 0)
        .rotateY(k * 1.2566),
    ),
  );
  tileUv(roots, 1, 2);
  function palmInstances(
    tile: Tile,
    palms: Tree[],
    geometry: T.BufferGeometry,
    material: T.Material,
  ) {
    return instances(
      geometry,
      material,
      palms.length,
      (mesh, k) => {
        const t = palms[k],
          size = t.size * 0.26;
        put(
          mesh,
          k,
          t.x - tile.ox,
          t.y,
          t.z - tile.oz,
          t.tone * 6.28,
          size,
          size,
          size,
        );
        if (material === mats.palmLeaves)
          mesh.setColorAt(
            k,
            tone.setRGB(0.55 + t.tone * 0.29, 0.65 + t.tone * 0.25, 0.39),
          );
      },
      true,
      palms,
    );
  }
  const lamp = (() => {
    const parts = [
      new T.CylinderGeometry(0.06, 0.1, 7.6, 6).translate(0, 3.8, 0),
      new T.BoxGeometry(0.07, 0.07, 2.4).translate(0, 7.6, 1.1),
      new T.BoxGeometry(0.3, 0.12, 0.8).translate(0, 7.58, 2.2),
    ].map((g) => g.toNonIndexed());
    const g = new T.BufferGeometry();
    for (const name of ["position", "normal"])
      g.setAttribute(
        name,
        new T.Float32BufferAttribute(
          parts.flatMap((p) => [...p.attributes[name].array]),
          3,
        ),
      );
    return g;
  })();
  const streetGlow = glowGeometry(),
    // The posts on a flyover stand on its parapets.
    deckGlow = glowGeometry(-PARAPET_TOP, 7.6);
  const signal = signalModel(clock);
  // Electricity poles, and the wires they carry drawn as Fort's are.
  const poleShapes = poleModels(),
    poleMaterial = seeThrough(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
      }),
      POLE,
    ),
    wireLook = cableLook(
      new T.MeshStandardMaterial({
        color: 0x222120,
        roughness: 0.6,
        side: T.DoubleSide,
      }),
    );
  const matrix = new T.Matrix4(),
    place = new T.Vector3(),
    turn = new T.Quaternion(),
    scale = new T.Vector3(),
    UP = new T.Vector3(0, 1, 0),
    lean = new T.Euler(),
    tone = new T.Color();

  function instances(
    geometry: T.BufferGeometry,
    material: T.Material,
    count: number,
    fill: (mesh: T.InstancedMesh<any, any>, k: number) => void,
    cast: boolean,
    owners: object[] | null = null,
  ) {
    if (!count) return null;
    const mesh = new T.InstancedMesh(geometry, material, count);
    for (let k = 0; k < count; k++) fill(mesh, k);
    whiten(mesh);
    mesh.castShadow = cast;
    if (material === mats.palmLeaves) mesh.customDepthMaterial = windDepth;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    if (owners) {
      ownInstances(mesh, owners as Prop[]);
      hideBroken(mesh);
    }
    return mesh;
  }
  const put = (
    mesh: T.InstancedMesh<any, any>,
    k: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    sx: number,
    sy: number,
    sz: number,
  ) =>
    mesh.setMatrixAt(
      k,
      matrix.compose(
        place.set(x, y, z),
        turn.setFromAxisAngle(UP, yaw),
        scale.set(sx, sy, sz),
      ),
    );

  function terrain(tile: Tile, step: number) {
    const g = patch(
      CELLS / step,
      CELL * step,
      // Past the border row a coarse grid repeats the edge sample.
      (i, j) =>
        tile.heights[
          heightAt(
            Math.max(-1, Math.min(CELLS + 1, i * step)),
            Math.max(-1, Math.min(CELLS + 1, j * step)),
          )
        ],
      (i, j) => tile.cover[coverAt(i * step, j * step)],
      SKIRT[step],
    );
    const mesh = new T.Mesh(g, mats.ground);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Streets of a tile: the surface, then bridge sides and piers. */
  function* roads(tile: Tile, key: string, fine: boolean) {
    const stone = soup();
    const quad = (
      a: number[],
      b: number[],
      c: number[],
      d: number[],
      nx: number,
      ny: number,
      nz: number,
    ) => {
      const [p, q, r, s] = [a, b, c, d].map((v) =>
        stone.vertex(...(v as Vec3), nx, ny, nz),
      );
      stone.tri(p, q, r);
      stone.tri(p, r, s);
    };
    for (const { street, k } of streets.inTile(key)) {
      if (street.span) continue;
      if (k % 8 === 7) yield;
      // The fascia stands proud of the footpath, whose own skirt hangs from
      // `edge`. In one plane the paving would show through the concrete.
      const edge = street.half + FOOTPATH,
        face = edge + 0.06,
        { half } = street;
      const [a, b] = [k, k + 1].map((at) => [
        street.x[at] - tile.ox,
        street.y[at],
        street.z[at] - tile.oz,
        ...across(street, at),
      ]);
      const gap = (e: number[], off = 0) =>
        e[1] -
        groundAt(
          tile,
          e[0] + tile.ox + e[3] * off,
          e[2] + tile.oz + e[4] * off,
        );
      const long = street.s[k + 1] - street.s[k],
        pieces = Math.ceil(long / 0.5),
        along = (t: number) => a.map((n, i) => n + (b[i] - n) * t);
      // clear() (index.ts) stops people by the drop under their feet when they
      // come up against the edge, so that is where a parapet has to be.
      const sheer = [-1, 1].map((side) =>
        Array.from(
          { length: pieces },
          (_, i) =>
            gap(along((i + 0.5) / pieces), (edge - 0.55) * side) + KERB > 1.5,
        ),
      );
      const raised = Math.max(gap(a), gap(b)) >= 1.6;
      if (!raised && !sheer.flat().includes(true)) continue;
      // On a deck: parapets, fascia, soffit and a pier at every other point.
      for (const side of [-1, 1]) {
        const at = (e: number[], off: number, lift: number) => [
          e[0] + e[3] * off * side,
          e[1] + lift,
          e[2] + e[4] * off * side,
        ];
        // The way is open where another street runs in, footpaths and all.
        const open = (e: number[]) =>
          streets.paved(
            e[0] + tile.ox + e[3] * edge * side,
            e[2] + tile.oz + e[4] * edge * side,
            street,
            FOOTPATH,
          );
        // Its parapet takes over from this one there, so stop right at it.
        const meets = open(a) || open(b),
          drops = sheer[(side + 1) / 2],
          walled = (piece: number) =>
            drops[piece] && !(meets && open(along((piece + 0.5) / pieces)));
        let from = 0,
          shut = walled(0);
        for (let piece = 1; piece <= pieces; piece++) {
          const next = piece < pieces ? walled(piece) : !shut;
          if (next === shut) continue;
          const p = along(from / pieces),
            q = along(piece / pieces),
            low = shut ? 1.05 : 0;
          quad(
            at(p, face, -1.3),
            at(q, face, -1.3),
            at(q, face, low),
            at(p, face, low),
            a[3] * side,
            0,
            a[4] * side,
          );
          if (shut) {
            quad(
              at(p, edge - 0.3, 0),
              at(q, edge - 0.3, 0),
              at(q, edge - 0.3, low),
              at(p, edge - 0.3, low),
              -a[3] * side,
              0,
              -a[4] * side,
            );
            quad(
              at(p, edge - 0.3, low),
              at(q, edge - 0.3, low),
              at(q, face, low),
              at(p, face, low),
              0,
              1,
              0,
            );
            // The ends at an opening.
            for (const [end, way] of [
              [from > 0 && p, -1],
              [piece < pieces && q, 1],
            ] as const)
              if (end)
                quad(
                  at(end, edge - 0.3, 0),
                  at(end, face, 0),
                  at(end, face, low),
                  at(end, edge - 0.3, low),
                  ((b[0] - a[0]) / long) * way,
                  0,
                  ((b[2] - a[2]) / long) * way,
                );
          }
          from = piece;
          shut = next;
        }
        quad(
          at(a, 0, -1.3),
          at(b, 0, -1.3),
          at(b, face, -1.3),
          at(a, face, -1.3),
          0,
          -1,
          0,
        );
      }
      if (raised && k % 2 === 0) {
        const foot = Math.min(
            -3,
            groundAt(tile, a[0] + tile.ox, a[2] + tile.oz) - 1,
          ),
          w = half * 0.55;
        const ux = a[4],
          uz = -a[3];
        const ring = [
          [-w, -0.9],
          [w, -0.9],
          [w, 0.9],
          [-w, 0.9],
        ].map(([p, q]) => [a[0] + a[3] * p + ux * q, a[2] + a[4] * p + uz * q]);
        ring.forEach(([x0, z0], q) => {
          const [x1, z1] = ring[(q + 1) % 4],
            l = Math.hypot(x1 - x0, z1 - z0);
          quad(
            [x0, foot, z0],
            [x1, foot, z1],
            [x1, a[1] - 1.3, z1],
            [x0, a[1] - 1.3, z0],
            (z1 - z0) / l,
            0,
            (x0 - x1) / l,
          );
        });
      }
    }
    const meshes: T.Mesh<T.BufferGeometry, any>[] = [];
    const g = new T.BufferGeometry(),
      // Suppress zebras where the terrain drops away below a road deck.
      skin = yield* paving(
        streets,
        key,
        tile,
        fine,
        (street, s) => {
          const p = streets.along(street, s);
          return p.y - groundAt(tile, p.x, p.z) > 1.5;
        },
        (x, z) => groundAt(tile, x, z, 1),
      );
    if (skin) {
      g.setAttribute("position", new T.BufferAttribute(skin.position, 3));
      g.setAttribute("normal", new T.BufferAttribute(skin.normal, 3));
      g.setAttribute("lane", new T.BufferAttribute(skin.lane, 4));
      g.setAttribute("crossings", new T.BufferAttribute(skin.crossings, 2));
      g.setIndex(skin.index);
      meshes.push(new T.Mesh(g, mats.road));
    }
    const deck = stone.geometry();
    if (deck) {
      const mesh = new T.Mesh(deck, mats.concrete);
      mesh.castShadow = fine;
      meshes.push(mesh);
    }
    const flyovers = yield* moulding(streets, key, tile.ox, tile.oz, fine);
    if (flyovers) {
      const shape = new T.BufferGeometry();
      for (const name of ["position", "normal", "mould"] as const)
        shape.setAttribute(name, new T.BufferAttribute(flyovers[name], 3));
      shape.setIndex(flyovers.index);
      const mesh = new T.Mesh(shape, mats.flyover);
      mesh.castShadow = fine;
      meshes.push(mesh);
    }
    for (const mesh of meshes) mesh.receiveShadow = true;
    return meshes;
  }

  const models = new Map<string, T.BufferGeometry>();
  /** Copies of one model, which is drawn the first time that it is needed. */
  function* parked<P extends { x: number; y: number; z: number; yaw: number }>(
    tile: Tile,
    fine: boolean,
    name: string,
    draw: (w: ReturnType<typeof workshop>) => void,
    some: P[],
    pose: (p: P, k: number) => { turn?: number; pitch?: number },
  ): Steps<T.Mesh> {
    const key = name + fine;
    if (!models.has(key)) {
      const shop = workshop(fine);
      draw(shop);
      models.set(key, yield* shop.geometry());
    }
    const mesh = instances(
      models.get(key)!,
      mats.monument,
      some.length,
      (m, k) => {
        tone.set(0xffffff);
        const p = some[k],
          { turn: more = 0, pitch = 0 } = pose(p, k);
        m.setMatrixAt(
          k,
          matrix.compose(
            place.set(p.x - tile.ox, p.y, p.z - tile.oz),
            turn.setFromEuler(lean.set(0, p.yaw + more, pitch, "YXZ")),
            scale.set(1, 1, 1),
          ),
        );
        m.setColorAt(k, tone);
      },
      true,
    )!;
    mesh.userData.own = true;
    return mesh;
  }
  /** What a tile has of its own in the monuments' material. */
  function* works(
    name: string,
    fine: boolean,
    tools: ReturnType<typeof workshop>,
  ): Steps<T.Mesh> {
    const mesh = new T.Mesh(yield* tools.geometry(), mats.monument);
    mesh.name = name;
    mesh.castShadow = fine;
    mesh.receiveShadow = true;
    mesh.userData.own = true;
    return mesh;
  }
  /** The railway of a tile, and the trains that stand on it. */
  function* railway(tile: Tile, fine: boolean): Steps<T.Mesh[]> {
    const meshes: T.Mesh[] = [],
      tools = workshop(fine);
    if (yield* railwayOf(tools, tile))
      meshes.push(yield* works("railway", fine, tools));
    yield;
    const cars = netIn(tile).cars;
    for (const [name, draw] of Object.entries(VEHICLES)) {
      const some = cars.filter((c) => vehicleOf(c) === name);
      if (!some.length) continue;
      const mesh = yield* parked(tile, fine, name, draw, some, (c, k) => {
        grime(c.train, k, tone);
        // The cab at the other end of a train faces the other way.
        return name === "lead" && c.end < 0
          ? { turn: Math.PI, pitch: -c.pitch }
          : { pitch: c.pitch };
      });
      mesh.name = "train";
      meshes.push(mesh);
      yield;
    }
    return meshes;
  }
  /** The runways of a tile, and the aircraft on them. */
  function* airfield(tile: Tile, fine: boolean): Steps<T.Mesh[]> {
    const meshes: T.Mesh[] = [],
      tools = workshop(fine);
    if (tarmacOf(tools, tile)) meshes.push(yield* works("runway", fine, tools));
    const kinds = new Map<string, Parked[]>();
    for (const p of parkedIn(tile)) {
      const name = p.kind + p.paint;
      kinds.set(name, [...(kinds.get(name) ?? []), p]);
    }
    for (const [name, some] of kinds) {
      yield;
      const [{ kind, paint }] = some,
        draw = (w: ReturnType<typeof workshop>) => CRAFT[kind](w, paint);
      const mesh = yield* parked(tile, fine, name, draw, some, () => ({}));
      mesh.name = kind;
      meshes.push(mesh);
    }
    return meshes;
  }

  function houses(tile: Tile, fine: boolean) {
    const list: [
      b: Tile["buildings"][number],
      u: number,
      v: number,
      w: number,
      h: number,
      d: number,
      y: number,
      style: number,
      seed: number,
    ][] = [];
    for (const b of tile.buildings) {
      if (tile.skyline?.sites.has(b)) continue;
      const seed = b.tint / 255;
      list.push([b, 0, 0, b.w, b.h + SUNK, b.d, b.y - SUNK, b.style, seed]);
      if (b.style === STYLE.tower && b.h > 34)
        list.push([
          b,
          0,
          0,
          b.w * 0.6,
          SUNK + 4 + 6 * seed,
          b.d * 0.6,
          b.y + b.h - SUNK,
          PLAIN,
          seed,
        ]);
      else if (fine && b.style < STYLE.tower && !hipped(b, tile)) {
        const s = b.tint % 2 ? 1 : -1;
        list.push([
          b,
          b.w * 0.24 * s,
          -b.d * 0.2,
          3.4,
          SUNK + 2.7,
          4,
          b.y + b.h - SUNK,
          PLAIN,
          seed,
        ]);
      }
    }
    const mesh = instances(
      block,
      mats.city,
      list.length,
      (mesh, k) => {
        const [b, u, v, w, h, d, y, style, seed] = list[k];
        put(
          mesh,
          k,
          b.x - tile.ox + u * b.cos + v * b.sin,
          y,
          b.z - tile.oz - u * b.sin + v * b.cos,
          b.yaw,
          w,
          h,
          d,
        );
        const sheet = style === PLAIN ? 0 : facadeFor(b) + 1;
        mesh.setColorAt(
          k,
          // Two units per theme keep the fractional wash clear of rounding.
          tone.setRGB(
            style + 8 * sheet,
            seed,
            2 * shopLook(sheet - 1, style) + washOf(b.tint),
          ),
        );
      },
      fine,
    );
    if (mesh) hideBehind(mesh);
    return mesh;
  }

  function leafy(mesh: T.InstancedMesh, k: number, t: Omit<Tree, "y">) {
    const g = t.wild ? 0.8 : 1;
    mesh.setColorAt(
      k,
      tone.setRGB(
        (0.075 + 0.07 * t.tone) * g,
        (0.15 + 0.05 * t.tone) * g,
        0.035 * g,
      ),
    );
  }
  // Dense woodland is batched in cells this wide. Each has both crowns.
  const GROVE = 64,
    woods = new Map<
      T.InstancedMesh,
      { clump: T.InstancedMesh; x: number; z: number }
    >();
  const clumps = (tile: Tile, list: Tree[]) =>
    instances(
      lump,
      mats.leaves,
      list.length,
      (m, k) => {
        const t = list[k],
          h = tall(t);
        put(
          m,
          k,
          t.x - tile.ox,
          t.y + h * 0.66,
          t.z - tile.oz,
          t.tone * 6.28,
          h * (0.36 + 0.1 * t.tone),
          h * 0.31,
          h * (0.38 + 0.07 * t.tone),
        );
        leafy(m, k, t);
      },
      false,
      list,
    );
  function* trees(
    tile: Tile,
    fine: boolean,
    grove: Tree[] = tile.trees,
  ): Steps<(T.InstancedMesh | null)[]> {
    if (fine) {
      // Split dense woodland so off-camera trees can be culled. A single
      // tile-wide batch can otherwise fill even a 40 m shadow pass.
      if (grove === tile.trees && grove.length > 500) {
        // Batches also draw nearest first, which saves shading the leaves
        // hidden behind the closest trees.
        const cells = new Map<string, Tree[]>();
        for (const t of grove) {
          const key = Math.floor(t.x / GROVE) + "_" + Math.floor(t.z / GROVE);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key)!.push(t);
        }
        const all: (T.InstancedMesh | null)[] = [];
        for (const list of cells.values()) {
          yield;
          const parts = yield* trees(tile, true, list),
            leaves = parts.find((m) => m?.geometry === crown);
          all.push(...parts);
          if (!leaves) continue;
          // Past the mist line a solid clump passes for a crown and costs a
          // fraction of its overlapping leaf cards.
          const clump = clumps(
            tile,
            list.filter((t) => !t.palm),
          )!;
          clump.userData.standIn = true;
          clump.visible = false;
          const { x, z } = list[0];
          woods.set(leaves, {
            clump,
            x: (Math.floor(x / GROVE) + 0.5) * GROVE,
            z: (Math.floor(z / GROVE) + 0.5) * GROVE,
          });
          all.push(clump);
        }
        return all;
      }
      const palms = grove.filter((t) => t.palm);
      const broadleaf = grove.filter((t) => !t.palm);
      const mangroves = broadleaf.filter((t) => t.mangrove);
      const scrub: Omit<Tree, "y">[] = broadleaf.filter(
        (t) => (t.wild || t.mangrove) && t.tone < (low ? 0.26 : 0.68),
      );
      // Reuse the scrub batch for low beds on the planted walks.
      for (const t of palms)
        if (t.bedYaw != null) {
          for (let j = -3; j <= 3; j++) {
            const x = t.x + j * 1.36 * Math.sin(t.bedYaw),
              z = t.z + j * 1.36 * Math.cos(t.bedYaw);
            scrub.push({
              x,
              z,
              bed: true,
              size: 1.5,
              tone: 0.5 + 0.4 * Math.sin(j * 9 + t.tone),
            });
          }
        }
      return [
        palmInstances(tile, palms, palmStem, mats.bark),
        palmInstances(tile, palms, palmTop, mats.palmLeaves),
        instances(
          roots,
          mats.bark,
          mangroves.length,
          (m, k) => {
            const t = mangroves[k];
            put(
              m,
              k,
              t.x - tile.ox,
              t.y,
              t.z - tile.oz,
              t.tone * 6.28,
              1,
              1,
              1,
            );
          },
          false,
        ),
        instances(
          shrub,
          mats.sprigs,
          scrub.length,
          (m, k) => {
            const t = scrub[k];
            const offset = t.bed ? 0 : 1.2;
            const x = t.x + Math.sin(t.tone * 23) * offset,
              z = t.z + Math.cos(t.tone * 23) * offset;
            const size = 1.5 + t.size * 0.44;
            put(
              m,
              k,
              x - tile.ox,
              groundAt(tile, x, z) - 0.48,
              z - tile.oz,
              t.tone * 12,
              size,
              t.bed ? 1.33 : 1.25 + t.tone * 1.25,
              size * 0.91,
            );
            leafy(m, k, t);
          },
          false,
        ),
        instances(
          crown,
          mats.sprigs,
          broadleaf.length,
          (m, k) => {
            const t = broadleaf[k];
            put(
              m,
              k,
              t.x - tile.ox,
              t.y,
              t.z - tile.oz,
              t.tone * 6.28,
              tall(t) * (0.84 + 0.36 * t.tone),
              tall(t),
              tall(t) * (0.85 + 0.3 * t.tone),
            );
            leafy(m, k, t);
          },
          true,
          broadleaf,
        ),
        instances(
          trunk,
          mats.bark,
          broadleaf.length,
          (m, k) => {
            const t = broadleaf[k];
            put(
              m,
              k,
              t.x - tile.ox,
              t.y - 0.4,
              t.z - tile.oz,
              t.tone * 6.28,
              tall(t) * 0.45,
              tall(t) * 0.64 + 0.4,
              tall(t) * 0.45,
            );
          },
          true,
          broadleaf,
        ),
      ];
    }
    // From afar a third of the forest, grown to cover the rest.
    const some = tile.trees.filter((t, k) => !t.wild || k % 3 === 0);
    return [
      instances(
        bush,
        mats.leaves,
        some.length,
        (m, k) => {
          const t = some[k],
            s = t.size * (t.wild ? 1.5 : 1);
          put(
            m,
            k,
            t.x - tile.ox,
            // Down to the ground, so a ridge shows woods rather than discs.
            t.y + tall(t) * 0.46,
            t.z - tile.oz,
            t.tone * 6.28,
            s * 0.85,
            tall(t) * 0.52,
            s * 0.85,
          );
          leafy(m, k, t);
        },
        false,
        some,
      ),
    ];
  }

  return {
    materials: mats,
    textures: Object.values(textures).filter((t) => !!t),
    /** One of each thing that stands in a few places only (samples.ts). */
    samples: () =>
      [monuments, flock, flora, fauna, plumes, gulls].flatMap((make) =>
        make.samples(),
      ),
    shelves,
    /** @param admit whether something new can be drawn without a stall */
    focus(
      x: number,
      z: number,
      admit: (root: T.Object3D) => boolean = () => true,
    ) {
      details.update(x, z, admit);
      for (const [leaves, { clump, ...at }] of woods) {
        const near = Math.hypot(at.x - x, at.z - z) < (low ? 80 : 105);
        leaves.visible = near;
        clump.visible = !near;
      }
    },
    /** @returns level 2 in full detail, level 1 for the distance */
    build(tile: Tile, level: number, key: string): T.Group {
      return finish(this.steps(tile, level, key));
    },
    /** The same in steps that take a few ms each at most. */
    *steps(tile: Tile, level: number, key: string): Generator<void, T.Group> {
      const fine = level === 2,
        group = new T.Group();
      group.name = "map " + key;
      group.position.set(tile.ox, 0, tile.oz);
      const parts: (T.Object3D | null)[] = [terrain(tile, fine ? 1 : 2)];
      yield;
      parts.push(...(yield* roads(tile, key, fine)));
      yield;
      parts.push(houses(tile, fine), skyline(tile, fine));
      yield;
      parts.push(...(yield* monuments(tile, fine)));
      yield;
      parts.push(...(yield* railway(tile, fine)));
      yield;
      parts.push(...(yield* airfield(tile, fine)));
      yield;
      parts.push(...(yield* trees(tile, fine)));
      yield;
      // Culled by a close-fitting box (render/culling.ts). Their spheres are as
      // tall as the tile is wide, which puts every street in every puddle.
      for (const p of parts) if (p) p.userData.still = true;
      parts.push(...plumes(tile, fine));
      // Far tiles draw no posts, only their light.
      for (const [geometry, list, owners] of [
        [streetGlow, tile.posts, tile.posts],
        [deckGlow, tile.deckPosts ?? [], null],
      ] as const) {
        const glow = instances(
          geometry,
          glowMaterial,
          list.length,
          (m, k) => {
            const { x, y, z, yaw, rise } = list[k];
            m.setMatrixAt(
              k,
              placeGlow(matrix, x - tile.ox, y, z - tile.oz, yaw, rise),
            );
          },
          false,
          owners,
        );
        if (!glow) continue;
        glow.userData.still = true;
        parts.push(glow);
      }
      if (fine) {
        details.add(group, tile);
        yield;
        parts.push(...moorings(tile), ...flora(tile));
        yield;
        parts.push(...fauna(tile), ...gulls(tile));
        yield;
        for (const site of tile.landmarks ?? [])
          if (site.wetland) parts.push(...flock(tile, site));
        const lamps = instances(
          lamp,
          mats.metal,
          tile.posts.length,
          (m, k) => {
            const p = tile.posts[k];
            put(m, k, p.x - tile.ox, p.y, p.z - tile.oz, p.yaw, 1, 1, 1);
          },
          true,
          tile.posts,
        );
        if (lamps) lamps.userData.still = true;
        parts.push(lamps);
        const high = tile.deckPosts ?? [],
          poles = instances(
            lamp,
            mats.metal,
            high.length,
            (m, k) => {
              const p = high[k];
              put(m, k, p.x - tile.ox, p.y, p.z - tile.oz, p.yaw, 1, 1, 1);
            },
            true,
          );
        if (poles) poles.userData.still = true;
        parts.push(poles);
        const lights = tile.signals ?? [];
        for (const [geometry, material, lit] of [
          [signal.post, signal.paint, false],
          [signal.lights, signal.glow, true],
        ] as const) {
          const mesh = instances(
            geometry,
            material,
            lights.length,
            (m, k) => {
              const p = lights[k];
              put(m, k, p.x - tile.ox, p.y, p.z - tile.oz, p.yaw, 1, 1, 1);
              // Read by the shader as its place in the cycle, not as a colour.
              if (lit) m.setColorAt(k, tone.setRGB(p.offset / 64, p.axis, 1));
            },
            !lit,
            lights,
          );
          if (mesh) mesh.userData.still = true;
          parts.push(mesh);
        }
        const wiring = tile.wiring ?? { poles: [], wires: [] };
        for (let model = 0; model < MODELS; model++) {
          const list = wiring.poles.filter((p) => p.model === model),
            mesh = instances(
              poleShapes[model],
              poleMaterial,
              list.length,
              (m, k) => {
                const p = list[k];
                put(m, k, p.x - tile.ox, p.y, p.z - tile.oz, p.yaw, 1, 1, 1);
              },
              true,
            );
          if (mesh) mesh.userData.still = true;
          parts.push(mesh);
        }
        if (wiring.wires.length) {
          const local = (p: number[]) => [p[0] - tile.ox, p[1], p[2] - tile.oz];
          const wires = cableMesh(
            cableGeometry(
              wiring.wires.map((w) => ({ ...w, a: local(w.a), b: local(w.b) })),
            ),
            wireLook,
          );
          wires.name = "wires";
          parts.push(wires);
        }
      }
      for (const l of tile.lakes) {
        const pond = new T.Mesh(
          new T.PlaneGeometry(l.x1 - l.x0, l.z1 - l.z0).rotateX(-Math.PI / 2),
          seaMaterial,
        );
        pond.position.set(
          (l.x0 + l.x1) / 2 - tile.ox,
          l.y,
          (l.z0 + l.z1) / 2 - tile.oz,
        );
        parts.push(pond);
      }
      // The coarse ground can cut above the fine street it was graded for.
      if (!fine)
        for (const p of parts)
          if (p?.material === mats.road) p.position.y = 0.3;
      for (const p of parts) if (p) group.add(p);
      group.traverse((o) => {
        o.updateMatrix();
        o.matrixAutoUpdate = false;
      });
      for (const p of parts)
        if (p?.isInstancedMesh && p.userData.still) {
          reduceScenery(p);
          yield;
        }
      return group;
    },
    retire(group: T.Group) {
      details.remove(group);
      const drawn = new Set<T.Object3D>(group.children);
      for (const shelf of shelves)
        if (drawn.has(shelf.wares[0].pieces[0].mesh)) {
          shelf.gone = true;
          shelves.delete(shelf);
        }
      group.removeFromParent();
      for (const o of group.children) {
        // Landmarks are cached per site and level. The tile's own railway is not.
        if (o.material === mats.monument && !o.userData.own) continue;
        if (o.isInstancedMesh) {
          woods.delete(o as T.InstancedMesh);
          // These carry their own attributes on a copy of the model.
          if (o.name === "plumes" || o.name === "gulls") o.geometry.dispose();
          o.dispose(); // its geometry is shared
          continue;
        }
        // Only the patch index is shared. Release private road and lake indices.
        if (o.material === mats.ground) o.geometry.setIndex(null);
        o.geometry.dispose();
      }
    },
    /** The whole city at 64 m, one mesh per tile, for the far distance. */
    overview(buffer: ArrayBuffer, keys: string[]) {
      const n = CELLS / 8,
        nx = (RANGE.x1 - RANGE.x0) * n + 1,
        nz = (RANGE.z1 - RANGE.z0) * n + 1,
        heights = new Int16Array(buffer, 0, nx * nz),
        cover = new Uint8Array(buffer, nx * nz * 2, nx * nz);
      const at = (i: number, j: number) =>
        Math.max(0, Math.min(nz - 1, j)) * nx +
        Math.max(0, Math.min(nx - 1, i));
      const meshes = new Map<string, T.Mesh<T.BufferGeometry, any>>();
      const blocks = new Map<string, T.Mesh[]>();
      for (const key of keys) {
        const [tx, tz] = key.split("_").map(Number),
          i0 = (tx - RANGE.x0) * n,
          j0 = (tz - RANGE.z0) * n;
        const mesh = new T.Mesh(
          patch(
            n,
            TILE / n,
            (i, j) => heights[at(i0 + i, j0 + j)] / 100,
            (i, j) => cover[at(i0 + i, j0 + j)],
            SKIRT[8],
          ),
          mats.ground,
        );
        mesh.position.set(tx * TILE, 0, tz * TILE);
        mesh.userData.still = true;
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        meshes.set(key, mesh);
        const block = `${Math.floor(tx / BLOCK)}_${Math.floor(tz / BLOCK)}`;
        if (!blocks.has(block)) blocks.set(block, []);
        blocks.get(block)!.push(mesh);
      }
      // Far out, sixteen tiles of bare ground are one draw.
      const wholes = [...blocks.values()].map((tiles) => {
        const ground = new T.Mesh(
          mergeGeometries(
            tiles.map((t) => t.geometry.clone().applyMatrix4(t.matrix)),
          ),
          mats.ground,
        );
        ground.userData.still = true;
        ground.matrixAutoUpdate = false;
        return { ground, tiles };
      });
      const streamed = new Set<T.Mesh>();
      const settle = () => {
        for (const { ground, tiles } of wholes) {
          ground.visible = !tiles.some((t) => streamed.has(t));
          for (const t of tiles)
            t.visible = !ground.visible && !streamed.has(t);
        }
      };
      settle();
      /** Draw a tile's coarse ground, or leave that to its own mesh. */
      const show = (key: string, on: boolean) => {
        const mesh = meshes.get(key)!;
        if (on) streamed.delete(mesh);
        else streamed.add(mesh);
        settle();
      };
      const height = (x: number, z: number) => {
        const u = (x / TILE - RANGE.x0) * n,
          v = (z / TILE - RANGE.z0) * n;
        return heights[at(Math.round(u), Math.round(v))] / 100;
      };
      const all = [...meshes.values(), ...wholes.map((w) => w.ground)];
      return { meshes: all, show, height };
    },
  };
}
