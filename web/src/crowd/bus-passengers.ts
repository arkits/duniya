import * as T from "three";
import { reduceDetail } from "../render/culling.ts";
import { POSE } from "./crowd-ai.ts";
import { dress, styleResident, PIECES } from "./crowd-outfits.ts";
import { chooseFace, hairGrey } from "./faces.ts";
import { thinHair } from "./hair.ts";
import type { Vehicle } from "../types/vehicles.ts";
import type { Agent, CrowdModel, PersonLook } from "../types/crowd.ts";
import type { RiderLook } from "./crowd.ts";
import type { Outfit } from "./crowd-outfits.ts";

// The seats in scripts/bus.py face Blender +Y (local -Z in the GLB).
// Rows 1 and 9 on the pavement side are the two doorways.
const windowZ = (row: number) => 4.365 - 0.97 * row;

// The shell is solid up to the window sills. Share the pavement vertex
// buffers, but skip hidden triangles and give each batch its own attributes.
const visibleParts = new WeakMap<T.BufferGeometry, T.BufferAttribute>();
function aboveSill(source: T.BufferGeometry, y: number) {
  const g = new T.BufferGeometry();
  g.attributes = { ...source.attributes };
  // Each source is seated in one pose, so it is always cut at the same height.
  const known = visibleParts.get(source);
  if (known) return g.setIndex(known);
  const { position } = source.attributes;
  const index = source.index!.array,
    visible = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i],
      b = index[i + 1],
      c = index[i + 2];
    if (Math.max(position.getY(a), position.getY(b), position.getY(c)) >= y)
      visible.push(a, b, c);
  }
  g.setIndex(visible);
  visibleParts.set(source, g.index!);
  return g;
}

// Cabin occupants ride with the bus. Its driver, if it has one, is in the same
// batch as the rest of the traffic's (motorist.ts). They never enter the pedestrian
// simulation or take up pavement slots, even when the bus moves.
/** m from which nobody inside can be made out any more. */
const SEEN = 54;
/** One drawn batch of passengers in the same pose. */
type Seated = Record<
  "oExtra" | "oPose" | "oDrape",
  T.InterleavedBufferAttribute
> & {
  motion: { seed: number; side: number }[];
  pose: number;
};

