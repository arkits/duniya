// Through traffic on the Bandra–Worli Sea Link.
//
// createBridgeTraffic(link, make, opts) -> { traffic, update(dt, pos, active) }
//   link   createSeaLink() result: lanes [{z, dir, x0, x1}], height(x, z)
//   make   (x, z, yaw, small) => Object3D (main.js vehicle())
//   traffic entries match traffic.js: { root, v, half, live, lastSpeed }
//
// Cars keep a gap to whatever is ahead in their lane (other cars, the player's
// car or the player on foot) and follow the deck height and slope. Westbound
// cars swap to the matching eastbound lane in the Bandra plaza, far from view.
// At the city end cars only recycle when the player is far from the bridge
// mouth; otherwise they queue at the stop line, so nothing pops in sight.

import { dressBridgeVehicle } from "./bridge-livery.js";

const HIDE = 55; // player distance from the bridge mouth that allows recycling
const STOP_X = -14; // eastbound stop line at the city end
const ENTRY_X = -10; // westbound entry point

export function createBridgeTraffic(
  link,
  make,
  { perLane = 4, seed = 7 } = {},
) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const lanes = link.lanes;
  const partner = (lane) =>
    lanes.find(
      (l) =>
        l.dir === -lane.dir && Math.abs(Math.abs(l.z) - Math.abs(lane.z)) < 0.1,
    );
  const traffic = [],
    liveries = [];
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
        lane,
        v: 0,
        cruise: (fast ? 19 : small ? 11 : 14) + rand() * 3,
        half: root.userData.half,
        live: true,
        lastSpeed: 0,
      });
    }
  }
  const nearMouth = (pos) => Math.hypot(pos.x + 10, pos.z) < HIDE;

  function place(car) {
    const { root, lane } = car,
      x = root.position.x,
      z = lane.z,
      d = 1.3 * lane.dir,
      front = link.height(x + d, z),
      back = link.height(x - d, z),
      ok = Number.isFinite(front) && Number.isFinite(back);
    root.position.z = z;
    root.position.y = (ok ? (front + back) / 2 : 0) + 0.015;
    root.rotation.order = "YXZ";
    root.rotation.y = lane.dir < 0 ? Math.PI / 2 : -Math.PI / 2;
    root.rotation.x = ok ? Math.atan2(front - back, 2.6) : 0;
  }

  let clock = 0;
  function update(dt, pos, active = null) {
    dt = Math.min(dt, 0.1);
    clock += dt;
    for (const l of liveries) l.update(clock);
    const blockers = traffic.map((c) => c.root.position);
    if (active) blockers.push(active.position);
    else blockers.push(pos);
    for (const car of traffic) {
      const { root, lane } = car,
        x = root.position.x;
      // Distance to the nearest obstacle ahead in this lane.
      let gap = Infinity;
      for (const b of blockers) {
        const width =
          active?.userData?.bike && b === active.position ? 1.48 : 2.3;
        if (b === root.position || Math.abs(b.z - lane.z) > width) continue;
        const ahead = (b.x - x) * lane.dir;
        if (ahead > 0 && ahead < gap) gap = ahead;
      }
      if (lane.dir > 0 && nearMouth(pos)) gap = Math.min(gap, STOP_X - x + 2.6);
      const target = Math.max(0, Math.min(car.cruise, (gap - 7) * 0.9));
      car.lastSpeed = car.v;
      const rate = target < car.v ? 9 : 2.6;
      car.v +=
        Math.sign(target - car.v) *
        Math.min(Math.abs(target - car.v), rate * dt);
      root.position.x += lane.dir * car.v * dt;
      // Recycle at the ends of the lane.
      if (lane.dir < 0 && root.position.x < lane.x1 + 6) {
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
  for (const car of traffic) place(car);
  return { traffic, update };
}
