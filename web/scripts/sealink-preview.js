// Standalone viewer for sealink.ts: /scripts/sealink-preview.html?cam=drive
// Free-fly with WASD + mouse drag when ?fly is set.
import * as T from "three";
import { setupAtmosphere } from "../src/render/atmosphere.ts";
import { createSeaLink, deckHeight } from "../src/districts/sealink.ts";
import { SEA_LINK } from "../src/world/sites.ts";

const q = new URLSearchParams(location.search);
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(
  51,
  innerWidth / innerHeight,
  0.08,
  +(q.get("far") || 2500),
);
const sun = setupAtmosphere(scene, {});
// The place stands turned on the map. This is its own axes.
const stage = new T.Group();
stage.position.set(SEA_LINK.x, 0, SEA_LINK.z);
stage.rotation.y = SEA_LINK.yaw;
stage.add(camera);
scene.add(stage);
stage.updateMatrixWorld();
const link = await createSeaLink(scene);

const h = deckHeight;
const views = {
  drive: (x = -170) => [
    [x + 7, h(x + 7) + 2.6, 6.2],
    [x - 40, h(x - 40) + 2.4, 3.5],
  ],
  tower: (x = -280) => [
    [x, h(x) + 1.7, 2.7],
    [x - 60, h(x - 60) + 18, 0],
  ],
  start: () => [
    [-42, h(-42) + 3.2, 6],
    [-110, h(-110) + 2, 2],
  ],
  aerial: () => [
    [150, 140, 260],
    [-420, 10, 0],
  ],
  side: () => [
    [-470, 6, 190],
    [-450, 28, 0],
  ],
  under: () => [
    [-190, 2, 34],
    [-215, 5, 0],
  ],
  bandra: () => [
    [-640, h(-640) + 2.2, 6.2],
    [-900, 20, 0],
  ],
  cables: () => [
    [-330, h(-330) + 1.6, 7.5],
    [-345, 80, 2],
  ],
};
const [from, to] = (views[q.get("cam") || "drive"] || views.drive)(
  +(q.get("x") || undefined) || undefined,
);
camera.position.set(...from);
const target = stage.localToWorld(new T.Vector3(...to));
camera.lookAt(target);
const focus = target
  .clone()
  .lerp(stage.localToWorld(camera.position.clone()), 0.85);
sun.position.copy(focus).add(sun.userData.offset);
sun.target.position.copy(focus);
sun.target.updateMatrixWorld();

let time = 0;
const info = document.getElementById("info");
function frame() {
  time += 1 / 60;
  link.update(1 / 60, time);
  renderer.render(scene, camera);
  const r = renderer.info.render;
  window.__stats = { calls: r.calls, triangles: r.triangles };
  info.textContent = `calls ${r.calls}  tris ${r.triangles}`;
}
renderer.setAnimationLoop(frame);
setTimeout(() => (window.__ready = true), 400);
window.__link = link;
