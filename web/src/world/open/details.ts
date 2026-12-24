// Near-tile details. Everything is in its host's frame: +Z looks out at
// the street, +X runs along the frontage, y=0 is the foot of the building.
import * as T from "three";
import { cartCanopy } from "../cart-canopy.ts";
import { ownInstances } from "../../physics/props.ts";
import { stocktake } from "../../physics/shelves.ts";
import { windDepth } from "../../render/breeze.ts";
import { hideBroken } from "../../render/owned.ts";
import { STYLE, TILE } from "./geo.ts";
import { HOME, layOut, RELIEF } from "./facade-relief.ts";
import { FACADE, shedRoof, shedWall, type createFacades } from "./facades.ts";
import { bays, shedDoor, wallWash } from "../storefronts.ts";
import { marketStall } from "./market.ts";
import { vadaPavStand } from "../vada-pav.ts";
import { hash } from "./scatter.ts";
import { settler, type Solid } from "../settle.ts";
import type { Box, Furniture, Tile } from "../../types/open-world.ts";
import type { Stock } from "./market.ts";
import type { createGroundCover } from "./groundcover.ts";
import type { Point } from "../../types/vehicles.ts";
import type { Shelf, WareOf } from "../../physics/shelves.ts";

/** Adds one instance in its host's frame. */
/** Something that gets fittings: a building, furniture or a lamp's plate. */
type Host = Point & {
  yaw: number;
  cos: number;
  sin: number;
  [detail: string]: any;
};
/** A block of a tile, and what it draws while the player is near. */
interface Cell {
  x: number;
  z: number;
  tile: Tile;
  hosts: Host[];
  plants?: T.Object3D[];
  meshes?: T.Object3D[];
}
type Piece = (
  u: number,
  y: number,
  v: number,
  w: number,
  h: number,
  d: number,
  colour: number,
  finish?: number,
  pitch?: number,
  roll?: number,
  spin?: number,
) => void;

const STRIPES = 1,
  IRON = 2,
  TILES = 3,
  TANK = 4,
  VENTS = 5,
  CLOTH = 6,
  SIGN = 7,
  PRINT = SIGN + 16,
  DISTRICT = PRINT + 5,
  POSTER = DISTRICT + 512,
  TERRACOTTA = POSTER + 4,
  SPINE = TERRACOTTA + 1,
  SHEETING = SPINE + 1;
const STEEL = 0x464849,
  STONE = 0xb7aa94,
  CREAM = 0xe1d8bd,
  RUSTY = 0x8a7164;
const HALF = Math.PI / 2;
const CANVAS = [0x135876, 0x287061, 0xa03929, 0xd69734, 0x384e7c, 0x863855];
const FABRIC = [...CANVAS, 0xf0d08f, 0xdda7b2, 0xeee6cf];
const pick = (colours: number[], t: number) =>
  colours[Math.floor(t * colours.length)];

// The integer part above the RGB range selects a finish. This keeps one
// shared geometry per shape, including for panels that use the shop atlas.
export const detailShader = {
  pars: "uniform sampler2D streetPrint,districtMap; varying vec3 vPaint, vAt, vFace; varying vec2 vPanel; varying float vFinish;",
  vertex: `
    vFinish=floor(instanceColor.r*.5);
    vPaint=instanceColor-vec3(2.*vFinish,0.,0.);
    vPanel=uv; vFace=normal;
    // Sheeting is measured in metres, along the wall or the ridge and up.
    if(floor(vFinish+.5)==${SHEETING}.){
      vPanel=vec2(abs(normal.x)>.01?position.z*length(instanceMatrix[2].xyz):position.x*length(instanceMatrix[0].xyz),
        position.y*length(instanceMatrix[1].xyz));
    }
    vAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`,
  color: `
    float finish=floor(vFinish+.5);
    vec3 paint=vPaint;
    wSlope=vec2(0.);
    vec2 dx=dFdx(vPanel),dy=dFdy(vPanel);
    float a=fwidth(vPanel.x),b=fwidth(vPanel.y);
    float wear=oNoise(vAt.xz*1.9+vAt.y*.7);
    if(finish==${STRIPES}.){
      float stripe=step(.55,fract(vPanel.x*9.));
      paint=mix(paint,vec3(.84,.75,.59),mix(stripe,.45,smoothstep(.025,.13,a))*.85);
      paint*=.75+.25*sin(3.14159*vPanel.y);
    }else if(finish==${IRON}.){
      paint*=.82+.16*cos(201.*vPanel.x)*(1.-smoothstep(.006,.035,a));
    }else if(finish==${SHEETING}.){
      // Corrugated, with rust running down from the laps. On a roof some
      // sheets are of fibreglass and let the light in.
      vec2 seed=floor(vec2(vPaint.g*97.,vPaint.b*89.));
      vec2 sheet=vec2(floor(vPanel.x/.92),floor(vPanel.y/.9));
      float own=oHash(sheet+seed),fine=1.-smoothstep(.04,.16,a);
      float run=oNoise(vec2(vPanel.x*2.7,vPanel.y*.7)+seed)*.6+oNoise(vec2(vPanel.x*9.,vPanel.y*2.3))*.4;
      bool slope=abs(vFace.x)>.01&&vFace.y>.01;
      if(slope&&mod(sheet.x,6.)<1.&&oHash(sheet.xx+seed)>.25)paint=vec3(.5,.54,.46);
      else{
        paint*=.88+.2*own;
        paint=mix(paint,vec3(.17,.075,.035),.7*smoothstep(.6,.86,run+.3*step(own,.04)));
      }
      paint*=1.+.2*cos(41.888*vPanel.x)*fine;
      paint*=1.-.35*fine*step(fract(vPanel.x/.92),.03);
    }else if(finish==${TILES}.){
      vec2 q=vAt.xz*3.;
      float rib=cos(dot(q,vec2(6.28,6.28)));
      float row=fract(vAt.y*8.);
      paint*=.82+(.14*rib+.3*(row-.5))*(1.-smoothstep(.12,.9,fwidth(q.x)+fwidth(q.y)));
    }else if(finish==${TANK}.){
      if(abs(vFace.y)<.5)paint*=.8+.2*sin(50.*vPanel.y);
    }else if(finish==${VENTS}.&&vFace.z>.5){
      vec2 p=abs(vPanel-.5);
      if(p.x<.39&&p.y<.33) paint*=.35+.25*cos(vPanel.y*80.);
    }else if(finish==${CLOTH}.){
      float folds=sin(22.*vPanel.x+1.6*sin(vPanel.y*3.));
      paint*=.8+.2*folds;
      if(abs(vPanel.y-.12)<.04)paint=mix(paint,vec3(.79,.58,.3),.58);
    }else if(finish==${TERRACOTTA}.){
      float y=vPanel.y;
      float border=step(abs(y-.61),.012)+step(abs(y-.734),.012);
      float wave=step(abs(y-.67-.031*sin(75.4*vPanel.x)),.013);
      paint=mix(paint,vec3(.88,.58,.28),max(border,wave)*.92);
    }else if(finish==${SPINE}.){
      float line=step(abs(.86-vPanel.y),.021)+step(abs(.13-vPanel.y),.028);
      float title=step(.22,vPanel.y)*step(vPanel.y,.74)*step(abs(vPanel.x-.5),.17)*step(.3,fract(vPanel.y*18.));
      paint=mix(paint,vec3(.91,.76,.45),max(line,title)*.91);
    }else if(finish>=${POSTER}.&&abs(vFace.z)>.5){
      vec2 scale=vec2(512.,320.)/vec2(textureSize(districtMap,0));
      vec2 pos=vec2(finish-${POSTER}.,0.)+.008+.984*vPanel;
      paint=textureGrad(districtMap,pos*scale,dx*scale,dy*scale).rgb;
    }else if(finish>=${DISTRICT}.&&abs(vFace.z)>.5){
      float id=finish-${DISTRICT}.;
      vec2 grid=vec2(textureSize(districtMap,0))/vec2(256.,80.);
      vec2 cell=vec2(mod(id,grid.x),grid.y-1.-floor(id/grid.x));
      vec2 edge=min(vPanel,1.-vPanel)*vec2(3.2,1.);
      float frame=1.-smoothstep(.018,.03,abs(min(edge.x,edge.y)-.05));
      float letters=textureGrad(districtMap,(cell+vPanel)/grid,dx/grid,dy/grid).r;
      paint=mix(paint,vec3(.95,.96,.88),max(frame,sqrt(letters)));
    }else if(finish>=${PRINT}.&&vFace.z>.5){
      float id=finish-${PRINT}.;
      // Two rows of two, over one sign as wide as both (street-print.mjs).
      bool wide=id>3.5;
      vec2 span=wide?vec2(1.,.2):vec2(.5,.4);
      vec2 from=wide?vec2(0.):vec2(mod(id,2.)*.5,.6-.4*floor(id*.5));
      paint=textureGrad(streetPrint,from+span*(.008+.984*vPanel),dx*span*.984,dy*span*.984).rgb;
    }else if(finish>=${SIGN}.&&vFace.z>.5){
      float panel=finish-${SIGN}.;
      paint=panel<8.?shopDisplay(mod(panel,2.),floor(panel*.5),vPaint.r,0.,vPanel,dx,dy)
                    :oFront(panel,vPanel,dx,dy);
    }
    // Batches turn each piece, so work out which way this face looks.
    vec3 facing=normalize(cross(dFdx(vAt),dFdy(vAt)));
    if(finish<.5){
      bool lying=abs(facing.y)>.6;
      paint=weathered(paint,lying?vAt.xz:vec2(dot(vAt.xz,normalize(vec2(-facing.z,facing.x)+1.e-5)),vAt.y),lying?0.:.6,9.);
      wSlope=vec2(0.);
    }
    diffuseColor.rgb=paint*(.76+.42*wear);`,
};

