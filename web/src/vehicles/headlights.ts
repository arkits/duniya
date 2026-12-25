// Every driver has visible lamps. A fixed number of spotlights throw light
// onto the scene, so changing traffic or time never recompiles the street.
import * as T from "three";
import { stalled } from "../physics/flotation.ts";
import type { Point, TrafficEntry, Vehicle } from "../types/vehicles.ts";
import { glowMesh } from "./patrol-lights.ts";

export function vehicleRunning(root: Vehicle, driver?: TrafficEntry) {
  // The player passes only their occupied vehicle. Stopped traffic keeps
  // its driver, whereas a police crew on foot leaves a parked vehicle.
  const u = root.userData;
  return (
    root.visible &&
    driver?.live !== false &&
    !driver?.parked &&
    !driver?.wreck &&
    !u.bicycle &&
    u.riderPose !== "cart" &&
    !u.roll &&
    !u.tip &&
    !u.fire &&
    !stalled(u)
  );
}

// Lens centres in body space, measured from the GLBs. The nose points down -Z.
type Lens = [halfSpacing: number, height: number, nose: number];
const REACH = 38, // m
  CONE = 0.42; // rad
const PAIR = [-1, 1],
  SINGLE = [0];
const lenses: Record<string, Lens> = {
  Ambassador: [0.56, 0.75, 2.19],
  Maruti800: [0.51, 0.6, 1.64],
  Bolero: [0.61, 0.83, 1.94],
  EvoIX: [0.592, 0.648, 2.198],
  Santro: [0.511, 0.71, 1.702],
  Indica: [0.541, 0.666, 1.754],
  Octavia: [0.592, 0.686, 2.219],
  Corolla: [0.562, 0.694, 2.152],
  Nano: [0.53, 0.71, 1.37],
  Swift: [0.64, 0.78, 1.7],
  WagonR: [0.56, 0.77, 1.68],
  Esteem: [0.57, 0.62, 2],
  Thar: [0.69, 0.78, 1.96],
  Scorpio: [0.66, 0.82, 2.12],
  Punjab: [0.84, 1.13, 3.18],
  Konkan: [0.8, 0.95, 3.29],
  Tractor: [0.43, 1.03, 1.49],
  MarutiOmni: [0.5, 0.75, 1.86],
  Padmini: [0.56, 0.8, 1.97],
  Ambulance: [0.76, 0.99, 2.73],
  Innova: [0.62, 0.79, 2.2],
  City: [0.6, 0.68, 2.12],
  Creta: [0.63, 0.77, 2.03],
  Ace: [0.49, 0.72, 1.93],
  Traveller: [0.76, 0.99, 2.73],
  FireEngine: [0.8, 0.95, 3.29],
  Loader: [0.36, 1.31, 1.84],
  BESTBus: [0.94, 0.94, 5.09],
  Avenger: [0, 0.87, 0.65],
  Bullet: [0, 0.91, 0.66],
  WaterTanker: [0.77, 0.95, 3.29],
  PatrolSUV: [0.62, 0.88, 1.9],
  CIDSUV: [0.66, 0.82, 2.11],
  ArmyALSV: [0.83, 1.13, 2.71],
  Taxi: [0.59, 0.76, 2.1],
  Tempo: [0.65, 0.77, 2.18],
  sedan: [0.55, 0.76, 2.13],
  auto: [0.44, 0.87, 1.31],
  scooter: [0, 0.98, 0.76],
  bike: [0, 0.93, 0.79],
};
function lens({ userData: u }: Vehicle) {
  if (u.model && lenses[u.model]) return lenses[u.model];
  if (u.bike) return u.scooter ? lenses.scooter : lenses.bike;
  if (u.auto) return lenses.auto;
  if (u.sedan) return lenses.sedan;
  if (u.cabin === "Omni") return lenses.MarutiOmni;
  return lenses[u.cabin] ?? lenses.Taxi;
}

/** A lamp of something else than a car. */
export interface Lantern {
  at: Point;
  /** One unit from there, where it points. */
  aim: Point;
  /** 0 when all there is to see is its glare. */
  power: number;
  reach: number;
  angle: number;
  /** m from there to each of a pair of lenses, or null if they do not show. */
  spread: number | null;
}

