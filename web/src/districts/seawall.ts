// The sea side of Marine Drive beside the Fort: tetrapods heaped against the
// seawall and the spray the swell throws up among them.
import * as T from "three";
import { FORT } from "../world/fort-plan.ts";
import {
  ARMOUR_ROWS,
  armourSlope,
  createSpray,
  tetrapodGeometry,
  weatherTetrapods,
} from "./tetrapod.ts";

const SEA = -1.55;
/** The seawall's far face, as metres west of the map's origin. */
export const WALL_FACE = 13.375;
/** How far along the shore the seawall runs, [from, to] in z. */
export const SEAWALL = Object.freeze([FORT.z0 + 1, FORT.z1 - 1] as const);
/** The same stretch for armourWashGLSL. */
export const ARMOUR_SPANS = Object.freeze([SEAWALL]);
/** Where the last of the stones are, in metres from the wall. */
const FOOT = 5.8;

/** True on the tetrapods, or over those under water. */
export const onArmour = (x: number, z: number) =>
  x < -WALL_FACE + 0.4 &&
  x > -WALL_FACE - FOOT &&
  z > SEAWALL[0] &&
  z < SEAWALL[1];
/** How high someone stands on them: the crowns, evened out. */
export function armourHeight(x: number) {
  const d = Math.max(ARMOUR_ROWS[0][0], -x - WALL_FACE);
  let k = 1;
  while (k < ARMOUR_ROWS.length - 1 && ARMOUR_ROWS[k][0] < d) k++;
  const [a, b] = [ARMOUR_ROWS[k - 1], ARMOUR_ROWS[k]];
  return SEA + 0.5 + a[1] + ((b[1] - a[1]) * (d - a[0])) / (b[0] - a[0]);
}

const CHUNK = 48; // m of shore to a draw
const NEAR = 60; // m from which the finer stones are drawn

export function createSeawall(
  scene: T.Scene,
  { concrete }: { concrete?: T.Texture | null } = {},
) {
  // Built with the wall along x and the water towards +z, then turned.
  const group = new T.Group();
  group.name = "Marine Drive seawall";
  group.rotation.y = -Math.PI / 2;
  let s = 4177;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const material = new T.MeshStandardMaterial({
    map: concrete ?? null,
    color: 0xaaa69b,
    roughness: 0.92,
  });
  material.onBeforeCompile = (sh) => weatherTetrapods(sh, SEA);
  const near = tetrapodGeometry({ sides: 8 }),
    far = tetrapodGeometry({ sides: 5, fine: false });
  const m = new T.Matrix4(),
    q = new T.Quaternion(),
    axis = new T.Vector3(),
    at = new T.Vector3(),
    size = new T.Vector3(),
    tint = new T.Color();
  const chunks: { mesh: T.InstancedMesh; x: number }[] = [];
  for (let x0 = SEAWALL[0]; x0 < SEAWALL[1]; x0 += CHUNK) {
    const x1 = Math.min(SEAWALL[1], x0 + CHUNK),
      stones = armourSlope({ x0, x1, face: WALL_FACE, side: 1, sea: SEA, rnd });
    const mesh = new T.InstancedMesh(far, material, stones.length);
    stones.forEach(([x, y, z, scale], i) => {
      axis.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      q.setFromAxisAngle(axis, rnd() * Math.PI * 2);
      m.compose(at.set(x, y, z), q, size.setScalar(scale));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setScalar(0.86 + rnd() * 0.2));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    chunks.push({ mesh, x: (x0 + x1) / 2 });
  }
  const emitters: number[][] = [];
  for (let x = SEAWALL[0] + 3; x < SEAWALL[1]; x += 5 + rnd() * 5)
    emitters.push([x, SEA + 0.15, WALL_FACE + 3.3 + rnd() * 1.2, 1]);
  const spray = createSpray(emitters);
  group.add(spray);
  group.updateMatrixWorld(true);
  scene.add(group);

  return {
    group,
    update(_dt: number, time: number, { x, z }: { x: number; z: number }) {
      const off = x + WALL_FACE;
      spray.material.uniforms.time.value = time;
      spray.visible = Math.abs(off) < 160 && Math.abs(z) < 460;
      for (const c of chunks)
        c.mesh.geometry = Math.hypot(off, z - c.x) < NEAR ? near : far;
    },
  };
}