// Handcarts share the kiosk batches for the stock and chassis. Only the
// rubber tyres and the two-tone, wind-driven parasol need their own shapes.
function handcart(
  { variant: t, x, z }: { variant: number; x: number; z: number },
  box: Piece,
  drum: Piece,
  fruit: Piece,
  wheel: Piece,
  cloth: Piece,
  ware: WareOf,
) {
  const paint = pick(CANVAS, hash(Math.round(x), Math.round(z), 7181));
  const wood = 0xa06336;
  const type = Math.floor(3 * t);
  for (const side of [-1, 1]) {
    const x = side * 0.61;
    drum(x, 0.34, 0, 0.064, 0.99, 0.064, STEEL, 0, Math.PI / 2);
    for (const face of [-1, 1]) {
      const z = face * 0.451;
      wheel(x, 0.34, z, 1, 1, 1, 0x292729);
      // Spokes cross at the hub, each a little deeper than the last.
      for (let i = 0; i < 6; i++)
        box(
          x,
          0.34,
          z,
          0.012,
          0.614,
          0.012 + i * 0.004,
          0xb1a99a,
          0,
          0,
          (i * Math.PI) / 6,
        );
      box(x, 0.515, face * 0.36, 0.088, 0.39, 0.08, paint);
    }
    box(0, 0.724, side * 0.39, 2, 0.145, 0.082, paint);
    box(side * 0.954, 0.816, 0, 0.064, 0.155, 0.84, wood);
  }
  box(0, 0.767, 0, 1.92, 0.11, 0.83, wood);
  box(0, 0.701, 0.435, 1.96, 0.026, 0.014, CREAM);
  drum(0, 1.675, -0.22, 0.046, 1.96, 0.046, STEEL);
  for (let k = 0; k < 12; k++)
    cloth(
      0,
      2.23,
      -0.22,
      1.19,
      1,
      1.19,
      k % 2 ? CREAM : paint,
      0,
      0,
      0,
      (k * Math.PI) / 6,
    );
  drum(0, 2.635, -0.22, 0.095, 0.083, 0.095, paint);
  if (type === 0) {
    // Green coconuts, some trimmed for drinking, and a bundle of straws.
    for (let row = 0; row < 3; row++)
      for (let j = 0; j < 6; j++) {
        const v = hash(j, row, 33),
          x = (j - 2.55) * 0.25 - 0.11,
          z = (row - 1) * 0.241;
        ware("fruit", () => {
          fruit(
            x,
            0.956,
            z,
            0.241,
            0.266 + 0.04 * v,
            0.239,
            v < 0.5 ? 0x8aab26 : 0x577526,
          );
          if (row === 2 && j % 2 === 0) {
            drum(x, 1.083, z, 0.159, 0.043, 0.159, 0xf4dda7);
            drum(x, 1.18, z, 0.014, 0.21, 0.014, 0xc14134);
          }
        });
      }
    ware("metal", () => {
      drum(0.746, 0.935, 0.17, 0.154, 0.23, 0.154, 0xb3a193);
      for (let j = -2; j <= 2; j++)
        box(
          0.746 + j * 0.025,
          1.136,
          0.17,
          0.015,
          0.29,
          0.015,
          j % 2 ? CREAM : paint,
          0,
          0,
          -j * 0.09,
        );
    });
  } else if (type === 1) {
    // Woven flower baskets, strings of marigolds draped over the rail.
    const flowers = [0xffb51d, 0xc12840, 0xff6c0e];
    for (let j = 0; j < 3; j++) {
      const x = (j - 1) * 0.612;
      ware("wood", () => {
        drum(x, 0.905, 0.046, 0.55, 0.2, 0.55, 0xbe884a, TANK);
        fruit(x, 1.015, 0.046, 0.554, 0.245, 0.554, flowers[j]);
      });
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        ware("fruit", () =>
          fruit(
            x + Math.cos(a) * 0.202,
            1.096,
            0.046 + Math.sin(a) * 0.202,
            0.135,
            0.131,
            0.135,
            flowers[j],
          ),
        );
      }
      for (let i = -5; i <= 5; i++) {
        const a = (i * Math.PI) / 10;
        ware(
          "fruit",
          () =>
            fruit(
              x + 0.27 * Math.sin(a),
              0.829 - 0.234 * Math.cos(a),
              0.476,
              0.089,
              0.091,
              0.085,
              i % 4 === 0 ? CREAM : flowers[2 - j],
            ),
          j,
        );
      }
    }
  } else {
    // Nimbu soda: glass bottles in a crate, a cooler and a tray of limes.
    ware("wood", () => {
      box(-0.614, 0.94, 0, 0.572, 0.235, 0.655, paint);
      for (const face of [-1, 1])
        box(-0.614, 1.011, face * 0.33, 0.48, 0.048, 0.018, CREAM);
    });
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const x = -0.614 + i * 0.15,
          z = j * 0.18;
        const tint = j % 2 ? 0x29704c : 0x22767a;
        ware("glass", () => {
          drum(x, 1.13, z, 0.103, 0.187, 0.103, tint);
          drum(x, 1.267, z, 0.043, 0.126, 0.043, tint);
          drum(x, 1.331, z, 0.06, 0.023, 0.06, CREAM);
        });
      }
    ware("plastic", () => {
      drum(0.575, 1.127, -0.051, 0.559, 0.616, 0.559, 0xb9372c, TANK);
      drum(0.575, 1.43, -0.051, 0.589, 0.092, 0.589, CREAM);
      box(0.575, 0.97, 0.259, 0.07, 0.067, 0.14, STEEL);
    });
    ware("wood", () =>
      drum(-0.037, 0.874, 0.118, 0.473, 0.106, 0.473, 0xc2b3a4),
    );
    for (let j = 0; j < 12; j++) {
      const a = j * 2.4,
        r = 0.052 * Math.sqrt(j);
      ware("fruit", () =>
        fruit(
          -0.037 + r * Math.cos(a),
          1.032 - r * 0.4,
          0.118 + r * Math.sin(a),
          0.114,
          0.111,
          0.113,
          j % 2 ? 0x8eac22 : 0xf5d135,
        ),
      );
    }
  }
}

