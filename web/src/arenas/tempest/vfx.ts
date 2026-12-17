// Storm VFX for the Tempest arena: GPU rain, ground splashes, lightning bolts
// and electric arcs (one dynamic ribbon buffer), spray particles, the
// telegraphed surge wave and the strike marker. All in arena-local space.
import * as T from "three";
import { COAST } from "./fight.ts";
import { polar, SEA_LEVEL } from "./layout.ts";
import { sprayTexture } from "./textures.ts";
import type { Uniforms } from "../../types/shaders.ts";
import type { XZ } from "../../types/vehicles.ts";

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ rain
function createRain(count: number, U: Uniforms) {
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
    uniforms: U,
    vertexShader: `
attribute vec4 seed;
uniform float time,rainAmount;uniform vec3 camLocal;uniform vec2 wind;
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
 vAlpha=smoothstep(1.45,3.8,d)*(1.-smoothstep(12.,17.,d))*step(seed.x,rainAmount);
 gl_Position=projectionMatrix*viewMatrix*vec4(q+modelMatrix[3].xyz,1.);
}`,
    fragmentShader: `
uniform float flash;uniform vec3 lampA,lampB;
varying float vAlpha;varying vec2 vUv;varying vec3 vP;
void main(){
 float a=vAlpha*(1.-abs(vUv.x-.5)*2.)*sin(vUv.y*3.14159);
 // drops glint orange near the sodium lamps, white in lightning
 float lit=exp(-length(vP-lampA)/7.)+exp(-length(vP-lampB)/7.);
 vec3 c=vec3(.26,.3,.34)+vec3(1.,.55,.22)*lit*1.2+vec3(1.4,1.6,2.)*flash;
 gl_FragColor=vec4(c*a*.36,1.);
}`,
  });
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

// Ground splash crowns: short-lived flat flecks near the camera.
function createSplashes(count: number, U: Uniforms) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3),
  );
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
  g.setAttribute("seed", new T.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: U,
    vertexShader: `
attribute vec4 seed;uniform float time;uniform vec3 camLocal;
varying vec2 vUv;varying float vPhase;
void main(){
 vec2 box=vec2(26.);
 float t=time*(1.6+seed.w)+seed.z*10.;
 float cycle=floor(t);vPhase=fract(t);
 vec2 jitter=fract(vec2(sin(cycle*12.9+seed.x*78.)*437.5,sin(cycle*7.3+seed.y*41.)*917.3));
 vec2 p=mod(seed.xy*box+jitter*6.-camLocal.xz+box*.5,box)-box*.5+camLocal.xz;
 float s=.03+vPhase*.12;
 vUv=position.xz;
 vec3 q=vec3(p.x+position.x*s,.03,p.y+position.z*s);
 gl_Position=projectionMatrix*viewMatrix*vec4(q+modelMatrix[3].xyz,1.);
}`,
    fragmentShader: `
uniform float flash;varying vec2 vUv;varying float vPhase;
void main(){
 float r=length(vUv);
 float ring=smoothstep(.55,.8,r)*(1.-smoothstep(.8,1.,r));
 float a=ring*(1.-vPhase/.45)*step(vPhase,.45);
 gl_FragColor=vec4(vec3(.5,.52,.55)+flash,a*.1);
}`,
  });
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------- bolts/arcs
export function boltPath(a: T.Vector3, b: T.Vector3, jag = 0.16, depth = 6) {
  let pts = [a.clone(), b.clone()];
  let amp = a.distanceTo(b) * jag;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const mid = pts[i].clone().lerp(pts[i + 1], 0.5);
      mid.x += rand(-amp, amp);
      mid.y += rand(-amp, amp);
      mid.z += rand(-amp, amp);
      next.push(mid, pts[i + 1]);
    }
    pts = next;
    amp *= 0.52;
  }
  return pts;
}

class Ribbons {
  declare max: number;

  declare pos: Float32Array;
  declare col: Float32Array;
  declare uv: Float32Array;
  declare geometry: T.BufferGeometry;
  declare mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  declare n: number;

