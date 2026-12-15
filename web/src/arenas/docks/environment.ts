import * as T from "three";
import { batch, mesh, ring, sweep } from "../temple/sculpt.ts";
import { rng } from "../temple/layout.ts";
import { haze, createMist } from "../temple/vfx.ts";
import { glowTexture } from "../temple/textures.ts";
import { YARD } from "./fight.ts";

export async function textures() {
  const loader = new T.TextureLoader();
  const maps: Record<string, T.Texture<HTMLImageElement>> = {};
  await Promise.all(
    ["face", "regalia", "port", "sky", "silk", "vortex", "metal"].map(
      async (key) => {
        const dir = key === "metal" ? "temple" : "docks";
        const map = await loader.loadAsync(
          "/arenas/" + dir + "/" + key + ".webp",
        );
        if (key === "regalia") {
          const c = document.createElement("canvas");
          c.width = c.height = map.image.width;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(map.image, 0, 0);
          const image = ctx.getImageData(0, 0, c.width, c.height),
            p = image.data;
          for (let i = 0; i < p.length; i += 4)
            p[i + 3] = (Math.max(p[i], p[i + 1], p[i + 2]) - 8) * 32;
          ctx.putImageData(image, 0, 0);
          (map as T.Texture<any>).image = c;
        }
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        if (key === "metal" || key === "silk")
          map.wrapS = map.wrapT = T.RepeatWrapping;
        maps[key] = map;
      },
    ),
  );
  return maps;
}

const V = T.Vector3;
function box(
  parent: T.Group,
  mat: T.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return mesh(parent, mat, new T.BoxGeometry(w, h, d), x, y, z);
}
function strut(
  parent: T.Group,
  m: T.MeshStandardMaterial,
  a: number[],
  b: number[],
  w: number,
) {
  const p = new V(...a),
    q = new V(...b);
  const beam = box(
    parent,
    m,
    ...p.clone().lerp(q, 0.5).toArray(),
    w,
    p.distanceTo(q),
    w,
  );
  beam.quaternion.setFromUnitVectors(new V(0, 1, 0), q.sub(p).normalize());
}

function cargo(
  map: T.Texture<HTMLImageElement>,
  tint: number,
  rail: T.MeshStandardMaterial,
) {
  const g = new T.Group();
  const paint = new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.12,
    color: tint,
    roughness: 0.66,
  });
  const frame = new T.MeshStandardMaterial({ color: tint, roughness: 0.74 });
  frame.color.multiplyScalar(0.08);
  paint.color.multiplyScalar(1.66);
  box(g, frame, 0, 1.3, 0, 6, 2.58, 2.4);
  for (const s of [-1, 1]) {
    mesh(g, paint, new T.PlaneGeometry(6, 2.58), 0, 1.3, s * 1.21).rotation.y =
      s === 1 ? 0 : Math.PI;
    for (const y of [0.06, 2.54]) box(g, frame, 0, y, s * 1.21, 6, 0.1, 0.072);
    for (const z of [-1.18, 0, 1.18])
      box(g, frame, s * 3, 1.3, z, 0.13, 2.59, 0.09);
    for (const z of [-0.91, -0.28, 0.28, 0.91]) {
      box(g, rail, s * 3.08, 1.3, z, 0.039, 2.53, 0.038);
      for (const y of [0.17, 0.74, 1.55, 2.4])
        box(g, frame, s * 3.08, y, z, 0.077, 0.096, 0.08);
      box(g, rail, s * 3.094, 0.72, z + 0.09, 0.03, 0.045, 0.21);
    }
    for (let j = 0; j < 7; j++)
      box(g, frame, s * 3, 0.24 + j * 0.34, 0, 0.061, 0.18, 2.24);
  }
  batch(g);
  return g;
}