// Blue enamel plates project over the pavement. Both faces are legible
// from the road, with the support and clamps behind the painted border.
function districtPlate(p: Furniture, box: Piece, drum: Piece) {
  const spin = Math.PI / 2;
  for (const y of [2.99, 3.64]) {
    drum(0, y, 0, 0.23, 0.094, 0.23, STEEL);
    box(0, y, -1.17, 0.09, 0.085, 2.37, STEEL);
  }
  box(0, 3.315, -1.28, 2.44, 0.8, 0.14, STEEL, 0, 0, 0, spin);
  box(
    0,
    3.315,
    -1.28,
    2.4,
    0.75,
    0.16,
    0x154a7d,
    DISTRICT + p.district!,
    0,
    0,
    spin,
  );
  for (let j = 0; j < 4; j++)
    drum(0, 0.64 + j * 0.19, 0, 0.21, 0.19, 0.21, j % 2 ? 0x282827 : 0xe3a62a);
}

function streetProp(
  p: Stock,
  box: Piece,
  drum: Piece,
  fruit: Piece,
  wheel: Piece,
  ware: WareOf,
) {
  const { kind, w, variant: t } = p;
  const colour = pick(CANVAS, t);
  if (kind === "pottery" || kind === "fish" || kind === "books")
    return marketStall(p, box, drum, fruit, STRIPES, TERRACOTTA, SPINE, ware);
  if (kind === "vadapav")
    return vadaPavStand(t, {
      box,
      drum,
      oval: fruit,
      sign: (x, y, z, w, h) => box(x, y, z, w, h, 0.03, 0xb3211c, PRINT + 4),
      ware,
    });
  if (kind === "shelter" || kind === "bench") {
    const shelter = kind === "shelter";
    for (const side of [-1, 1]) {
      box(side * 0.71, 0.2, 0, 0.13, 0.54, 0.5, STEEL);
      box(side * 0.84, 0.61, -0.23, 0.06, 0.56, 0.06, STEEL);
      if (shelter) box(side * 1.7, 1.22, -0.31, 0.1, 2.62, 0.1, STEEL);
    }
    for (const z of [-0.14, 0, 0.14])
      box(0, 0.46, z, 1.95, 0.07, 0.125, colour);
    for (const y of [0.66, 0.81]) box(0, y, -0.19, 1.95, 0.12, 0.055, colour);
    if (shelter) {
      box(0, 2.56, 0.31, w + 0.15, 0.14, 1.62, 0xb4261a);
      box(0, 2.46, 1.08, w + 0.15, 0.09, 0.07, CREAM);
      box(0, 0.86, -0.31, w - 0.2, 0.06, 0.06, STEEL);
      // A projecting nameboard and a framed travel poster beside the timetable.
      box(0, 2.59, 1.14, 2.08, 0.68, 0.1, STEEL);
      box(0, 2.59, 1.2, 2.04, 0.64, 0.055, 0xb2231d, DISTRICT + p.district!);
      box(
        0.39,
        1.58,
        -0.32,
        2.39,
        1.43,
        0.075,
        STEEL,
        POSTER + Math.floor(4 * t),
      );
      box(0.39, 2.29, -0.32, 2.42, 0.06, 0.12, STEEL);
      for (const u of [-0.8, 1.58])
        box(u, 1.57, -0.32, 0.064, 1.52, 0.12, STEEL);
      box(-1.24, 1.59, -0.26, 0.72, 1.14, 0.09, CREAM, SIGN + 15);
    }
  } else if (kind === "kiosk") {
    // Counter, raised sill, canvas rain cover and a framed shop display.
    box(0, 1.06, 0, w, 2.32, 1.04, colour);
    box(
      0,
      1.32,
      0.525,
      w - 0.14,
      1.76,
      0.04,
      colour,
      SIGN + 2 * Math.floor((t * 8) % 4) + (t < 0.5 ? 0 : 1),
    );
    box(0, 0.72, 0.59, w + 0.08, 0.09, 0.34, STONE);
    for (const side of [-1, 1])
      box(side * 0.99, 1.5, 0.56, 0.055, 1.62, 0.06, STEEL);
    if (t < 0.5) {
      // Steel tea urn, lid and a stack of cups.
      ware("metal", () => {
        drum(-0.69, 0.99, 0.66, 0.25, 0.46, 0.25, 0xb5aaa1);
        drum(-0.69, 1.24, 0.66, 0.27, 0.05, 0.27, STEEL);
        drum(-0.69, 1.29, 0.66, 0.07, 0.06, 0.07, STEEL);
      });
      ware("plastic", () =>
        drum(-0.43, 0.89, 0.66, 0.1, 0.25, 0.1, CREAM, TANK),
      );
    } else {
      // Slatted crates with a row of oranges and limes.
      for (const side of [-1, 1]) {
        ware("wood", () => {
          for (const y of [0.81, 0.88])
            box(side * 0.47, y, 0.67, 0.81, 0.055, 0.24, 0x865830);
        });
        for (let row = 0; row < 2; row++)
          for (let j = 0; j < 6 - row; j++) {
            const r = hash(j, row + side, 18),
              size = 0.115 + 0.016 * r;
            ware("fruit", () =>
              fruit(
                side * 0.47 + (j - 2.5 + 0.5 * row) * 0.124,
                0.952 + row * 0.098,
                0.67 + 0.024 * r,
                size,
                size,
                size,
                side < 0
                  ? r < 0.5
                    ? 0xff9d0d
                    : 0xe6740d
                  : r < 0.5
                    ? 0xb8bf31
                    : 0x87a128,
              ),
            );
          }
      }
    }
    box(0, 2.34, 0.16, w + 0.22, 0.09, 1.56, colour, STRIPES, 0.1);
    box(0, 2.17, 0.94, w + 0.22, 0.21, 0.04, colour, STRIPES);
  } else if (kind === "postbox") {
    // Pillar box with a cast foot, rounded rain hood and enamel plate.
    drum(0, 0.112, 0, 0.614, 0.284, 0.614, STEEL);
    drum(0, 0.8, 0, 0.53, 1.2, 0.53, 0xb32126);
    drum(0, 1.35, 0, 0.615, 0.13, 0.615, 0x921922);
    fruit(0, 1.42, 0, 0.61, 0.26, 0.61, 0xbf2726);
    box(0, 1.165, 0.251, 0.338, 0.076, 0.072, 0x271d1e);
    box(0, 1.227, 0.269, 0.383, 0.044, 0.134, 0xa11d1d);
    box(0, 0.858, 0.266, 0.295, 0.287, 0.033, CREAM, PRINT + 3);
  } else if (kind === "papers") {
    // Metal rack, hanging broadsheets and bundles on the low shelf.
    box(0, 0.16, 0, w, 0.38, 0.77, colour);
    for (const side of [-1, 1])
      box(0.94 * side, 1.19, -0.28, 0.059, 2.41, 0.073, STEEL);
    box(0, 2.37, -0.03, w + 0.1, 0.105, 1.23, colour, IRON, 0.11);
    box(0, 2.22, 0.565, w + 0.1, 0.193, 0.05, colour, STRIPES);
    box(0, 1.19, -0.252, 1.9, 1.72, 0.072, colour);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.451;
      for (let j = 0; j < 2; j++) {
        const y = 0.995 + 0.65 * j;
        ware(
          "cloth",
          () =>
            box(
              x,
              y,
              -0.14,
              0.424,
              0.594,
              0.036,
              CREAM,
              PRINT + ((i + j) % 2),
              -0.13,
            ),
          2 * i + j,
        );
        box(x, y + 0.29, -0.19, 0.159, 0.04, 0.065, STEEL);
      }
      const h = 0.145 + 0.104 * hash(i, Math.round(p.z));
      ware("wood", () => {
        box(x, 0.35 + h * 0.5, 0.15, 0.412, h, 0.442, CREAM);
        box(
          x,
          0.35 + h,
          0.15,
          0.416,
          0.443,
          0.016,
          CREAM,
          PRINT + (i % 2),
          -Math.PI / 2,
        );
        box(x, 0.35 + h * 0.51, 0.15, 0.018, h + 0.032, 0.452, colour);
      });
    }
  } else if (kind === "juice") {
    // Cane press, coloured flywheel, steel rollers and a tied bundle.
    box(0, 0.463, 0, 2.14, 0.971, 0.92, 0x327151);
    box(0, 0.972, 0, 2.18, 0.09, 0.98, STONE);
    for (const side of [-1, 1])
      box(side * 1.02, 1.65, -0.396, 0.075, 1.39, 0.075, STEEL);
    box(0, 2.38, 0, 2.25, 0.112, 1.26, 0xe3c145, IRON, 0.066);
    box(0, 2.162, 0.571, 2.22, 0.373, 0.07, CREAM, PRINT + 2);
    box(-0.464, 1.292, -0.011, 0.81, 0.613, 0.51, 0x13866d);
    for (const y of [1.23, 1.431])
      drum(-0.482, y, 0.264, 0.165, 0.583, 0.165, 0xc3c4b7, 0, 0, Math.PI / 2);
    wheel(-0.113, 1.35, 0.395, 1, 1, 1, 0xd14829);
    for (let i = 0; i < 4; i++)
      box(
        -0.113,
        1.35,
        0.395,
        0.034,
        0.62,
        0.033 + i * 0.004,
        0xc73421,
        0,
        0,
        (i * Math.PI) / 4,
      );
    for (let i = -3; i <= 3; i++) {
      const x = 0.671 + 0.067 * i;
      ware("wood", () =>
        drum(
          x,
          1.572,
          -0.128,
          0.063,
          1.07 + hash(i, 8) * 0.32,
          0.063,
          i % 2 ? 0xc4c35f : 0x94a748,
          0,
          0,
          -i * 0.038,
        ),
      );
    }
    box(0.667, 1.33, -0.116, 0.515, 0.049, 0.103, 0x915737);
    for (let i = 0; i < 3; i++)
      ware("glass", () =>
        drum(
          0.36 + i * 0.165,
          1.131,
          0.275,
          0.137,
          0.23,
          0.137,
          0xe3e2d5,
          TANK,
        ),
      );
    box(0, 0.498, 0.468, 1.75, 0.364, 0.031, CREAM, PRINT + 2);
  } else if (kind === "bins") {
    for (const side of [-1, 1]) {
      const paint = side < 0 ? 0x236d50 : 0x285a89;
      box(0.3 * side, 0.45, 0, 0.49, 1.02, 0.5, paint);
      box(0.3 * side, 1, 0, 0.53, 0.13, 0.54, paint);
      box(0.3 * side, 0.83, 0.257, 0.36, 0.13, 0.03, 0x191e21);
      box(0.3 * side, 0.59, 0.256, 0.2, 0.14, 0.02, CREAM);
    }
  } else {
    box(0, 0.07, 0, w, 0.34, 0.56, STONE);
    box(0, 0.85, 0, w - 0.1, 1.22, 0.51, 0x48524e);
    for (const side of [-1, 1])
      box(side * 0.3, 0.85, 0.262, 0.58, 1.1, 0.05, 0x879186, VENTS);
    box(0, 1.47, 0, w, 0.08, 0.57, 0x535957);
    box(0.3, 1.29, 0.298, 0.32, 0.13, 0.018, 0xf2b532);
  }
}