  constructor(maxQuads: number) {
    this.max = maxQuads;
    const g = new T.BufferGeometry();
    this.pos = new Float32Array(maxQuads * 4 * 3);
    this.col = new Float32Array(maxQuads * 4 * 4);
    this.uv = new Float32Array(maxQuads * 4 * 2);
    const idx = new Uint32Array(maxQuads * 6);
    for (let i = 0; i < maxQuads; i++)
      idx.set(
        [i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3],
        i * 6,
      );
    g.setAttribute(
      "position",
      new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage),
    );
    g.setAttribute(
      "color",
      new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage),
    );
    g.setAttribute("uv", new T.BufferAttribute(this.uv, 2));
    for (let i = 0; i < maxQuads; i++)
      this.uv.set([0, 0, 0, 1, 1, 1, 1, 0], i * 8);
    g.setIndex(new T.BufferAttribute(idx, 1));
    this.geometry = g;
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        vertexShader: `attribute vec4 color;varying vec4 vC;varying vec2 vUv;
void main(){vC=color;vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec4 vC;varying vec2 vUv;
void main(){float e=1.-abs(vUv.y-.5)*2.;gl_FragColor=vec4(vC.rgb*vC.a*e*e,1.);}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.n = 0;
  }
  begin() {
    this.n = 0;
  }
  // camera-facing strip along pts
  strip(
    pts: T.Vector3[],
    width: number,
    color: T.Color,
    alpha: number,
    cam: T.Vector3,
  ) {
    const side = new T.Vector3(),
      view = new T.Vector3(),
      dir = new T.Vector3();
    // Share each join between two ribbon segments and limit near-lens
    // thickness. A close strike should still have a visible filament.
    const pair = new T.Vector3();
    for (let i = 0; i < pts.length && this.n < this.max; i++) {
      const point = pts[i];
      dir.subVectors(
        pts[Math.min(i + 1, pts.length - 1)],
        pts[Math.max(0, i - 1)],
      );
      view.subVectors(cam, point);
      const limit = width > 0.09 ? Math.min(1, view.length() / 23) : 1;
      side
        .crossVectors(dir, view)
        .normalize()
        .multiplyScalar(width * limit * 0.5);
      const k = this.n * 12;
      if (i === 0) {
        pair.copy(side);
        continue;
      }
      const a = pts[i - 1],
        b = point;
      // Written one by one: an array for each made 50 MB of garbage a second.
      const { pos, col } = this;
      pos[k] = a.x - pair.x;
      pos[k + 1] = a.y - pair.y;
      pos[k + 2] = a.z - pair.z;
      pos[k + 3] = a.x + pair.x;
      pos[k + 4] = a.y + pair.y;
      pos[k + 5] = a.z + pair.z;
      pos[k + 6] = b.x + side.x;
      pos[k + 7] = b.y + side.y;
      pos[k + 8] = b.z + side.z;
      pos[k + 9] = b.x - side.x;
      pos[k + 10] = b.y - side.y;
      pos[k + 11] = b.z - side.z;
      pair.copy(side);
      for (let v = this.n * 16; v < this.n * 16 + 16; v += 4) {
        col[v] = color.r;
        col[v + 1] = color.g;
        col[v + 2] = color.b;
        col[v + 3] = alpha;
      }
      this.n++;
    }
  }
  end() {
    const { position, color } = this.geometry.attributes;
    for (const list of [position, color] as T.BufferAttribute[]) {
      // Only what is drawn has to go to the card.
      list.clearUpdateRanges();
      if (!this.n) continue;
      list.addUpdateRange(0, this.n * 4 * list.itemSize);
      list.needsUpdate = true;
    }
    this.geometry.setDrawRange(0, this.n * 6);
  }
}

// ----------------------------------------------------------------- spray
class Spray {
  declare count: number;

  declare ps: Float32Array;
  declare pa: Float32Array;
  declare vel: Float32Array;
  declare life: Float32Array;
  declare age: Float32Array;
  declare grow: Float32Array;
  declare next: number;
  declare mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  declare geometry: T.InstancedBufferGeometry;

  constructor(count: number, U: Uniforms) {
    this.count = count;
    const g = new T.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
        3,
      ),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.ps = new Float32Array(count * 4); // xyz, size
    this.pa = new Float32Array(count * 2); // alpha, rotation
    g.setAttribute(
      "ps",
      new T.InstancedBufferAttribute(this.ps, 4).setUsage(T.DynamicDrawUsage),
    );
    g.setAttribute(
      "pa",
      new T.InstancedBufferAttribute(this.pa, 2).setUsage(T.DynamicDrawUsage),
    );
    g.instanceCount = count;
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.age = new Float32Array(count).fill(1e9);
    this.grow = new Float32Array(count);
    this.next = 0;
    const m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...U, map: { value: sprayTexture() } },
      vertexShader: `
