import * as T from "three";
import type { Box } from "../types/open-world.ts";
import type { Uniforms } from "../types/shaders.ts";

// One camera-sized volume, wrapping the drops in world space so they
// stay put as the player runs or drives through them.
// None fall inside `roof`, the one building that can be walked into close by.
export function createRain(count: number, U: Uniforms) {
  const roof = { value: new T.Vector4(0, 0, 1, 0) }, // centre, cos and sin
    room = { value: new T.Vector3(0, 0, 0) }; // half width, top, half depth
  const g = new T.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0],
      3,
    ),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
  g.setAttribute("seed", new T.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { ...U, roof, room },
    defines: U.flash ? { STORM: 1 } : {},
    vertexShader: `
attribute vec4 seed;
uniform float time,rainAmount;uniform vec3 camLocal,room;uniform vec2 wind;uniform vec4 roof;
varying float vAlpha;varying vec2 vUv;varying vec3 vP;
void main(){
 vec3 box=vec3(34.,20.,34.);
 float speed=15.+seed.w*6.;
 vec3 vel=vec3(wind.x+2.*(seed.z-.5),-speed,wind.y);
 vec3 p=seed.xyz*box+vel*time;
 p=mod(p-camLocal+box*.5,box)-box*.5+camLocal;
 vec3 dir=normalize(vel);
 vec3 view=normalize(camLocal-p);
 vec3 side=normalize(cross(dir,view));
 float len=.18+seed.w*.31;
 vec3 q=p+side*position.x*.011*(1.+length(camLocal-p)*.052)-dir*position.y*len;
 vP=q;
 vUv=position.xy+vec2(.5,0.);
 float d=length(camLocal-p);
 vAlpha=smoothstep(1.45,3.8,d)*(1.-smoothstep(12.,17.,d))*smoothstep(seed.w*.92,seed.w*.92+.08,rainAmount);
 vec2 off=q.xz+modelMatrix[3].xz-roof.xy;
 off=abs(vec2(off.x*roof.z-off.y*roof.w,off.x*roof.w+off.y*roof.z));
 if(off.x<room.x&&off.y<room.z&&q.y+modelMatrix[3].y<room.y)vAlpha=0.;
 gl_Position=projectionMatrix*viewMatrix*vec4(q+modelMatrix[3].xyz,1.);
}`,
    fragmentShader: `
uniform float flash;uniform vec3 lampA,lampB;
varying float vAlpha;varying vec2 vUv;varying vec3 vP;
void main(){
 float a=vAlpha*(1.-abs(vUv.x-.5)*2.)*sin(vUv.y*3.14159);
 #ifdef STORM
 // drops glint orange near the sodium lamps, white in lightning
 float lit=exp(-length(vP-lampA)/7.)+exp(-length(vP-lampB)/7.);
 vec3 c=vec3(.26,.3,.34)+vec3(1.,.55,.22)*lit*1.2+vec3(1.4,1.6,2.)*flash;
 #else
 vec3 c=vec3(.63,.73,.85);
 #endif
 gl_FragColor=vec4(c*a*.36,1.);
}`,
  });
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return Object.assign(mesh, {
    shelter(b: Box | null) {
      if (!b) return void room.value.setScalar(0);
      roof.value.set(b.x, b.z, b.cos, b.sin);
      room.value.set(b.w / 2, b.y + b.h, b.d / 2);
    },
  });
}
