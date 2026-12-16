// Ground-level details in the same streaming blocks as the street props.
// Short clusters leave clearings among the trees. Shore plants follow the
// rendered water plane, which can be metres above the terrain inside a lake.
import { inDistrict } from "./district-layout.ts";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { windMaterial } from "../../render/breeze.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import { CELL, COVER, FOOTPATH, isOpen } from "./geo.ts";
import { coverAt, groundAt } from "./tile.ts";
import { onPier } from "./pier-layout.ts";
import { inGrounds } from "./landmarks.ts";
import { onRails } from "./rail-track.ts";
import { hash } from "./scatter.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { Streets, Tile } from "../../types/open-world.ts";

// Height in metres for each quadrant of the atlas.
const heights = [0.57, 0.71, 1.16, 0.43];
const grass = 0,
  flowers = 1,
  reeds = 2,
  vine = 3;

export function groundPatches(
  tile: Tile,
  streets: Streets,
  x0: number,
  z0: number,
  span: number,
  low: boolean,
) {
  const plants = [],
    stones = [];
  for (let z = z0; z < z0 + span; z += CELL)
    for (let x = x0; x < x0 + span; x += CELL) {
      const i = (x - tile.ox) / CELL,
        j = (z - tile.oz) / CELL;
      const a = tile.cover[coverAt(i, j)],
        b = tile.cover[coverAt(i + 1, j)],
        c = tile.cover[coverAt(i, j + 1)],
        d = tile.cover[coverAt(i + 1, j + 1)];
      const wet =
        Number(a === COVER.lake) +
        Number(b === COVER.lake) +
        Number(c === COVER.lake) +
        Number(d === COVER.lake);
      if (wet === 4) continue;
      const marsh =
        a === COVER.mangrove ||
        b === COVER.mangrove ||
        c === COVER.mangrove ||
        d === COVER.mangrove;
      const dune =
        a === COVER.beach ||
        b === COVER.beach ||
        c === COVER.beach ||
        d === COVER.beach;
      if (!wet && !marsh && !dune && a !== COVER.park && a !== COVER.forest)
        continue;
      const lake =
        wet &&
        tile.lakes.find((l) => x >= l.x0 && x < l.x1 && z >= l.z0 && z < l.z1);
      const level = lake ? lake.y : SEA_LEVEL;
      const seed = hash(x, z, 9421);
      if (!wet && seed < 0.18) continue;
      const centreX = x + 2 + hash(x, z, 1631) * 4,
        centreZ = z + 2 + hash(x, z, 5347) * 4;
      const outcrop = seed > 0.83;
      const count = wet ? 24 : marsh || dune ? 10 : 14;
      for (let k = 0; k < (low ? count / 2 : count); k++) {
        const rand = (s: number) =>
          hash(x, z, Math.imul(k + 1, 0x9e3779b1) ^ s);
        const u = wet
          ? x + rand(1542) * CELL
          : centreX + (rand(1542) - 0.5) * 5.6;
        const v = wet
          ? z + rand(9731) * CELL
          : centreZ + (rand(9731) - 0.5) * 5.6;
        if (
          u < x ||
          v < z ||
          u >= x + CELL ||
          v >= z + CELL ||
          !isOpen(u, v) ||
          onPier(u, v, -0.9) ||
          inDistrict(u, v) ||
          streets.paved(u, v, null, FOOTPATH + 1)
        )
          continue;
        const y = groundAt(tile, u, v),
          height = y - level;
        if (height < -0.38 || (!marsh && inGrounds(u, v, 1))) continue;
        if (onRails(u, v, 0.6)) continue;
        const scale = 0.63 + 0.72 * rand(5873);
        const point = {
          x: u,
          y,
          z: v,
          yaw: rand(7138) * Math.PI * 2,
          tone: rand(3269),
        };
        if (outcrop && k < 3) {
          const width = scale * (dune ? 0.36 : k === 0 ? 1.2 : 0.62);
          stones.push({ ...point, width });
        } else {
          let type = grass;
          if (wet || marsh) type = height < 0.87 || seed > 0.5 ? reeds : grass;
          else if (dune) {
            if (height < 1.15) continue;
            type = seed < 0.55 ? vine : grass;
          } else if (seed > 0.68 && rand(932) < 0.52) type = flowers;
          const h = dune && type === grass ? 0.49 : heights[type];
          plants.push({
            ...point,
            type,
            height: h * scale,
            width: (type === vine ? 1.46 : 1.04) * scale,
          });
        }
      }
    }
  return { plants, stones };
}