// Canvas, balcony and cornice colours follow the architecture at street level.
const trim: Record<number, number> = {
  [FACADE.gothic]: 0x286052,
  [FACADE.deco]: 0x34978f,
  [FACADE.timber]: 0x77432b,
  [FACADE.shutters]: 0x366968,
  [FACADE.garden]: 0x477557,
  [FACADE.ochre]: 0x993923,
  [FACADE.peach]: 0xbb6042,
  [FACADE.blue]: 0x3a5b82,
  [FACADE.glass]: 0x354754,
  [FACADE.sandstone]: 0xaf8759,
  [FACADE.sea]: 0x426e82,
  [FACADE.loft]: 0x915038,
  [FACADE.mill]: 0x7b3928,
  [FACADE.dock]: 0x2c568b,
  [FACADE.patchwork]: 0x1767aa,
  [FACADE.village]: 0xbb5d32,
  [FACADE.arcade]: 0x386556,
  [FACADE.sunburst]: 0x9a4332,
  [FACADE.bands]: 0x425f50,
  [FACADE.gallery]: 0x275b48,
  [FACADE.mint]: 0x52765a,
  [FACADE.jali]: 0xa34628,
  [FACADE.lilac]: 0x665784,
  [FACADE.slats]: 0x946038,
  [FACADE.ribbon]: 0x587785,
  [FACADE.bronze]: 0x835b3a,
  [FACADE.balustrade]: 0x36705a,
  [FACADE.fins]: 0xb65728,
  [FACADE.fishing]: 0x204284,
  [FACADE.indigo]: 0x47362c,
  [FACADE.brick]: 0x24766e,
  [FACADE.tin]: 0x963741,
};
// How far off, in metres, a railing or an aerial can still be made out.
const THIN_RANGE = 60;

/** Whether a building has a tiled roof in place of a terrace. */
export function hipped(b: Box, tile: Tile) {
  if (b.style! > STYLE.flats || b.h > 20 || tile.skyline?.crowned.has(b))
    return false;
  const t = hash(Math.round(b.x * 10), Math.round(b.z * 10), 77);
  return t < (b.style === STYLE.heritage ? 0.42 : b.h < 14 ? 0.24 : 0);
}

