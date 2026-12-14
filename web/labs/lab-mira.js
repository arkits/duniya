// Mira test bench: game lighting, Xbot motions retargeted onto public/mira.glb.
// URL params (for screenshots): ?clip=bind|idle|walk|run&t=seconds&view=front|side|back|q|face|profile|braid|torso|game&ui=0
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { setupAtmosphere } from "../src/render/atmosphere.js";

import { retargetClip } from "../src/player/retarget.js";
import { dressPlayer } from "../src/player/wardrobe.js";
import { createBraid } from "../src/player/gait.js";
import { createBlink } from "../src/player/kabir.js";
import { createHeadMotion } from "../src/player/expression.js";

const params = new URLSearchParams(location.search);
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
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
sun.position.set(
  sun.userData.offset.x,
  sun.userData.offset.y,
  sun.userData.offset.z,
);

if (params.has("portrait")) sun.position.set(-42, 43, 48);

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

const loader = new GLTFLoader();
const [mira, xbot] = await Promise.all(
  ["/mira.glb", "/Xbot.glb"].map((u) =>
    loader.loadAsync(u + "?v=" + Date.now()),
  ),
);
const body = mira.scene;
const clips = Object.fromEntries(
  ["idle", "walk", "run"].map((n) => [
    n,
    retargetClip(
      T.AnimationClip.findByName(xbot.animations, n),
      xbot.scene,
      body,
    ),
  ]),
);
dressPlayer(body);
const blink = createBlink(body);
const expression = params.has("expression") ? createHeadMotion(body) : null;
const braid = createBraid(body);
let tris = 0;
const mats = new Set();
body.traverse((o) => {
  if (o.isMesh) {
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    tris +=
      (o.geometry.index
        ? o.geometry.index.count
        : o.geometry.attributes.position.count) / 3;
    mats.add(o.material);
    if (params.get("double")) o.material.side = T.DoubleSide;
    if (params.get("probe") === o.material.name) {
      const m = o.material;
      console.log(
        "probe",
        m.name,
        m.metalness,
        m.roughness,
        !!m.metalnessMap,
        !!m.roughnessMap,
        !!m.normalMap,
        m.metalnessMap?.image?.width,
      );
      if (params.get("nometal")) {
        m.metalnessMap = null;
        m.metalness = 0;
      }
      if (params.get("nonormal")) m.normalMap = null;
      m.needsUpdate = true;
    }
    if (params.get("dbg") === o.material.name)
      o.material = new T.MeshBasicMaterial({ map: o.material.map });
  }
});
scene.add(body);
const box = new T.Box3().setFromObject(body);
const bones = [];
body.traverse((o) => o.isBone && bones.push(o.name));
document.getElementById("stats").textContent =
  `tris ${tris} | materials ${mats.size} | bones ${bones.length}\n` +
  `height ${box.max.y.toFixed(3)} m | floor ${box.min.y.toFixed(3)} | x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}\n` +
  [...mats]
    .map(
      (m) =>
        `${m.name}: ${m.transparent ? "blend" : m.alphaTest ? "mask " + m.alphaTest : "opaque"}`,
    )
    .join("\n");
window.__mira = {
  tris,
  materials: [...mats].map((m) => m.name),
  bones,
  height: box.max.y,
  floor: box.min.y,
};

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
  front: [0, 1.0, 3.26, 0.87],
  back: [0, 1.0, -3.26, 0.87],
  side: [3.37, 1.0, 0, 0.87],
  q: [2.1, 1.25, 2.73, 0.89],
  face: [0.21, 1.61, 0.91, 1.563],
  profile: [0.89, 1.59, 0.08, 1.55],
  braid: [0.48, 1.58, -1.52, 1.44],
  torso: [0.15, 1.3, 1.57, 1.275],
  game: [1.2, 2.2, 4.2, 1.2],
};
function view(name) {
  const [x, y, z, ty] = views[name] || views.front;
  camera.position.set(x, y, z);
  controls.target.set(0, ty, 0);
  camera.fov = ["face", "profile", "braid"].includes(name) ? 22 : 35;
  camera.updateProjectionMatrix();
  controls.update();
}
view(params.get("view") || "q");
document
  .querySelectorAll("[data-clip]")
  .forEach((b) => (b.onclick = () => play(b.dataset.clip)));
document
  .querySelectorAll("[data-view]")
  .forEach((b) => (b.onclick = () => view(b.dataset.view)));
document.getElementById("pause").onclick = () => (paused = !paused);
if (params.get("ui") === "0")
  document.getElementById("ui").classList.add("hidden");

onresize = () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
const clock = new T.Timer();
let frames = 0;
renderer.setAnimationLoop(() => {
  clock.update();
  const dt = clock.getDelta();
  if (!paused) mixer.update(dt);
  if (expression) expression.apply(mixer.time, Number(current === "run"));
  else blink(mixer.time);
  const moving = current === "walk" || current === "run";
  braid(
    moving ? mixer.time / clips[current].duration : 0,
    Number(moving),
    Number(current === "run"),
  );
  controls.update();
  renderer.render(scene, camera);
  expression?.restore();
  if (++frames === 3) window.__ready = true;
});
