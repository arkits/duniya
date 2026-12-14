// Asura Mahishasura: loads the rigged GLB (built by scripts/mahishasura.py),
// swaps in game materials (lava-fissured skin, bronze, horn, hair) and plays
// clips to match the fight state from fight.js.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { sculptAsura } from "./sculpt.js";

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
`;

function lavaMaterial(base, { scale, width, glow, uniforms }) {
  const m = new T.MeshStandardMaterial({
    color: base,
    roughness: 0.53,
    metalness: 0.05,
    emissive: 0xffffff,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBind;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBind = position;",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vBind;
uniform float heat, pulse;
${CRACKS}`,
      )
      .replace(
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
float grain = vnoise(vBind*14.0)*0.5 + vnoise(vBind*41.0)*0.5;
diffuseColor.rgb *= 0.35 + 1.32*grain;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05,0.02,0.01), crack*0.8);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.9, crack) - grain*0.12;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float flick = 0.75 + 0.25*sin(pulse*2.0 + vBind.y*3.0 + warp*6.0);
totalEmissiveRadiance = vec3(1.0,0.155,0.014) * crack * ${glow.toFixed(2)} * heat * flick;`,
      );
  };
  m.customProgramCacheKey = () => "mill-lava-" + scale + width + glow;
  return m;
}

function patinaMaterial() {
  const m = new T.MeshStandardMaterial({
    color: 0xfff7ec,
    vertexColors: true,
    metalness: 0.72,
    roughness: 0.34,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBind;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBind = position;",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vBind;\n${CRACKS}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float pat = vnoise(vBind*6.0)*0.6 + vnoise(vBind*23.0)*0.4;
float etch = 1.0 - smoothstep(0.0, 0.05, cellEdge(vBind*9.0));
diffuseColor.rgb *= mix(1.0, 0.35, smoothstep(0.55, 0.8, pat)) * (1.0 - etch*0.5);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor += pat*0.25 + etch*0.3;`,
      );
  };
  m.customProgramCacheKey = () => "mill-bronze";
  return m;
}

export async function loadBoss(
  url,
  loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
) {
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  const uniforms = { heat: { value: 1 }, pulse: { value: 0 } };
  const maceUniforms = { heat: { value: 0.35 }, pulse: uniforms.pulse };
  const mats = {
    Skin: lavaMaterial(0x55545a, {
      scale: 1.05,
      width: 0.036,
      glow: 3.45,
      uniforms,
    }),
    Iron: lavaMaterial(0x665550, {
      scale: 2.2,
      width: 0.061,
      glow: 6,
      uniforms: maceUniforms,
    }),
    Gilt: patinaMaterial(),
    Hide: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.52 }),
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
    Eyes: new T.MeshBasicMaterial({ color: new T.Color(8, 0.47, 0.01) }),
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
    else if (mats[name]) o.material = mats[name];
    if (name === "Wood") {
      const { skinIndex } = o.geometry.attributes;
      const grip = o.skeleton.bones.findIndex((b) => b.name === "handR");
      o.geometry.setIndex(
        Array.from(o.geometry.index.array).filter(
          (i) => skinIndex.getX(i) === grip,
        ),
      );
    }
  });
  const animateArms = sculptAsura(root, mats);

  const mixer = new T.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  const actions = {};
  for (const [name, clip] of Object.entries(clips)) {
    // Widen the narrow planted stance at the thighs. Apply to every
    // source key once, before the mixer interpolates or cross-fades it.
    for (const track of clip.tracks) {
      const side =
        track.name === "thighL.quaternion"
          ? 1
          : track.name === "thighR.quaternion"
            ? -1
            : 0;
      if (!side) continue;
      const spread = new T.Quaternion().setFromAxisAngle(
        new T.Vector3(0, 0, 1),
        side * 0.144,
      );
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
  let current = null;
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
    play(state) {
      const next = actions[clipFor[state]];
      if (!next || next === current) return;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.crossFadeFrom(
        current,
        state === "slam" || state === "stomp" ? 0.18 : 0.3,
        false,
      );
      next.play();
      current = next;
    },
    update(dt, t, { state, timer, impactIn, hit }) {
      mixer.update(dt);
      animateArms(dt, t, state, impactIn);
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
