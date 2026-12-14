// Shallow dark flood water: a planar reflection distorted by procedural
// ripples, plus up to 24 expanding ripple rings from splashes and footsteps,
// and the red shockwave band. All coordinates are arena-local.
import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { HALL } from "./layout.js";

const SLOTS = 24;

const shader = {
  name: "TempleWater",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    time: { value: 0 },
    ripples: {
      value: Array.from({ length: SLOTS }, () => new T.Vector4(0, 0, -99, 0)),
    },
    wave: { value: new T.Vector4(0, 0, 0, 0) }, // x, z, radius, strength
    wave2: { value: new T.Vector4(0, 0, 0, 0) },
    camLocal: { value: new T.Vector3() },
    deep: { value: new T.Color(0x0a0605) },
    fogColor: { value: new T.Color() },
    fogDensity: { value: 0 },
    glow: { value: new T.Vector4(0, 0, 0, 0) }, // boss red bounce: x, z, radius, strength
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vLocal;
    void main() {
      vLocal = vec3(position.x, 0.0, -position.y);
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform vec4 ripples[${SLOTS}];
    uniform vec4 wave, wave2, glow;
    uniform vec3 camLocal, deep, fogColor;
    uniform float fogDensity;
    varying vec4 vUv;
    varying vec3 vLocal;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){
      vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
    }
    float heightAt(vec2 p){
      float h = vnoise(p*1.3 + vec2(time*0.25, time*0.18)) * 0.5
              + vnoise(p*3.1 - vec2(time*0.4, -time*0.33)) * 0.25
              + vnoise(p*7.0 + vec2(-time*0.6, time*0.5)) * 0.1;
      return h * 0.11;
    }
    vec2 ringGrad(vec2 p, vec4 r, float speed, float freq, float decay, float life){
      float age = time - r.z;
      if (age < 0.0 || age > life) return vec2(0.0);
      vec2 d = p - r.xy; float dist = length(d) + 1e-4;
      float front = age * speed;
      float env = exp(-pow((dist - front) * 1.6, 2.0)) * exp(-age * decay) * r.w;
      return d / dist * cos((dist - front) * freq) * env;
    }
    void main() {
      vec2 p = vLocal.xz;
      vec2 e = vec2(0.05, 0.0);
      vec2 g = vec2(heightAt(p + e.xy) - heightAt(p - e.xy), heightAt(p + e.yx) - heightAt(p - e.yx)) / 0.1;
      for (int i = 0; i < ${SLOTS}; i++) g += ringGrad(p, ripples[i], 1.6, 9.0, 1.1, 4.0) * 0.5;
      float band = 0.0;
      for (int k = 0; k < 2; k++) {
        vec4 w = k == 0 ? wave : wave2;
        if (w.w > 0.0) {
          vec2 d = p - w.xy; float dist = length(d) + 1e-4;
          float x = dist - w.z;
          band += exp(-x * x * 3.0) * w.w;
          g += d / dist * sin(x * 6.0) * exp(-x * x * 1.5) * w.w * 0.9;
        }
      }
      vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
      vec3 view = camLocal - vec3(p.x, ${HALL.water.toFixed(3)}, p.y);
      float dist = length(view);
      vec3 v = view / dist;
      float cosT = clamp(dot(n, v), 0.0, 1.0);
      float fres = 0.05 + 0.95 * pow(1.0 - cosT, 5.0);
      vec4 uv = vUv;
      uv.xy += n.xz * uv.w * (0.4 + 0.6 * clamp(dist / 14.0, 0.0, 1.0)) * 0.13;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      float k = mix(0.34, 0.95, fres);
      vec3 col = deep + refl * k * color;
      // Red bounce from the boss's energy on the water around her.
      float gl = exp(-pow(length(p - glow.xy) / glow.z, 2.0)) * glow.w;
      col += vec3(0.9, 0.08, 0.05) * gl * (0.4 + 0.6 * fres);
      col += vec3(3.5, 0.35, 0.18) * band;
      float fogF = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
      col = mix(col, fogColor, fogF);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createWater(renderer) {
  const size = new T.Vector2();
  renderer.getDrawingBufferSize(size);
  const w = HALL.basinHalf * 2 + 2.4,
    len = HALL.front - HALL.back;
  // Geometry is shifted so that plane-local y == -hall z (shader uses hall coords).
  const geo = new T.PlaneGeometry(w, len).translate(
    0,
    -(HALL.front + HALL.back) / 2,
    0,
  );
  const water = new Reflector(geo, {
    shader,
    color: 0xb8a89c,
    textureWidth: Math.round(size.x * 0.5),
    textureHeight: Math.round(size.y * 0.5),
    clipBias: 0.003,
    multisample: 0,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, HALL.water, 0);
  const u = water.material.uniforms;
  let slot = 0;
  return {
    mesh: water,
    /** Start a ripple ring at arena-local (x, z). */
    ripple(x, z, strength, time) {
      u.ripples.value[slot].set(x, z, time, strength);
      slot = (slot + 1) % SLOTS;
    },
    update(time, camLocal, fog, waves, glow) {
      u.time.value = time;
      u.camLocal.value.copy(camLocal);
      if (fog) {
        u.fogColor.value.copy(fog.color);
        u.fogDensity.value = fog.density;
      }
      u.wave.value.set(0, 0, 0, 0);
      u.wave2.value.set(0, 0, 0, 0);
      waves
        .slice(0, 2)
        .forEach((wv, i) => (i ? u.wave2 : u.wave).value.copy(wv));
      if (glow) u.glow.value.copy(glow);
    },
    resize() {
      renderer.getDrawingBufferSize(size);
      water
        .getRenderTarget()
        .setSize(Math.round(size.x * 0.5), Math.round(size.y * 0.5));
    },
  };
}