function yard(parent: T.Group, map: T.Texture<HTMLImageElement>) {
  const rand = rng(81);
  const rail = new T.MeshStandardMaterial({ color: 0x868186, metalness: 0.28 });
  const colors = [0xb6cffc, 0xfb6851, 0x8eb5a8, 0xd64a46, 0x6591c4];
  const containers = colors.map((c) => cargo(map, c, rail));
  const matrices = colors.map((): T.Matrix4[] => []);
  const transform = new T.Object3D();
  function stack(x: number, z: number, rows: number, side = false) {
    for (let row = 0; row < rows; row++) {
      transform.position.set(x + rand() * 0.04, 2.6 * row, z);
      transform.rotation.y = (side ? Math.PI / 2 : 0) + (rand() - 0.5) * 0.011;
      transform.updateMatrix();
      matrices[Math.floor(rand() * colors.length)].push(
        transform.matrix.clone(),
      );
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      stack(
        s * (YARD.basinHalf + 1.22 + (i === 1 ? 1.42 : i === 0 ? 0.26 : 0)),
        -10 + 6.09 * i,
        i === 0 || i === 2 ? 2 : 3,
        true,
      );
      stack(s * 13.75, -10 + 6.09 * i, 3, true);
    }
    for (let i = -1; i <= 1; i++) stack(i * 6.1, s < 0 ? -14.24 : 15.25, 2);
    for (let i = -4; i <= 4; i++)
      stack(i * 6.1, s * 20, 2 + Math.floor(rand() * 3));
  }
  const stacks = new T.Group();
  parent.add(stacks);
  for (const [i, template] of containers.entries()) {
    for (const part of template.children) {
      part.updateMatrix();
      const group = new T.InstancedMesh(
        part.geometry,
        part.material,
        matrices[i].length,
      );
      matrices[i].forEach((matrix, j) =>
        group.setMatrixAt(j, matrix.clone().multiply(part.matrix)),
      );
      stacks.add(group);
    }
  }

  const wood = new T.MeshStandardMaterial({ color: 0x524139 });
  const drum = new T.MeshStandardMaterial({ color: 0x383848, roughness: 0.42 });
  for (const s of [-1, 1]) {
    for (const z of [-11.8, 12.8]) {
      const x = 8.27 * s;
      box(parent, wood, x, 0.59, z, 1.17, 1.18, 1.16);
      for (const d of [-1, 1]) {
        strut(
          parent,
          rail,
          [x - 0.54, 0.09, z + d * 0.59],
          [x + 0.54, 1.1, z + d * 0.59],
          0.086,
        );
        for (const y of [0.1, 1.09])
          box(parent, rail, x, y, z + d * 0.59, 1.2, 0.085, 0.05);
      }
      for (let i = 0; i < 2; i++) {
        const dz = z - Math.sign(z) * (1 + i * 0.64);
        mesh(
          parent,
          i ? drum : wood,
          new T.CylinderGeometry(0.3, 0.3, 0.91, 22),
          x,
          0.47,
          dz,
        );
        for (const y of [0.08, 0.38, 0.67, 0.92])
          ring(parent, rail, x, y, dz, 0.303, 0.017);
      }
    }
  }
  batch(parent);
}