export function seatBus(
  bus: Vehicle,
  models: CrowdModel[],
  frames: T.BufferGeometry[][],
  {
    instanced,
    write,
    outfit,
    load = 0,
  }: {
    /** Which crowd this is. Every seat is taken in the first only. */
    load?: number;
    instanced: (geometry: T.BufferGeometry, count: number) => PersonLook;
    write: (
      attrs: PersonLook,
      mesh: T.InstancedMesh<any, T.MeshStandardMaterial>,
      i: number,
      p: Agent | RiderLook,
    ) => void;
    outfit: (o: Outfit) => {
      top: T.Color;
      a: number[];
      b: number[];
      c: number[];
    };
  },
) {
  const cabin = new T.Group();
  cabin.name = "Bus passengers";
  bus.add(cabin);
  bus.userData.passengers = cabin;
  let state = 124 + 7919 * load;
  const rnd = () => (state = Math.imul(16807, state) >>> 0) / 4294967296;
  const batches: Seated[] = [];
  function batch(female: boolean, pose: number, all: number[][]) {
    const seats = all.filter((_, i) => !load || !i || rnd() < 0.72);
    const model = models[+female];
    const reading = pose === POSE.phone;
    const cut = reading ? 0.93 : 0.15;
    const body = aboveSill(frames[+female][pose], cut);
    const mesh = new T.InstancedMesh(body, model.mat, seats.length);
    mesh.name = reading ? "Aisle readers" : "Window passengers";
    const attrs = instanced(body, seats.length);
    const motion: Seated["motion"] = [];
    for (const [i, [side, row]] of seats.entries()) {
      const seed = rnd(),
        portraitId = chooseFace(female, false, seed);
      const clothes = dress(rnd, { female });
      const build = styleResident(clothes, seed, {
        female,
        child: false,
        seated: true,
      });
      if (reading) clothes.mask |= PIECES.phone;
      const extra = [0, hairGrey(portraitId, clothes.hair), seed, 0];
      write(attrs, mesh, i, {
        pose,
        portraitId,
        extra,
        build,
        look3: outfit(clothes),
      });
      const scale = reading ? 0.96 : 0.895 + 0.08 * rnd();
      const yaw = reading ? side * 1.34 : side * (rnd() * 0.36 - 0.25);
      const m = new T.Matrix4().makeRotationY(Math.PI + yaw);
      m.scale(new T.Vector3(scale, scale, scale));
      m.setPosition(
        reading ? side * 0.15 : side * 0.797,
        reading ? 0.73 : female ? 1.435 : 1.385,
        windowZ(row) + (reading ? 0.24 : 0.002),
      );
      mesh.setMatrixAt(i, m);
      motion.push({ seed, side });
    }
    mesh.receiveShadow = true;
    cabin.add(mesh);
    const garment = aboveSill(model.garments[pose], cut);
    for (const [key, a] of Object.entries(attrs)) garment.setAttribute(key, a);
    const cloth = new T.InstancedMesh(garment, model.gMat, seats.length);
    cloth.instanceMatrix = mesh.instanceMatrix;
    cloth.instanceColor = mesh.instanceColor;
    cloth.receiveShadow = true;
    cloth.name = "Passenger clothing";
    // Behind a window, the folds hardly show.
    reduceDetail(cloth, {
      distance: -1,
      ratio: 0.3,
      error: 0.008,
      skip: thinHair(garment.attributes.gAttr, 3),
    });
    cabin.add(cloth);
    batches.push({ motion, pose, ...attrs } as Seated);
  }
  batch(false, POSE.sit, [
    [1, 0],
    [1, 3],
    [1, 4],
    [1, 7],
    [-1, 2],
    [-1, 5],
    [-1, 8],
  ]);
  batch(true, POSE.sit, [
    [1, 1],
    [1, 5],
    [1, 6],
    [1, 8],
    [-1, 0],
    [-1, 3],
    [-1, 6],
    [-1, 7],
  ]);
  batch(false, POSE.phone, [
    [-1, 1],
    [1, 5],
  ]);
  return (time: number, camera: T.Vector3) => {
    const distance = bus.position.distanceToSquared(camera);
    // They are off as soon as there is smoke.
    cabin.visible = !bus.userData.fire && distance < SEEN ** 2;
    if (!cabin.visible) return;
    const fade = T.MathUtils.smoothstep(distance, 44 ** 2, SEEN ** 2);
    for (const { motion, pose, oExtra, oPose, oDrape } of batches) {
      if (oDrape.getW(0) !== Math.fround(fade)) {
        for (let i = 0; i < motion.length; i++) oDrape.setW(i, fade);
        oDrape.needsUpdate = true;
      }
      for (let i = 0; i < motion.length; i++) {
        const { seed, side } = motion[i];
        const t = time * (0.57 + 0.35 * seed) + seed * 41;
        // Look out at a stop, turn back into the aisle, or nod off.
        const glance = T.MathUtils.smoothstep(Math.sin(t), 0.12, 0.78);
        let turn = 0.11 * Math.sin(t * 1.48);
        let pitch = 0.032 * Math.sin(2.14 * t);
        if (pose === POSE.sit) {
          turn += side * (0.16 - 0.66 * glance);
          pitch += -0.088 + 0.2 * Math.max(0, Math.sin(0.67 * t)) ** 4;
          const gesture = Math.max(0, Math.cos(t * 1.24)) ** 6;
          oPose.setW(i, -1 + side * 0.31 * gesture);
        } else if (pose === POSE.phone) {
          pitch -= 0.12 * glance;
          turn *= 0.32;
        }
        oPose.setY(i, pitch);
        oExtra.setW(i, turn);
      }
      oExtra.needsUpdate = oPose.needsUpdate = true;
    }
  };
}

// Curve the two lines along the kerb to leave a walking lane.
export function busQueue(coach: Vehicle) {
  const queue = [];
  for (const row of [1, 9]) {
    const entrance = coach.position.z + windowZ(row);
    const sign = row === 1 ? -1 : 1;
    for (const [i, [back, along]] of [
      [0, 0],
      [0.69, 0.34],
      [0.92, 1.14],
      [1.05, 2.04],
    ].entries()) {
      queue.push({
        x: coach.position.x - 2.17 - back,
        z: entrance + along * sign,
        yaw: Math.PI / 2 + sign * [0, 0.32, 0.87, 1.08][i],
        pose: i === 2 ? POSE.phone : (row + i) % 3,
      });
    }
  }
  return queue;
}
