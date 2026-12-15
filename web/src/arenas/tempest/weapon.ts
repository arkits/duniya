import * as T from "three";
import { mesh, ball, ring, patch, batch, sweep } from "../temple/sculpt.ts";
import { createWielder } from "../temple/weapon.ts";
import { relief } from "./materials.ts";
import type { Human } from "../../types/people.ts";
import type { Maps } from "./titan.ts";

export const WEAPON = { tip: 0.765 };

// Cross sections describe the central ridge, dark fullers and polished bevel.
// The two outer barbs have their own curved ridges and taper independently.
function leaf(
  group: T.Group,
  m: ReturnType<typeof thundersteel>,
  rows: number[][],
) {
  const profile = new T.CatmullRomCurve3(rows.map((r) => new T.Vector3(...r)));
  for (const side of [-1, 1]) {
    for (const [mat, lo, hi, d0, d1] of [
      [m.ice, 0, 0.16, 1, 0.76],
      [m.steel, 0.16, 0.72, 0.76, 0.32],
      [m.edge, 0.72, 1, 0.32, 0.02],
    ] as const) {
      for (const half of [-1, 1]) {
        const geo = patch(2, 36, (u, v) => {
          const { x, y, z: w } = profile.getPoint(1 - v);
          return [
            x + half * w * T.MathUtils.lerp(lo, hi, u),
            y,
            side * Math.min(0.22, w * 0.62) * T.MathUtils.lerp(d0, d1, u),
          ];
        });
        mesh(group, mat, geo);
      }
    }
  }
}

export function thundersteel(maps: Maps) {
  const metal = relief(maps.metal, 0.4, 0.48, 0.37);
  const gold = new T.MeshStandardMaterial({
    color: 0xbd955f,
    roughness: 0.31,
    metalness: 0.51,
    emissive: 0x291a0d,
  });
  const steel = relief(maps.steel, 0.44, 0.48, 0.32);
  steel.color.setRGB(1.03, 1.21, 1.4);
  const ice = steel.clone();
  ice.emissive.setRGB(0.66, 1.23, 1.73);
  const edge = new T.MeshStandardMaterial({
    color: 0xa6dfff,
    roughness: 0.23,
    metalness: 0.54,
    emissive: 0x5785a3,
    side: T.DoubleSide,
  });
  const core = new T.MeshBasicMaterial({ color: new T.Color(1.7, 4.4, 8) });
  return { metal, gold, steel, ice, edge, core };
}

