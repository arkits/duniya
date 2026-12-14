// Mira test bench: game lighting, Xbot motions retargeted onto public/mira.glb.
// URL params (for screenshots): ?clip=bind|idle|walk|run&t=seconds&view=front|side|back|q|face|game&ui=0
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { setupAtmosphere } from "../src/render/atmosphere.js";

const params = new URLSearchParams(location.search);
const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.95, 0);
const sun = setupAtmosphere(scene);
sun.position.set(sun.userData.offset.x, sun.userData.offset.y, sun.userData.offset.z);

const ground = new T.Mesh(
  new T.CircleGeometry(12, 64).rotateX(-Math.PI / 2),
  new T.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.95 }),
);
ground.receiveShadow = true;
scene.add(ground);
new T.TextureLoader().load("/concrete.jpg", (t) => {
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(10, 10);
  t.colorSpace = T.SRGBColorSpace;
  ground.material.map = t;
  ground.material.color.set(0xffffff);
  ground.material.needsUpdate = true;
});

/**
 * Generic world-space-rest-pose retarget: for each quaternion track
 *   out = inv(worldRest(targetParent)) * worldRest(sourceParent) * q * inv(worldRest(source)) * worldRest(target)
 * and Hips position deltas are carried through world space, scaled by the hips-height ratio.
 * `source` / `target` are the loaded gltf.scene roots, untransformed and in their rest pose.
 * `map(name)` maps a source node name to a target node name (default: strip "mixamorig").
 */
export function retargetClip(clip, source, target, map = (n) => n.replace("mixamorig", "")) {
  source.updateMatrixWorld(true);
  target.updateMatrixWorld(true);
  const wq = (o) => o.getWorldQuaternion(new T.Quaternion());
  const wp = (o) => o.getWorldPosition(new T.Vector3());
  const srcHips = source.getObjectByName("mixamorigHips");
  const dstHips = target.getObjectByName(map("mixamorigHips"));
  const ratio = wp(dstHips).y / wp(srcHips).y;
  const tracks = [];
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const name = track.name.slice(0, dot),
      prop = track.name.slice(dot + 1);
    const s = source.getObjectByName(name),
      t = target.getObjectByName(map(name));
    if (!s || !t) continue;
    if (prop === "quaternion") {
      const pre = wq(t.parent).invert().multiply(wq(s.parent));
      const post = wq(s).invert().multiply(wq(t));
      const out = track.clone();
      out.name = t.name + ".quaternion";
      const q = new T.Quaternion();
      for (let i = 0; i < out.values.length; i += 4)
        q.fromArray(out.values, i).premultiply(pre).multiply(post).normalize().toArray(out.values, i);
      tracks.push(out);
    } else if (prop === "position" && s === srcHips) {
      const out = track.clone();
      out.name = t.name + ".position";
      const restS = wp(s),
        restT = wp(t),
        v = new T.Vector3();
      for (let i = 0; i < out.values.length; i += 3) {
        v.fromArray(out.values, i);
        s.parent.localToWorld(v).sub(restS).multiplyScalar(ratio).add(restT);
        t.parent.worldToLocal(v).toArray(out.values, i);
      }
      tracks.push(out);
    }
  }
  return new T.AnimationClip(clip.name, clip.duration, tracks);
}

const loader = new GLTFLoader();
const [mira, xbot] = await Promise.all(["/mira.glb", "/Xbot.glb"].map((u) => loader.loadAsync(u + "?v=" + Date.now())));
const body = mira.scene;
const clips = Object.fromEntries(
  ["idle", "walk", "run"].map((n) => [n, retargetClip(T.AnimationClip.findByName(xbot.animations, n), xbot.scene, body)]),
);
let tris = 0;
const mats = new Set();
body.traverse((o) => {
  if (o.isMesh) {
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    mats.add(o.material);
    if (params.get("double")) o.material.side = T.DoubleSide;
    if (params.get("probe") === o.material.name) {
      const m = o.material;
      console.log("probe", m.name, m.metalness, m.roughness, !!m.metalnessMap, !!m.roughnessMap, !!m.normalMap, m.metalnessMap?.image?.width);
      if (params.get("nometal")) { m.metalnessMap = null; m.metalness = 0; }
      if (params.get("nonormal")) m.normalMap = null;
      m.needsUpdate = true;
    }
    if (params.get("dbg") === o.material.name) o.material = new T.MeshBasicMaterial({ map: o.material.map });
  }
});
scene.add(body);
const box = new T.Box3().setFromObject(body);
const bones = [];
body.traverse((o) => o.isBone && bones.push(o.name));
document.getElementById("stats").textContent =
  `tris ${tris} | materials ${mats.size} | bones ${bones.length}\n` +
  `height ${box.max.y.toFixed(3)} m | floor ${box.min.y.toFixed(3)} | x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}\n` +
  [...mats].map((m) => `${m.name}: ${m.transparent ? "blend" : m.alphaTest ? "mask " + m.alphaTest : "opaque"}`).join("\n");
window.__mira = { tris, materials: [...mats].map((m) => m.name), bones, height: box.max.y, floor: box.min.y };

const mixer = new T.AnimationMixer(body);
let current = params.get("clip") || "idle";
let paused = params.has("t");
function play(name) {
  mixer.stopAllAction();
  current = name;
  if (name !== "bind") mixer.clipAction(clips[name]).play();
  mixer.setTime(paused ? +(params.get("t") || 0) : 0);
}
play(current);

const views = {
  front: [0, 1.0, 4.2, 0.92],
  back: [0, 1.0, -4.2, 0.92],
  side: [4.2, 1.0, 0, 0.92],
  q: [2.6, 1.25, 3.3, 0.95],
  face: [0.25, 1.62, 0.95, 1.55],
  game: [1.2, 2.2, 4.2, 1.2],
};
function view(name) {
  const [x, y, z, ty] = views[name] || views.front;
  camera.position.set(x, y, z);
  controls.target.set(0, ty, 0);
  camera.fov = name === "face" ? 22 : 35;
  camera.updateProjectionMatrix();
  controls.update();
}
view(params.get("view") || "q");
document.querySelectorAll("[data-clip]").forEach((b) => (b.onclick = () => play(b.dataset.clip)));
document.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => view(b.dataset.view)));
document.getElementById("pause").onclick = () => (paused = !paused);
if (params.get("ui") === "0") document.getElementById("ui").classList.add("hidden");

onresize = () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
const clock = new T.Clock();
let frames = 0;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (!paused) mixer.update(dt);
  controls.update();
  renderer.render(scene, camera);
  if (++frames === 3) window.__ready = true;
});