attribute vec4 ps;attribute vec2 pa;varying vec2 vUv;varying float vA;varying float vH;varying vec3 vP;varying float vNear;
void main(){
 vec4 mv=modelViewMatrix*vec4(ps.xyz,1.);
 float c=cos(pa.y),s=sin(pa.y);
 vec2 offset=mat2(c,s,-s,c)*position.xy*ps.w;
 mv.xy+=offset;
 // Fade the upper edge of the spray even when its centre is still at sea level.
 vUv=position.xy+.5;vA=pa.x;vH=ps.y+offset.y;vP=ps.xyz;
 // sprites near the lens read as flat discs: fade them out
 vNear=smoothstep(ps.w*.6,ps.w*2.5+2.,-mv.z);
 gl_Position=projectionMatrix*mv;
}`,
      fragmentShader: `
uniform sampler2D map;uniform float flash;uniform vec3 lampA,bossPos;
varying vec2 vUv;varying float vA;varying float vH;varying vec3 vP;varying float vNear;
void main(){
 vec4 spray=texture2D(map,vUv);
 float a=(spray.a*.19+spray.r*2.37)*vA*vNear;
 // Wide gusts in front of the camera break into a thin veil above the crest.
 a*=1.-.84*smoothstep(.7,3.,vH);
 if(a<.004)discard;
 // spray picks up the titan's electric glow and the nearest sodium lamp
 vec3 c=vec3(.36,.4,.43)*(.8+.05*vH)+vec3(.9,1.,1.15)*flash*1.5;
 c+=vec3(.25,.45,.9)*.6*exp(-length(vP.xz-bossPos.xz)/10.);
 c+=vec3(1.,.55,.22)*.5*exp(-length(vP-lampA)/9.);
 gl_FragColor=vec4(c,a*.21);
}`,
    });
    this.mesh = new T.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.geometry = g;
  }
  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
  ) {
    const i = this.next++ % this.count;
    this.ps.set([x, y, z, size], i * 4);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = life;
    this.age[i] = 0;
    this.grow[i] = size * 0.9;
    this.pa[i * 2 + 1] = Math.random() * 6.28;
  }
  burst(
    x: number,
    y: number,
    z: number,
    n: number,
    power: number,
    spread: number,
    size = 2.2,
    dir: T.Vector3 | null = null,
  ) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28,
        h = Math.random() * spread;
      const vx = Math.cos(a) * h + (dir ? dir.x * power * 0.5 : 0);
      const vz = Math.sin(a) * h + (dir ? dir.z * power * 0.5 : 0);
      this.emit(
        x + rand(-1, 1),
        y + rand(-0.3, 0.5),
        z + rand(-1, 1),
        vx,
        power * rand(0.55, 1.15),
        vz,
        size * rand(0.6, 1.3),
        rand(1.1, 2.3),
      );
    }
  }
  update(dt: number) {
    const { ps, pa, vel, life, age, grow } = this;
    for (let i = 0; i < this.count; i++) {
      if (age[i] > life[i]) {
        pa[i * 2] = 0;
        continue;
      }
      age[i] += dt;
      const t = Math.min(1, age[i] / life[i]);
      vel[i * 3 + 1] -= 7.5 * dt;
      const drag = Math.exp(-1.1 * dt);
      vel[i * 3] *= drag;
      vel[i * 3 + 2] *= drag;
      ps[i * 4] += vel[i * 3] * dt;
      ps[i * 4 + 1] = Math.max(
        SEA_LEVEL - 1,
        ps[i * 4 + 1] + vel[i * 3 + 1] * dt,
      );
      ps[i * 4 + 2] += vel[i * 3 + 2] * dt;
      ps[i * 4 + 3] += grow[i] * dt;
      pa[i * 2] = Math.min(1, t * 8) * (1 - t) ** 1.5;
      pa[i * 2 + 1] += dt * 0.3;
    }
    this.geometry.attributes.ps.needsUpdate = true;
    this.geometry.attributes.pa.needsUpdate = true;
  }
}

// --------------------------------------------------------- surge wave
// A breaking crest swept along the wall arc; `front` (inland metres from the
// wall) and `amp` drive it from the vertex shader.
function createSurge(U: Uniforms, a0: number, a1: number) {
  const prof = [
    [-9, -1.2],
    [-5, 0.2],
    [-2.4, 1.6],
    [-0.9, 2.7],
    [0, 3.1],
    [0.7, 2.9],
    [1.1, 2.3],
    [0.9, 1.6],
    [1.3, 0.6],
    [1.8, 0.05],
  ];
  const segA = Math.ceil((a1 - a0) * 1780),
    attr = [],
    idx = [];
  for (let i = 0; i <= segA; i++) {
    const a = a0 + ((a1 - a0) * i) / segA;
    for (let k = 0; k < prof.length; k++)
      attr.push(a, prof[k][0], prof[k][1], k / (prof.length - 1));
  }
  const n = prof.length;
  for (let i = 0; i < segA; i++)
    for (let k = 0; k < n - 1; k++) {
      const a = i * n + k,
        b = a + n;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new T.BufferGeometry();
  const arr = new Float32Array(attr);
  g.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array((attr.length / 4) * 3), 3),
  );
  g.setAttribute("wave", new T.BufferAttribute(arr, 4));
  g.setIndex(idx);
  const m = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    fog: true,
    uniforms: T.UniformsUtils.merge([
      T.UniformsLib.fog,
      {
        front: { value: 0 },
        amp: { value: 0 },
        center: { value: Math.PI },
        base: { value: 0 },
        width: { value: 900 },
      },
    ]),
    vertexShader: `
