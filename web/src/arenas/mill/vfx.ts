// Weather and fire effects for the mill: rain through the open roof with
// floor splashes, small fires, rising embers, smoke, and the mace impact
// (fireball, sparks, debris, shockwave, scorch, flash) plus the telegraph
// decal. Everything lives in arena-local space inside the arena group.
import * as T from "three";
import { HALL, FIRES } from "./layout.ts";
import { smokePuff, scorch as scorchTexture } from "./textures.ts";
import type { Uniforms } from "../../types/shaders.ts";

const NOISE = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
}
float fbm2(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n2(p); p*=2.03; a*=0.5; } return s; }
`;

/** Instanced camera-facing quads: offset, size (w, h), life 0..1 (<0 hidden), seed. */
function billboards(
  count: number,
  fragmentShader: string,
  {
    blending,
    uniforms = {},
    depthWrite = false,
    anchorBottom = false,
  }: {
    blending: T.Blending;
    uniforms?: Uniforms;
    depthWrite?: boolean;
    anchorBottom?: boolean;
  },
) {
  const base = new T.PlaneGeometry(1, 1);
  if (anchorBottom) base.translate(0, 0.5, 0);
  const g = new T.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute("position", base.attributes.position);
  g.setAttribute("uv", base.attributes.uv);
  const offset = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const size = new T.InstancedBufferAttribute(new Float32Array(count * 2), 2);
  const life = new T.InstancedBufferAttribute(
    new Float32Array(count).fill(-1),
    1,
  );
  const seed = new T.InstancedBufferAttribute(
    new Float32Array(count).map(() => Math.random() * 100),
    1,
  );
  for (const a of [offset, size, life]) a.setUsage(T.DynamicDrawUsage);
  g.setAttribute("offset", offset);
  g.setAttribute("size", size);
  g.setAttribute("life", life);
  g.setAttribute("seed", seed);
  g.instanceCount = count;
  const mat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, ...uniforms },
    transparent: true,
    depthWrite,
    blending,
    vertexShader: /* glsl */ `
