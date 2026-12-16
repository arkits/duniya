import { extraLength } from "./fleet.ts";
import { repair } from "./damage.ts";
// Through traffic on the Bandra–Worli Sea Link.
//
// createBridgeTraffic(link, make, opts) -> { traffic, update(dt, pos, active) }
//   link   createSeaLink() result: lanes [{z, dir, x0, x1}], height(x, z)
//   make   (x, z, yaw, small) => Object3D (main.ts vehicle())
//   traffic entries match traffic.ts: { root, v, half, live, lastSpeed }
//   takeover(car) -> the car's Object3D, left where it is; the entry gets a
//   fresh body at the Bandra end of an eastbound lane (carjacking)
//   reset() puts every car back where it started, as good as new
//
// Cars keep a gap to whatever is ahead in their lane (other cars, the player's
// car or the player on foot) and follow the deck height and slope. Westbound
// cars swap to the matching eastbound lane in the Bandra plaza, far from view.
// At the city end cars only recycle when the player is far from the bridge
// mouth; otherwise they queue at the stop line, so nothing pops in sight.
//
// Knocks (physics/solver.ts): a car the contact solver throws out of its lane
// (car.knocked) is moved by the solver until at rest; car.rejoin then hands
// it back. Close to its lane it drives on, easing back through offsets that
// decay with distance (car.offset across the lane, car.yawOff); otherwise it
// is a wreck that blocks its lane until the player is far away, when it is
// quietly put back.

import { dressBridgeVehicle } from "./bridge-livery.ts";
import type { BridgeCar, BridgeLane, MakeVehicle } from "../types/traffic.ts";
import type { Vehicle, XZ } from "../types/vehicles.ts";
import type { Vector3 } from "three";

/** Something to stop for: a vehicle, or the player on foot. */
type Obstacle = Pick<Vehicle, "position"> & Partial<Pick<Vehicle, "userData">>;

/** createSeaLink()'s deck. */
interface Link {
  lanes: readonly BridgeLane[];
  height(x: number, z: number): number;
}

const HIDE = 55; // player distance from the bridge mouth that allows recycling
const STOP_X = -14; // eastbound stop line at the city end
const ENTRY_X = -10; // westbound entry point
const WRECK_CLEAR = 160; // player distance at which a wreck is put back