attribute vec4 wave;uniform float front,amp,center,time,base,width;uniform vec3 coast;
varying float vK;varying vec2 vQ;varying float vEdge;
#include <fog_pars_vertex>
void main(){
 float a=wave.x;
 // the crest bulges ahead near the titan, lagging at the flanks
 float off=a-center;
 float lead=exp(-off*off*width);
 float r=coast.z+front*(.75+.25*lead)+wave.y*amp;
 // ragged crest: height and lip wander along the front
 float rag=sin(a*610.+time*2.1)*.5+sin(a*1730.-time*3.3)*.3+sin(a*3900.+time*5.)*.2;
 r+=rag*.35*amp*smoothstep(.3,.7,wave.w);
 float h=wave.z*amp*(.7+.3*lead)*(1.+.18*rag+.047*sin(a*6900.+wave.w*7.+time*6.));
 vec3 p=vec3(coast.x+r*cos(a),h-.05+base,coast.y+r*sin(a));
 vK=wave.w;vQ=vec2(a*560.,wave.w*7.);
 vEdge=smoothstep(.0,.012,a-${a0.toFixed(4)})*smoothstep(.0,.012,${a1.toFixed(4)}-a);
 vec4 mvPosition=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}`,
    fragmentShader: `
uniform float time,flash,amp;uniform sampler2D whitecaps;
varying float vK;varying vec2 vQ;varying float vEdge;
#include <fog_pars_fragment>
float h(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){
 float foam=n2(vQ*vec2(.6,1.2)+vec2(0.,time*3.))*.45+n2(vQ*vec2(2.3,3.)-time*2.)*.35+n2(vQ*vec2(7.,5.)+time)*.2;
 float crest=smoothstep(.3,.6,vK);
 // translucent green-grey water body, white churn towards and over the lip
 vec3 body=mix(vec3(.015,.035,.04),vec3(.04,.095,.1),smoothstep(.1,.45,vK));
 float lip=exp(-pow(abs(vK-.5)/.09,2.));
 float toe=smoothstep(.78,.95,vK);
 float streak=n2(vec2(vQ.x*1.8,vK*9.-time*2.));
 float w=clamp(lip*(.5+.7*foam)+toe*foam*.9+smoothstep(.6,.78,streak)*.65*crest,0.,1.);
 vec3 tex=texture2D(whitecaps,vec2(vQ.x*.093,vK-time*.36)+.12*foam).rgb;
 tex+=.57*texture2D(whitecaps,vQ*.28+vec2(time*.06,-time*.52)+foam*.13).rgb;
 vec3 c=mix(body+tex*.54,vec3(.52,.62,.64)*(.66+.5*foam),clamp(w*.7+tex.g,0.,1.))+flash*vec3(.3,.35,.45);
 float a=mix(.62,.95,w)*smoothstep(.0,.15,amp)*vEdge*smoothstep(.0,.15,vK)*(1.-smoothstep(.9,1.,vK)*(1.-w));
 gl_FragColor=vec4(c,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
}`,
  });
  m.uniforms.time = U.time;
  m.uniforms.whitecaps = U.whitecaps;
  m.uniforms.flash = U.flash;
  m.uniforms.coast = U.coast;
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

function createMarker(U: Uniforms) {
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time: U.time, progress: { value: 0 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float time,progress;varying vec2 vUv;
void main(){
 float r=length(vUv),a=atan(vUv.y,vUv.x);
 float ring=smoothstep(.04,0.,abs(r-.92));
 float inner=smoothstep(.03,0.,abs(r-(1.-progress)*.9));
 float runes=step(.5,fract(a*6./3.14159+time*.6))*smoothstep(.03,0.,abs(r-.8))*.8;
 float fill=smoothstep(1.,.0,r)*progress*.35;
 float k=(ring+inner+runes+fill)*(.6+.4*sin(time*30.)*progress);
 gl_FragColor=vec4(vec3(.35,.7,1.6)*k*2.,1.);
}`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(7, 7), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.visible = false;
  return mesh;
}

