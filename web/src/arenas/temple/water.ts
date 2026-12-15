// Shallow dark flood water: a planar reflection distorted by procedural
// ripples, plus up to 24 expanding ripple rings from splashes and footsteps,
// and the red shockwave band. All coordinates are arena-local.
import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { clipHorizontalReflection } from "../../render/reflection.ts";
import { HALL } from "./layout.ts";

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
    level: { value: HALL.water },
    torchLight: { value: 1 },
    bounce: { value: new T.Color(0.29, 0.015, 0.03) },
    crest: { value: new T.Color(1.4, 0.045, 0.084) },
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
    uniform vec3 bounce, crest;
    uniform float level, torchLight;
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
              + vnoise(p*7.0 + vec2(-time*0.6, time*0.5)) * 0.1 + vnoise(p*vec2(13.,27.) + vec2(-time,time*1.9))*.039;
      return h * 0.104;
    }
    vec2 ringGrad(vec2 p, vec4 r, float speed, float freq, float decay, float life){
      float age = time - r.z;
      if (age < 0.0 || age > life) return vec2(0.0);
      vec2 d = p - r.xy; float dist = length(d) + 1e-4;
      float front = age * speed;
      float env = exp(-(dist-front)*(dist-front)*2.56) * exp(-age * decay) * r.w;
      return d / dist * cos((dist - front) * freq) * env;
    }
    void main() {
      vec2 p = vLocal.xz;
      vec2 e = vec2(0.022, 0.0);
      vec2 g = vec2(heightAt(p + e.xy) - heightAt(p - e.xy), heightAt(p + e.yx) - heightAt(p - e.yx)) / 0.044;
      for (int i = 0; i < ${SLOTS}; i++) g += ringGrad(p, ripples[i], 1.6, 9.0, 1.1, 4.0) * 0.5;
      if(torchLight==0.){
        vec2 q=p*vec2(6.,19.)+vec2(time*.26,time*1.25);
        g+=.14*(vec2(vnoise(q),vnoise(q*1.63))-.5);
      }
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
      vec3 view = camLocal - vec3(p.x, level, p.y);
      float dist = length(view);
      vec3 v = view / dist;
      float cosT = clamp(dot(n, v), 0.0, 1.0);
      float fres = 0.05 + 0.95 * pow(1.0 - cosT, 5.0);
      vec4 uv = vUv;
      uv.xy += n.xz * uv.w * (0.4 + 0.6 * clamp(dist / 14.0, 0.0, 1.0)) * 0.13;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      float k = mix(0.34, 0.95, fres);
      vec3 col = deep*2.3 + refl * k * color;
      if(torchLight>0.){
        // At steep angles the eye sees the silted slab floor through the
        // ripples. Reflected light dominates at the far end of the basin.
        vec2 bed=p+n.xz*.32;
        float silt=vnoise(bed*2.5)*.6+vnoise(bed*16.)*.4;
        vec2 mortar=abs(fract(bed/vec2(1.48,1.16))-.5);
        float slab=1.-smoothstep(.472,.5,max(mortar.x,mortar.y));
        vec3 floorLight=vec3(.025,.026,.017)*(.39+silt)*(.59+.41*slab);
        col=mix(floorLight,refl*vec3(.71,.696,.61),mix(.16,.84,fres));
      }
      // Long broken reflections under each line of lamps. Use the local
      // ripple normal for both the warm highlights and the silver glints.
      vec3 r=reflect(-v,n);
      vec2 lamp=vec2(5.3, -1.5);
      if(torchLight > 0.) for(int j=0;j<6;j++){
        vec3 l=normalize(vec3(lamp.x-p.x,3.2,lamp.y-p.y));
        float d=max(0.,dot(r,l));
        col+=vec3(.34,.156,.055)*pow(d,530.)+vec3(.022,.007,.003)*pow(d,42.);
        lamp.x=-lamp.x; if(lamp.x>0.)lamp.y-=6.;
      }
      col+=vec3(.48,.46,.42)*pow(max(0.,dot(r,normalize(vec3(-p.x,9.,-9.-p.y)))),90.);
      float edge=abs(length(p-glow.xy)-1.05);
      if(torchLight>0.){
        col+=vec3(.3,.27,.245)*smoothstep(.16,.36,length(g))*exp(-edge*edge*1.8);
        // The submerged sandstone picks up broken bands of light through
        // the two crossing wave trains. The glancing reflection masks them.
        vec2 q=p+n.xz*.54;
        float caustic=sin(q.x*7.7+q.y*3.1+time*.83)+sin(q.y*9.2-time*1.1);
        float focus=1.-smoothstep(.015,.20+fwidth(caustic),abs(caustic));
        float pool=exp(-dot(p-glow.xy,p-glow.xy)*.077);
        col+=vec3(.084,.036,.018)*focus*pool*(1.-fres)*(1.-smoothstep(9.,18.,dist));
      }else{
        float glint=smoothstep(.09,.32,length(g));
        col+=vec3(.39,.31,.69)*glint*exp(-edge*edge*.42)*glow.w;
        for(int i=-1;i<=1;i++){
          vec3 l=normalize(vec3(float(i)*2.7-p.x,3.,-p.y));
          col+=vec3(.59,.34,1.25)*pow(max(0.,dot(r,l)),170.)*glow.w;
        }
      }
      // Bounce from the boss's energy on the water around her.
      float gl = exp(-pow(length(p - glow.xy) / glow.z, 2.0)) * glow.w;
      col += bounce * gl * (0.4 + 0.6 * fres);
      col += crest * band;
      float fogF = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
      col = mix(col, fogColor, fogF);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createWater(
  renderer: import("three").WebGLRenderer,
  basin: {
    basinHalf: number;
    front: number;
    back: number;
    water: number;
  } = HALL,
) {
  const size = new T.Vector2();
  renderer.getDrawingBufferSize(size);
  const w = basin.basinHalf * 2 + 2.4,
    len = basin.front - basin.back;
  // Geometry is shifted so that plane-local y == -hall z (shader uses hall coords).
  const geo = new T.PlaneGeometry(w, len).translate(
    0,
    -(basin.front + basin.back) / 2,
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
  water.position.set(0, basin.water, 0);
  const u = (water.material as T.ShaderMaterial).uniforms;
  u.level.value = basin.water;
  let slot = 0;
  return {
    mesh: water,
    clipReflection(cam: T.Camera, main: T.PerspectiveCamera) {
      clipHorizontalReflection(
        water,
        basin.water,
        cam as T.PerspectiveCamera,
        main,
      );
    },
    /** Start a ripple ring at arena-local (x, z). */
    ripple(x: number, z: number, strength: number, time: number) {
      u.ripples.value[slot].set(x, z, time, strength);
      slot = (slot + 1) % SLOTS;
    },
    update(
      time: number,
      camLocal: T.Vector3,
      fog: T.FogExp2,
      waves: T.Vector4[],
      glow: T.Vector4,
    ) {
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
