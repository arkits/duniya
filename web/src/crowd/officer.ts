// Mumbai Police constables for the pursuit crews: khaki shirt and trousers
// on the skinned commuter rig, black boots and a navy peaked cap with a
// brass badge, parented to the head bone so it follows the animation.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { dressCommuter } from "./commuter-wardrobe.ts";
import { POLICE_KITS } from "./crowd-outfits.ts";

const navy = new T.MeshStandardMaterial({ color: 0x151c2e, roughness: 0.62 }),
  band = new T.MeshStandardMaterial({ color: 0x3b1a12, roughness: 0.7 }),
  peak = new T.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.28 }),
  brass = new T.MeshStandardMaterial({
    color: 0xc8902f,
    metalness: 0.85,
    roughness: 0.32,
  });

// Head-bone space, matching the commuter wool cap: the skull is about
// 0.12 m across and 0.14 m deep around y = 0.14, centred 22 mm back.
function capGeometry() {
  const oval = (g: T.BufferGeometry) =>
    g.scale(1, 1, 1.15).translate(0, 0, -0.022);
  return {
    crown: mergeGeometries([
      oval(
        new T.CylinderGeometry(0.136, 0.123, 0.04, 24).translate(0, 0.195, 0),
      ),
      oval(
        new T.CircleGeometry(0.136, 24)
          .rotateX(-Math.PI / 2)
          .translate(0, 0.215, 0),
      ),
    ]),
    band: oval(
      new T.CylinderGeometry(0.123, 0.121, 0.05, 24).translate(0, 0.15, 0),
    ),
    peak: new T.CircleGeometry(0.105, 16, 0, Math.PI)
      .scale(1, 0.6, 1)
      .rotateX(-Math.PI / 2 + 0.38)
      .translate(0, 0.132, 0.1),
    badge: new T.SphereGeometry(0.014, 10, 6)
      .scale(1, 1.2, 0.5)
      .translate(0, 0.182, 0.137),
  };
}
let shared = null;

export function policeCap(head: T.Object3D) {
  shared ??= capGeometry();
  const cap = new T.Group();
  cap.name = "Police cap";
  for (const [part, mat] of [
    ["crown", navy],
    ["band", band],
    ["peak", peak],
    ["badge", brass],
  ] as const) {
    const m = new T.Mesh(shared[part], mat);
    m.castShadow = true;
    cap.add(m);
  }
  head.add(cap);
  return cap;
}

export function dressOfficer(
  root: T.Object3D,
  id: number,
  faceAtlas: T.Texture,
) {
  const kit = POLICE_KITS[id % POLICE_KITS.length];
  dressCommuter(root, id, faceAtlas, undefined, {
    coat: kit.top,
    shirt: new T.Color(kit.top).multiplyScalar(0.86).getHex(),
    pants: kit.bottom,
    shoes: 0x141210,
    style: 1, // plain cloth with a collar and placket
    headwear: policeCap,
  });
  root.userData.officer = true;
}