export function createHeadlights(
  scene: T.Scene,
  capacity: number,
  lights: number,
) {
  const { mesh, geometry, centre, glow } = glowMesh(
    2 * capacity,
    "HeadlampGlow",
  );
  scene.add(mesh);
  const pool = Array.from({ length: lights }, () => {
    const light = new T.SpotLight(0xffefcf, 0, REACH, CONE, 0.68, 1.25);
    light.name = "Headlight";
    scene.add(light, light.target);
    return light;
  });
  const point = new T.Vector3(),
    forward = new T.Vector3();
  const nearby: Vehicle[] = [];
  let beams = 0,
    count = 0;

  function project(root: Vehicle, side: number, power: number) {
    const light = pool[beams++];
    const [x, y, nose] = lens(root);
    light.position
      .set(side * x, y, -nose - 0.08)
      .applyQuaternion(root.quaternion)
      .add(root.position);
    // Dip the lamps toward the road and spread the pair slightly at the edges.
    light.target.position
      .set(side * 0.05, -0.115, -1)
      .applyQuaternion(root.quaternion)
      .add(light.position);
    light.distance = REACH;
    light.angle = CONE;
    light.intensity = power;
  }

  function shine(root: Vehicle, eye: T.Vector3, level: number) {
    const [x, y, nose] = lens(root);
    forward.set(0, 0, -1).applyQuaternion(root.quaternion);
    point.subVectors(eye, root.position);
    const distance = point.length();
    const ahead = (point.dot(forward) - nose) / Math.max(distance, 1);
    // Fade the glare when looking across the beam or into the distance.
    const k =
      level *
      T.MathUtils.smoothstep(ahead, 0, 0.82) *
      (1 - T.MathUtils.smoothstep(distance, 100, 180));
    if (!k) return;
    for (const side of x ? PAIR : SINGLE) {
      point
        .set(side * x, y, -nose)
        .applyQuaternion(root.quaternion)
        .add(root.position);
      centre.setXYZW(count, point.x, point.y, point.z, 0.82);
      glow.setXYZ(count++, 3.2 * k, 2.7 * k, 1.95 * k);
    }
  }

  function light(lantern: Lantern, eye: T.Vector3, level: number) {
    const { at, aim, power, spread } = lantern;
    if (power && beams < pool.length) {
      const lamp = pool[beams++];
      lamp.position.copy(at);
      lamp.target.position.copy(at).add(aim);
      lamp.distance = lantern.reach;
      lamp.angle = lantern.angle;
      lamp.intensity = power * level;
    }
    if (spread === null || count > 2 * capacity - 2) return;
    point.subVectors(eye, at);
    const distance = point.length(),
      k =
        level *
        T.MathUtils.smoothstep(
          point.dot(aim) / Math.max(distance, 1),
          0,
          0.82,
        ) *
        (1 - T.MathUtils.smoothstep(distance, 260, 420));
    if (!k) return;
    const across = Math.hypot(aim.x, aim.z) || 1;
    for (const side of PAIR) {
      centre.setXYZW(
        count,
        at.x - (side * spread * aim.z) / across,
        at.y,
        at.z + (side * spread * aim.x) / across,
        1.15,
      );
      glow.setXYZ(count++, 3.6 * k, 3.2 * k, 2.5 * k);
    }
  }

  return {
    update(
      active: Vehicle | null,
      movers: TrafficEntry[],
      pos: T.Vector3,
      eye: T.Vector3,
      level: number,
      lanterns: Lantern[] = [],
    ) {
      beams = count = nearby.length = 0;
      if (level > 0) {
        for (const lantern of lanterns) light(lantern, eye, level);
        if (
          active &&
          vehicleRunning(active) &&
          (active.userData.parts?.front ?? 0) < 0.6
        ) {
          shine(active, eye, level);
          for (const side of lens(active)[0] ? PAIR : SINGLE)
            project(active, side, (side ? 125 : 165) * level);
        }
        for (const npc of movers) {
          const { root } = npc;
          if (
            !vehicleRunning(root, npc) ||
            (root.userData.parts?.front ?? 0) >= 0.6
          )
            continue;
          shine(root, eye, level);
          if (root.position.distanceToSquared(pos) < 48 ** 2) nearby.push(root);
        }
        const distance = (root: Vehicle) =>
          root.position.distanceToSquared(pos);
        nearby.sort((a, b) => distance(a) - distance(b));
        // One overlapping pool of light reads as a pair at street distance.
        // Fade at the next candidate's distance so swaps don't flash.
        const limit = nearby[pool.length - beams];
        const end = limit ? Math.sqrt(distance(limit)) : 48;
        for (const root of nearby) {
          if (beams === pool.length) break;
          const fade =
            1 - T.MathUtils.smoothstep(Math.sqrt(distance(root)), end - 6, end);
          project(root, 0, 165 * level * fade);
        }
      }
      for (; beams < pool.length; beams++) pool[beams].intensity = 0;
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      centre.needsUpdate = glow.needsUpdate = count > 0;
    },
  };
}