const FINISH = { iron: IRON, tiles: TILES, canvas: 0 };
/** A colour as the paint of the building leaves it, some of it shaded. */
function washed(colour: number, tint: number, shade = 1) {
  // The shader multiplies light, and these are the bytes of a colour.
  const [r, g, b] = wallWash(tint).map((k, i) =>
    Math.min(
      255,
      Math.round(((colour >> (16 - 8 * i)) & 255) * (k * shade) ** 0.4545),
    ),
  );
  return (r << 16) | (g << 8) | b;
}

// What stands out from the wall in the photograph, in the same places.
function fittings(b: Box, box: Piece, wall: number) {
  const relief = RELIEF[wall];
  if (!relief) return;
  const front = b.d / 2,
    tint = b.tint!,
    plan = layOut({ ...b, style: b.style!, tint }, wall);
  const { hoods = [], condensers = [] } = relief;
  // Clear of the awnings and signs of a shop, or of a house's own door.
  const low = b.style === STYLE.bungalow ? 3.1 : 4;
  for (const { rect, colour, reach, slope, finish } of hoods)
    for (const { u, y, w, h } of plan.spots(rect)) {
      if (y < low && (low > 3.5 || Math.abs(u) < b.w * 0.21 + w / 2)) continue;
      if (slope)
        box(
          u,
          y,
          front + reach / 2 - 0.03,
          w,
          0.06,
          Math.hypot(reach, h),
          finish === "canvas" ? colour : washed(colour, tint),
          finish ? FINISH[finish] : 0,
          Math.atan2(h, reach),
        );
      else
        box(
          u,
          y,
          front + reach / 2 - 0.04,
          w,
          Math.max(0.09, h),
          reach + 0.08,
          washed(colour, tint),
        );
    }
  for (const rect of condensers)
    for (const { u, y, w, h } of plan.spots(rect))
      if (y > low) box(u, y, front + 0.21, w, h, 0.44, 0xbdbab0, VENTS);
}

/** A column of balconies one above the other: railed, walled or glazed in. */
function balconies(
  b: Box,
  box: Piece,
  thin: Piece,
  wall: number,
  roll: (k: number) => number,
) {
  const { w, d, tint } = b,
    front = d / 2;
  // Only where the photograph has windows to come out of.
  const columns = RELIEF[wall]?.balconies;
  if (!columns) return;
  const plan = layOut({ ...b, style: b.style!, tint: tint! }, wall),
    [x0, x1] = columns[Math.floor(roll(20) * columns.length)],
    u = plan.across((x0 + x1) / 2, Math.floor(roll(21) * plan.panels));
  let span = ((x1 - x0) / 1000) * plan.panel + 0.75;
  span = Math.min(span, 2 * (w / 2 - Math.abs(u)) - 0.2);
  if (span < 1.4) return;
  const plaster = washed(0xb0a594, tint!),
    kind = roll(22),
    reach = 0.95,
    iron = pick([STEEL, 0x3c4a45, 0x5b4636], roll(23));
  const { start, floors, storey } = plan;
  for (let f = start ? 0 : 1; f < Math.min(floors, 9); f++) {
    if (roll(30 + f) < 0.1) continue;
    const y = start + f * storey + 0.16;
    box(u, y, front + reach / 2 - 0.05, span, 0.16, reach + 0.1, plaster);
    // Tenants glaze in their own.
    const own = kind < 0.72 ? kind : roll(40 + f) < 0.7 ? 1 : 0.5;
    if (own === 1) {
      const top = storey - 0.42;
      box(
        u,
        y + 0.46,
        front + reach / 2,
        span - 0.08,
        0.84,
        reach - 0.06,
        plaster,
      );
      box(
        u,
        y + 0.86 + (top - 0.9) / 2,
        front + reach / 2 - 0.05,
        span - 0.2,
        top - 0.86,
        reach - 0.16,
        0x222a2e,
      );
      const panes = Math.max(2, Math.round(span / 0.8));
      for (let i = 0; i <= panes; i++)
        thin(
          u + (i / panes - 0.5) * (span - 0.16),
          y + 0.86 + (top - 0.86) / 2,
          front + reach - 0.11,
          0.055,
          top - 0.86,
          0.07,
          iron,
        );
      thin(
        u,
        y + 0.86 + (top - 0.86) * 0.68,
        front + reach - 0.11,
        span - 0.16,
        0.05,
        0.06,
        iron,
      );
      box(
        u,
        y + top + 0.03,
        front + reach / 2 + 0.04,
        span + 0.16,
        0.07,
        reach + 0.2,
        washed(RUSTY, tint!),
        IRON,
        0.1,
      );
      continue;
    }
    if (own < 0.36) {
      const posts = Math.max(3, Math.round(span / 0.27));
      for (let i = 0; i <= posts; i++)
        thin(
          u + (i / posts - 0.5) * (span - 0.08),
          y + 0.52,
          front + reach - 0.07,
          0.03,
          0.9,
          0.03,
          iron,
        );
      for (const high of [0.2, 1])
        box(u, y + high, front + reach - 0.07, span, 0.05, 0.055, iron);
      for (const s of [-1, 1])
        thin(
          u + s * (span / 2 - 0.03),
          y + 1,
          front + reach / 2 - 0.05,
          0.045,
          0.05,
          reach - 0.1,
          iron,
        );
    } else {
      box(u, y + 0.5, front + reach - 0.08, span, 0.88, 0.12, plaster);
      box(
        u,
        y + 0.97,
        front + reach - 0.08,
        span + 0.05,
        0.07,
        0.18,
        washed(STONE, tint!, 0.9),
      );
      for (const s of [-1, 1])
        box(
          u + s * (span / 2 - 0.05),
          y + 0.5,
          front + reach / 2 - 0.05,
          0.1,
          0.86,
          reach - 0.14,
          plaster,
        );
    }
    if (roll(50 + f) < 0.45)
      for (let j = 0; j < 3; j++) {
        const t = roll(60 + f * 3 + j);
        if (t < 0.25) continue;
        thin(
          u + (j - 1) * span * 0.28,
          y + 0.7,
          front + reach + 0.02,
          0.42 + t * 0.2,
          0.58 + t * 0.22,
          0.03,
          pick(FABRIC, t),
          CLOTH,
        );
      }
  }
}

