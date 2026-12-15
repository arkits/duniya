import * as T from "three";
import { BOSS, SEA_LEVEL, polar, zToAngle, RINGS } from "./layout.ts";
import type { Storm } from "../../types/shaders.ts";

// Each crest expands up and inland on a different swell. The spray map only
// supplies fine breakup; the underlying ocean and attack fronts still have
// independent displacement and collision timing.
export function createBreakers(
  group: T.Group,
  maps: Record<string, T.Texture<HTMLImageElement>>,
  U: Storm,
) {
  const geo = new T.PlaneGeometry(1, 1, 32, 10).translate(0, 0.5, 0);
  const spray = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    uniforms: {
      map: { value: maps.breaker },
      time: U.time,
      surge: U.surge,
      flash: U.flash,
    },
    vertexShader: `
 uniform float time,surge;
 varying vec2 vUV;varying float opacity;
 void main(){
 vec3 p=position;
 float phase=instanceMatrix[3].z;
 float cycle=fract(time*.29+phase*.394);
 float rise=sin(cycle*3.14159);
 float swell=.36+.68*rise+.63*surge;
 p.y*=swell*(1.+.089*sin(time*4.+phase+p.x*14.));
 p.z+=p.y*.49*cycle;
 p.x+=p.y*(.06*sin(phase+time*1.23)+.08*cycle);
 vUV=uv;
 opacity=.37+.63*rise;
 gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
 }`,
    fragmentShader: `
 uniform sampler2D map;uniform float time,flash;
 varying vec2 vUV;varying float opacity;
 void main(){
 vec2 p=vUV;
 p.x+=sin(p.y*11.+time*4.)*.005;
 vec3 foam=texture2D(map,p).rgb;
 float a=smoothstep(.003,.21,foam.g);
 a*=smoothstep(0.,.15,p.y)*smoothstep(0.,.075,min(p.x,1.-p.x));
 if(a<.002)discard;
 gl_FragColor=vec4(foam*.65+vec3(.06,.089,.097)+flash*.35,a*opacity);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const items: T.Matrix4[] = [];
  function plume(
    x: number,
    y: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
  ) {
    const o = new T.Object3D();
    o.position.set(x, y, z);
    o.scale.set(w, h, 1);
    o.rotation.y = yaw;
    o.updateMatrix();
    items.push(o.matrix);
  }
  for (let i = 0; i < 31; i++) {
    const a = zToAngle(43 - i * 5.3);
    const { x, z } = polar(RINGS.wallSea - 1.65 - 0.84 * Math.cos(i), a);
    plume(
      x,
      SEA_LEVEL + 0.21,
      z,
      Math.PI / 2 - a,
      (i % 2 ? 1 : -1) * (9 + 2 * Math.sin(i)),
      3.28 + 0.88 * Math.cos(i * 2.3),
    );
  }
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * Math.PI) / 9;
    plume(
      BOSS.x + 6 * Math.sin(a),
      SEA_LEVEL - 0.58,
      BOSS.z + 6 * Math.cos(a),
      a,
      13,
      3.35 + 0.88 * Math.sin(i * 17),
    );
  }
  const mesh = new T.InstancedMesh(geo, spray, items.length);
  items.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.renderOrder = 2;
  group.add(mesh);
  return mesh;
}