export function createBridgeTraffic(
  link: Link,
  make: MakeVehicle,
  { perLane = 4, seed = 7 } = {},
) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const lanes = link.lanes;
  const partner = (lane: BridgeLane) =>
    lanes.find(
      (l) =>
        l.dir === -lane.dir && Math.abs(Math.abs(l.z) - Math.abs(lane.z)) < 0.1,
    );
  const traffic: BridgeCar[] = [],
    liveries: { update: (t: number) => void }[] = [];
  for (const lane of lanes) {
    const fast = Math.abs(lane.z) < 4;
    const lo = Math.min(lane.x0, lane.x1) + 40,
      hi = Math.max(lane.x0, lane.x1) - 40;
    for (let i = 0; i < perLane; i++) {
      const x = lo + ((i + rand() * 0.6) / perLane) * (hi - lo);
      const small = !fast && rand() < 0.3;
      const root = make(
        x,
        lane.z,
        lane.dir < 0 ? Math.PI / 2 : -Math.PI / 2,
        small,
      );
      const livery = dressBridgeVehicle(root);
      if (livery) liveries.push(livery);
      traffic.push({
        root,
        small,
        lane,
        offset: 0,
        yawOff: 0,
        knocked: false,
        rejoin: false,
        wreck: false,
        v: 0,
        cruise: (fast ? 19 : small ? 11 : 14) + rand() * 3,
        half: root.userData.half!,
        live: true,
        lastSpeed: 0,
      });
    }
  }
  const nearMouth = (pos: XZ) => Math.hypot(pos.x + 10, pos.z) < HIDE;

  function place(car: BridgeCar) {
    const { root, lane } = car,
      x = root.position.x,
      z = lane.z + (car.offset ?? 0),
      wheelbase = root.userData.wheelbase ?? 2.6,
      d = (wheelbase / 2) * lane.dir,
      front = link.height(x + d, z),
      back = link.height(x - d, z),
      ok = Number.isFinite(front) && Number.isFinite(back);
    root.position.z = z;
    root.position.y = (ok ? (front + back) / 2 : 0) + 0.015;
    root.rotation.order = "YXZ";
    root.rotation.y =
      (lane.dir < 0 ? Math.PI / 2 : -Math.PI / 2) + (car.yawOff ?? 0);
    root.rotation.x = ok ? Math.atan2(front - back, wheelbase) : 0;
  }

  let clock = 0;
  function update(dt: number, pos: Vector3, active: Vehicle | null = null) {
    dt = Math.min(dt, 0.1);
    clock += dt;
    for (const l of liveries) l.update(clock);
    const blockers: Obstacle[] = traffic.map((c) => c.root);
    blockers.push(active ?? { position: pos });
    for (const car of traffic) {
      if (car.knocked) {
        // The contact solver owns the body until it comes to rest.
        car.lastSpeed = car.v;
        car.v = 0;
        continue;
      }
      if (car.rejoin) rejoin(car);
      if (car.root.userData.fire) car.wreck = true;
      if (car.wreck) {
        car.lastSpeed = car.v = 0;
        const far =
          (car.root.position.x - pos.x) ** 2 +
            (car.root.position.z - pos.z) ** 2 >
          WRECK_CLEAR ** 2;
        if (!far) continue;
        // Towed away and replaced while nobody was looking.
        repair(car.root);
        car.wreck = false;
        car.offset = car.yawOff = 0;
      }
      const { root, lane } = car,
        x = root.position.x;
      // Distance to the nearest obstacle ahead in this lane.
      let gap = Infinity;
      for (const b of blockers) {
        const width = active?.userData?.bike && b === active ? 1.48 : 2.3;
        if (b === root || Math.abs(b.position.z - lane.z) > width) continue;
        const ahead = (b.position.x - x) * lane.dir;
        if (ahead <= 0) continue;
        // The regular seven-metre following distance assumes two sedans.
        const extra = extraLength(root) + extraLength(b);
        gap = Math.min(gap, ahead - extra);
      }
      if (lane.dir > 0 && nearMouth(pos)) gap = Math.min(gap, STOP_X - x + 2.6);
      const target = Math.max(0, Math.min(car.cruise, (gap - 7) * 0.9));
      car.lastSpeed = car.v;
      const rate = target < car.v ? 9 : 2.6;
      car.v +=
        Math.sign(target - car.v) *
        Math.min(Math.abs(target - car.v), rate * dt);
      root.position.x += lane.dir * car.v * dt;
      if (car.offset || car.yawOff) {
        const k = Math.exp(-(car.v * dt) / 8);
        car.offset = Math.abs(car.offset! * k) < 0.01 ? 0 : car.offset! * k;
        car.yawOff = Math.abs(car.yawOff! * k) < 0.002 ? 0 : car.yawOff! * k;
      }
      // Recycle at the ends of the lane.
      if (lane.dir < 0 && root.position.x < lane.x1 + 6) {
        repair(root);
        car.lane = partner(lane) ?? lane;
        root.position.x = car.lane.x0 + 6;
      } else if (lane.dir > 0 && root.position.x > STOP_X && !nearMouth(pos)) {
        const west = partner(lane) ?? lane,
          clearEntry = traffic.every(
            (o) =>
              o === car ||
              o.lane !== west ||
              Math.abs(o.root.position.x - ENTRY_X) > 14,
          );
        if (clearEntry) {
          repair(root);
          car.lane = west;
          root.position.x = ENTRY_X;
          car.v = car.cruise * 0.6;
        }
      }
      if (car.lane.dir > 0 && root.position.x > STOP_X) {
        root.position.x = STOP_X; // wait at the stop line for a free entry
        car.v = 0;
      }
      place(car);
      root.visible =
        (root.position.x - pos.x) ** 2 + (root.position.z - pos.z) ** 2 <
        185 ** 2;
    }
  }
  // Back from the solver: drive on from where it stopped, or wreck.
  function rejoin(car: BridgeCar) {
    car.rejoin = false;
    const { root, lane } = car;
    const laneYaw = lane.dir < 0 ? Math.PI / 2 : -Math.PI / 2;
    const off = root.position.z - lane.z,
      yawOff = Math.atan2(
        Math.sin(root.rotation.y - laneYaw),
        Math.cos(root.rotation.y - laneYaw),
      );
    if (
      root.userData.roll ||
      root.userData.tip ||
      root.userData.flood ||
      Math.abs(off) > 3.2 ||
      Math.abs(yawOff) > 1.1
    ) {
      car.wreck = true;
      car.offset = off;
      car.yawOff = yawOff;
      return;
    }
    car.offset = off;
    car.yawOff = yawOff;
  }

  function takeover(car: BridgeCar) {
    const stolen = car.root,
      lane = car.lane.dir > 0 ? car.lane : (partner(car.lane) ?? car.lane);
    car.root = make(
      lane.x0 + 6,
      lane.z,
      lane.dir < 0 ? Math.PI / 2 : -Math.PI / 2,
      car.small,
    );
    const livery = dressBridgeVehicle(car.root);
    if (livery) liveries.push(livery);
    Object.assign(car, {
      lane,
      half: car.root.userData.half,
      offset: 0,
      yawOff: 0,
      knocked: false,
      rejoin: false,
      wreck: false,
      v: 0,
      lastSpeed: 0,
    });
    place(car);
    return stolen;
  }

  for (const car of traffic) place(car);
  const starts = traffic.map(({ root, lane }) => ({
    lane,
    x: root.position.x,
  }));
  function reset() {
    for (const [i, car] of traffic.entries()) {
      repair(car.root);
      car.lane = starts[i].lane;
      car.root.position.x = starts[i].x;
      car.root.rotation.z = 0;
      car.knocked = car.rejoin = car.wreck = false;
      car.offset = car.yawOff = car.v = car.lastSpeed = 0;
      place(car);
    }
  }
  return { traffic, update, takeover, reset };
}