/** The parapet and what people keep up there. */
function terrace(
  b: Box,
  box: Piece,
  thin: Piece,
  drum: Piece,
  roll: (k: number) => number,
  crowned: boolean,
) {
  const { w, d, h, tint } = b,
    side = tint! % 2 ? 1 : -1,
    plaster = washed(0xb3a997, tint!),
    high = 0.7 + 0.45 * roll(60);
  for (const s of [-1, 1]) {
    box(0, h + high / 2, s * (d / 2 + 0.02), w + 0.2, high, 0.17, plaster);
    box(s * (w / 2 + 0.02), h + high / 2, 0, 0.17, high, d - 0.1, plaster);
  }
  // Tar, cement or chipped tiles, long due for another coat.
  box(
    0,
    h + 0.08,
    0,
    w - 0.1,
    0.14,
    d - 0.1,
    pick([0x6f6c66, 0x7d766b, 0x5f6464, 0x86796b, 0x6d7468], roll(59)),
  );
  if (crowned) return;
  // An aerial on the head of the stairs, and a dish beside it.
  const x = side * w * 0.24,
    z = -d * 0.2;
  if (roll(61) < 0.6) {
    const tall = 1.7 + roll(62);
    drum(x, h + 2.7 + tall / 2, z, 0.05, tall, 0.05, STEEL);
    for (let k = 0; k < 4; k++)
      thin(
        x,
        h + 2.5 + tall - k * 0.17,
        z,
        0.95 - k * 0.12,
        0.025,
        0.025,
        STEEL,
        0,
        0,
        0,
        0.6,
      );
  }
  if (roll(63) < 0.55)
    drum(
      side * w * 0.36,
      h + high + 0.42,
      d * 0.4,
      0.84,
      0.07,
      0.84,
      0xb9b8b2,
      0,
      1.05,
      0,
      side * 0.7,
    );
  if (roll(64) < 0.42) {
    // A sheet on posts keeps the rain off.
    const long = Math.min(5.4, w * 0.36),
      deep = Math.min(4, d * 0.3),
      at = d * 0.24;
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        thin(
          side * w * 0.22 + s * (long / 2 - 0.15),
          h + 1.12,
          at + t * (deep / 2 - 0.15),
          0.07,
          2.3 - t * 0.16,
          0.07,
          STEEL,
        );
    box(
      side * w * 0.22,
      h + 2.3,
      at,
      long + 0.3,
      0.06,
      deep + 0.4,
      pick([0x2b66a5, 0x7e8a8f, 0x8a6a58, 0x4f7a6c], roll(65)),
      IRON,
      0.09,
    );
  } else if (roll(66) < 0.5)
    for (let j = 0; j < 4; j++) {
      const t = roll(67 + j);
      thin(
        side * w * 0.22 + (j - 1.5) * 0.86,
        h + 1.35,
        d * 0.3,
        0.5 + t * 0.25,
        0.8 + t * 0.35,
        0.03,
        pick(FABRIC, t),
        CLOTH,
      );
    }
}

/** A godown or workshop: gabled roofs of sheet, and canopies over the doors. */
function shed(
  b: Box,
  box: Piece,
  thin: Piece,
  drum: Piece,
  gable: Piece,
  wall: number,
  paint: number,
  roll: (k: number) => number,
  tile: Tile,
) {
  const { w, d, h } = b,
    tint = b.tint!,
    front = d / 2,
    top = shedRoof(tint);
  // The sheet of the ends goes with the wall below.
  const end =
    wall === FACADE.mill
      ? 0x8b8f8c
      : wall === FACADE.dock
        ? washed(0x4a6d9c, tint)
        : shedWall(tint);
  // The gutter runs round the eaves.
  box(0, h, 0, w + 0.8, 0.28, d + 0.85, 0x5f6769);
  const ridge = (
    x: number,
    z: number,
    y: number,
    long: number,
    turn: number,
  ) => {
    const across = (s: number, up: number, size: number, tall: number) =>
      turn
        ? box(x + s, y + up, z, size, tall, 0.85, 0x6d7473)
        : box(x, y + up, z + s, 0.85, tall, size, 0x6d7473);
    if (roll(12) < 0.5) across(0, 0.1, long * 0.84, 0.42);
    else
      for (let i = 0; i < Math.min(5, Math.floor(long / 5)); i++) {
        const s = ((i + 0.5) / Math.min(5, Math.floor(long / 5)) - 0.5) * long,
          u = x + (turn ? s : 0),
          v = z + (turn ? 0 : s);
        drum(u, y + 0.12, v, 0.42, 0.5, 0.42, 0x6d7473);
        drum(u, y + 0.56, v, 0.74, 0.46, 0.74, 0xb4b8b6, TANK);
      }
  };
  if (tile.skyline?.crowned.has(b)) {
    // The hoarding stands where the gables would.
    for (const s of [-1, 1])
      box(s * w * 0.25, h + 0.42, 0, w * 0.12, 0.62, d * 0.86, top, SHEETING);
  } else if (roll(6) < 0.6 || w < d * 1.15) {
    // Side by side, their ends to the street.
    const count = Math.max(1, Math.round(w / 13)),
      wide = w / count,
      rise = 0.17 * wide;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) * wide - w / 2;
      gable(u, h + 0.14, 0, wide, rise, d + 0.6, top, SHEETING);
      gable(u, h + 0.13, 0, wide * 0.93, rise * 0.93, d + 0.68, end, SHEETING);
      box(
        u,
        h + 0.14 + rise * 0.36,
        front + 0.33,
        1.5,
        rise * 0.34,
        0.09,
        0x7b8280,
        VENTS,
      );
      ridge(u, 0, h + 0.14 + rise, d, 0);
      // Rain from the valley between two roofs.
      if (i) thin(u - wide / 2, h / 2, front + 0.08, 0.16, h, 0.16, 0x747b7c);
    }
  } else {
    const rise = 0.14 * d;
    gable(0, h + 0.14, 0, d + 0.7, rise, w + 0.55, top, SHEETING, 0, 0, HALF);
    gable(
      0,
      h + 0.13,
      0,
      d * 0.94,
      rise * 0.93,
      w + 0.63,
      end,
      SHEETING,
      0,
      0,
      HALF,
    );
    ridge(0, 0, h + 0.14 + rise, w, 1);
  }
  for (const s of [-1, 1])
    box(s * (w / 2 - 0.2), h / 2, front, 0.34, h, 0.3, STEEL);
  const count = bays(w),
    bay = w / count;
  for (let i = 0; i < count; i++) {
    if (!shedDoor(tint, i)) continue;
    const u = (i + 0.5) * bay - w / 2;
    box(u, 3.98, front + 0.56, bay * 0.92, 0.07, 1.24, paint, SHEETING, 0.16);
    for (const s of [-1, 1])
      thin(
        u + s * bay * 0.4,
        3.75,
        front + 0.45,
        0.05,
        0.05,
        0.95,
        STEEL,
        0,
        -0.5,
      );
    // The lamp that lights the door in mesh.ts.
    thin(u, 3.66, front + 0.2, 0.42, 0.1, 0.24, 0xe6e2d2);
  }
}

