// Crowd test bench: a lineup of pedestrians in warm daylight.
// URL params: ?view=line|near|far|back &rows=<n>
// ?talk=<0 to 1> opens their mouths.
// ?carry=<0 to 5> has everyone hold their arms that way (see CARRY in
// gait.ts), &walk=<key> puts them at that key of the walk, &walk=on sets them
// walking on the spot.
// ?from=<degrees>&at=<m> looks at a few of them from that side.
// ?heads=<n> frames eight heads from the n-th on, &turn=<degrees> from in front.
// ?hands=<n> frames their hands instead.
// ?hands=<n> frames their hands instead.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { populate } from "../src/crowd/crowd.ts";
import { packGait } from "../src/crowd/gait.ts";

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

const heads = P.get("heads"),
  hands = P.get("hands"),
  rows = heads || hands ? 1 : +(P.get("rows") ?? 3);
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

const carry = P.get("carry");
if (carry != null)
  for (const { gait, look3 } of update.agents) {
    if (!gait) continue;
    gait.carry = +carry;
    look3.c[3] = (look3.c[3] % 1) + packGait(gait);
  }
// The simulation would have them stand.
if (P.has("walk"))
  for (const a of update.agents)
    Object.defineProperty(a, "pose", { get: () => 4, set() {} });
/** Walking, without getting anywhere. */
function march(dt) {
  const key = P.get("walk");
  for (const a of update.agents) {
    a.phase = key === "on" ? (a.phase + dt * 6.9) % 8 : +key;
  }
}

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
const from = P.has("from") ? T.MathUtils.degToRad(+P.get("from")) : null;
if (from != null) {
  const x = +(P.get("at") ?? 4);
  camera.position.set(x, 1.3, 9);
  controls.target.set(x, 0.95, 0);
  camera.fov = 16;
  camera.updateProjectionMatrix();
  sun.position.set(x - 5, 9, 9);
  sun.target.position.set(x, 0, 0);
  for (const a of update.agents) a.front = a.yaw;
}
const turn = T.MathUtils.degToRad(+(P.get("turn") ?? 0)),
  portrait = new T.PerspectiveCamera(5, innerWidth / innerHeight, 0.05, 200);
/** Eight people in two rows, each through a long lens of their own. */
function headshots() {
  const w = innerWidth / 4,
    h = innerHeight / 2,
    m = new T.Matrix4();
  portrait.aspect = w / h;
  // Nobody else in the way.
  if (hands) [portrait.near, portrait.far] = [5.95, 7.1];
  portrait.updateProjectionMatrix();
  renderer.setScissorTest(true);
  for (let i = 0; i < 8; i++) {
    const x = (+(heads ?? hands) + i) * 1.3;
    // Whoever stands there says how tall they are.
    let top = 1.7,
      yaw = 0;
    for (const o of scene.children)
      if (o.name === "Residents")
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m);
          if (Math.hypot(m.elements[12] - x, m.elements[14]) > 0.4) continue;
          top = 1.8 * m.elements[5];
          yaw = Math.atan2(m.elements[8], m.elements[10]);
        }
    controls.target.set(x, heads ? top - 0.1 : top * +(P.get("up") ?? 0.53), 0);
    portrait.position
      .set(Math.sin(yaw + turn), 0.03, Math.cos(yaw + turn))
      .multiplyScalar(6.5)
      .add(controls.target);
    portrait.lookAt(controls.target);
    const box = [(i % 4) * w, i < 4 ? h : 0, w, h];
    renderer.setViewport(...box);
    renderer.setScissor(...box);
    renderer.render(scene, portrait);
  }
}
const pos = new T.Vector3(1e3, 0, 1e3);
let last = performance.now();
window.__frames = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // The crowd culls around the player; keep the lineup centred.
  pos.set(10, 0, 30);
  if (P.has("walk")) march(dt);
  if (from != null)
    for (const a of update.agents) a.yaw = a.face = a.front - from;
  update(dt, pos, camera.position);
  if (P.has("talk"))
    scene.traverse((o) => {
      if (o.name !== "Residents") return;
      const look = o.geometry.attributes.oBottom;
      for (let i = 0; i < o.count; i++)
        look.setW(i, (look.getW(i) % 2) + 2 * Math.round(15 * P.get("talk")));
    });
  if (heads || hands) headshots();
  else renderer.render(scene, camera);
  window.__frames++;
});