function crane(
  parent: T.Group,
  s: number,
  z: number,
  scale: number,
  iron: T.MeshStandardMaterial,
  steel: T.MeshStandardMaterial,
) {
  const g = new T.Group();
  g.position.set(19.5 * s, 0, z);
  g.scale.set(-s * scale, scale, scale);
  parent.add(g);
  const beam = (a: number[], b: number[], w = 0.16, m = iron) =>
    strut(g, m, a, b, w);
  for (const d of [-1, 1]) {
    for (const x of [-3, 3])
      beam([x, 0, d * 2.9], [x * 0.54, 14, d * 1.3], 0.42);
    beam([-3, 1, d * 2.6], [2, 12, d * 1.5], 0.23);
    beam([-3, 13, d * 1.4], [0, 20, 0], 0.26);
    beam([0, 20, 0], [3, 13, d * 1.4], 0.2);
    beam([-4, 14, d * 1.4], [0, 20, 0], 0.05, steel);
    beam([0, 20, 0], [15, 21, d * 0.62], 0.048, steel);
    for (const h of [0, 1.1])
      beam([2, 13 + h, d * 0.68], [16, 20.5 + h, d * 0.68], 0.16);
    for (let i = 0; i < 16; i++) {
      const node = (j: number) => [
        2 + j * 0.875,
        13 + j * 0.469 + (j % 2) * 1.1,
        d * 0.68,
      ];
      beam(node(i), node(i + 1), 0.098, steel);
      beam(
        node(i),
        node(i).map((v, k) => (k === 2 ? -v : v)),
        0.085,
      );
    }
    beam([12.8 + d * 0.13, 19.2, 0], [12.8 + d * 0.13, 14.25, 0], 0.043, steel);
  }
  box(g, iron, 0, 12.5, 0, 7, 0.42, 4.4);
  box(g, steel, -2.3, 13.6, 0, 4, 2, 3.6);
  box(g, iron, 1.6, 13.78, 0, 2.15, 2.6, 3);
  box(g, steel, 1.7, 14.14, 0, 2.16, 1, 3.02);
  box(g, iron, 0, 20, 0, 1.24, 0.56, 1.14);
  for (let i = 0; i <= 20; i++)
    box(g, iron, -3.5 + 0.35 * i, 13.1, 2.2, 0.038, 0.96, 0.038);
  box(g, iron, 0, 13.57, 2.2, 7, 0.046, 0.05);
  box(g, steel, 12.8, 14.14, 0, 0.45, 0.64, 0.51);
  sweep(
    g,
    iron,
    [
      [12.8, 13.95, 0],
      [12.8, 13.55, 0],
      [13.01, 13.25, 0],
      [12.8, 13.07, 0],
      [12.6, 13.26, 0],
    ],
    (t) => 0.079 * (1 - t ** 4),
  );
  batch(g);
  const light = haze(g, glowTexture(), new T.Color(4, 0.18, 0.05), 0.68, 0.85);
  light.position.set(0, 20.39, 0);
  return light;
}

export function environment(
  group: T.Group,
  maps: Record<string, T.Texture<HTMLImageElement>>,
) {
  const port = new T.Group();
  group.add(port);
  yard(port, maps.port);
  const iron = new T.MeshStandardMaterial({
      color: 0x48363a,
      fog: false,
      emissive: 0x292e40,
    }),
    steel = new T.MeshStandardMaterial({
      color: 0x263447,
      fog: false,
      emissive: 0x21293b,
    });
  const lights: T.Sprite[] = [];
  for (const s of [-1, 1]) {
    lights.push(
      crane(port, s, -21, 1.06, iron, steel),
      crane(port, s, 24, 1.22, iron, steel),
    );
  }
  // A cylindrical panorama keeps the horizon level over the entire orbit.
  const skyMap = maps.sky.clone();
  skyMap.wrapS = T.MirroredRepeatWrapping;
  skyMap.repeat.x = 4;
  const sky = new T.Mesh(
    new T.CylinderGeometry(88, 88, 81, 80, 1, true),
    new T.MeshBasicMaterial({ map: skyMap, side: T.BackSide, fog: false }),
  );
  sky.material.color.setRGB(1.45, 1.61, 1.95);
  sky.position.y = 34;
  group.add(sky);
  const mist = createMist(19, 28, 0.25, 0);
  mist.mesh.material.uniforms.tint.value.setRGB(0.43, 0.37, 0.62);
  group.add(mist.mesh);
  const env = maps.sky.clone();
  env.mapping = T.EquirectangularReflectionMapping;
  const fill = new T.HemisphereLight(0xd9e5ff, 0x897e99, 1.36);
  const rim = new T.DirectionalLight(0xc1cfff, 2.65);
  rim.position.set(1, 6, -6);
  const key = new T.SpotLight(0xefeaff, 146, 16, 0.62, 0.87);
  key.position.set(-3, 7, 6);
  key.target.position.set(0, 3, 0);
  group.add(fill, rim, rim.target, key, key.target);
  return {
    env,
    update(t: number) {
      mist.update(t);
      lights.forEach(
        (l, i) =>
          (l.material.opacity =
            0.32 + 0.67 * Math.max(0, Math.sin(3 * t + i)) ** 8),
      );
    },
  };
}
