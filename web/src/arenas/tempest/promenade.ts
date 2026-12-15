import * as T from "three";
import { batch, mesh, ring, ball, sweep, patch } from "../temple/sculpt.ts";
import { RINGS, zToAngle, polar } from "./layout.ts";
import { rng } from "./noise.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { Storm } from "../../types/shaders.ts";

// Ironwork, fire posts and wind-bent palms picked out by the low streetlights.
export function promenadeDetails(
  parent: T.Group,
  maps: Record<string, T.Texture<HTMLImageElement>>,
  U: Storm,
) {
  const g = new T.Group();
  parent.add(g);
  const rand = rng(781);
  const iron = new T.MeshStandardMaterial({
    color: 0x44494b,
    metalness: 0.57,
    roughness: 0.43,
  });
  const red = new T.MeshStandardMaterial({
    color: 0x98332a,
    emissive: 0x281310,
    roughness: 0.43,
  });
  const bark = new T.MeshStandardMaterial({
    map: maps.seawall,
    color: 0x736550,
  });
  const leaves = new T.MeshStandardMaterial({
    color: 0x243529,
    roughness: 0.49,
    side: T.DoubleSide,
  });
  leaves.onBeforeCompile = (s) => {
    s.uniforms.windTime = U.time;
    s.vertexShader =
      "uniform float windTime;\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `
 #include <begin_vertex>
 float force=sin(windTime*3.+position.z*1.2)+.51*cos(position.x*2.+windTime*4.);
 transformed.x+=force*.39*uv.x;
 transformed.y+=.17*force*uv.x;`,
      ]);
  };
  for (const z of [-18, -63, 29]) {
    const { x } = polar(RINGS.wall + 1.04, zToAngle(z));
    mesh(g, red, new T.CylinderGeometry(0.175, 0.21, 1.01, 15), x, 0.508, z);
    ball(g, red, x, 1.01, z, 0.225, 0.17, 0.225);
    mesh(g, iron, new T.CylinderGeometry(0.086, 0.09, 0.13, 6), x, 1.2, z);
    for (const h of [0.06, 0.16, 0.91, 1.02])
      ring(g, iron, x, h, z, 0.223, 0.034);
    for (const sign of [-1, 1]) {
      mesh(
        g,
        red,
        new T.CylinderGeometry(0.125, 0.125, 0.186, 16),
        x + sign * 0.216,
        0.7,
        z,
      ).rotation.z = 1.57;
      mesh(
        g,
        iron,
        new T.CylinderGeometry(0.144, 0.144, 0.081, 12),
        x + sign * 0.321,
        0.7,
        z,
      ).rotation.z = 1.57;
    }
  }
  const kerb = RINGS.walk - 0.24;
  for (let z = -142; z < 56; z += 2.8) {
    const p = polar(kerb, zToAngle(z));
    mesh(
      g,
      iron,
      new T.CylinderGeometry(0.048, 0.074, 1.03, 7),
      p.x,
      0.518,
      p.z,
    );
    ball(g, iron, p.x, 1.04, p.z, 0.092);
  }
  for (const h of [0.32, 0.92])
    sweep(
      g,
      iron,
      Array.from({ length: 75 }, (_, i) => {
        const p = polar(kerb, zToAngle(i * 2.7 - 142));
        return [p.x, h, p.z];
      }),
      () => 0.04,
      78,
      6,
    );
  for (let i = 0; i < 17; i++) {
    const a = zToAngle(24 - i * 14);
    const { x, z } = polar(RINGS.road + 0.7 + rand() * 3, a);
    const height = 8 + rand() * 6.3;
    sweep(
      g,
      bark,
      [
        [x, 0, z],
        [x + 0.4, height * 0.47, z],
        [x - 0.87, height, z],
      ],
      (t) => 0.31 - 0.16 * t,
      12,
      8,
    );
    for (let j = 0; j < 14; j++) {
      const dir = 2.4 * j,
        l = 3.2 + rand() * 2.5,
        fall = 2.6 + rand() * 3.4;
      mesh(
        g,
        leaves,
        patch(19, 2, (u, v) => {
          const w =
            (v - 0.5) *
            1.5 *
            Math.sin(Math.PI * u) ** 0.6 *
            (0.71 + 0.29 * Math.cos(u * 58));
          return [
            x - 0.87 + Math.cos(dir) * l * u - Math.sin(dir) * w - 1.7 * u * u,
            height + 3.5 * u - fall * u * u - Math.abs(w) * 0.58,
            z + Math.sin(dir) * l * u + Math.cos(dir) * w,
          ];
        }),
      );
    }
  }
  batch(g);
}
