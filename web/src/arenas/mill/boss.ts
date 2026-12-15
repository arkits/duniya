// Asura Mahishasura: loads the rigged GLB (built by scripts/mahishasura.py),
// swaps in game materials (lava-fissured skin, bronze, horn, hair) and plays
// clips to match the fight state from fight.ts.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { sculptAsura, THIGH_SPLAY } from "./sculpt.ts";
import { patchShader } from "../../render/patch-shader.ts";

// 3D cellular cracks evaluated on the bind-pose position so they stay glued
// to the skin while it animates.
const CRACKS = /* glsl */ `
vec3 hash3(vec3 p){
  p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6)));
  return fract(sin(p)*43758.5453123);
}
float cellEdge(vec3 p){
  vec3 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g = vec3(float(x),float(y),float(z));
    vec3 o = hash3(i+g);
    vec3 r = g + o - f;
    float d = dot(r,r);
    if(d<d1){ d2=d1; d1=d; } else if(d<d2){ d2=d; }
  }
  return sqrt(d2)-sqrt(d1);
}
float vnoise(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float n=mix(mix(mix(hash3(i).x,hash3(i+vec3(1,0,0)).x,f.x),mix(hash3(i+vec3(0,1,0)).x,hash3(i+vec3(1,1,0)).x,f.x),f.y),
              mix(mix(hash3(i+vec3(0,0,1)).x,hash3(i+vec3(1,0,1)).x,f.x),mix(hash3(i+vec3(0,1,1)).x,hash3(i+vec3(1,1,1)).x,f.x),f.y),f.z);
  return n;
}
// Screen-space surface gradient of the bind-space height. The derivative
// spans a larger patch at a distance so the pores fade before they alias.
vec3 relief(vec3 n, vec3 p, float h) {
  vec3 dx=dFdx(p), dy=dFdy(p);
  vec3 a=cross(dy,n), b=cross(n,dx);
  float det=dot(dx,a);
  vec3 gradient=dFdx(h)*a + dFdy(h)*b;
  return normalize(n - gradient * sign(det) / max(abs(det),.000065));
}
`;

function lavaMaterial(
  base: number,
  {
    scale,
    width,
    glow,
    uniforms,
    skin = false,
  }: {
    scale: number;
    width: number;
    glow: number;
    uniforms: { heat: { value: number }; pulse: { value: number } };
    skin?: boolean;
  },
) {
  const m = new T.MeshStandardMaterial({
    color: base,
    roughness: 0.53,
    metalness: 0.05,
    emissive: 0xffffff,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = patchShader(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vBind;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvBind = position;"],
    );
    s.fragmentShader = patchShader(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>
varying vec3 vBind;
uniform float heat, pulse;
${CRACKS}`,
      ],
      [
        "#include <map_fragment>",
        `#include <map_fragment>
vec3 bp = vBind * ${scale.toFixed(3)};
float warp = vnoise(bp*1.7);
float edge = cellEdge(bp + warp*0.6 + 0.085 * vnoise(bp*11.0));
float fine = cellEdge(bp*2.7 + 3.1);
float crack = 1.0 - smoothstep(0.0, ${width.toFixed(3)}, edge);
crack = max(crack, (1.0 - smoothstep(0.0, ${(width * 0.5).toFixed(3)}, fine)) * smoothstep(0.6, 0.75, vnoise(bp*0.9+7.0)));
// cracks run hot in bands and fade out elsewhere
crack *= smoothstep(0.35, 0.6, vnoise(bp*0.55 + 2.0));
// the face stays mostly dark: fissures concentrate on chest, arms and legs
crack *= mix(1.0, 0.08, smoothstep(5.3, 5.9, vBind.y) * (1.0 - smoothstep(.6,1.3,abs(vBind.x))));
${
  skin
    ? `// At fingertip scale a single vein can eclipse the whole digit.
float hand = max(smoothstep(3.52,3.82,abs(vBind.x)),
                 smoothstep(1.32,1.69,abs(vBind.x)) * (1.0-smoothstep(2.86,3.26,vBind.y)));
crack *= 1.0 - .64 * hand;`
    : ""
}
float grain = vnoise(vBind*12.0)*0.65 + vnoise(vBind*43.0)*0.35;
float crust = smoothstep(.015,.093,edge) * smoothstep(.003,.045,fine);
diffuseColor.rgb *= (.45 + 1.04*grain) * mix(.38,1.,crust);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05,0.02,0.01), crack*0.8);`,
      ],
      [
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
normal=relief(normal,-vViewPosition,.012*grain+.004*crust);`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.86, crack) - grain*.22;`,
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float flick = 0.75 + 0.25*sin(pulse*2.0 + vBind.y*3.0 + warp*6.0);
totalEmissiveRadiance = vec3(1.0,0.105,0.011) * crack * crack * ${glow.toFixed(2)} * heat * flick;`,
      ],
    );
  };
  m.customProgramCacheKey = () => "mill-lava-" + scale + width + glow + skin;
  return m;
}

