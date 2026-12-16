import * as T from "three";
import { AVENUES, ROWS } from "../../web/src/world/fort-plan.ts";

// Curl the edge of each leaf up from the gutter. Vary the silhouette, midrib
// and dry tip in geometry so even the small leaves catch low sunlight.
export function addFortLeaves(scene) {
  let state = 193317;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const palette = [
    0x986023, 0x72442c, 0x866233, 0xc68a32, 0xc18a49, 0x6d6c31, 0x635038,
    0x655a24,
  ];
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.78,
  });
  for (const avenue of AVENUES) {
    const pos = [],
      rgb = [],
      index = [];
    function leaf(x, z) {
      const base = pos.length / 3,
        a = rand() * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a),
        l = 0.048 + 0.11 * rand(),
        w = l * (0.13 + 0.16 * rand());
      const curl = 0.005 + rand() * 0.025,
        tip = rand() * 0.013;
      const color = new T.Color(palette[Math.floor(rand() * palette.length)]);
      const bends = [0.025, 0.93, 1, 0.66, 0.23, 0.015];
      for (let i = 0; i < bends.length; i++) {
        const f = i / (bends.length - 1),
          u = l * (f - 0.5);
        for (let k = -1; k <= 1; k++) {
          const v =
            w * bends[i] * k * (0.72 + 0.36 * rand()) +
            w * 0.18 * Math.sin(3.4 * f);
          const h =
            0.002 +
            (k === 0 ? 0.001 : curl * bends[i] * (0.47 + 0.48 * rand())) +
            tip * (f - 0.3) ** 2;
          pos.push(x + c * u - s * v, h, z + s * u + c * v);
          const light =
            (k === 0 ? 1.18 : 0.52 + rand() * 0.45) * (1 - 0.43 * f * f);
          rgb.push(color.r * light, color.g * light, color.b * light);
          if (i > 0 && k > -1) {
            const j = base + 3 * i + k + 1;
            index.push(j - 4, j - 3, j - 1, j - 1, j - 3, j);
          }
        }
      }
    }
    // world.js has an eight-metre half carriageway and 84 m cross streets.
    for (const block of ROWS) {
      for (const side of [-1, 1]) {
        for (let pile = 0; pile < 17; pile++) {
          const z = block * 84 + 10 + rand() * 64;
          const drift = rand() ** 3 * 2.65;
          const count = 4 + Math.floor(15 * rand());
          for (let i = 0; i < count; i++) {
            const offset = 7.8 - drift - rand() ** 3 * 2.9;
            leaf(avenue + side * offset, z + (rand() - 0.5) * 3.8);
          }
        }
        for (let i = 0; i < 28; i++)
          leaf(avenue + side * rand() * 7.6, block * 84 + 9 + rand() * 66);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.name = "Gutter leaves";
    mesh.castShadow = true;
    scene.add(mesh);
  }
}
