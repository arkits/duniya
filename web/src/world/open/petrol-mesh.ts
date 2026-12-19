import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Box, Tile } from "../../types/open-world.ts";
import { createPumpFire } from "./petrol.ts";

export async function loadPetrolPumps(url: string) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const model = (name: string) =>
    scene.getObjectByName(name) as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
  const near = model("Forecourt"),
    far = model("Distant"),
    burnt = model("Burnt");
  // Only the detailed model shows damage. Track it until its tile retires.
  const visible = new Map<T.InstancedMesh, Box>();
  const detail = (damaged: boolean) => (damaged ? burnt : near).geometry;
  const fire = createPumpFire((p, damaged) => {
    for (const [mesh, plot] of visible)
      if (plot === p) mesh.geometry = detail(damaged);
  });
  const material = near.material;
  const atlas = material.map!;
  atlas.anisotropy = 8;
  material.emissiveMap = atlas;
  material.emissive.setRGB(0.12, 0.12, 0.12);
  return {
    atlas,
    fire,
    add(group: T.Group, tile: Tile, fine: boolean) {
      const p = tile.petrol;
      if (!p) return;
      // The tile owns the instance buffer. Both levels share the loaded model
      // across tiles, including when a tile is retired and streamed back in.
      const mesh = new T.InstancedMesh(
        fine ? detail(fire.burnt(p)) : far.geometry,
        material,
        1,
      );
      mesh.name = "Bhar Lo Petroleum";
      mesh.setMatrixAt(
        0,
        new T.Matrix4()
          .makeRotationY(p.yaw)
          .setPosition(p.x - tile.ox, p.y, p.z - tile.oz),
      );
      mesh.castShadow = fine;
      mesh.receiveShadow = true;
      if (fine) {
        visible.set(mesh, p);
        mesh.addEventListener("dispose", () => visible.delete(mesh));
      }
      group.add(mesh);
    },
  };
}
