// Kabir test bench: loads public/kabir.glb, retargets Xbot idle/walk/run onto it, warm daylight.
// URL params: ?view=front|back|side|face|profile|opposite|nape|crown|torso|q &anim=idle|walk|run|rest &t=<seconds> (freezes the clip at t)
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createBlink } from "../src/player/kabir.js";
import { createHeadMotion } from "../src/player/expression.js";
import { dressPlayer } from "../src/player/wardrobe.js";

/**
 * Generic world-space rest-pose retarget (no per-bone hacks). Both rigs must be in their bind/rest
 * pose when this runs. Source track names may carry a prefix (Xbot: "mixamorigHips"); target bones
 * use plain Mixamo names. For every quaternion track:
 *   out = inv(Wt(targetParent)) * Ws(sourceParent) * q * inv(Ws(source)) * Wt(target)
 * where W = world-space rest rotation. The Hips position track is re-expressed in the target
 * parent's space and scaled by the ratio of world-space hip heights.
 */
export function retargetClip(
  clip,
  sourceRoot,
  targetRoot,
  prefix = "mixamorig",
) {
  sourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);
  const wq = (o) => o.getWorldQuaternion(new T.Quaternion());
  const wp = (o) => o.getWorldPosition(new T.Vector3());
  const tracks = [];
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const srcName = track.name.slice(0, dot),
      prop = track.name.slice(dot + 1);
    const a = sourceRoot.getObjectByName(srcName);
    const b = targetRoot.getObjectByName(
      srcName.replace(prefix, "").replace(/^:/, ""),
    );
    if (!a || !b || !b.isBone) continue;
    if (prop === "quaternion") {
      const left = wq(b.parent).invert().multiply(wq(a.parent));
      const right = wq(a).invert().multiply(wq(b));
      const t = track.clone();
      t.name = b.name + ".quaternion";
      const q = new T.Quaternion();
      for (let i = 0; i < t.values.length; i += 4)
        q.fromArray(t.values, i)
          .premultiply(left)
          .multiply(right)
          .normalize()
          .toArray(t.values, i);
      tracks.push(t);
    } else if (prop === "position" && /Hips$/.test(srcName)) {
      const ratio = wp(b).y / wp(a).y;
      const sp = new T.Matrix3().setFromMatrix4(a.parent.matrixWorld);
      const tp = new T.Matrix3().setFromMatrix4(b.parent.matrixWorld).invert();
      const t = track.clone();
      t.name = b.name + ".position";
      const d = new T.Vector3();
      for (let i = 0; i < t.values.length; i += 3) {
        d.fromArray(t.values, i)
          .sub(a.position)
          .applyMatrix3(sp)
          .multiplyScalar(ratio)
          .applyMatrix3(tp);
        d.add(b.position).toArray(t.values, i);
      }
      tracks.push(t);
    }
  }
  return new T.AnimationClip(clip.name, clip.duration, tracks);
}

