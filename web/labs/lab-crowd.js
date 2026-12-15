// Crowd test bench: a lineup of pedestrians in warm daylight.
// URL params: ?view=line|near|far|back &rows=<n>
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { populate } from "../src/crowd/crowd.ts";

const P = new URLSearchParams(location.search);
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0xd9c6a5);
scene.fog = new T.Fog(0xd9c6a5, 30, 90);
scene.add(new T.HemisphereLight(0xffeedd, 0x6b5a48, 1.25));
const sun = new T.DirectionalLight(0xffe0b0, 3.1);
sun.position.set(-6, 10, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
  left: -16,
  right: 16,
  top: 16,
  bottom: -16,
  near: 0.5,
  far: 40,
});
sun.target.position.set(10, 0, 0);
scene.add(sun, sun.target);
const ground = new T.Mesh(
  new T.PlaneGeometry(80, 80),
  new T.MeshStandardMaterial({ color: 0x9c8a70, roughness: 0.92 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const rows = +(P.get("rows") ?? 3);
const people = [];
const roles = [null, null, null, "police", "photo", null, null];
for (let r = 0; r < rows; r++)
  for (let i = 0; i < 16; i++)
    people.push({
      x: i * 1.3,
      z: -r * 2.2,
      yaw: Math.PI + (r === 1 ? 0.6 : 0),
      role: r === 2 && i % 4 === 0 ? "promenade" : roles[i % roles.length],
    });
const site = {
  people,
  clear: () => true,
  height: () => 0,
  spawn: { x: 1e4, z: 1e4 },
};
const shadow = () =>
  new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: 0,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );
const update = await populate(scene, { gateway: site }, shadow, []);

const camera = new T.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 200);
const controls = new OrbitControls(camera, renderer.domElement);
const VIEWS = {
  line: [
    [10, 1.6, 9],
    [10, 1, 0],
  ],
  near: [
    [4, 1.5, 4.2],
    [4, 1.05, 0],
  ],
  far: [
    [10, 2, 28],
    [10, 1, 0],
  ],
  back: [
    [10, 1.6, -14],
    [10, 1, -2],
  ],
  back2: [
    [4, 1.5, -9],
    [4, 1.05, -4.4],
  ],
  mid: [
    [16, 1.5, 3.5],
    [16, 1.05, -2],
  ],
};
const [cp, ct] = VIEWS[P.get("view") ?? "line"];
camera.position.set(...cp);
controls.target.set(...ct);
controls.update();
const pos = new T.Vector3(1e3, 0, 1e3);
let last = performance.now();
window.__frames = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // The crowd culls around the player; keep the lineup centred.
  pos.set(10, 0, 30);
  update(dt, pos, camera.position);
  renderer.render(scene, camera);
  window.__frames++;
});
