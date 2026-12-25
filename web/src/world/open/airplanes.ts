// Persistent aircraft live outside streamed landmark tiles. Parked hulls
// join the same collision index as the terminal and leave it on boarding.
import * as T from "three";
import type { PlaneKind } from "../../types/vehicles.ts";
import { flightState } from "../../vehicles/flight.ts";
import { helicopter, spin } from "./helicopter.ts";
import { juhuHelicopter } from "./juhu-airfield.ts";
import { aircraft, gates, trainers, helipad } from "./airport-layout.ts";
import { engine, plane, trainer } from "./aircraft.ts";
import { foundations } from "./landmarks.ts";
import { workshop } from "./monuments.ts";
import { finish } from "./steps.ts";
import type { Box } from "../../types/open-world.ts";

function model(id: PlaneKind, material: T.Material) {
  if (id === "helicopter") return helicopter();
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
  const planes = [...trainers, helipad, juhuHelicopter, ...gates].map(
    (origin) => {
      const f = flightState(origin);
      const root = new T.Group();
      parent.add(root);
      let remove: (() => void)[] = [];
      let parked = true,
        last = 0;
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
        if (f.id === "helicopter") spin(rotors, f.power, dt);
        else
          for (const rotor of rotors)
            rotor.rotation.z += dt * (8 + f.power * 53);
      }
      function board() {
        parked = false;
        for (const dispose of remove) dispose();
        remove = [];
      }
      function park(reset = false) {
        board();
        if (reset) Object.assign(f, flightState(origin));
        parked = true;
        last = performance.now();
        f.speed = 0;
        if (f.id !== "helicopter") f.power = 0;
        pose(0);
        remove = foundations({ ...f, name: "Parked " + f.id })
          // The street under a helicopter on a roof stays clear.
          .map((box) => {
            const y = f.perched ? Math.max(box.y, f.y) : box.y;
            return { ...box, y, h: box.y + box.h - y, hung: f.perched };
          })
          .map(register);
      }
      park();
      function show(x: number, z: number) {
        if (parked && f.power > 0) {
          const now = performance.now(),
            dt = (now - last) / 1000;
          last = now;
          f.power = Math.max(0, f.power - dt / 3);
          pose(dt);
        }
        root.visible = Math.hypot(x - f.x, z - f.z) < 1100;
        if (!root.visible || root.children.length) return;
        if (!models.has(f.id)) models.set(f.id, model(f.id, material));
        const body = models.get(f.id)!.clone();
        root.add(body);
        if (f.id === "helicopter")
          for (const rotor of body.children) {
            if (rotor.name === "Rotor")
              for (const child of rotor.children) {
                if (child instanceof T.Mesh)
                  child.material = child.material.clone();
              }
          }
        legs = body.getObjectByName("Gear");
        rotors.push(...body.children.filter((c) => c.name === "Rotor"));
      }
      return { f, root, pose, park, board, show };
    },
  );
  return planes;
}
