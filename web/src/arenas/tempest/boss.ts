// Asura Vritra in the scene: loads the rigged GLB from boss.py, adds the
// storm-charged skin shader, plays the fight-driven animations and exposes
// world-space anchor points for the electric arcs.
import * as T from "three";

import { sculptTitan } from "./titan.ts";
import { SPAWN } from "./layout.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Uniforms } from "../../types/shaders.ts";
import type { XZ } from "../../types/vehicles.ts";
const CLIPS = {
  idle: { loop: true, scale: 1 },
  sweep: { loop: false, scale: 44 / 30 / 1.25 }, // strike frame lands at the telegraph end
  slam: { loop: false, scale: 72 / 30 / 2.3 },
  stagger: { loop: false, scale: 1 },
  defeated: { loop: false, scale: 0.8 },
};

function chargeSkin(material: T.MeshStandardMaterial, U: Uniforms) {
  material.onBeforeCompile = (s) => {
    s.uniforms.time = U.time;
    s.uniforms.hit = U.hit;
    s.uniforms.charge = U.charge;
    s.uniforms.flash = U.flash;
    s.vertexShader = patchShader(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vObj;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvObj=position;"],
    );
    s.fragmentShader = patchShader(
      s.fragmentShader,
      [
        "#include <map_fragment>",
        `#include <map_fragment>
diffuseColor.rgb=mix(vec3(.025,.061,.078),diffuseColor.rgb,.26);`,
      ],
      [
        "#include <common>",
        `#include <common>
uniform float time,hit,charge,flash;varying vec3 vObj;
float bh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float bn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+1.),f.x),f.y),f.z);}`,
      ],
      [
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
 // hide/muscle relief: two octaves of 3D noise as a bump (object space)
 vec3 pq=vObj*1.7;float e=.04;
 float b0=bn(pq)+.5*bn(pq*3.1),bx=bn(pq+vec3(e,0,0))+.5*bn((pq+vec3(e,0,0))*3.1);
 float by=bn(pq+vec3(0,e,0))+.5*bn((pq+vec3(0,e,0))*3.1),bz=bn(pq+vec3(0,0,e))+.5*bn((pq+vec3(0,0,e))*3.1);
 vec3 g=vec3(bx-b0,by-b0,bz-b0)/e;
 normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*.035);
}`,
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
 // lightning veins crawling over the skin
 vec3 q=vObj*1.5+vec3(0.,time*.7,0.);
 float n=bn(q)*.6+bn(q*2.1+time*.4)*.4;
 float vein=pow(1.-abs(n*2.-1.),70.);
 float pulse=.35+.65*pow(.5+.5*sin(time*7.+vObj.y*1.3),4.);
 float rim=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
 vec3 blue=vec3(.32,.72,1.13);
 totalEmissiveRadiance+=blue*(vein*pulse*(.29+.84*charge)+rim*(.091+.15*charge)+hit*(.12+.48*vein+.45*rim));
 // Keep a lightning strike strongest along the exposed contour. A flat
 // emissive wash used to turn every arm pale against the textured torso.
 totalEmissiveRadiance+=flash*blue*(.012+.11*rim+.095*vein);
}`,
      ],
    );
  };
  material.customProgramCacheKey = () => "vritra-skin";
}

