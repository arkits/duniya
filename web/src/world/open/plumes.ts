// Smoke from the Trombay stacks, steam off the Dharavi griddles and spray
// where waves meet the sea walls. One instanced draw per tile, animated in
// the vertex shader on the wind clock.
import * as T from "three";
import { windTime } from "../../render/breeze.ts";
import {
  districts,
  handcarts,
  shores,
  stacks,
  flare,
} from "./district-layout.ts";
import { onApproach } from "./approaches.ts";
import { sampleOf, withSamples } from "./samples.ts";
import { TILE } from "./geo.ts";
import type { Tile } from "../../types/open-world.ts";

type Plume = {
  kind: "smoke" | "steam" | "spray";
  x: number;
  y: number;
  z: number;
  size: number;
  tint: number;
  puffs: number;
};
type Frame = { x: number; y: number; z: number; cos: number; sin: number };
const at = (s: Frame, u: number, v: number, y: number) => ({
  x: s.x + u * s.cos + v * s.sin,
  y: s.y + y,
  z: s.z - u * s.sin + v * s.cos,
});
const harbour = districts.find((s) => s.id === "harbour")!;

export const plumes: Plume[] = [
  ...stacks.map((u, i) => ({
    ...at(harbour, u, 3, 48),
    kind: "smoke" as const,
    size: 8 + i * 1.4,
    tint: [0x6f6a66, 0xc9c2b8, 0x8d8780][i],
    puffs: 15,
  })),
  {
    ...at(harbour, flare.u, flare.v, flare.h + 1),
    kind: "smoke",
    size: 4.6,
    tint: 0x59514c,
    puffs: 11,
  },
  ...handcarts
    .filter((c) => !c.beach && c.i % 2 === 0)
    .map((c) => ({
      ...at(c.site, c.x, c.z, 1.22),
      kind: "steam" as const,
      size: 0.62,
      tint: 0xe9dfd0,
      puffs: 9,
    })),
  ...[-1, 1].flatMap((side) =>
    [22, 34, 44, 53, 68, 84, 101, 117].map((v, i) => {
      const { x, z } = onApproach("hajiAli", side * 7.3, v + side * 1.77);
      return {
        x,
        z,
        y: -1.52,
        kind: "spray" as const,
        size: 1.43 + 0.41 * Math.cos(i * 7) ** 2,
        tint: 0xfff7e7,
        puffs: 13,
      };
    }),
  ),
  ...shores.flatMap((s) =>
    [-33, -21, -8, 4, 15, 27].map((v, i) => ({
      ...at(s, -s.edge - 9.2, v + 2 * Math.sin(i * 9), s.grade * v - 1.5),
      kind: "spray" as const,
      size: 1.15 + 0.5 * Math.sin(i * 5) ** 2,
      tint: 0xfff6ea,
      puffs: 12,
    })),
  ),
];
const MODE = { smoke: 0, steam: 1, spray: 2 };

export function createPlumes(low: boolean) {
  const quad = new T.PlaneGeometry(1, 1);
  const material = new T.ShaderMaterial({
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog,
      { time: { value: 0 } },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      attribute vec4 plume; // size, mode, source, share
      varying vec2 st;varying vec3 tint;varying float life,seed,haze;
      void main(){
        float size=plume.x,mode=plume.y;
        seed=plume.z*7.13+plume.w*41.7;
        vec4 centre=modelMatrix*instanceMatrix[3];
        float d=length(centre.xyz-cameraPosition),reach;
        vec3 move;vec2 spread;
        if(mode>1.5){
          // Each wave breaks on its own beat. Its drops rise and fall together.
          float beat=fract(time*.145+plume.z*.377);
          float age=clamp(beat*4.2-.35*fract(seed),0.,1.);
          float a=seed*2.4;
          move=size*vec3(cos(a)*1.3*age,(1.5+1.2*fract(seed*3.7))*4.*age*(1.-age),sin(a)*1.7*age);
          spread=size*vec2(.5+.9*age,.55+.6*age);
          life=smoothstep(0.,.08,age)*(1.-smoothstep(.35,1.,age))*.62;
          reach=170.;
        }else{
          float steam=step(.5,mode);
          float age=fract(time*mix(.045,.5,steam)+plume.w);
          float bend=mix(2.9,.5,steam);
          move=size*vec3(bend*age*age+.16*sin(seed+age*5.),mix(2.5,1.5,steam)*age,bend*.36*age*age+.13*cos(seed+age*4.));
          spread=vec2(size*(.24+mix(1.35,1.,steam)*age));
          life=smoothstep(0.,.1,age)*(1.-smoothstep(.25,1.,age))*mix(.5,.26,steam);
          reach=mix(1500.,55.,steam);
        }
        life*=1.-smoothstep(reach*.6,reach,d);
        centre.xyz+=move;
        vec4 mv=viewMatrix*centre;
        mv.xy+=position.xy*spread;
        haze=-mv.z;st=position.xy*2.;tint=instanceColor;
        gl_Position=life<=.002?vec4(2.,2.,2.,1.):projectionMatrix*mv;
      }`,
    fragmentShader: `
      uniform vec3 fogColor;uniform float fogDensity;
      varying vec2 st;varying vec3 tint;varying float life,seed,haze;
      void main(){
        vec2 p=st;
        p+=.16*vec2(sin(5.*p.y+seed),sin(6.*p.x+seed*1.7));
        float r=dot(p,p);
        float puff=(1.-smoothstep(.05,.95,r))*(.74+.26*sin(7.*p.x+seed)*sin(6.*p.y-seed));
        gl_FragColor=vec4(tint*(.78+.22*st.y),life*puff);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float f=1.-exp(-fogDensity*fogDensity*haze*haze);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,f);
      }`,
  });
  material.uniforms.time = windTime;
  return withSamples(
    (tile: Tile, fine: boolean) => {
      const list = plumes.filter(
        (p) =>
          (fine || p.kind === "smoke") &&
          Math.floor(p.x / TILE) === tile.tx &&
          Math.floor(p.z / TILE) === tile.tz,
      );
      if (!list.length) return [];
      const puffs = (p: Plume) => (low ? Math.ceil(p.puffs / 2) : p.puffs);
      const count = list.reduce((n, p) => n + puffs(p), 0);
      const geometry = quad.clone(),
        data = new Float32Array(count * 4);
      const mesh = new T.InstancedMesh(geometry, material, count);
      const matrix = new T.Matrix4(),
        tint = new T.Color();
      let k = 0;
      list.forEach((p, i) => {
        for (let j = 0; j < puffs(p); j++, k++) {
          mesh.setMatrixAt(
            k,
            matrix.makeTranslation(p.x - tile.ox, p.y, p.z - tile.oz),
          );
          mesh.setColorAt(k, tint.setHex(p.tint));
          data.set([p.size, MODE[p.kind], i, (j + 0.5) / puffs(p)], k * 4);
        }
      });
      geometry.setAttribute("plume", new T.InstancedBufferAttribute(data, 4));
      mesh.name = "plumes";
      mesh.renderOrder = 3;
      mesh.userData.whole = true;
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 40;
      return [mesh];
    },
    () => {
      const geometry = quad.clone();
      geometry.setAttribute(
        "plume",
        new T.InstancedBufferAttribute(new Float32Array(4), 4),
      );
      return [sampleOf(geometry, material, { tinted: true })];
    },
  );
}
