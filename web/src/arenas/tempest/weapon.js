// The player's lightning-charged trident (Vajra-shula): procedural mesh that
// rides on the character's right-hand bone while in the arena.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Grip at the origin, shaft along +Y; the head is at +Y.
export const WEAPON = Object.freeze({
  length: 1.55, // butt to tip, metres
  grip: 0.42, // distance of the hand from the butt
  tip: 1.55 - 0.42,
});

function tube(points, r0, r1, seg = 10) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const g = new T.TubeGeometry(curve, seg, 1, 8, false);
  // taper
  const p = g.attributes.position,
    c = new T.Vector3();
  const pts = curve.getSpacedPoints(seg);
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / 9);
    const t = ring / seg;
    c.copy(pts[Math.min(ring, seg)]);
    const v = new T.Vector3().fromBufferAttribute(p, i).sub(c);
    // TubeGeometry with radius 1: scale radial offset
    v.multiplyScalar(r0 + (r1 - r0) * t);
    p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

export function createWeapon() {
  const { grip, tip } = WEAPON;
  const metal = new T.MeshStandardMaterial({
    color: 0xb8c4cc,
    metalness: 1,
    roughness: 0.22,
  });
  const bronze = new T.MeshStandardMaterial({
    color: 0x8a5a26,
    metalness: 1,
    roughness: 0.35,
  });
  const glow = new T.MeshStandardMaterial({
    color: 0x000000,
    emissive: new T.Color(0.45, 0.75, 1.0),
    emissiveIntensity: 9,
  });
  const shaft = new T.CylinderGeometry(0.016, 0.018, tip + grip, 8);
  shaft.translate(0, (tip - grip) / 2, 0);
  const wraps = [];
  for (let k = 0; k < 5; k++) {
    const w = new T.CylinderGeometry(0.024, 0.024, 0.035, 8);
    w.translate(0, -0.12 + k * 0.06, 0);
    wraps.push(w);
  }
  const head = tip - 0.38;
  const prongs = [
    tube(
      [
        [0, head, 0],
        [0, head + 0.2, 0],
        [0, tip, 0],
      ],
      0.022,
      0.002,
    ),
    tube(
      [
        [0, head, 0],
        [0.09, head + 0.04, 0],
        [0.11, head + 0.18, 0],
        [0.085, tip - 0.06, 0],
      ],
      0.018,
      0.002,
    ),
    tube(
      [
        [0, head, 0],
        [-0.09, head + 0.04, 0],
        [-0.11, head + 0.18, 0],
        [-0.085, tip - 0.06, 0],
      ],
      0.018,
      0.002,
    ),
  ];
  const guard = new T.TorusGeometry(0.05, 0.012, 6, 12);
  guard.rotateX(Math.PI / 2);
  guard.translate(0, head - 0.02, 0);
  const pommel = new T.SphereGeometry(0.03, 8, 6);
  pommel.translate(0, -grip, 0);
  const clean = (g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes))
      if (k !== "position" && k !== "normal") n.deleteAttribute(k);
    return n;
  };
  const group = new T.Group();
  group.name = "TempestTrident";
  group.add(
    new T.Mesh(mergeGeometries([clean(shaft), clean(pommel)]), bronze),
    new T.Mesh(mergeGeometries([...prongs, clean(guard)].map(clean)), metal),
    new T.Mesh(mergeGeometries(wraps.map(clean)), metal),
  );
  // glowing core line along the prongs
  const core = new T.CylinderGeometry(0.006, 0.006, 0.3, 4);
  core.translate(0, head + 0.17, 0);
  group.add(new T.Mesh(core, glow));
  for (const m of group.children) m.castShadow = true;
  const light = new T.PointLight(0x80b8ff, 1.2, 6, 2);
  light.position.set(0, tip - 0.1, 0);
  group.add(light);
  return group;
}

// Parent the weapon to the character's right hand, compensating the bone's
// world scale. Hand-local orientation found by eye for the Kabir/Mira rigs.
export function attachWeapon(weapon, player) {
  const hand = player.root.getObjectByName("RightHand");
  if (!hand) return null;
  hand.add(weapon);
  player.root.updateMatrixWorld(true);
  const s = hand.getWorldScale(new T.Vector3());
  weapon.scale.setScalar(1 / s.x);
  weapon.position.set(0.0, 0.08 / s.x, 0.02 / s.x);
  weapon.rotation.set(0, 0, Math.PI / 2);
  return hand;
}