function building(
  b: Box,
  box: Piece,
  thin: Piece,
  drum: Piece,
  roof: Piece,
  gable: Piece,
  wall: number,
  tile: Tile,
) {
  const { w, d, h, style, tint } = b,
    front = d / 2,
    side = tint! % 2 ? 1 : -1;
  const roll = (k: number) =>
    hash(Math.round(b.x * 10), Math.round(b.z * 10), k);
  const accent = trim[wall];
  const paint = accent && roll(9) < 0.65 ? accent : pick(CANVAS, roll(1));
  if (style !== STYLE.tower) fittings(b, box, wall);
  if (style === STYLE.bungalow) {
    roof(
      0,
      h + 0.83,
      0,
      w + 0.92,
      1.78,
      d + 0.92,
      roll(2) < 0.5 ? 0x9e5036 : 0xc76c42,
      TILES,
    );
    box(0, h - 0.03, 0, w + 1, 0.19, d + 1, 0x674431);
    box(0, 2.72, front + 0.46, w * 0.42, 0.11, 1.14, paint, IRON, 0.17);
    box(0, 1.28, front + 0.04, 1.54, 2.56, 0.11, 0x55372c);
    box(0, 1.3, front + 0.11, 1.32, 2.33, 0.06, 0x845033, VENTS);
    return;
  }
  if (style === STYLE.shed) {
    shed(b, box, thin, drum, gable, wall, paint, roll, tile);
    return;
  }
  if (style === STYLE.shanty) {
    // Overlapping tarps and galvanised sheets held down by battens.
    box(0, h, 0, w + 0.55, 0.15, d + 0.68, 0x81776c, IRON);
    box(
      side * w * 0.19,
      h + 0.16,
      0.12,
      w * 0.66,
      0.09,
      d + 0.66,
      roll(3) < 0.64 ? 0x1961a5 : 0xa75538,
      IRON,
    );
    for (const s of [-1, 1])
      box(
        side * w * 0.19,
        h + 0.24,
        s * d * 0.36,
        w * 0.62,
        0.09,
        0.12,
        0x66513a,
      );
    box(
      0,
      Math.min(h - 0.18, 3.61),
      front + 0.44,
      w * 0.96,
      0.1,
      1.06,
      paint,
      IRON,
      0.18,
    );
    if (h > 5) box(0, h * 0.59, front + 0.16, w, 0.11, 0.48, STEEL);
    if (wall < 0) {
      // Tin or tarpaulin over the windows upstairs, where the photographs of
      // the `city` material have theirs.
      const across = Math.max(1, Math.round(w / HOME.wide)),
        floors = Math.max(1, Math.round(h / HOME.high)),
        wide = w / across;
      for (let f = 1; f < floors; f++)
        for (let i = 0; i < across; i++) {
          const k = 60 + 7 * f + i,
            reach = 0.42 + 0.3 * roll(k),
            tarp = roll(k + 40) < 0.2;
          box(
            (i + 0.5) * wide - w / 2,
            ((f + 0.84) * h) / floors,
            front + reach / 2 - 0.03,
            wide * (0.86 + 0.08 * roll(k + 80)),
            0.05,
            reach + 0.06,
            tarp ? 0x1f5cae : roll(k + 40) < 0.6 ? 0x8a7164 : 0x8f9490,
            tarp ? 0 : IRON,
            0.3 + 0.2 * roll(k + 120),
          );
        }
    }
    if (roll(4) > 0.48) return;
  } else {
    // Raised cornice and alternating shop awnings. Use the same full bays
    // as the facade shader so the canvas ends meet the piers.
    const count = Math.round(w / 4.8),
      bay = w / count;
    box(0, 3.64, front + 0.14, w, 0.21, 0.46, STONE);
    // Follow the wall shader's whole floors so ledges meet the sills.
    const storey =
      h < 6 ? 3 : (h - 3.65) / Math.max(1, Math.round((h - 3.65) / 3));
    if (style === STYLE.tower) {
      box(0, 4.05, front + 0.5, w + 0.42, 0.35, 1.23, accent ?? STEEL);
      for (const s of [-1, 1])
        box(s * (w / 2 - 0.24), h / 2, front, 0.52, h, 0.58, STONE);
      for (let y = 3.65 + 3 * storey; y < h - 0.2; y += 5 * storey)
        box(0, y, 0, w + 0.54, 0.44, d + 0.54, CREAM);
      return;
    }
    for (let i = 0; i < count; i++) {
      if (roll(11 + i) > 0.62) continue;
      const u = (i + 0.5) * bay - w / 2;
      const cloth = roll(80 + i) < 0.45 ? paint : pick(CANVAS, roll(90 + i));
      const pattern = roll(100 + i) < 0.55 ? STRIPES : 0;
      const reach = 0.86 + 0.46 * roll(110 + i);
      box(
        u,
        3.6,
        front + reach * 0.43,
        bay - 0.18,
        0.065,
        reach,
        cloth,
        pattern,
        0.22,
      );
      box(
        u,
        3.51 - reach * 0.11,
        front + reach * 0.91,
        bay - 0.18,
        0.19,
        0.05,
        cloth,
        pattern,
      );
    }
    const plaster = washed(CREAM, tint!, 0.92);
    box(-side * (w / 2 - 0.27), h * 0.5, front + 0.09, 0.13, h, 0.15, STEEL);
    balconies(b, box, thin, wall, roll);
    if (hipped(b, tile)) {
      const rise = 1.4 + 0.09 * Math.min(w, d);
      box(0, h, 0, w + 0.7, 0.2, d + 0.7, plaster);
      roof(
        0,
        h + 0.1 + rise / 2,
        0,
        w + 1.3,
        rise,
        d + 1.3,
        roll(2) < 0.6 ? 0x7f4a39 : 0x8f5f49,
        TILES,
      );
      return;
    }
    box(0, h - 0.04, 0, w + 0.55, 0.26, d + 0.55, plaster);
    terrace(b, box, thin, drum, roll, !!tile.skyline?.crowned.has(b));
  }
  // Ribbed rooftop water tanks, clear of the stair headroom.
  const x = style === STYLE.shanty ? 0 : -side * w * 0.22,
    z = d * 0.22;
  const base = h + (style === STYLE.shanty ? 0.24 : 0);
  box(x, base + 0.13, z, 1.93, 0.29, 1.93, STONE);
  const colour = roll(5) < 0.8 ? 0x262d32 : 0x285987;
  drum(x, base + 1.01, z, 1.67, 1.53, 1.67, colour, TANK);
  drum(x, base + 1.82, z, 0.85, 0.13, 0.85, colour);
  // Larger houses need another.
  if (style! <= STYLE.flats && w > 17) {
    drum(x - side * 2.1, h + 0.75, z, 1.3, 1.2, 1.3, colour, TANK);
    drum(x - side * 2.1, h + 1.4, z, 0.66, 0.12, 0.66, colour);
  }
}

