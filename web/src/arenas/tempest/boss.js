// Asura Vritra in the scene: loads the rigged GLB from boss.py, adds the
// storm-charged skin shader, plays the fight-driven animations and exposes
// world-space anchor points for the electric arcs.
import * as T from "three";

const CLIPS = {
  idle: { loop: true, scale: 1 },
  sweep: { loop: false, scale: 44 / 30 / 1.25 }, // strike frame lands at the telegraph end
  slam: { loop: false, scale: 72 / 30 / 2.3 },
  stagger: { loop: false, scale: 1 },
  defeated: { loop: false, scale: 0.8 },
};

function chargeSkin(material, U) {
  material.onBeforeCompile = (s) => {
    s.uniforms.time = U.time;
    s.uniforms.hit = U.hit;
    s.uniforms.charge = U.charge;
    s.uniforms.flash = U.flash;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vObj;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvObj=position;",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float time,hit,charge,flash;varying vec3 vObj;
float bh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float bn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+1.),f.x),f.y),f.z);}`,
      )
      .replace(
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
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
 // lightning veins crawling over the skin
 vec3 q=vObj*1.5+vec3(0.,time*.7,0.);
 float n=bn(q)*.6+bn(q*2.1+time*.4)*.4;
 float vein=pow(1.-abs(n*2.-1.),70.);
 float pulse=.35+.65*pow(.5+.5*sin(time*7.+vObj.y*1.3),4.);
 float rim=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
 vec3 blue=vec3(.35,.7,1.5);
 totalEmissiveRadiance+=blue*(vein*pulse*(.8+2.5*charge)+rim*(.03+.25*charge)+hit*1.2);
 totalEmissiveRadiance+=flash*vec3(.15,.18,.25);
}`,
      );
  };
  material.customProgramCacheKey = () => "vritra-skin";
}

export async function createBoss(
  loader,
  { group, uniforms, position, scale, sea },
) {
  const gltf = await loader.loadAsync("/arenas/tempest/vritra.glb");
  const root = gltf.scene;
  root.scale.setScalar(scale);
  root.position.set(position.x, sea - 1.6, position.z);
  const U = {
    time: uniforms.time,
    flash: uniforms.flash,
    hit: { value: 0 },
    charge: { value: 0 },
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.name === "Skin") {
        m.color.setRGB(0.4, 0.52, 0.6);
        m.roughness = 0.62;
        chargeSkin(m, U);
      }
      if (m.name === "Bronze") {
        m.color.setRGB(0.6, 0.38, 0.15);
        m.metalness = 0.55;
        m.roughness = 0.38;
        m.envMapIntensity = 2;
      }
      if (m.name === "Hair") m.color.setRGB(0.05, 0.065, 0.075);
      if (m.name === "Eye") m.emissiveIntensity = 18;
      if (m.name === "Glow") m.emissiveIntensity = 2.5;
    }
  });
  group.add(root);

  const mixer = new T.AnimationMixer(root);
  const actions = {};
  for (const [name, c] of Object.entries(CLIPS)) {
    const clip = T.AnimationClip.findByName(gltf.animations, name);
    if (!clip) continue;
    const a = mixer.clipAction(clip);
    a.setLoop(c.loop ? T.LoopRepeat : T.LoopOnce, Infinity);
    a.clampWhenFinished = !c.loop;
    a.timeScale = c.scale;
    actions[name] = a;
  }
  let current = "idle";
  actions.idle.play();

  const bone = (n) => root.getObjectByName(n.replace(".", ""));
  const bones = {
    handUL: bone("hand_U.L"),
    handUR: bone("hand_U.R"),
    foreUL: bone("forearm_U.L"),
    foreUR: bone("forearm_U.R"),
    foreDL: bone("forearm_D.L"),
    foreDR: bone("forearm_D.R"),
    chest: bone("chest"),
    head: bone("head"),
  };
  const trident = root.getObjectByName("Trident");
  const spear = root.getObjectByName("Spear");
  const toLocal = (v) => v.sub(group.position);
  const tmp = new T.Vector3();
  // points along a weapon (local Y = shaft axis, from the Blender build)
  const along = (obj, y0, y1) =>
    toLocal(
      obj.localToWorld(tmp.set(0, y0 + Math.random() * (y1 - y0), 0).clone()),
    );

  const facing = new T.Vector3();
  return {
    root,
    U,
    play(name) {
      if (name === current || !actions[name]) return;
      const next = actions[name];
      next.reset();
      next.play();
      actions[current].crossFadeTo(
        next,
        name === "stagger" ? 0.12 : 0.35,
        false,
      );
      current = name;
    },
    // world -> local helpers for VFX
    chest: () => toLocal(bones.chest.getWorldPosition(new T.Vector3())),
    head: () => toLocal(bones.head.getWorldPosition(new T.Vector3())),
    hands: () =>
      [bones.handUL, bones.handUR].map((b) =>
        toLocal(b.getWorldPosition(new T.Vector3())),
      ),
    tridentPoint: () => along(trident, 6.5, 12.3),
    spearPoint: () => along(spear, 6.8, 10.6),
    tridentTip: () => toLocal(trident.localToWorld(new T.Vector3(0, 12.4, 0))),
    spearTip: () => toLocal(spear.localToWorld(new T.Vector3(0, 10.8, 0))),
    armPoint() {
      const list = [
        bones.foreUL,
        bones.foreUR,
        bones.foreDL,
        bones.foreDR,
        bones.handUL,
        bones.handUR,
      ];
      const b = list[Math.floor(Math.random() * list.length)];
      return toLocal(b.localToWorld(new T.Vector3(0, Math.random() * 2.5, 0)));
    },
    update(dt, target) {
      mixer.update(dt);
      U.hit.value = Math.max(0, U.hit.value - dt * 3);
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
      for (const a of Object.values(actions)) a.stop();
      current = "idle";
      actions.idle.reset().play();
    },
  };
}