attribute vec3 offset; attribute vec2 size; attribute float life, seed;
varying vec2 vUv; varying float vLife, vSeed; varying float vFog;
void main(){
  vUv = uv; vLife = life; vSeed = seed;
  vec4 c = modelViewMatrix * vec4(offset, 1.0);
  if (life < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  c.xy += position.xy * size;
  vFog = -c.z;
  gl_Position = projectionMatrix * c;
}`,
    fragmentShader:
      "uniform float time; varying vec2 vUv; varying float vLife, vSeed; varying float vFog;\n" +
      NOISE +
      fragmentShader,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  return { mesh, offset, size, life, seed, count, material: mat };
}

const FLAME = /* glsl */ `
void main(){
  vec2 p = vUv;
  float t = time * (1.6 + fract(vSeed) * 0.8);
  float wind = fbm2(vec2(p.x * 2.1 + vSeed, p.y * 1.8 - t));
  p.x += (wind-.52)*p.y*.85;
  float curl = fbm2(vec2(p.x * 9.0 - vSeed,p.y*4.7-t*2.15));
  float d = length(vec2((p.x-.5)*2.25,p.y*1.02));
  float heat = 1.0-d + (curl-.55)*1.8 + (wind-.55)*.54;
  float fade = (1.0-vLife*vLife) * (1.0-smoothstep(.74,1.,vUv.y))
    * (1.0-smoothstep(.31,.5,abs(vUv.x-.5))) * smoothstep(0.0,.049,p.y);
  vec3 col = mix(vec3(.91,.071,.009),vec3(1.7,.49,.058),smoothstep(.26,.74,heat));
  col += vec3(.94,.65,.32) * smoothstep(.84,1.31,heat);
  gl_FragColor = vec4(col * smoothstep(.09,.53,heat) * fade * .63,1.);
}`;

// Rolling fireball puff for the mace impact: hot core, orange body, ragged edge.
const FIREBALL = /* glsl */ `
void main(){
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  float n = fbm2(c * 3.5 + vSeed + vec2(0.0, -time * 1.5));
  // Let the initial flash break into tongues of fire so the lower hand
  // and the boss's planted feet become visible during the follow-through.
  float body = 1.0 - smoothstep(0.22 + 0.41 * n, 1.0, r + vLife * 0.38);
  body *= smoothstep(.21,.66,n + .21*(1.-r));
  float core = (1.0 - smoothstep(0.0, 0.55, r)) * (1.0 - vLife);
  float fade = (1.0 - vLife) * smoothstep(0.0, 0.06, vLife + 0.01);
  vec3 col = mix(vec3(0.55, 0.06, 0.0), vec3(1.0, 0.42, 0.06), body);
  col = mix(col, vec3(1.0, 0.85, 0.5), core);
  gl_FragColor = vec4(col * body * fade * fade * (.67 + core * 1.24), 1.0);
}`;

const SMOKE = /* glsl */ `
uniform sampler2D puff; uniform vec3 tint;
void main(){
  float a = vSeed * 6.283 + time * 0.08 * (fract(vSeed) - 0.5);
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * (vUv - 0.5) + 0.5;
  float d = texture2D(puff, q).a;
  float fade = smoothstep(0.0, 0.25, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
  gl_FragColor = vec4(tint, d * fade * 0.335);
}`;

export function createVFX(group: T.Group, { fogColor }: { fogColor: number }) {
  const root = new T.Group();
  root.name = "mill-vfx";
  group.add(root);

  // ---------------------------------------------------------------- rain
  const RAIN = 7000,
    span = 30,
    top = 24;
  const rainGeo = new T.BufferGeometry();
  const seeds = new Float32Array(RAIN * 2 * 3),
    tips = new Float32Array(RAIN * 2);
  for (let i = 0; i < RAIN; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < 2; k++) {
      seeds.set(s, (i * 2 + k) * 3);
      tips[i * 2 + k] = k;
    }
  }
  rainGeo.setAttribute("position", new T.BufferAttribute(seeds, 3));
  rainGeo.setAttribute("tip", new T.BufferAttribute(tips, 1));
  const rainMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      cam: { value: new T.Vector3() },
      open: { value: 11.2 },
    },
    vertexShader: /* glsl */ `
attribute float tip; uniform float time, open; uniform vec3 cam; varying float vA;
void main(){
  vec3 s = position;
  float x = cam.x + (fract(s.x - cam.x / ${span.toFixed(1)}) - 0.5) * ${span.toFixed(1)};
  float z = cam.z + (fract(s.z - cam.z / ${span.toFixed(1)}) - 0.5) * ${span.toFixed(1)};
  float speed = 13.0 + s.y * 4.0;
  float y = ${top.toFixed(1)} - mod(s.y * ${top.toFixed(1)} + time * speed, ${top.toFixed(1)});
  vec3 p = vec3(x + 0.083 * y, y + tip * (0.115 + .231 * s.x), z + 0.02 * y);
  // only under the open roof, inside the hall
  float inside = step(abs(x), open) * step(${HALL.minZ.toFixed(1)} + 1.0, z) * step(z, ${HALL.maxZ.toFixed(1)} - 1.0);
  float dist = length(p - cam);
  vA = inside * (0.04 + 0.123 * tip) * (1.0-smoothstep(4.0,${(span / 2).toFixed(1)}, dist)) * smoothstep(1.0,4.0,dist);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying float vA;
void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(vec3(0.75, 0.8, 0.86), vA); }`,
  });
  const rain = new T.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 5;
  root.add(rain);

  // splashes: expanding rings on the floor where the rain lands
  const SPL = 900;
  const splGeo = new T.BufferGeometry();
  splGeo.setAttribute(
    "position",
    new T.BufferAttribute(
      new Float32Array(SPL * 3).map(() => Math.random()),
      3,
    ),
  );
  const splMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: rainMat.uniforms,
    vertexShader: /* glsl */ `
uniform float time, open; uniform vec3 cam; varying float vA, vPhase;
void main(){
  vec3 s = position;
  float x = cam.x + (fract(s.x - cam.x / 24.0) - 0.5) * 24.0;
  float z = cam.z + (fract(s.z - cam.z / 24.0) - 0.5) * 24.0;
  vPhase = fract(s.y * 7.0 + time * (1.6 + s.y));
  float inside = step(abs(x), open);
  vec4 mv = modelViewMatrix * vec4(x, 0.02, z, 1.0);
  vA = inside * (1.0-smoothstep(3.0,12.0,-mv.z));
  gl_PointSize = (1.0 + vPhase * 7.0) * 300.0 / max(1.0, -mv.z) * 0.035;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
varying float vA, vPhase;
void main(){
  vec2 c = gl_PointCoord - 0.5; c.y *= 2.6;
  float d = length(c) * 2.0;
  float ring = smoothstep(0.55, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d));
  float a = ring * vA * (1.0 - vPhase) * 0.245;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.85, 0.88, 0.92, a);
}`,
  });
  const splashes = new T.Points(splGeo, splMat);
  splashes.frustumCulled = false;
  root.add(splashes);

  // ---------------------------------------------------------------- fires
  const FLAMES_PER_FIRE = 11,
    FIRE_SLOTS = FIRES.length + 8;
  const flames = billboards(FIRE_SLOTS * FLAMES_PER_FIRE, FLAME, {
    blending: T.AdditiveBlending,
    anchorBottom: true,
  });
  root.add(flames.mesh);
  const fires: ({
    ttl: number;
    x: number;
    z: number;
    size: number;
    light: boolean;
  } | null)[] = []; // { x, z, size, ttl, light }
  function setFire(
    slot: number,
    f: { ttl: number; x: number; z: number; size: number; light: boolean },
  ) {
    fires[slot] = f;
    for (let k = 0; k < FLAMES_PER_FIRE; k++) {
      const i = slot * FLAMES_PER_FIRE + k;
      const a = (k / FLAMES_PER_FIRE) * Math.PI * 2 + slot;
      const rr = k === 0 ? 0 : f.size * (0.24 + 0.74 * ((k * 0.618) % 1));
      flames.offset.setXYZ(
        i,
        f.x + Math.cos(a) * rr,
        0.02,
        f.z + Math.sin(a) * rr,
      );
      const s =
        f.size * (k === 0 ? 1.35 : 0.6 + 0.35 * Math.abs(Math.sin(k * 7.1)));
      flames.size.setXY(
        i,
        s * 1.11,
        s * (1.18 + 0.52 * Math.sin(k * 3.4 + slot)),
      );
      flames.life.setX(i, 0.2);
    }
    flames.offset.needsUpdate =
      flames.size.needsUpdate =
      flames.life.needsUpdate =
        true;
  }
  FIRES.forEach((f, i) => setFire(i, { ...f, ttl: Infinity }));
  for (let i = FIRES.length; i < FIRE_SLOTS; i++) {
    fires[i] = null;
    for (let k = 0; k < FLAMES_PER_FIRE; k++)
      flames.life.setX(i * FLAMES_PER_FIRE + k, -1);
  }
  let nextDynamic = FIRES.length;

  const fireLights = FIRES.filter((f) => f.light).map((f) => {
    const l = new T.PointLight(0xff7a30, 12 * f.size, 6 + f.size * 6, 1.7);
    l.position.set(f.x, 0.6 + f.size * 0.5, f.z);
    l.userData.base = l.intensity;
    root.add(l);
    return l;
  });

  // ---------------------------------------------------------------- embers
  const EMB = 700;
  const embGeo = new T.BufferGeometry();
  const embPos = new Float32Array(EMB * 3),
    embSeed = new Float32Array(EMB);
  for (let i = 0; i < EMB; i++) {
    const f = i < EMB * 0.7 ? FIRES[i % FIRES.length] : null;
    embPos[i * 3] = f ? f.x : (Math.random() - 0.5) * 22;
    embPos[i * 3 + 1] = f ? f.size : 0;
    embPos[i * 3 + 2] = f ? f.z : -30 + Math.random() * 45;
    embSeed[i] = Math.random();
  }
  embGeo.setAttribute("position", new T.BufferAttribute(embPos, 3));
  embGeo.setAttribute("seed", new T.BufferAttribute(embSeed, 1));
  const embMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
attribute float seed; uniform float time; varying float vA;
void main(){
  float life = fract(seed * 13.7 + time * (0.12 + seed * 0.18));
  float fromFire = step(0.001, position.y);
  float h = life * mix(9.0, 2.0 + position.y * 4.0, fromFire);
  float spread = mix(1.5, 0.3 + position.y, fromFire) * (0.3 + life * 1.6);
  vec3 p = vec3(position.x, 0.0, position.z);
  p.x += sin(seed * 40.0 + time * 1.3 + life * 6.0) * spread + life * 1.2;
  p.z += cos(seed * 23.0 + time * 1.1 + life * 5.0) * spread;
  p.y = mix(1.5 + seed * 6.0 + h * 0.4, 0.2 + h, fromFire);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = (1.0 - life) * smoothstep(0.0, 0.08, life) * (0.6 + 0.4 * sin(time * 9.0 + seed * 50.0));
  gl_PointSize = min(6., (1.0 + seed * 1.6) * 26.0 / max(0.6, -mv.z));
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.2, 1.0, d)) * vA;
  gl_FragColor = vec4(vec3(1.0, 0.45, 0.1) * a * 4.0, 1.0);
}`,
  });
  const embers = new T.Points(embGeo, embMat);
  embers.frustumCulled = false;
  root.add(embers);

  // ---------------------------------------------------------------- smoke
  const SMK = 90;
  const smoke = billboards(SMK, SMOKE, {
    blending: T.NormalBlending,
    uniforms: {
      puff: { value: smokePuff() },
      tint: { value: new T.Color(fogColor).multiplyScalar(1.25) },
    },
  });
  smoke.mesh.renderOrder = 4;
  root.add(smoke.mesh);
  const smokeState = Array.from({ length: SMK }, (_, i) => ({
    src: i % (FIRES.length + 3),
    age: Math.random(),
    dur: 7 + Math.random() * 6,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    s: 1,
    rise: 0,
  }));
  const hazeSpots = [
    { x: -8, z: -40, size: 3 },
    { x: 9, z: -36, size: 3 },
    { x: 0, z: -44, size: 4 },
  ];
  function respawnSmoke(p: Record<string, number>) {
    const src =
      p.src < FIRES.length ? FIRES[p.src] : hazeSpots[p.src - FIRES.length];
    p.x = src.x + (Math.random() - 0.5) * src.size;
    p.z = src.z + (Math.random() - 0.5) * src.size;
    p.y = 0.4;
    p.vx = 0.25 + Math.random() * 0.2;
    p.vz = (Math.random() - 0.5) * 0.2;
    p.s = (2.2 + Math.random() * 2) * (p.src < FIRES.length ? 1 : 2.4);
    p.rise = p.src < FIRES.length ? 0.6 + Math.random() * 0.4 : 0.12;
  }
  smokeState.forEach((p) => {
    respawnSmoke(p);
    p.age = Math.random();
    p.x += p.vx * p.age * p.dur;
    p.y += p.rise * p.age * p.dur;
    p.z += p.vz * p.age * p.dur;
  });

  // ---------------------------------------------------------------- impact pools
  const BURST = 48;
  const burst = billboards(BURST, FIREBALL, { blending: T.AdditiveBlending });
  root.add(burst.mesh);
  const burstState = Array.from({ length: BURST }, () => ({
    age: 1,
    dur: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    s: 0,
  }));
  let burstNext = 0;

  const SPARKS = 360;
  const sparkPos = new Float32Array(SPARKS * 3),
    sparkVel = new Float32Array(SPARKS * 3),
    sparkLife = new Float32Array(SPARKS);
  const sparkGeo = new T.BufferGeometry();
  sparkGeo.setAttribute(
    "position",
    new T.BufferAttribute(sparkPos, 3).setUsage(T.DynamicDrawUsage),
  );
  sparkGeo.setAttribute(
    "life",
    new T.BufferAttribute(sparkLife, 1).setUsage(T.DynamicDrawUsage),
  );
  const sparks = new T.Points(
    sparkGeo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `
attribute float life; varying float vL;
void main(){
  vL = life;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = life > 0.0 ? 16.0 / max(0.6, -mv.z) * (0.5 + life) : 0.0;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
varying float vL;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.1, 1.0, d)) * vL;
  gl_FragColor = vec4(vec3(1.0, 0.7, 0.3) * a * 6.0, 1.0);
}`,
    }),
  );
  sparks.frustumCulled = false;
  root.add(sparks);
  let sparkNext = 0;

  const DEBRIS = 70;
  const debris = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    new T.MeshStandardMaterial({
      color: 0x5e5852,
      roughness: 0.9,
      flatShading: true,
    }),
    DEBRIS,
  );
  debris.castShadow = true;
  debris.frustumCulled = false;
  const debrisState = Array.from({ length: DEBRIS }, () => ({
    p: new T.Vector3(0, -50, 0),
    v: new T.Vector3(),
    r: new T.Euler(),
    w: new T.Vector3(),
    s: 0.1,
    age: 99,
  }));
  root.add(debris);
  let debrisNext = 0;

  const ringMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { progress: { value: 1 } },
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
uniform float progress; varying vec2 vUv;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  float r = progress;
  float ring = smoothstep(r - 0.12, r, d) * (1.0 - smoothstep(r, r + 0.02, d));
  float a = ring * (1.0 - progress);
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.2) * a * 3.0, 1.0);
}`,
  });
  const shock = new T.Mesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    ringMat,
  );
  shock.visible = false;
  shock.position.y = 0.05;
  root.add(shock);
  let shockAge = 9;

  const scorchMat = new T.MeshBasicMaterial({
    map: scorchTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    color: 0xffffff,
  });
  const scorches = Array.from({ length: 6 }, () => {
    const m = new T.Mesh(
      new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      scorchMat.clone(),
    );
    m.visible = false;
    m.position.y = 0.012;
    root.add(m);
    return m;
  });
  let scorchNext = 0;

  const flash = new T.PointLight(0xff8a3a, 0, 26, 1.5);
  root.add(flash);
  let flashAge = 9;

  // ---------------------------------------------------------------- telegraph decal
  const teleMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { progress: { value: 0 } },
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
uniform float progress; varying vec2 vUv;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  if (d > 1.0) discard;
  float edge = smoothstep(0.9, 0.97, d) * (1.0 - smoothstep(0.97, 1.0, d));
  float fill = (1.0 - smoothstep(progress - 0.03, progress, d)) * 0.22;
  float inner = smoothstep(progress - 0.05, progress, d) * (1.0 - smoothstep(progress, progress + 0.01, d));
  float a = edge * (0.6 + 0.4 * progress) + fill + inner * 0.8;
  gl_FragColor = vec4(vec3(1.0, 0.12, 0.04) * a * 2.2, 1.0);
}`,
  });
  const tele = new T.Mesh(
    new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    teleMat,
  );
  tele.position.y = 0.04;
  tele.visible = false;
  root.add(tele);

  // ---------------------------------------------------------------- API
  function igniteFire(x: number, z: number, size: number, ttl: number) {
    const slot = nextDynamic;
    nextDynamic =
      nextDynamic + 1 >= FIRE_SLOTS ? FIRES.length : nextDynamic + 1;
    setFire(slot, { x, z, size, ttl, light: false });
  }

  function impact(x: number, z: number, { radius = 3, big = true } = {}) {
    const y = 0.25;
    // fireball
    for (let i = 0; i < (big ? 22 : 10); i++) {
      const st = burstState[burstNext++ % BURST];
      st.age = 0;
      st.dur = 0.55 + Math.random() * 0.6;
      const a = Math.random() * Math.PI * 2,
        sp = (big ? 3.5 : 2.5) * Math.random();
      st.x = x + Math.cos(a) * 0.4;
      st.y = y + Math.random() * 0.5;
      st.z = z + Math.sin(a) * 0.4;
      st.vx = Math.cos(a) * sp;
      st.vy = 1.5 + Math.random() * (big ? 4 : 2);
      st.vz = Math.sin(a) * sp;
      st.s = (big ? 1.32 : 1) * (0.7 + Math.random() * 0.8);
    }
    // sparks
    for (let i = 0; i < (big ? 160 : 60); i++) {
      const k = sparkNext++ % SPARKS;
      const a = Math.random() * Math.PI * 2,
        up = 3 + Math.random() * 7,
        sp = 2 + Math.random() * 7;
      sparkPos.set([x, y + 0.2, z], k * 3);
      sparkVel.set([Math.cos(a) * sp, up, Math.sin(a) * sp], k * 3);
      sparkLife[k] = 0.6 + Math.random() * 0.8;
    }
    // concrete chunks
    for (let i = 0; i < (big ? 26 : 10); i++) {
      const d = debrisState[debrisNext++ % DEBRIS];
      const a = Math.random() * Math.PI * 2,
        sp = 2 + Math.random() * 5;
      d.p.set(x + Math.cos(a) * 0.5, 0.3, z + Math.sin(a) * 0.5);
      d.v.set(Math.cos(a) * sp, 3 + Math.random() * 6, Math.sin(a) * sp);
      d.w.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
      d.s = 0.035 + Math.random() ** 3 * 0.14;
      d.age = 0;
    }
    shock.position.set(x, 0.05, z);
    shock.scale.setScalar(radius * 2.6);
    shockAge = 0;
    shock.visible = true;
    const sc = scorches[scorchNext++ % scorches.length];
    sc.position.set(x, 0.012 + scorchNext * 0.001, z);
    sc.scale.setScalar(radius * 1.25);
    sc.rotation.y = Math.random() * 6;
    sc.material.opacity = 1;
    sc.userData.age = 0;
    sc.visible = true;
    flash.position.set(x, 1.5, z);
    flashAge = 0;
    if (big) igniteFire(x + 0.6, z - 0.4, 0.55, 9);
  }

  function telegraph(
    target: { x: number; z: number; radius: number } | null,
    progress: number,
  ) {
    if (!target) {
      tele.visible = false;
      return;
    }
    tele.visible = true;
    tele.position.set(target.x, 0.04, target.z);
    tele.scale.setScalar(target.radius);
    teleMat.uniforms.progress.value = progress;
  }

  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    sv = new T.Vector3();
  function update(dt: number, t: number, camLocal: T.Vector3) {
    for (const m of [
      rainMat,
      flames.material,
      embMat,
      smoke.material,
      burst.material,
    ])
      m.uniforms.time.value = t;
    rainMat.uniforms.cam.value.copy(camLocal);

    // fire flicker and dynamic fire lifetimes
    for (const l of fireLights)
      l.intensity =
        l.userData.base *
        (0.75 +
          0.25 *
            Math.sin(t * 13 + l.position.x) *
            Math.sin(t * 7.3 + l.position.z));
    for (let s = FIRES.length; s < FIRE_SLOTS; s++) {
      const f = fires[s];
      if (!f) continue;
      f.ttl -= dt;
      const sc = Math.min(1, Math.max(0, f.ttl / 2));
      for (let k = 0; k < FLAMES_PER_FIRE; k++) {
        const i = s * FLAMES_PER_FIRE + k;
        flames.life.setX(i, f.ttl > 0 ? 0.2 + (1 - sc) * 0.75 : -1);
      }
      if (f.ttl <= 0) fires[s] = null;
      flames.life.needsUpdate = true;
    }

    // smoke drift
    smokeState.forEach((p, i) => {
      p.age += dt / p.dur;
      if (p.age >= 1) {
        respawnSmoke(p);
        p.age = 0;
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.rise * dt;
      smoke.offset.setXYZ(i, p.x, p.y + 0.6, p.z);
      const s = p.s * (0.6 + p.age * 1.4);
      smoke.size.setXY(i, s, s);
      smoke.life.setX(i, p.age);
    });
    smoke.offset.needsUpdate =
      smoke.size.needsUpdate =
      smoke.life.needsUpdate =
        true;

    // fireball
    burstState.forEach((st, i) => {
      if (st.age >= 1) {
        burst.life.setX(i, -1);
        return;
      }
      st.age += dt / st.dur;
      st.x += st.vx * dt;
      st.y += st.vy * dt;
      st.z += st.vz * dt;
      st.vx *= 0.9;
      st.vz *= 0.9;
      st.vy *= 0.95;
      const s = st.s * (0.6 + st.age * 1.3);
      burst.offset.setXYZ(i, st.x, st.y, st.z);
      burst.size.setXY(i, s, s);
      burst.life.setX(i, Math.min(0.99, st.age));
    });
    burst.offset.needsUpdate =
      burst.size.needsUpdate =
      burst.life.needsUpdate =
        true;

    // sparks
    for (let k = 0; k < SPARKS; k++) {
      if (sparkLife[k] <= 0) continue;
      sparkLife[k] -= dt;
      sparkVel[k * 3 + 1] -= 9.8 * dt;
      for (let a = 0; a < 3; a++)
        sparkPos[k * 3 + a] += sparkVel[k * 3 + a] * dt;
      if (sparkPos[k * 3 + 1] < 0.02) {
        sparkPos[k * 3 + 1] = 0.02;
        sparkVel[k * 3 + 1] *= -0.35;
        sparkVel[k * 3] *= 0.6;
        sparkVel[k * 3 + 2] *= 0.6;
      }
      if (sparkLife[k] < 0) sparkLife[k] = 0;
    }
    sparkGeo.attributes.position.needsUpdate =
      sparkGeo.attributes.life.needsUpdate = true;

    // debris
    debrisState.forEach((d, i) => {
      d.age += dt;
      if (d.age < 6) {
        d.v.y -= 9.8 * dt;
        d.p.addScaledVector(d.v, dt);
        if (d.p.y < d.s * 0.5) {
          d.p.y = d.s * 0.5;
          d.v.y *= -0.3;
          d.v.x *= 0.5;
          d.v.z *= 0.5;
          d.w.multiplyScalar(0.5);
        }
        d.r.x += d.w.x * dt;
        d.r.y += d.w.y * dt;
        d.r.z += d.w.z * dt;
      }
      const sink = d.age > 5 ? Math.max(0, 1 - (d.age - 5)) : 1;
      // Thin, irregular shards of the broken slab share one instanced mesh.
      const size = d.s * sink + 1e-4;
      sv.set(
        size * (0.86 + 0.18 * (i % 4)),
        size * (0.31 + 0.085 * (i % 5)),
        size * (0.55 + 0.071 * (i % 7)),
      );
      m4.compose(d.p, q.setFromEuler(d.r), sv);
      debris.setMatrixAt(i, m4);
    });
    debris.instanceMatrix.needsUpdate = true;

    // shockwave, scorch fade, flash
    if (shock.visible) {
      shockAge += dt / 0.55;
      ringMat.uniforms.progress.value = Math.min(1, shockAge);
      shock.visible = shockAge < 1;
    }
    for (const sc of scorches) {
      if (!sc.visible) continue;
      sc.userData.age += dt;
      sc.material.opacity = Math.max(
        0,
        1 - Math.max(0, sc.userData.age - 18) / 6,
      );
      sc.visible = sc.material.opacity > 0;
    }
    flashAge += dt;
    flash.intensity =
      flashAge < 1.2
        ? 70 * Math.exp(-flashAge * 6) + 20 * Math.max(0, 1 - flashAge)
        : 0;
  }

  return { root, update, impact, telegraph, igniteFire, rain };
}