/** A tuft of plants, or a stone (which has no type or height). */
type Plant = ReturnType<typeof groundPatches>["plants"][number];

function clump() {
  const plane = new T.PlaneGeometry(1, 1).translate(0, 0.4, 0);
  const { normal, uv } = plane.attributes;
  const flex = [];
  for (let k = 0; k < normal.count; k++) {
    normal.setXYZ(k, 0, 0.94, 0.34);
    flex.push(uv.getY(k) * 0.105);
  }
  plane.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
  return mergeGeometries([plane, plane.clone().rotateY(Math.PI / 2)]);
}

export function createGroundCover(
  atlas: T.Texture,
  streets: Streets,
  low: boolean,
) {
  const blades = clump(),
    rock = new T.IcosahedronGeometry(0.5, 0);
  const leaves = new T.MeshLambertMaterial({
    map: atlas,
    side: T.DoubleSide,
    alphaTest: 0.35,
  });
  // Store the quadrant and value in the instance colour, keeping one draw
  // per block for all four species. Both faces of a blade receive skylight.
  leaves.onBeforeCompile = (shader) => {
    shader.vertexShader = patchShader(shader.vertexShader, [
      "#include <color_vertex>",
      `
      #include <color_vertex>
      vMapUv=(vMapUv+instanceColor.xy)*.5;
      vColor.rgb=vec3(instanceColor.z);`,
    ]);
    shader.fragmentShader = patchShader(shader.fragmentShader, [
      "#include <normal_fragment_begin>",
      `
      #include <normal_fragment_begin>
      normal*=faceDirection;`,
    ]);
  };
  windMaterial(leaves);
  const stone = new T.MeshStandardMaterial({ roughness: 1 });
  const matrix = new T.Matrix4(),
    size = new T.Vector3(),
    colour = new T.Color();
  return (tile: Tile, x: number, z: number, span: number) => {
    const { plants, stones } = groundPatches(tile, streets, x, z, span, low);
    const meshes = [];
    for (const list of [plants, stones]) {
      if (!list.length) continue;
      const green = list === plants;
      const mesh = new T.InstancedMesh(
        green ? blades : rock,
        green ? leaves : stone,
        list.length,
      );
      mesh.name = green ? "Ground plants" : "Basalt";
      (list as Plant[]).forEach((p, i) => {
        if (green) {
          size.set(p.width, p.height, p.width);
          colour.setRGB(
            p.type % 2,
            1 - Math.floor(p.type / 2),
            0.5 + 0.49 * p.tone,
          );
        } else {
          size.set(p.width, p.width * 0.48, p.width * (0.54 + 0.36 * p.tone));
          colour
            .setHex(p.tone < 0.5 ? 0x665e52 : 0x484340)
            .multiplyScalar(0.75 + p.tone * 0.54);
        }
        matrix
          .makeRotationY(p.yaw)
          .scale(size)
          .setPosition(p.x - tile.ox, p.y, p.z - tile.oz);
        // Shear the bases along both local axes so neither end of a
        // grass card hangs in the air on steep slopes.
        if (green) {
          const e = matrix.elements;
          for (const n of [0, 8]) {
            const a = e[n] * 0.5,
              b = e[n + 2] * 0.5;
            e[n + 1] =
              groundAt(tile, p.x + a, p.z + b) -
              groundAt(tile, p.x - a, p.z - b);
          }
        }
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, colour);
      });
      mesh.receiveShadow = true;
      mesh.castShadow = !green;
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 0.2;
      meshes.push(mesh);
    }
    return meshes;
  };
}
