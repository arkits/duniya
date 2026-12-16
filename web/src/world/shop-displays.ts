// Shared between the Fort's individual panels and the streamed city walls.
// Each cell of shops/displays.webp has an interior below two nameboards.
import * as T from "three";
import { patchShader } from "../render/patch-shader.ts";

let sheet: Promise<T.Texture<HTMLImageElement>> | undefined;
export function shopDisplays() {
  return (sheet ??= new T.TextureLoader()
    .loadAsync("/shops/displays.webp")
    .then((map) => {
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
      return map;
    }));
}

// Six columns, eight rows. Bottom 192 pixels are the opening, followed by
// two 64-pixel nameboards. Inset the sample inside the frame on all sides.
const DISPLAY_UV = /* glsl */ `
vec4 shopRect(float id,float part){
  vec2 cell=vec2(mod(id,6.),7.-floor(id/6.));
  float bottom=part<.5?0.:.4+.2*part;
  float height=part<.5?.6:.2;
  vec2 grid=vec2(6.,8.), inset=vec2(4./384.,2./320.);
  return vec4((cell+vec2(0.,bottom)+inset)/grid,(vec2(1.,height)-2.*inset)/grid);
}`;

// Fort has projecting boards and recessed display windows. Carry the cell
// and part in the instance colour so all the new panels batch together.
export function displayMaterial(map: T.Texture) {
  const mat = new T.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0x635f58,
    roughness: 0.81,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      DISPLAY_UV +
      "\n" +
      patchShader(
        shader.vertexShader,
        [
          "#include <uv_vertex>",
          `#include <uv_vertex>
        vec4 panel=shopRect(instanceColor.r,instanceColor.g);
        vMapUv=panel.xy+uv*panel.zw;
        vEmissiveMapUv=vMapUv;`,
        ],
        [
          "#include <color_vertex>",
          `#include <color_vertex>
        vColor.rgb=vec3(1.);`,
        ],
      );
  };
  mat.customProgramCacheKey = () => "shop-displays";
  return mat;
}

// Doors have their own sets of eight. Shutter paint in cityFront() follows
// the same pair of doors for each building.
export const DISPLAY_CELL = /* glsl */ `
float oDisplayCell(float id,float key,float slot,float theme){
  if(id==10.)return 40.+theme*2.+mod(slot+key,2.);
  if(id>=8.)return 32.+mod(floor(key/10.),4.)*2.+id-8.;
  return theme*8.+id;
}`;

// The streamed shader keeps the original shop trade. Within that trade
// favour local displays but vary both goods and lettering between bays.
export const DISPLAY_SHADER = /* glsl */ `
uniform sampler2D displays;
${DISPLAY_UV}
${DISPLAY_CELL}
vec3 shopDisplay(float id,float local,float seed,float bay,vec2 uv,vec2 dx,vec2 dy){
  float slot=floor(bay), key=floor(seed*255.+.5);
  float pick=oHash(vec2(key+id,slot+13.));
  float theme=pick<.52?local:mod(local+1.+floor((pick-.52)*6.25),4.);
  float cell=oDisplayCell(id,key,slot,theme);
  // The shop sign sits above the goods. Glass and service doors use
  // the entire bay. Derivatives come from before either wrap or split.
  float part=0.;
  if(id<10.){
    float board=step(.78,uv.y);
    part=board*(1.+step(.5,oHash(vec2(slot+41.,key))));
    float h=mix(.78,.22,board);
    uv.y=(uv.y-board*.78)/h;
    dx.y/=h;dy.y/=h;
  }
  vec4 rect=shopRect(cell,part);
  return textureGrad(displays,rect.xy+uv*rect.zw,dx*rect.zw,dy*rect.zw).rgb;
}`;
