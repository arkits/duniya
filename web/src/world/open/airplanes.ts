// Persistent aircraft live outside streamed landmark tiles. Parked hulls
// join the same collision index as the terminal and leave it on boarding.
import * as T from "three";
import type { PlaneKind } from "../../types/vehicles.ts";
import { flightState } from "../../vehicles/flight.ts";
import { aircraft, gates, trainers } from "./airport-layout.ts";
import { engine, plane, trainer } from "./aircraft.ts";
import { foundations } from "./landmarks.ts";
import { workshop } from "./monuments.ts";
import { finish } from "./steps.ts";
import type { Box } from "../../types/open-world.ts";

function model(id: PlaneKind, material: T.Material) {
  const body = workshop(true),
    gear = workshop(true),
    fan = workshop(true);
  if (id === "cessna") trainer(body, fan);
  else plane(body, id, gear, fan);
  const mesh = (w: typeof body) => {
    const m = new T.Mesh(finish(w.geometry()), material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  // Finish the body first. Its deferred wing builders populate gear and fan.
  const root = mesh(body);
  root.name = "Parked " + id;
  const rotor = mesh(fan);
  rotor.name = "Rotor";
  if (id === "cessna") {
    rotor.position.set(0, 1.27, 3.676);
    root.add(rotor);
  } else {
    const legs = mesh(gear);
    legs.name = "Gear";
    root.add(legs);
    const { x, h, z, m, rotor: disc } = engine(id);
    for (const s of [-1, 1]) {
      const blade = rotor.clone();
      blade.position.set(s * x, h, z + disc * m);
      root.add(blade);
    }
  }
  return root;
}
export function createAirplanes(
  parent: T.Group,
  material: T.Material,
  register: (box: Box) => () => void,
) {
  const models = new Map<PlaneKind, T.Mesh>();
  const planes = [...trainers, ...gates].map((origin) => {
    const f = flightState(origin);
    const root = new T.Group();
    parent.add(root);
    let remove: (() => void)[] = [];
    let legs: T.Object3D | undefined;
    const rotors: T.Object3D[] = [];
    function pose(dt: number) {
      root.position.set(f.x, f.y, f.z);
      root.rotation.set(-f.pitch, f.yaw, -f.bank, "YXZ");
      if (legs) {
        legs.visible = f.gear > 0;
        legs.scale.y = f.gear;
        legs.position.y = aircraft[f.id].axis * (1 - f.gear);
      }
      for (const rotor of rotors) rotor.rotation.z += dt * (8 + f.power * 53);
    }
    function board() {
      for (const dispose of remove) dispose();
      remove = [];
    }
    function park(reset = false) {
      board();
      if (reset) Object.assign(f, flightState(origin));
      f.speed = f.power = 0;
      pose(0);
      remove = foundations({ ...f, name: "Parked " + f.id }).map(register);
    }
    park();
    function show(x: number, z: number) {
      root.visible = Math.hypot(x - f.x, z - f.z) < 1100;
      if (!root.visible || root.children.length) return;
      if (!models.has(f.id)) models.set(f.id, model(f.id, material));
      const body = models.get(f.id)!.clone();
      root.add(body);
      legs = body.getObjectByName("Gear");
      rotors.push(...body.children.filter((c) => c.name === "Rotor"));
    }
    return { f, root, pose, park, board, show };
  });
  return planes;
}