interface Bolt {
  pts: T.Vector3[];
  width: number;
  color: T.Color;
  life: number;
  age: number;
  flicker: number;
}

// ----------------------------------------------------------------- facade
export function createVfx({
  group,
  uniforms: U,
  origin,
}: {
  group: T.Group;
  uniforms: Uniforms;
  origin: XZ;
}) {
  Object.assign(U, {
    camLocal: { value: new T.Vector3() },
    wind: { value: new T.Vector2(-5.4, -1.5) },
    rainAmount: { value: 1 },
    lampA: { value: new T.Vector3() },
    lampB: { value: new T.Vector3() },
  });
  const rain = createRain(16000, U);
  const splashes = createSplashes(900, U);
  const ribbons = new Ribbons(6000);
  const spray = new Spray(900, U);
  const surge = createSurge(U, Math.PI * 0.955, Math.PI * 1.08);
  const marker = createMarker(U);
  group.add(rain, splashes, ribbons.mesh, spray.mesh, surge, marker);
  // Ambient breakers rolling in and exploding on the wall.
  const breakers = [-44, -17, 9].map((z, i) => {
    const c = Math.PI - Math.asin(z / COAST.r);
    const mesh = createSurge(U, c - 0.034, c + 0.034);
    mesh.material.uniforms.center.value = c;
    mesh.material.uniforms.base.value = SEA_LEVEL + 0.25;
    mesh.material.uniforms.width.value = 2500;
    mesh.visible = true;
    group.add(mesh);
    return { mesh, z, phase: i * 0.37, period: 5.5 + i * 0.8, crashed: false };
  });

  const bolts: Bolt[] = []; // { pts, width, color, life, age, flicker }
  const flashLight = new T.DirectionalLight(0xbfd4ff, 0);
  flashLight.position.set(60, 120, -80);
  group.add(flashLight, flashLight.target);
  const camLocal = new T.Vector3();
  let flash = 0,
    nextSky = location.search.includes("tempest-calm") ? 1e9 : 2,
    nextCrash = 0.5;

  function addBolt(
    pts: T.Vector3[],
    width: number,
    color: T.Color,
    life: number,
    flicker = 0,
  ) {
    bolts.push({ pts, width, color, life, age: 0, flicker });
  }

  // Branchy cloud-to-ground bolt with a flash.
  function strikeBolt(from: T.Vector3, to: T.Vector3, intensity = 1) {
    const main = boltPath(from, to, 0.13, 7);
    const white = new T.Color(2.2, 2.6, 4.2);
    addBolt(main, 0.31 * intensity, white, 0.45, 3);
    addBolt(main, 2.9 * intensity, new T.Color(0.19, 0.32, 0.68), 0.45, 3);
    for (let b = 0; b < 4; b++) {
      const i = Math.floor(rand(0.15, 0.7) * main.length);
      const s = main[i];
      const e = s
        .clone()
        .add(
          new T.Vector3(
            rand(-1, 1),
            rand(-1.2, -0.3),
            rand(-1, 1),
          ).multiplyScalar(s.distanceTo(to) * 0.35),
        );
      addBolt(boltPath(s, e, 0.2, 5), 0.16 * intensity, white, 0.35, 2);
    }
    flash = Math.max(flash, intensity);
    U.flashDir.value.copy(from).sub(camLocal).normalize();
  }

  function skyBolt() {
    // in the quarter of the sky the camera looks at, over the sea
    const a = rand(-1.0, 0.2) + Math.atan2(-0.83, 0.55);
    const d = rand(180, 420);
    const from = new T.Vector3(
      camLocal.x + Math.cos(a) * d,
      rand(140, 220),
      camLocal.z + Math.sin(a) * d,
    );
    const to = from.clone().add(new T.Vector3(rand(-40, 40), 0, rand(-40, 40)));
    to.y = SEA_LEVEL;
    strikeBolt(from, to, rand(0.5, 1));
  }

  return {
    rain,
    splashes,
    spray,
    surge,
    marker,
    flashLight,
    strikeBolt,
    get flash() {
      return flash;
    },
    // Player trident bolt / boss arcs.
    arc(
      a: T.Vector3,
      b: T.Vector3,
      width = 0.06,
      color = new T.Color(1.38, 2.29, 3.9),
      life = 0.08,
      jag = 0.22,
    ) {
      const line = boltPath(a, b, jag, 5);
      addBolt(line, width, color, life);
      addBolt(line, width * 7.6, new T.Color(0.081, 0.262, 0.74), life);
      const start = 5 + Math.floor(Math.random() * 17);
      const end = line[start + 7]
        .clone()
        .add(
          new T.Vector3()
            .randomDirection()
            .multiplyScalar(a.distanceTo(b) * 0.18),
        );
      addBolt(
        boltPath(line[start], end, 0.17, 4),
        width * 0.56,
        color,
        life * 0.86,
      );
    },
    zap(a: T.Vector3, b: T.Vector3) {
      const p = boltPath(a, b, 0.08, 6);
      addBolt(p, 0.22, new T.Color(2.5, 3, 5), 0.22, 2);
      addBolt(p, 0.81, new T.Color(0.2, 0.35, 0.9), 0.22, 2);
    },
    crash(z: number, power = 1) {
      // breaker exploding against the wall near arena-local z
      const a = Math.PI + Math.asin(Math.max(-1, Math.min(1, -z / COAST.r)));
      const p = polar(COAST.r - 1.2, a);
      spray.burst(
        p.x,
        0.2,
        p.z,
        Math.round(36 * power),
        5.15 * Math.sqrt(power),
        2.0,
        1.36 * power,
        new T.Vector3(-0.5, 0, 0),
      );
    },
    update(dt: number, t: number, camera: T.Camera, state: { storm: number }) {
      camLocal.copy(camera.position).sub(new T.Vector3(origin.x, 0, origin.z));
      U.camLocal.value.copy(camLocal);
      // weather
      nextSky -= dt;
      if (nextSky <= 0 && state.storm > 0) {
        skyBolt();
        nextSky = rand(2.5, 7) / state.storm;
      }
      for (const b of breakers) {
        b.phase += dt / b.period;
        if (b.phase >= 1) {
          b.phase -= 1;
          b.crashed = false;
        }
        const u = b.phase;
        const uni = b.mesh.material.uniforms;
        uni.front.value = -30 + 29.5 * Math.min(1, u / 0.85) ** 1.4;
        uni.amp.value =
          Math.max(0, Math.sin(Math.min(1, u / 0.92) * Math.PI)) ** 0.6 *
          0.42 *
          Math.max(0.4, state.storm);
        if (!b.crashed && u > 0.84) {
          b.crashed = true;
          for (const dz of [-9, -3, 3, 9])
            this.crash(b.z + dz, 1.1 * Math.max(0.4, state.storm));
        }
      }
      nextCrash -= dt;
      if (nextCrash <= 0) {
        this.crash(rand(-45, 30), rand(0.6, 1.2) * Math.max(0.4, state.storm));
        nextCrash = rand(0.5, 1.6);
      }
      flash = Math.max(0, flash - dt * 4.5);
      const flicker = flash > 0.05 ? 0.6 + 0.4 * Math.sin(t * 90) : 1;
      U.flash.value = flash * flicker;
      flashLight.intensity = flash * flicker * 1.6;
      flashLight.position
        .copy(U.flashDir.value)
        .multiplyScalar(100)
        .add(camLocal);
      flashLight.target.position.copy(camLocal);
      // bolts
      ribbons.begin();
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.age += dt;
        if (b.age > b.life) {
          bolts.splice(i, 1);
          continue;
        }
        const k = 1 - b.age / b.life;
        const f = b.flicker
          ? 0.74 + 0.26 * Math.sin(b.age * 40 * b.flicker)
          : 1;
        ribbons.strip(b.pts, b.width, b.color, k * f, camLocal);
      }
      ribbons.end();
      spray.update(dt);
    },
  };
}
