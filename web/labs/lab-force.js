// Police test bench: the constables, commandos and soldiers of the chase in
// one pose over time, next to each other.
// URL params:
//   ?kind=police|cid|army
//   &pose=idle|walk|run|ready|swing|aim &take=0|1 &pitch=<slope>
//   &n=<figures, each further through the pose> &view=<yaw, degrees> &at=<0..1>
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadCrowd, policeModel } from "../src/crowd/crowd.ts";
import { constableModel, dressConstable } from "../src/crowd/constable.ts";
import { cloneFigure } from "../src/player/clone-figure.ts";
import { commuterClips } from "../src/player/commuter-clips.ts";
import { createArmRig } from "../src/player/arm-rig.ts";
import { poseLathi } from "../src/player/lathi-pose.ts";
import { holdRifle, poseRifle } from "../src/player/rifle-pose.ts";

const P = new URLSearchParams(location.search);
const pose = P.get("pose") ?? "idle",
  kind = P.get("kind") ?? "police",
  n = +(P.get("n") ?? 5),
  view = (+(P.get("view") ?? 20) * Math.PI) / 180;
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0xc9d3da);
scene.add(new T.HemisphereLight(0xf4f1ec, 0x6b5a48, 1.6));
const sun = new T.DirectionalLight(0xffe7c4, 3);
sun.position.set(4, 8, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 5, bottom: -5 });
scene.add(sun);
const ground = new T.Mesh(
  new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
  new T.MeshStandardMaterial({ color: 0x9c8f80, roughness: 0.95 }),
);
ground.receiveShadow = true;
scene.add(ground);

const loader = new GLTFLoader();
const [person, motions, rifles, crowd] = await Promise.all([
  loader.loadAsync("/commuter.glb"),
  loader.loadAsync("/Xbot.glb"),
  loader.loadAsync("/models/rifles.glb"),
  loadCrowd("a46bc9"),
]);
const scan = policeModel(crowd);
const model =
  kind === "police"
    ? constableModel(scan, person.scene)
    : await loader.loadAsync(
        kind === "cid"
          ? "/models/cid-commando.glb"
          : "/models/army-soldier.glb",
      );
const clip = commuterClips(person.scene, motions)[
  { walk: 1, run: 2 }[pose] ?? 0
];
const figures = Array.from({ length: n }, (_, i) => {
  const root = new T.Group();
  root.add(cloneFigure(model.scene));
  if (kind === "police") dressConstable(root, scan);
  root.position.x = (i - (n - 1) / 2) * 1.25;
  root.rotation.y = view;
  root.userData.lathi = root.children[0].userData.lathi;
  scene.add(root);
  const mixer = new T.AnimationMixer(root.children[0]);
  mixer.clipAction(clip).play();
  mixer.setTime(((i / n) * clip.duration) % clip.duration);
  root.updateMatrixWorld(true);
  const rig = createArmRig(root);
  const t = P.has("at") ? +P.get("at") : i / (n - 1);
  if (kind === "police")
    poseLathi(rig, root.userData.lathi, {
      gait: { walk: 1, run: 2 }[pose] ?? 0,
      guard: { swing: 1, ready: t }[pose] ?? 0,
      blow: pose === "swing" ? t : null,
      take: +(P.get("take") ?? 0),
    });
  else {
    const rifle = holdRifle(
      root,
      rifles.scene.getObjectByName(kind === "cid" ? "RifleCID" : "RifleArmy"),
    );
    const aim = new T.Vector3(0, +(P.get("pitch") ?? 0), 1)
      .normalize()
      .applyAxisAngle(new T.Vector3(0, 1, 0), root.rotation.y);
    poseRifle(rig, root, rifle, aim, pose === "aim" ? t : 0);
  }
  return { root, mixer, rig };
});
const camera = new T.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 1.5, 2.1 + n * 1.05);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.98, 0);
controls.update();
renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
  window.__ready = true;
});
window.__force = { scene, figures, camera, T };
