// Eight Fort commuters through long lenses.
// URL params: ?first=<id> &turn=<degrees> from in front, &far for the stand-in
// drawn across the street, &body shows them whole.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { dressCommuter } from "../src/crowd/commuter-wardrobe.ts";
import { loadFaces } from "../src/crowd/faces.ts";
import { farFigure } from "../src/crowd/far-figure.ts";
import { cloneFigure } from "../src/player/clone-figure.ts";

window.__frames = 0;
const P = new URLSearchParams(location.search),
  first = +(P.get("first") ?? 0),
  turn = T.MathUtils.degToRad(+(P.get("turn") ?? 0)),
  whole = P.has("body");
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0xd9c6a5);
scene.add(new T.HemisphereLight(0xffeedd, 0x6b5a48, 1.6));
const sun = new T.DirectionalLight(0xffe0b0, 3.1);
scene.add(sun, sun.target);
const [{ scene: model }, faces] = await Promise.all([
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/commuter.glb"),
  loadFaces(),
]);
const people = await Promise.all(
  Array.from({ length: 8 }, async (_, i) => {
    const root = new T.Group();
    root.add(cloneFigure(model));
    root.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    dressCommuter(root, first + i, faces);
    // The game keeps it out of the camera.
    root.getObjectByName("Figure shadow").material.visible = false;
    root.position.x = i * 3;
    scene.add(root);
    if (!P.has("far")) return root;
    const { mesh } = (await farFigure(root)) ?? {};
    if (mesh) {
      root.traverse((o) => {
        if (o.isMesh) o.visible = false;
      });
      mesh.visible = true;
      scene.add(mesh); // on its bones, wherever they are
    }
    return root;
  }),
);
const camera = new T.PerspectiveCamera(whole ? 18 : 5, 1, 0.05, 200),
  head = new T.Vector3();
renderer.setAnimationLoop(() => {
  const w = innerWidth / 4,
    h = innerHeight / 2;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  for (const [i, root] of people.entries()) {
    root.getObjectByName("Head").getWorldPosition(head);
    head.y += whole ? -0.75 : 0.08;
    sun.position.set(head.x - 4, 8, 6);
    sun.target.position.copy(head);
    sun.target.updateMatrixWorld();
    camera.position
      .set(Math.sin(turn), 0.03, Math.cos(turn))
      .multiplyScalar(6.5)
      .add(head);
    camera.lookAt(head);
    const box = [(i % 4) * w, i < 4 ? h : 0, w, h];
    renderer.setViewport(...box);
    renderer.setScissor(...box);
    renderer.render(scene, camera);
  }
  window.__frames++;
});