export function stormBlade(
  m: ReturnType<typeof thundersteel>,
  trident = false,
) {
  const g = new T.Group();
  const { metal, gold, steel, core } = m;
  const bottom = trident ? -12.85 : -1.71;
  const top = trident ? 2.26 : 1.24;
  mesh(
    g,
    metal,
    new T.CylinderGeometry(0.24, 0.226, top - bottom, 20),
    0,
    (top + bottom) / 2,
  );
  for (let i = 0; i < 2; i++) {
    const y = i ? bottom : top;
    const dir = i ? -1 : 1;
    for (let j = 0; j < 6; j++)
      ring(
        g,
        j % 2 ? gold : steel,
        0,
        y - dir * j * 0.093,
        0,
        0.21 + 0.055 * Math.cos(j * 1.1),
        0.046,
      );
  }
  for (const f of [-1, 1]) {
    sweep(
      g,
      gold,
      [
        [0, top - 0.1, 0],
        [f * 0.43, top + 0.55, 0],
        [f * 0.91, top + 0.6, 0],
        [f * 1.23, top + 1.22, 0],
      ],
      (t) => 0.22 * (1 - t ** 2) + 0.005,
    );
    sweep(
      g,
      metal,
      [
        [0, top, 0],
        [f * 0.56, top + 0.22, 0],
        [f * 0.97, top + 0.32, 0],
        [f * 1.27, top + 0.04, 0],
      ],
      (t) => 0.265 * (1 - t) + 0.006,
    );
    if (trident) {
      leaf(g, m, [
        [f * 0.3, 2.65, 0.03],
        [f * 0.92, 3.07, 0.25],
        [f * 1.32, 3.96, 0.16],
        [f * 2.02, 4.59, 0.58],
        [f * 1.86, 5.32, 0.24],
        [f * 1.96, 6.95, 0.18],
        [f * 2.17, 8.5, 0.24],
        [f * 2.2, 9.81, 0.008],
      ]);
      leaf(g, m, [
        [f * 0.09, 3.06, 0.014],
        [f * 0.64, 3.71, 0.29],
        [f * 1.02, 4.51, 0.088],
        [f * 0.84, 5.2, 0.013],
      ]);
      leaf(g, m, [
        [f * 1.68, 4.06, 0.03],
        [f * 2.17, 4.6, 0.27],
        [f * 2.74, 4.76, 0.008],
      ]);
      sweep(
        g,
        gold,
        [
          [f * 0.28, 2.57, 0.04],
          [f * 1.08, 3.12, 0],
          [f * 1.5, 3.95, 0],
          [f * 2.36, 4.44, 0],
        ],
        (t) => 0.13 * (1 - t ** 3),
      );
    }
  }
  const tip = trident ? 12.57 : 8.55;
  leaf(g, m, [
    [0, top - 0.2, 0.025],
    [0, top + 0.5, 0.53],
    [0, top + 1.33, 0.3],
    [0, tip - 4.33, 0.51],
    [0, tip - 3.92, 0.71],
    [0, tip - 3.61, 0.4],
    [0, tip - 2.64, 0.58],
    [0, tip - 0.79, 0.31],
    [0, tip, 0.003],
  ]);
  leaf(g, m, [
    [0, bottom + 0.18, 0.01],
    [0, bottom - 0.47, 0.45],
    [0, bottom - 0.98, 0.31],
    [0, bottom - (trident ? 2.68 : 1.53), 0.005],
  ]);
  for (const s of [-1, 1]) {
    sweep(
      g,
      metal,
      [
        [0, top + 0.21, 0.14],
        [s * 0.49, top + 0.87, 0.21],
        [s * 0.36, top + 1.61, 0.18],
        [s * 0.68, top + 2.38, 0],
      ],
      (t) => 0.148 * (1 - t * t),
    );
    sweep(
      g,
      gold,
      [
        [0, bottom + 0.33, 0],
        [s * 0.51, bottom - 0.31, 0],
        [s * 0.38, bottom - 0.86, 0],
        [s * 0.67, bottom - 1.13, 0],
      ],
      (t) => 0.15 * (1 - t),
    );
  }
  for (const y of [top + 0.48, bottom - 0.53]) {
    const plate = mesh(g, metal, new T.OctahedronGeometry(0.65), 0, y);
    plate.scale.set(0.97, 1.44, 0.56);
    for (const s of [-1, 1]) {
      ring(g, gold, 0, y, s * 0.246, 0.218, 0.051, true).rotation.z = 0.785;
      ball(g, core, 0, y, s * 0.34, 0.106, 0.162, 0.066);
    }
  }
  batch(g);
  return g;
}

export function createWeapon(
  maps: Record<string, T.Texture<HTMLImageElement>>,
) {
  const m = thundersteel(maps),
    weapon = new T.Group();
  const blade = stormBlade(m);
  blade.scale.setScalar(WEAPON.tip / 8.55);
  weapon.add(blade);
  weapon.name = "vajra";
  const grip = createWielder({
    weapon,
    edge: m.edge,
    gripAngle: 1.968,
    grip: 0.022,
    trail: {
      base: new T.Vector3(0, 0.14, 0),
      tip: new T.Vector3(0, WEAPON.tip, 0),
      tint: new T.Color(0.45, 1.3, 2.85),
    },
  });
  // Wet cloth is darker with sharper highlights. Save the exact values
  // before entering, including when a player changes character mid-fight.
  let owner: T.Object3D | null;
  const dry = new Map();
  const wielder = {
    attach(player: Human) {
      if (owner === player.root) return;
      this.detach();
      owner = player.root;
      owner.traverse((o) => {
        const m = o.material;
        if (!m || dry.has(m) || !/_(Cloth|Leather|Denim)$/.test(m.name)) return;
        dry.set(m, [m.color.clone(), m.roughness]);
        m.color.multiplyScalar(0.65);
        m.roughness = Math.min(0.36, m.roughness);
      });
      grip.attach(player);
    },
    detach() {
      for (const [m, [color, roughness]] of dry) {
        m.color.copy(color);
        m.roughness = roughness;
      }
      dry.clear();
      owner = null;
      grip.detach();
    },
    swing: grip.swing,
    update: grip.update,
  };
  return { weapon, wielder };
}