const P = new URLSearchParams(location.search);
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0xd9c6a5);
scene.fog = new T.Fog(0xd9c6a5, 12, 40);
scene.add(new T.HemisphereLight(0xffeedd, 0x6b5a48, 1.25));
const sun = new T.DirectionalLight(0xffe0b0, 3.1);
sun.position.set(-3, 5, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
  left: -2,
  right: 2,
  top: 2.5,
  bottom: -0.5,
  near: 0.5,
  far: 15,
});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new T.DirectionalLight(0xbfd4ff, 0.55);
fill.position.set(3, 2, -3);
scene.add(fill);
const tex = new T.TextureLoader().load("/asphalt.jpg", (t) => {
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(8, 8);
  t.colorSpace = T.SRGBColorSpace;
});
const ground = new T.Mesh(
  new T.PlaneGeometry(30, 30),
  new T.MeshStandardMaterial({ map: tex, roughness: 0.92 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new T.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 100);
const controls = new OrbitControls(camera, renderer.domElement);
const VIEWS = {
  front: [
    [0, 1.0, 4.4],
    [0, 0.92, 0],
  ],
  back: [
    [0, 1.0, -4.4],
    [0, 0.92, 0],
  ],
  side: [
    [4.4, 1.0, 0],
    [0, 0.92, 0],
  ],
  q: [
    [2.6, 1.2, 3.4],
    [0, 0.92, 0],
  ],
  wide: [
    [-0.5, 1.0, 6.5],
    [-0.5, 0.92, 0],
  ],
  upper: [
    [1.5, 1.35, 1.5],
    [0, 1.15, 0],
  ],
  upperb: [
    [-1.4, 1.3, -1.6],
    [0, 1.1, 0],
  ],
  legs: [
    [1.6, 0.6, 1.2],
    [0, 0.45, 0],
  ],
  bag: [
    [-0.5, 1.25, -0.85],
    [-0.07, 1.08, -0.1],
  ],
  boots: [
    [0.7, 0.25, 0.9],
    [0, 0.08, 0],
  ],
  face: [
    [0, 1.62, 0.85],
    [0, 1.6, 0],
  ],
  crown: [
    [0.12, 2.28, 0.53],
    [0, 1.58, 0],
  ],
  torso: [
    [-1.38, 1.41, 0.09],
    [0, 1.28, 0],
  ],
  profile: [
    [-0.86, 1.59, 0],
    [0, 1.59, 0],
  ],
  opposite: [
    [0.86, 1.59, 0],
    [0, 1.59, 0],
  ],
  nape: [
    [0, 1.59, -0.86],
    [0, 1.59, 0],
  ],
  facel: [
    [0.55, 1.62, 0.65],
    [0, 1.6, 0],
  ],
};
function setView(v) {
  const [p, t] = VIEWS[v] || VIEWS.front;
  camera.position.set(...p);
  controls.target.set(...t);
  controls.update();
}
setView(P.get("view") || "front");
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const loader = new GLTFLoader();
const [kabir, bot] = await Promise.all([
  loader.loadAsync("/kabir.glb"),
  loader.loadAsync("/Xbot.glb"),
]);
const root = kabir.scene;
// Same garment shaders and body scale as the game (skip with ?raw).
if (!P.has("raw")) dressPlayer(root);
const blink = createBlink(root);
const expression = P.has("expression") ? createHeadMotion(root) : null;
let tris = 0;
const mats = new Set();
root.traverse((o) => {
  if (!o.isMesh) return;
  o.castShadow = o.receiveShadow = true;
  o.frustumCulled = false;
  tris += o.geometry.index
    ? o.geometry.index.count / 3
    : o.geometry.attributes.position.count / 3;
  mats.add(o.material.name);
  if (P.has("nonormal")) o.material.normalMap = null;
  if (P.has("flat")) o.material.map = null;
});
scene.add(root);
const box = new T.Box3().setFromObject(root);

const mixer = new T.AnimationMixer(root);
const clips = {};
for (const n of ["idle", "walk", "run"]) {
  const c = T.AnimationClip.findByName(bot.animations, n);
  if (c) clips[n] = retargetClip(c, bot.scene, root);
}
let action = null;
function play(n) {
  if (action) action.stop();
  action = null;
  if (n === "rest" || !clips[n]) return;
  action = mixer.clipAction(clips[n]);
  action.play();
}
let botMixer = null;
if (P.has("bot")) {
  // reference: the source Xbot playing the same clip, 1 m to Kabir's right
  bot.scene.position.x = -1;
  scene.add(bot.scene);
  botMixer = new T.AnimationMixer(bot.scene);
  const c = T.AnimationClip.findByName(bot.animations, P.get("anim") || "idle");
  if (c) botMixer.clipAction(c).play();
}
const anim = P.get("anim") || "idle";
play(anim);
const freeze = P.has("t") ? parseFloat(P.get("t")) : null;
if (freeze !== null && action) mixer.setTime(freeze);
if (freeze !== null && botMixer) botMixer.setTime(freeze);

const ui = document.getElementById("ui");
for (const n of ["rest", "idle", "walk", "run"]) {
  const b = document.createElement("button");
  b.textContent = n;
  b.onclick = () => play(n);
  ui.appendChild(b);
}
for (const v of Object.keys(VIEWS)) {
  const b = document.createElement("button");
  b.textContent = v;
  b.onclick = () => setView(v);
  ui.appendChild(b);
}
const size = box.getSize(new T.Vector3());
document.getElementById("info").textContent =
  `height ${size.y.toFixed(3)} m  ·  ${tris} tris  ·  ${mats.size} materials: ${[...mats].join(", ")}`;
if (P.has("clean")) {
  ui.style.display = "none";
  document.getElementById("info").style.display = "none";
}

const clock = new T.Clock();
renderer.setAnimationLoop(() => {
  if (freeze === null) {
    const dt = clock.getDelta();
    mixer.update(dt);
    if (botMixer) botMixer.update(dt);
  } else root.position.z = 0;
  // keep walking/running in place for inspection
  const hips = root.getObjectByName("Hips");
  if (hips && freeze === null && anim !== "idle") hips.position.z = 0;
  if (expression)
    expression.apply(
      freeze ?? clock.elapsedTime,
      Number(action?.getClip().name === "run"),
    );
  else blink(freeze ?? clock.elapsedTime);
  renderer.render(scene, camera);
  expression?.restore();
});
window.__kabir = {
  ready: true,
  tris,
  materials: [...mats],
  height: size.y,
  clips: Object.keys(clips),
  rotate: (a) => {
    camera.position
      .sub(controls.target)
      .applyAxisAngle(new T.Vector3(0, 1, 0), a)
      .add(controls.target);
    controls.update();
  },
};
