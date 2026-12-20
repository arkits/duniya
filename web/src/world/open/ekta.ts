// Sandstone galleries, lake crossing and visitor entrance. The plinth
// and gate occupy different tiles, with a common level over the water.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Tile } from "../../types/open-world.ts";
import { GLASS, LAMP, PAVING, STONE, type Workshop } from "./heritage.ts";
import { baseHeight, ekta, gate, seam, steps } from "./ekta-layout.ts";

const pink = 0xcc8366,
  cream = 0xf1d4aa,
  red = 0x963f2b,
  ochre = 0xd88641,
  dark = 0x303739,
  glass = 0x225056,
  gold = 0xeab758,
  white = 0xffedc2;
export async function loadEkta(url: string) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const model = (name: string) =>
    scene.getObjectByName(name) as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
  const figure = model("Statesman"),
    sign = model("Inscription");
  const textures = [figure.material.map!, sign.material.map!];
  for (const texture of textures) texture.anisotropy = 8;
  return {
    textures,
    add(group: T.Group, tile: Tile) {
      function add(
        source: typeof figure,
        x: number,
        y: number,
        z: number,
        scale = 1,
      ) {
        const mesh = new T.InstancedMesh(source.geometry, source.material, 1);
        mesh.name = source.name;
        mesh.setMatrixAt(
          0,
          new T.Matrix4()
            .makeScale(scale, scale, scale)
            .setPosition(x - tile.ox, y, z - tile.oz),
        );
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const site of tile.landmarks) {
        if (site.id === ekta.id) {
          add(figure, ekta.x, ekta.y + baseHeight, ekta.z);
          add(sign, ekta.x, ekta.y + 13.35, ekta.z + 39.54, 1.2);
        } else if (site.id === gate.id)
          add(sign, gate.x, gate.y + 6.47, gate.z + 1.61);
      }
    },
  };
}

function garden(
  w: Workshop,
  x: number,
  z: number,
  width: number,
  depth: number,
) {
  const { box, ring } = w;
  box(x, 0.36, z, width, 0.72, depth, pink, STONE);
  box(x, 0.74, z, width + 0.2, 0.14, depth + 0.2, cream);
  box(x, 0.86, z, width - 0.4, 0.15, depth - 0.4, 0x52763b);
  for (let i = -1; i <= 1; i++) {
    const u = x + i * width * 0.29;
    ring(u, 0.86, z, 0.9, 1.18, 0x365936, 1.23, 0, 10);
    ring(u, 2.04, z, 1.23, 0.85, 0x68813e, 0.52, 0, 10);
    if (w.fine)
      for (let k = -3; k <= 3; k++)
        ring(
          u + k * 0.44,
          0.9,
          z + depth * 0.34,
          0.25,
          0.36,
          k % 2 ? 0xf29223 : 0xd45034,
          0.31,
          0,
          6,
        );
  }
}
function crossing(w: Workshop, start: number, end: number, origin: number) {
  const { box, ring, fine } = w,
    mid = (start + end) / 2 - origin,
    length = end - start;
  box(0, -0.61, mid, 14, 1.22, length, cream, PAVING);
  box(0, 0.008, mid, 4, 0.02, length, red, PAVING);
  for (const s of [-1, 1]) {
    box(s * 2.32, 0.01, mid, 0.15, 0.025, length, ochre);
    box(s * 6.83, 0.14, mid, 0.34, 0.28, length, pink);
    for (const y of [0.58, 1.14])
      box(s * 6.83, y, mid, 0.16, 0.12, length, dark);
    box(s * 6.83, -0.49, mid, 0.4, 0.76, length, red);
    for (let v = start; v < end; v += fine ? 2 : 6)
      box(s * 6.83, 0.68, v - origin, 0.14, 1, 0.14, dark);
    for (let v = 76; v < 292; v += 18) {
      if (v < start || v >= end) continue;
      const z = v - origin;
      box(s * 4, -5, z, 1.65, 8, 2.2, pink, STONE);
      box(s * 4, -1.49, z, 3.5, 1.32, 2.45, cream);
      ring(s * 6.75, 0.17, z, 0.16, 4.3, dark, 0.084, 0, 8);
      ring(s * 6.75, 4.47, z, 0.23, 0.72, white, 0.33, LAMP, 8);
      ring(s * 6.75, 5.19, z, 0.45, 0.28, red, 0.06, 0, 8);
      box(
        s * 6.75,
        3.17,
        z,
        0.065,
        2.35,
        1.05,
        v % 36 === 4 ? ochre : 0x14695b,
      );
      if (fine) box(s * 6.75, 2.21, z, 0.071, 0.1, 1.07, cream);
    }
  }
}