export function createDetails(
  facadeFor: ReturnType<typeof createFacades>,
  material: T.MeshStandardMaterial,
  range: number,
  groundCover: ReturnType<typeof createGroundCover>,
  plantRange: number,
  /** Gets the stalls among the furniture as they are drawn. */
  shelves = new Set<Shelf>(),
) {
  const block = new T.BoxGeometry(),
    tank = new T.CylinderGeometry(0.5, 0.5, 1, 12);
  const { panel, fabric } = cartCanopy();
  const tyre = new T.TorusGeometry(0.316, 0.027, 5, 20);
  const orange = new T.SphereGeometry(0.5, 7, 5);
  const hip = new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4);
  // A roof with its ridge along z.
  const prism = new T.ExtrudeGeometry(
    new T.Shape([
      new T.Vector2(-0.5, 0),
      new T.Vector2(0.5, 0),
      new T.Vector2(0, 1),
    ]),
    { depth: 1, bevelEnabled: false },
  ).translate(0, 0, -0.5);
  const matrix = new T.Matrix4(),
    turn = new T.Quaternion(),
    angle = new T.Euler(),
    position = new T.Vector3(),
    scale = new T.Vector3(),
    tone = new T.Color();
  function build(tile: Tile, hosts: Host[]) {
    // Accumulate transforms, then allocate exactly one instance buffer per shape.
    let host: any;
    const placed = settler(),
      solid: Solid = [0, 0, 0, 0, 0, 0];
    const stock = stocktake<{ batch: number; index: number }>(),
      stalls: ({ host: any } & ReturnType<typeof stock.take>)[] = [];
    const batches: {
      geometry: T.BufferGeometry;
      transforms: number[];
      colours: number[];
      owners: any[];
      surface: T.Material;
      casts: boolean;
    }[] = [];
    function batch(
      geometry: T.BufferGeometry,
      surface: T.Material = material,
      flat = "", // the axes across its flat sides
      casts = true,
    ): Piece {
      const transforms: number[] = [],
        colours: number[] = [],
        owners: any[] = [];
      const at =
        batches.push({
          geometry,
          transforms,
          colours,
          owners,
          surface,
          casts,
        }) - 1;
      return (
        u,
        y,
        v,
        w,
        h,
        d,
        colour,
        finish = 0,
        pitch = 0,
        roll = 0,
        spin = 0,
      ) => {
        const { cos, sin, yaw } = host;
        if (flat && !roll && !spin && (!pitch || flat === "xyz")) {
          // Tilted, it takes up more room but keeps its two ends.
          const c = Math.abs(Math.cos(pitch)),
            s = Math.abs(Math.sin(pitch));
          solid[0] = u;
          solid[1] = y;
          solid[2] = v;
          solid[3] = w;
          solid[4] = h * c + d * s;
          solid[5] = d * c + h * s;
          placed.add(solid, pitch ? "x" : flat);
          u = solid[0];
          w = solid[3];
          if (!pitch) [, y, v, , h, d] = solid;
        }
        position.set(
          host.x - tile.ox + u * cos + v * sin,
          host.y + y,
          host.z - tile.oz - u * sin + v * cos,
        );
        turn.setFromEuler(angle.set(pitch, yaw + spin, roll, "YXZ"));
        matrix
          .compose(position, turn, scale.set(w, h, d))
          .toArray(transforms, transforms.length);
        tone.setHex(colour);
        stock.note({ batch: at, index: owners.length });
        colours.push(tone.r + 2 * finish, tone.g, tone.b);
        owners.push(host.prop ?? (host.kind ? host : null));
      };
    }
    const box = batch(block, material, "xyz"),
      // Too thin for its shadow to be missed.
      thin = batch(block, material, "xyz", false),
      drum = batch(tank, material, "y"),
      roof = batch(hip),
      gable = batch(prism),
      fruit = batch(orange),
      wheel = batch(tyre),
      cloth = batch(panel, fabric);
    for (host of hosts) {
      placed.reset();
      if (host.kind === "plate") districtPlate(host, box, drum);
      else if (host.kind === "cart")
        handcart(host, box, drum, fruit, wheel, cloth, stock.ware);
      else if (host.kind) streetProp(host, box, drum, fruit, wheel, stock.ware);
      else {
        // The walls, which mesh.ts draws.
        placed.add([0, host.h / 2, 0, host.w, host.h, host.d]);
        building(
          host as any,
          box,
          thin,
          drum,
          roof,
          gable,
          facadeFor(host as any),
          tile,
        );
      }
      const all = stock.take();
      if (all.wares.length) stalls.push({ host, ...all });
    }
    const meshes = batches.map(
      ({ geometry, transforms, colours, owners, surface, casts }) => {
        if (!owners.length) return null;
        const mesh = new T.InstancedMesh(geometry, surface, colours.length / 3);
        mesh.instanceMatrix.array.set(transforms);
        mesh.instanceColor = new T.InstancedBufferAttribute(
          new Float32Array(colours),
          3,
        );
        mesh.castShadow = casts;
        mesh.receiveShadow = true;
        // Marks it as not yet placed, for whoever asks before the next frame.
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        if (surface === fabric) mesh.customDepthMaterial = windDepth;
        else mesh.userData.still = true;
        mesh.computeBoundingSphere();
        ownInstances(mesh, owners);
        hideBroken(mesh);
        return mesh;
      },
    );
    const piece = (m: { batch: number; index: number }) => ({
      mesh: meshes[m.batch]!,
      index: m.index,
    });
    return {
      meshes: meshes.filter((m) => m !== null),
      stalls: stalls.map(
        ({ host: { x, y, z, w, h, d }, host, wares, fixed }): Shelf => ({
          // A canopy may reach out further than the stall is wide.
          sphere: new T.Sphere(
            new T.Vector3(x, y + h / 2, z),
            Math.hypot(w, h, d) / 2 + 0.4,
          ),
          prop: host,
          wares: wares.map(({ marks, ...about }) => ({
            ...about,
            pieces: marks.map(piece),
          })),
          fixed: fixed.map(piece),
        }),
      ),
    };
  }

  // A tile can contain over a thousand buildings. Only assemble the fittings on
  // nearby blocks and keep their buffers until the tile itself retires.
  const span = 128,
    blocks = new Map<T.Group, Map<string, Cell>>();
  return {
    add(group: T.Group, tile: Tile) {
      const cells = new Map<string, Cell>();
      // Woodland and lake blocks can have no buildings or furniture at all.
      for (let x = tile.ox; x < tile.ox + TILE; x += span)
        for (let z = tile.oz; z < tile.oz + TILE; z += span)
          cells.set(x + "_" + z, { x, z, hosts: [], tile });
      const insert = (b: Host) => {
        const x = Math.floor(b.x / span) * span,
          z = Math.floor(b.z / span) * span;
        const key = x + "_" + z;
        // A street segment near a seam can put its furniture in the next
        // tile. Only that neighbour may plant the terrain under it.
        if (!cells.has(key))
          cells.set(key, { x, z, hosts: [], tile, plants: [] });
        cells.get(key)!.hosts.push(b);
      };
      for (const b of tile.buildings)
        if (!tile.skyline?.sites.has(b)) insert(b);
      tile.furniture.forEach(insert);
      for (const p of tile.posts)
        if (p.district >= 0)
          insert({
            ...p,
            kind: "plate",
            prop: p, // it comes down with its lamp
            sin: Math.sin(p.yaw),
            cos: Math.cos(p.yaw),
          });
      blocks.set(group, cells);
    },
    remove(group: T.Group) {
      blocks.delete(group);
    },
    /** @param admit whether something new can be drawn without a stall */
    update(
      x: number,
      z: number,
      admit: (root: T.Object3D) => boolean = () => true,
    ) {
      const missing: { d2: number; make: () => void }[] = [];
      const show = (meshes: T.Object3D[] | undefined, on: boolean) => {
        if (meshes) for (const mesh of meshes) mesh.visible = on && admit(mesh);
      };
      for (const [group, cells] of blocks) {
        for (const cell of cells.values()) {
          const dx = Math.max(cell.x - x, 0, x - cell.x - span);
          const dz = Math.max(cell.z - z, 0, z - cell.z - span);
          const d2 = dx * dx + dz * dz;
          const close = d2 < plantRange * plantRange;
          if (close && !cell.plants)
            missing.push({
              d2,
              make() {
                cell.plants = groundCover(cell.tile, cell.x, cell.z, span);
                if (cell.plants.length) group.add(...cell.plants);
                show(cell.plants, true);
              },
            });
          show(cell.plants, close);
          const near = d2 < range * range;
          if (near && cell.hosts.length && !cell.meshes)
            missing.push({
              d2,
              make() {
                const { meshes, stalls } = build(cell.tile, cell.hosts);
                cell.meshes = meshes;
                group.add(...meshes);
                for (const shelf of stalls) shelves.add(shelf);
                show(meshes, true);
              },
            });
          show(cell.meshes, near);
          if (d2 > THIN_RANGE * THIN_RANGE)
            for (const mesh of cell.meshes ?? [])
              if (!mesh.castShadow) mesh.visible = false;
        }
      }
      // A few ms each. Only those around the player can't wait their turn.
      missing.sort((a, b) => a.d2 - b.d2);
      for (const [i, { d2, make }] of missing.entries())
        if (i === 0 || d2 < 30 * 30) make();
    },
  };
}
