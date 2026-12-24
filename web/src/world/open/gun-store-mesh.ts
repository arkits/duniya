import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { patchShader } from "../../render/patch-shader.ts";
import type { Tile } from "../../types/open-world.ts";
import { STORE_NAME } from "./gun-stores.ts";

const BRIGHT = 1.15; // the tube lights against the street outside

/** `evening` 0 by day .. 1 once the street lamps are on. */
export async function loadGunStores(
  url: string,
  evening: T.IUniform<number> = { value: 0 },
) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const model = (name: string) =>
    scene.getObjectByName(name) as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
  const outside = model("Exterior"),
    inside = model("Interior"),
    glass = model("Glass"),
    far = model("Distant"),
    blades = model("FanBlades");
  const atlas = outside.material.map!,
    baked = inside.material.emissiveMap!;
  atlas.anisotropy = 8;
  // After dark lamps on the cornice wash down over the signboard.
  outside.material.onBeforeCompile = (shader) => {
    shader.uniforms.evening = evening;
    shader.vertexShader = patchShader(
      shader.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vBoard;"],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBoard=vec3(position.xy,step(4.5,position.z));",
      ],
    );
    shader.fragmentShader = patchShader(
      shader.fragmentShader,
      [
        "#include <common>",
        "#include <common>\nuniform float evening;varying vec3 vBoard;",
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if(evening>0.){
          float down=4.5-vBoard.y,pool=.72+.28*cos(vBoard.x*3.63);
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.8,.52)*evening*vBoard.z
            *step(0.,down)*pool*(1.25*exp(-down*.55)*smoothstep(2.1,1.5,down)+.1);
        }`,
      ],
    );
  };
  outside.material.customProgramCacheKey = () => "gun store";
  // The sun and sky never reach the shop floor: its lamps are baked in.
  const lit = new T.MeshBasicMaterial({
    name: "Shop floor",
    map: atlas,
    lightMap: baked,
    lightMapIntensity: Math.PI * BRIGHT,
  });
  glass.material.depthWrite = false;
  const fan = new T.Mesh(
    blades.geometry,
    new T.MeshBasicMaterial({ map: atlas, color: 0x9a9080 }),
  );
  fan.name = "Fan";
  return {
    textures: [atlas, baked],
    /** The ceiling fan's blades, for whoever turns them. */
    fan,
    add(group: T.Group, tile: Tile, fine: boolean) {
      const s = tile.armoury;
      if (!s) return;
      const place = new T.Matrix4()
        .makeRotationY(s.yaw)
        .setPosition(s.x - tile.ox, s.y, s.z - tile.oz);
      const parts: [T.BufferGeometry, T.Material, string][] = fine
        ? [
            [outside.geometry, outside.material, STORE_NAME],
            [inside.geometry, lit, "Shop floor"],
            [glass.geometry, glass.material, "Shop glass"],
          ]
        : [[far.geometry, outside.material, STORE_NAME]];
      // The tile owns the instance buffers. The model is shared by them all.
      for (const [geometry, material, name] of parts) {
        const mesh = new T.InstancedMesh(geometry, material, 1);
        mesh.name = name;
        mesh.setMatrixAt(0, place);
        mesh.castShadow = fine && material === outside.material;
        mesh.receiveShadow = material === outside.material;
        group.add(mesh);
      }
    },
  };
}