export async function createBoss(
  loader: GLTFLoader,
  {
    group,
    uniforms,
    position,
    scale,
    sea,
    maps,
  }: {
    group: T.Group;
    uniforms: Uniforms;
    position: XZ;
    scale: number;
    sea: number;
    maps: Record<string, T.Texture>;
  },
) {
  const gltf = await loader.loadAsync("/arenas/tempest/vritra.glb");
  const root = gltf.scene;
  root.scale.setScalar(scale);
  const waterline = sea + 3.86;
  root.position.set(position.x, waterline, position.z);
  const U = {
    time: uniforms.time,
    flash: uniforms.flash,
    hit: { value: 0 },
    charge: { value: 0 },
  };
  // Retain the authored skeleton and action tracks; replace its proxy hull.
  const hull = root.getObjectByName("VritraBody")!;
  hull.removeFromParent();
  for (const name of ["Trident", "Spear"])
    root.getObjectByName(name)!.removeFromParent();
  const {
    trident,
    spear,
    seeds,
    arms,
    chestMaterial,
    update: pose,
  } = sculptTitan(root, maps, U, chargeSkin);

  const spawnFacing = Math.atan2(SPAWN.x - position.x, SPAWN.z - position.z);
  root.rotation.y = spawnFacing;
  group.add(root);

  const mixer = new T.AnimationMixer(root);
  const actions: Record<string, T.AnimationAction> = {};
  for (const [name, c] of Object.entries(CLIPS)) {
    const clip = T.AnimationClip.findByName(gltf.animations, name);
    if (!clip) continue;
    const a = mixer.clipAction(clip);
    a.setLoop(c.loop ? T.LoopRepeat : T.LoopOnce, Infinity);
    a.clampWhenFinished = !c.loop;
    a.timeScale = c.scale;
    actions[name] = a;
  }
  let current = "idle",
    exertion = 0;
  actions.idle.play();

  const bone = (n: string) => root.getObjectByName(n);
  const bones = {
    chest: bone("chest"),
    head: bone("head"),
  };
  const toLocal = (v: T.Vector3) => v.sub(group.position);

  const facing = new T.Vector3();
  return {
    root,
    U,
    /** `at` is how many seconds into it the fight already is. */
    play(name: string, at = 0) {
      if (name === current || !actions[name]) return;
      const next = actions[name];
      next.reset();
      next.time = at * next.timeScale;
      next.play();
      actions[current].crossFadeTo(
        next,
        name === "stagger" ? 0.12 : 0.35,
        false,
      );
      current = name;
    },
    // world -> local helpers for VFX
    chest: () => toLocal(bones.chest!.getWorldPosition(new T.Vector3())),
    head: () => toLocal(bones.head!.getWorldPosition(new T.Vector3())),
    hands: () => seeds.map((b) => toLocal(b.getWorldPosition(new T.Vector3()))),
    tridentPoint: (y: number, x = 0) =>
      toLocal(trident.localToWorld(new T.Vector3(x, y, 0.28))),
    spearPoint: (y: number) =>
      toLocal(spear.localToWorld(new T.Vector3(0, y, 0.26))),
    tridentTip: () => toLocal(trident.localToWorld(new T.Vector3(0, 12.57, 0))),
    spearTip: () => toLocal(spear.localToWorld(new T.Vector3(0, 8.55, 0))),
    armPoint() {
      const { fore } = arms[Math.floor(Math.random() * arms.length)];
      return toLocal(fore.localToWorld(new T.Vector3(0, Math.random(), 0)));
    },
    update(dt: number, target: T.Vector3) {
      mixer.update(dt);
      // The authored fall tips the skeleton back. Submerge the full span
      // of the new horns and weapons, even in the trough of a swell.
      if (current === "defeated") {
        const sink = T.MathUtils.smootherstep(
          actions.defeated.time,
          0.32,
          2.88,
        );
        root.position.y = waterline - 23 * sink;
        root.visible = sink < 1;
      }
      // Keep the jaw open through impact, then ease back into the rest pose.
      const effort = U.charge.value + 0.69 * U.hit.value;
      exertion = T.MathUtils.damp(
        exertion,
        effort,
        effort > exertion ? 16 : 5,
        dt,
      );
      const alive =
        current === "defeated"
          ? 1 - T.MathUtils.smoothstep(actions.defeated.time, 0.1, 0.8)
          : 1;
      pose(exertion, alive);
      chestMaterial.emissiveIntensity =
        0.17 + 0.95 * U.hit.value + 0.22 * U.charge.value;
      U.hit.value = Math.max(0, U.hit.value - dt * 4);
      if (target && current !== "defeated") {
        // turn slowly to keep facing the player
        facing.set(target.x - root.position.x, 0, target.z - root.position.z);
        const want = Math.atan2(facing.x, facing.z);
        let d = want - root.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        root.rotation.y += d * (1 - Math.exp(-0.8 * dt));
      }
    },
    reset() {
      root.position.y = waterline;
      root.visible = true;
      root.rotation.y = spawnFacing;
      for (const a of Object.values(actions)) a.stop();
      current = "idle";
      exertion = 0;
      U.charge.value = U.hit.value = 0;
      actions.idle.reset().play();
    },
  };
}