export function memorial(w: Workshop) {
  const { box, ring, fine, later } = w;
  box(0, -4, 2, 132, 8, 136, pink, STONE);
  box(0, -0.24, 2, 132.2, 0.48, 136.2, cream, PAVING);
  box(0, 0.006, 63, 7, 0.02, 14, red, PAVING);
  box(0, 0.53, -65.8, 132, 1.06, 0.4, pink);
  for (const s of [-1, 1]) {
    box(s * 65.8, 0.53, 2, 0.4, 1.06, 136, pink);
    box(s * 36.5, 0.53, 69.8, 59, 1.06, 0.4, pink);
    for (const v of [-44, 49]) garden(w, s * 44, v, 23, 7);
  }
  // The museum rises in receding galleries. Vertical blades frame the
  // shadowed glazing on all four sides of the central drum.
  box(0, 12, 0, 64, 24, 64, red, STONE);
  for (const s of [-1, 1]) {
    box(s * 37, 9, 0, 10, 18, 56, glass, GLASS);
    box(s * 37, 18.2, 0, 11, 0.85, 57, cream);
    box(s * 20, 8, 36, 21, 16, 8, glass, GLASS);
    box(s * 20, 16.35, 36, 22, 1, 9, cream);
    for (let k = -27; k <= 27; k += 3)
      box(s * 42, 9, k, 1.5, 18, 0.86, pink, STONE);
    for (let k = 10; k <= 30; k += 2.5)
      box(s * k, 8, 40, 1, 16, 1.48, pink, STONE);
    box(s * 9.5, 4, 44, 1, 8, 24, pink, STONE);
    box(s * 9.5, 8.05, 44, 1.2, 0.24, 24, cream);
    box(s * 8, 10, 36, 1, 6, 1, cream, STONE);
  }
  box(0, steps.rise / 2, 36, 18, steps.rise, 8, pink, PAVING);
  box(0, 9.7, 32.12, 15, 5, 0.35, glass, GLASS);
  for (let i = -7; i <= 7; i++) box(i, 9.7, 32.34, 0.09, 5, 0.14, gold);
  box(0, 13.35, 35, 21, 2.7, 9, red);
  box(0, 14.85, 35, 22, 0.42, 10, cream);
  for (let i = 0; i < steps.count; i++) {
    const d = (steps.foot - steps.top) / steps.count,
      y = ((i + 1) * steps.rise) / steps.count;
    box(
      0,
      y / 2,
      steps.foot - (i + 0.5) * d,
      18,
      y,
      d,
      i % 2 ? cream : 0xe6c599,
      STONE,
    );
  }
  for (const [y, r, h, top, c] of [
    [19, 43, 6, 39, pink],
    [25, 40, 1.3, 40, cream],
    [26.3, 38, 15, 33, pink],
    [41.3, 34, 1, 34, cream],
    [42.3, 32, 11, 29, red],
    [53.3, 30, 2.2, 30, cream],
    [55.5, 29, 2.5, 28, red],
  ]) {
    ring(0, y, 0, r, h, c, top, STONE, 12);
  }
  later(() => {
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) * Math.PI) / 6;
      for (const [y, r, h, width] of [
        [33, 35.2, 12, 16],
        [47, 30.3, 8, 14],
      ]) {
        box(r * Math.sin(a), y, r * Math.cos(a), width, h, 1.7, dark, GLASS, a);
        for (let k = -3; k <= 3; k++) {
          const x = (k * width) / 7;
          box(
            (r + 1) * Math.sin(a) + x * Math.cos(a),
            y,
            (r + 1) * Math.cos(a) - x * Math.sin(a),
            0.74,
            h + 1,
            2.1,
            pink,
            STONE,
            a,
          );
        }
      }
    }
  });
  if (fine)
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++)
        box(s * (13 + i * 5), 0.02, 58, 0.24, 0.034, 21, red);
  later(() => crossing(w, 70, seam, 0));
}

export function lakeGate(w: Workshop) {
  const { box, ring, later } = w;
  box(0, -3.5, -13, 64, 7, 70, pink, STONE);
  box(0, -0.21, -13, 64.1, 0.42, 70, cream, PAVING);
  box(0, 0.008, -13, 4, 0.02, 70, red, PAVING);
  for (const s of [-1, 1]) {
    box(s * 19.5, 0.53, -47.8, 25, 1.06, 0.4, pink);
    box(s * 31.8, 0.53, -13, 0.4, 1.06, 70, pink);
    garden(w, s * 21, -25, 12, 5);
    garden(w, s * 11, 13, 11, 3);
    // Glazed ticket counter with a projecting sunshade.
    box(s * 14, 0.62, 0, 8, 1.24, 5, red, STONE);
    box(s * 14, 2.34, 0, 7.9, 2.22, 4.85, glass, GLASS);
    for (let k = -4; k <= 4; k++)
      box(s * (14 + k), 2.34, 2.46, 0.12, 2.25, 0.19, gold);
    box(s * 14, 1.2, 2.64, 8, 0.19, 0.83, cream);
    box(s * 14, 3.78, 0, 10, 0.7, 7, pink, STONE);
    box(s * 14, 4.24, 0, 10.6, 0.22, 7.6, red);
    for (const x of [2, 4, 6]) {
      ring(s * x, 0, 5, 0.16, 1, dark, 0.14, 0, 10);
      ring(s * x, 0.77, 5, 0.162, 0.12, gold, 0.162, 0, 10);
    }
    box(s * 7.6, 3, 0, 1.8, 6, 3, pink, STONE);
    for (const y of [0.33, 4.85, 5.27])
      box(s * 7.6, y, 0, 2.1, 0.43, 3.46, red);
    for (let i = -2; i <= 2; i++)
      box(s * 7.6 + i * 0.32, 2.57, 1.52, 0.15, 3.98, 0.1, cream);
    ring(s * 7.6, 8, 0, 0.67, 1.22, gold, 0.05, 0, 12);
  }
  box(0, 6.47, 0, 18, 2.56, 3.18, red, STONE);
  box(0, 7.91, 0, 20, 0.4, 4.3, cream);
  box(0, 8.18, 0, 19, 0.18, 4, ochre);
  for (let i = -8; i <= 8; i++) box(i, 7.56, 1.78, 0.26, 0.38, 0.52, gold);
  later(() => crossing(w, seam, 292, 340));
}
