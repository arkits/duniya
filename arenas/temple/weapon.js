// Kabir's axe: a procedural bearded hand axe, attached to the player's right
// hand bone while inside the arena, plus a simple procedural swing applied on
// top of the walk/idle animation.
import * as T from "three";

export function createAxe() {
  const axe = new T.Group();
  axe.name = "temple-axe";
  const wood = new T.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.75 });
  const steel = new T.MeshStandardMaterial({
    color: 0xb9bcbf,
    roughness: 0.32,
    metalness: 1,
    envMapIntensity: 1.3,
  });
  const wrap = new T.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.9 });
  // Handle along +Y; the grip (origin) sits 0.18 m above the butt.
  const handle = new T.Mesh(
    new T.CylinderGeometry(0.019, 0.023, 0.78, 10),
    wood,
  );
  handle.position.y = 0.21;
  const grip = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.2, 10), wrap);
  grip.position.y = 0.0;
  const blade = new T.Shape();
  blade.moveTo(0, 0.07);
  blade.lineTo(0.1, 0.06);
  blade.quadraticCurveTo(0.2, 0.15, 0.22, 0.2);
  blade.quadraticCurveTo(0.26, 0.04, 0.2, -0.14);
  blade.quadraticCurveTo(0.16, -0.06, 0.1, -0.04);
  blade.lineTo(0, -0.05);
  blade.lineTo(-0.07, -0.03);
  blade.lineTo(-0.1, 0.0);
  blade.lineTo(-0.07, 0.04);
  blade.closePath();
  const head = new T.Mesh(
    new T.ExtrudeGeometry(blade, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 1,
    }).translate(0, 0, -0.01),
    steel,
  );
  head.position.y = 0.53;
  for (const m of [handle, grip, head]) {
    m.castShadow = true;
    axe.add(m);
  }
  return axe;
}

const findBone = (root, name) => {
  let hit = null;
  root.traverse((o) => {
    if (!hit && o.isBone && o.name.replace(/^mixamorig:?/, "") === name)
      hit = o;
  });
  return hit;
};

/** Keeps the axe in the current player's right hand and animates swings. */
export function createWielder(axe) {
  let owner = null,
    hand = null,
    arm = null,
    fore = null,
    swingT = -1;
  const q = new T.Quaternion(),
    s = new T.Vector3();
  return {
    attach(player) {
      if (owner === player.root && hand) return;
      this.detach();
      hand = findBone(player.root, "RightHand");
      arm = findBone(player.root, "RightArm");
      fore = findBone(player.root, "RightForeArm");
      if (!hand) return;
      owner = player.root;
      hand.add(axe);
      hand.getWorldScale(s);
      axe.scale.setScalar(1 / s.x);
      // Grip across the palm, blade forward, head up out of the fist.
      axe.position.set(0.0, 0.085 / s.x, 0.02 / s.x);
      axe.rotation.set(0.15, Math.PI / 2, -0.25);
    },
    detach() {
      axe.removeFromParent();
      owner = hand = arm = fore = null;
    },
    swing(combo) {
      swingT = 0;
      this.combo = combo;
    },
    /** Call after the player's mixer update. */
    update(dt) {
      if (swingT < 0 || !arm) return;
      swingT += dt / 0.42;
      if (swingT >= 1) {
        swingT = -1;
        return;
      }
      // Raise back, then chop down and across.
      const t = swingT;
      const wind = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65;
      const chop = t < 0.35 ? 0 : Math.sin(((t - 0.35) / 0.65) * Math.PI);
      const dir = this.combo === 1 ? -1 : 1;
      arm.quaternion.multiply(
        q.setFromEuler(
          new T.Euler(-1.6 * wind + 0.6 * chop, 0.4 * dir * chop, 0.9 * wind),
        ),
      );
      fore?.quaternion.multiply(
        q.setFromEuler(new T.Euler(0, 0, 1.2 * wind - 0.4 * chop)),
      );
    },
  };
}