// The same weathering field runs over the bronze, horn and facial planes,
// with different roughness and relief amplitudes for each finish.
function wornMaterial(metal: boolean) {
  const m = new T.MeshStandardMaterial({
    color: metal ? 0xfff7ec : 0xffffff,
    vertexColors: true,
    metalness: metal ? 0.72 : 0.035,
    roughness: metal ? 0.3 : 0.36,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = patchShader(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vBind;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvBind = position;"],
    );
    s.fragmentShader = patchShader(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>\nvarying vec3 vBind;\n${CRACKS}`,
      ],
      [
        "#include <map_fragment>",
        `#include <map_fragment>
float pat = vnoise(vBind*8.0)*0.52 + vnoise(vBind*39.0)*0.48;
float etch = 1.0 - smoothstep(0.0, .105, cellEdge(vBind*11.0));
diffuseColor.rgb *= mix(1.27, 0.47, smoothstep(0.28, 0.77, pat)) * (1.0 - etch*0.38);
// Firelight reflected under the eye socket.
${
  metal
    ? ""
    : `float socket=length((abs(vBind)-vec3(.367,6.45,1.4))*vec3(1.,1.25,1.));
totalEmissiveRadiance+=vec3(.46,.044,.006)*(1.-smoothstep(.04,.226,socket));`
}`,
      ],
      [
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
normal=relief(normal,-vViewPosition,(pat-.47*etch)*${metal ? ".0032" : ".0059"});`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor += pat*0.18 + etch*0.22;`,
      ],
    );
  };
  m.customProgramCacheKey = () => (metal ? "mill-bronze" : "mill-hide");
  return m;
}

// Lengthwise striations follow each lock's tube UVs. Mipmaps keep the
// fine strands from sparkling when the camera pulls back.
function maneMaterial() {
  const width = 64,
    height = 128;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = x / width,
        a = (y / height) * Math.PI * 2 + 0.112 * Math.sin(t * 5);
      const fine = Math.sin(21 * a + 1.9 * Math.sin(4 * a + t * 3.5));
      const broad = Math.sin(8 * a + 0.8 * Math.cos(t * 7 + 3 * a));
      const value = Math.round(162 + 49 * fine + 42 * broad);
      const i = (y * width + x) * 4;
      data.set([value, value, value, 255], i);
    }
  }
  const fibre = new T.DataTexture(data, width, height);
  fibre.wrapT = T.RepeatWrapping;
  fibre.generateMipmaps = true;
  fibre.magFilter = T.LinearFilter;
  fibre.minFilter = T.LinearMipmapLinearFilter;
  fibre.anisotropy = 4;
  fibre.needsUpdate = true;
  return new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    map: fibre,
    bumpMap: fibre,
    bumpScale: 0.024,
  });
}

export async function loadBoss(
  url: string,
  loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
) {
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  const uniforms = { heat: { value: 1 }, pulse: { value: 0 } };
  const maceUniforms = { heat: { value: 0.35 }, pulse: uniforms.pulse };
  const mats = {
    Skin: lavaMaterial(0x48494b, {
      skin: true,
      scale: 1.05,
      width: 0.039,
      glow: 3.05,
      uniforms,
    }),
    Iron: lavaMaterial(0x665550, {
      scale: 2.2,
      width: 0.061,
      glow: 6,
      uniforms: maceUniforms,
    }),
    Gilt: wornMaterial(true),
    Hide: wornMaterial(false),
    Mane: maneMaterial(),
    Hair: new T.MeshStandardMaterial({
      color: 0x2a1f17,
      roughness: 0.85,
      side: T.DoubleSide,
    }),
    Cloth: new T.MeshStandardMaterial({
      color: 0x3a2a20,
      roughness: 0.95,
      side: T.DoubleSide,
    }),
    Eyes: new T.MeshBasicMaterial({ color: new T.Color(7, 0.185, 0.008) }),
    Steel: new T.MeshStandardMaterial({
      color: 0x807d7b,
      metalness: 0.68,
      roughness: 0.34,
      envMapIntensity: 1.6,
    }),
    Wood: new T.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.75 }),
    Hoof: new T.MeshStandardMaterial({ color: 0x14110f, roughness: 0.35 }),
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    const name = o.material?.name;
    // The original shoulder plates, horns and eyes are superseded by the
    // relief sculpt, and the off-hand blade moves to the upper pair.
    if (["Bronze", "Horn", "Eyes", "Steel"].includes(name)) o.visible = false;
    else if (mats[name as keyof typeof mats])
      o.material = mats[name as keyof typeof mats];
    if (name === "Hair") {
      // The new flowing mane replaces the rigid shoulder fringe. Preserve
      // the GLB's tail and fetlocks, whose triangles follow their own bones.
      const { skinIndex } = o.geometry.attributes;
      const keep = o.skeleton.bones.map((b: T.Bone) =>
        ["shinL", "shinR", "tail3"].includes(b.name),
      );
      const indices = o.geometry.index.array,
        retained = [];
      for (let i = 0; i < indices.length; i += 3)
        if (keep[skinIndex.getX(indices[i])])
          retained.push(indices[i], indices[i + 1], indices[i + 2]);
      o.geometry.setIndex(retained);
    }
    if (name === "Wood") {
      const { skinIndex } = o.geometry.attributes;
      const grip = o.skeleton.bones.findIndex(
        (b: T.Bone) => b.name === "handR",
      );
      o.geometry.setIndex(
        Array.from(o.geometry.index.array).filter(
          (i) => skinIndex.getX(i) === grip,
        ),
      );
    }
  });
  const animateSculpt = sculptAsura(root, mats);

  const mixer = new T.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  const actions: Record<string, T.AnimationAction> = {};
  // Shift the idle weight over one leg and relax the leading wrist.
  // Keep this upper-body adjustment local to the idle clip.
  const stance: Record<string, number[]> = {
    "spine.quaternion": [0.062, -0.077, 0.099],
    "chest.quaternion": [0.033, 0, 0.023],
    "head.quaternion": [0.098, 0, 0.036],
    "handR.quaternion": [0.072, 0, -0.276],
  };
  for (const [name, clip] of Object.entries(clips)) {
    // Widen the narrow planted stance at the thighs. Apply to every
    // source key once, before the mixer interpolates or cross-fades it.
    for (const track of clip.tracks) {
      // The exporter deduplicates constant scale channels across joints.
      // Copy this channel before tailoring the head-to-shoulder ratio.
      if (track.name === "head.scale")
        track.values = track.values.map((x) => x * 0.823);
      const side =
        track.name === "thighL.quaternion"
          ? 1
          : track.name === "thighR.quaternion"
            ? -1
            : 0;
      const offset = side
        ? [0, 0, side * THIGH_SPLAY]
        : name === "Idle" && stance[track.name];
      if (!offset) continue;
      track.values = track.values.slice();
      const spread = new T.Quaternion().setFromEuler(new T.Euler(...offset));
      const q = new T.Quaternion();
      for (let i = 0; i < track.values.length; i += 4)
        q.fromArray(track.values, i)
          .premultiply(spread)
          .toArray(track.values, i);
    }
    const a = mixer.clipAction(clip);
    if (["Slam", "Stomp", "Stagger", "Death"].includes(name)) {
      a.setLoop(T.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    actions[name] = a;
  }
  const tip = root.getObjectByName("mace_tip");
  const chest = root.getObjectByName("chest");
  const clipFor = {
    idle: "Idle",
    walk: "Walk",
    slam: "Slam",
    stomp: "Stomp",
    stagger: "Stagger",
    dead: "Death",
  };
  let current: T.AnimationAction | null = null;
  actions.Idle?.play();
  current = actions.Idle;

  // Warm under-glow from the fissures onto the floor and nearby walls.
  const glow = new T.PointLight(0xff6a2a, 8, 12, 1.6);
  glow.position.set(0, 1.2, 2.6);
  root.add(glow);

  return {
    root,
    tip,
    chest,
    uniforms,
    maceUniforms,
    glow,
    play(state: string) {
      const next = actions[clipFor[state as keyof typeof clipFor]];
      if (!next || next === current) return;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.crossFadeFrom(
        current!,
        state === "slam" || state === "stomp" ? 0.18 : 0.3,
        false,
      );
      next.play();
      current = next;
    },
    update(
      dt: number,
      t: number,
      {
        state,
        timer,
        impactIn,
        hit,
      }: { state: string; timer: number; impactIn: number | null; hit: number },
    ) {
      mixer.update(dt);
      animateSculpt(dt, t, state, impactIn);
      uniforms.pulse.value = t;
      // fissures flare while winding up and when struck
      const flare = state === "stagger" ? 0.5 : 1;
      const wind =
        impactIn != null ? 1 + 1.2 * Math.max(0, 1 - impactIn / 1.2) : 1;
      uniforms.heat.value =
        (state === "dead" ? Math.max(0.05, 1 - timer / 3) : flare * wind) +
        hit * 1.5;
      maceUniforms.heat.value =
        state === "slam"
          ? 0.4 + 1.6 * Math.max(0, 1 - (impactIn ?? 9) / 1.4)
          : 0.88;
      glow.intensity = 3.6 * uniforms.heat.value + 1.1 * Math.sin(t * 2.1) ** 2;
    },
  };
}
