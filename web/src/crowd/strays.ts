// A small, reusable population on the loaded pavements around the player.
import { Group, MathUtils, MeshStandardMaterial } from "three";
import type { Object3D, Scene } from "three";
import type { Streets } from "../types/open-world.ts";
import type { Point, XZ } from "../types/vehicles.ts";
import { HALF } from "../world/fort-plan.ts";
import { cloneFigure } from "../player/clone-figure.ts";
import { cullGroup } from "../render/culling.ts";
import { strayPose } from "./stray-pose.ts";

interface Pavement {
  open: {
    streets: Pick<Streets, "roads" | "along" | "surfaceAt">;
    ready(x: number, z: number): boolean;
    fort(x: number, z: number): boolean;
  };
  clear(x: number, z: number, r: number): boolean;
  height(x: number, z: number): number;
}

const { sin, cos, atan2, PI, hypot } = Math;
const wrap = (angle: number) => atan2(sin(angle), cos(angle));
const range = (a: XZ, b: XZ) => hypot(a.x - b.x, a.z - b.z);

export function createStrays(
  scene: Scene,
  street: Pavement,
  cat: Object3D,
  dog: Object3D,
  shadow: (w: number, d: number) => Object3D,
  call: (sound: "meow" | "bark", at: Point) => void,
  rnd = Math.random,
) {
  const { streets, ready, fort } = street.open;
  // Alternate dogs and cats so even short streets get both.
  const coats = [
    0xffffff, 0xfff4ef, 0x766866, 0x584c48, 0xffedc7, 0xffdbb6, 0xbabec6,
    0x96969b,
  ];
  const animals = coats.map((color, i) => {
    const feline = i % 2 === 1,
      model = cloneFigure(feline ? cat : dog),
      root = new Group(),
      size = feline ? 0.32 : 0.59;
    root.name = feline ? "Street cat" : "Street dog";
    root.scale.setScalar(0.91 + rnd() * 0.18);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 1,
        color,
      });
      o.castShadow = o.receiveShadow = true;
    });
    root.add(model, shadow(size * 0.98, size * 2.25));
    scene.add(root);
    cullGroup(root, size * 1.6, size * 0.7);
    root.visible = false;
    return {
      root,
      feline,
      pose: strayPose(model, feline),
      time: rnd() * 20,
      heading: 0,
      wait: 0,
      walk: 0,
      flee: 0,
      voice: 0,
    };
  });
  let quiet = 0,
    seed = true,
    next = 0;
  const feet: XZ[] = [];
  function pedestrian(x: number, z: number, r: number) {
    return feet.find((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < r * r);
  }
  function clear(x: number, z: number) {
    return (
      ready(x, z) &&
      (fort(x, z) || streets.surfaceAt(x, z)?.kerb) &&
      street.clear(x, z, 0.36)
    );
  }

  // Project a nearby sample onto one of its two footpaths. Fort's traffic
  // network omits the parking lanes, so use the actual kerb there.
  function place(
    a: (typeof animals)[number],
    pos: Point,
    x: number,
    z: number,
  ) {
    streets.roads(x, z, (road, d, _, s) => {
      if (a.root.visible || road.span || d > road.half + 8) return;
      const p = streets.along(road, s),
        side = (z - p.z) * p.dx - (x - p.x) * p.dz >= 0 ? 1 : -1,
        off = side * ((road.fort ? HALF : road.half) + 0.85 + rnd() * 1.2),
        u = p.x - p.dz * off,
        v = p.z + p.dx * off,
        distance = hypot(u - pos.x, v - pos.z);
      if (
        distance < (seed ? 4 : 38) ||
        distance > 52 ||
        animals.some(
          (b) =>
            b.root.visible &&
            hypot(b.root.position.x - u, b.root.position.z - v) < 8,
        ) ||
        pedestrian(u, v, 1) ||
        !clear(u, v)
      )
        return;
      a.root.position.set(u, street.height(u, v), v);
      a.root.visible = true;
      a.root.rotation.y = a.heading =
        atan2(p.dx, p.dz) + (rnd() < 0.5 ? PI : 0);
      a.wait = a.feline ? 1 + rnd() * 3 : 0;
      a.walk = a.wait + 2 + rnd() * 5;
      a.voice = 2 + rnd() * 7;
      a.flee = 0;
    });
  }

  function reset() {
    for (const a of animals) a.root.visible = false;
    seed = true;
    quiet = next = 0;
  }
  function update(
    dt: number,
    pos: Point,
    driving: boolean,
    people: readonly XZ[],
    commuters: readonly XZ[],
  ) {
    if (dt <= 0) return;
    feet.length = 0;
    for (const group of [people, commuters])
      for (const person of group)
        if (Math.abs(person.x - pos.x) < 60 && Math.abs(person.z - pos.z) < 60)
          feet.push(person);
    quiet -= dt;
    next -= dt;
    for (const a of animals) {
      const p = a.root.position;
      if (a.root.visible && (range(p, pos) > 58 || !ready(p.x, p.z)))
        a.root.visible = false;
    }
    // Fill on arrival, then only replace far away animals. Bound the work
    // even at sea, where no sample will ever find a pavement.
    if (next <= 0) {
      for (let i = 0; i < (seed ? 48 : 5); i++) {
        const a = animals.find((b) => !b.root.visible);
        if (!a) break;
        const angle = rnd() * PI * 2,
          dist = seed ? 5 + i * 0.84 : 40 + rnd() * 10;
        place(a, pos, pos.x + sin(angle) * dist, pos.z + cos(angle) * dist);
      }
      seed = false;
      next = 0.25;
    }
    for (const a of animals) {
      if (!a.root.visible) continue;
      const { root, feline } = a,
        p = root.position,
        distance = range(p, pos),
        near = Math.abs(pos.y - p.y) < 2,
        panic = near && distance < (driving ? 5 : feline ? 2.6 : 2),
        bearing = atan2(pos.x - p.x, pos.z - p.z);
      a.time += dt;
      a.wait -= dt;
      a.walk -= dt;
      a.flee -= dt;
      a.voice -= dt;
      const passer = pedestrian(p.x, p.z, 0.88);
      if ((panic || passer) && a.flee <= 0) {
        a.flee = panic ? 1.8 : 0.75;
        a.wait = 0;
        a.walk = 3;
        a.heading =
          passer && !panic
            ? atan2(p.x - passer.x, p.z - passer.z)
            : bearing + PI;
      }
      const fleeing = a.flee > 0;
      if (a.walk <= 0) {
        a.wait = 1.5 + rnd() * 4;
        a.walk = a.wait + 2 + rnd() * 6;
        a.heading += (rnd() - 0.5) * 1.4;
      }
      if (near && distance < (feline ? 9 : 15) && quiet <= 0 && a.voice <= 0) {
        call(feline ? "meow" : "bark", p);
        quiet = 4 + rnd() * 4;
        a.voice = 15 + rnd() * 20;
      }
      const turn = wrap(a.heading - root.rotation.y),
        limit = dt * (fleeing ? 10 : 4);
      root.rotation.y += MathUtils.clamp(turn, -limit, limit);
      let moved = 0;
      if (a.wait <= 0 && Math.abs(turn) < 0.65) {
        const step =
          dt * (feline ? 0.52 : 0.81) * (fleeing ? 3.5 : 1) * root.scale.x;
        // Feel ahead for kerbs, street furniture and other feet.
        for (const angle of [0, 0.65, -0.65, 1.4, -1.4, PI]) {
          const yaw = a.heading + angle,
            dx = sin(yaw),
            dz = cos(yaw),
            x = p.x + dx * 0.57,
            z = p.z + dz * 0.57;
          if (
            !clear(x, z) ||
            !clear(p.x + dx * step, p.z + dz * step) ||
            Math.abs(street.height(x, z) - p.y) > 0.17 ||
            pedestrian(x, z, 0.56) ||
            animals.some(
              (b) =>
                b !== a &&
                b.root.visible &&
                hypot(b.root.position.x - x, b.root.position.z - z) < 0.65,
            )
          )
            continue;
          a.heading = yaw;
          if (!angle) {
            p.x += dx * step;
            p.z += dz * step;
            p.y = street.height(p.x, p.z);
            moved = step;
          }
          break;
        }
      }
      const look =
        near && distance < 5 && !fleeing
          ? wrap(bearing - root.rotation.y)
          : null;
      a.pose(dt, a.time, moved / root.scale.x, fleeing, look);
    }
  }
  return { update, reset };
}
