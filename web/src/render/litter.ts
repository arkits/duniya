import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BOTTLE,
  CAN,
  CUP,
  SACK,
  scatterLitter,
  type LitterPiece,
} from "../world/litter.ts";
import type { OpenWorld } from "../types/open-world.ts";
import type { XZ } from "../types/vehicles.ts";
import { patchShader } from "./patch-shader.ts";

// Width in metres, including the empty margin in each square of the sheet.
const widths = [
  0.22, 0.22, 0.14, 0.12, 0.39, 0.42, 0.14, 0, 0.39, 0.32, 0.24, 0.26, 0.36,
  0.33, 0.34, 0.23, 0.29, 0.13, 0.16, 0.55,
];

function solid(kind: number) {
  const parts: T.BufferGeometry[] = [];
  function band(
    top: number,
    bottom: number,
    lo: number,
    hi: number,
    color: number,
    open = false,
  ) {
    const g = new T.CylinderGeometry(
      top,
      bottom,
      hi - lo,
      kind === SACK ? 13 : 8,
      1,
      open,
    ).translate(0, (lo + hi) / 2, 0);
    const c = new T.Color(color),
      n = g.attributes.position.count;
    const tint = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) c.toArray(tint, i * 3);
    parts.push(g.setAttribute("color", new T.BufferAttribute(tint, 3)));
  }
  if (kind === SACK) {
    // Bulging sides, gathered plastic, knot and the two loose corners.
    band(0.245, 0.166, 0, 0.09, 0x222326);
    band(0.223, 0.245, 0.09, 0.27, 0x38393b);
    band(0.041, 0.223, 0.27, 0.44, 0x414246);
    band(0.058, 0.039, 0.44, 0.482, 0x1d1e21);
    band(0.092, 0.026, 0.482, 0.55, 0x333639, true);
    const g = mergeGeometries(parts),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const r = 1 + 0.1 * Math.sin(5 * Math.atan2(z, x) + y * 7);
      p.setXYZ(
        i,
        x * r + 0.29 * y * y,
        y * (1 + 0.08 * Math.sin(x * 29 + z * 20)),
        z * r * 0.89,
      );
    }
    g.computeVertexNormals();
    return g;
  }
  if (kind === BOTTLE) {
    band(0.039, 0.031, -0.124, -0.11, 0x8fb3b5);
    band(0.037, 0.039, -0.11, -0.056, 0xaccbca);
    band(0.038, 0.037, -0.056, 0.025, 0x187ea5);
    band(0.039, 0.038, 0.025, 0.058, 0xbad5d3);
    band(0.016, 0.039, 0.058, 0.092, 0x91b8c2);
    band(0.016, 0.016, 0.092, 0.11, 0xbad5d3);
    band(0.018, 0.018, 0.11, 0.13, 0x1966a3);
  } else if (kind === CUP) {
    band(0.045, 0.028, -0.055, 0.052, 0xe6d5b8, true);
    band(0.042, 0.037, -0.001, 0.031, 0xb53924, true);
    band(0.047, 0.047, 0.05, 0.055, 0xf8edda, true);
    band(0.029, 0.029, -0.056, -0.054, 0x765636);
  } else {
    band(0.033, 0.029, -0.063, -0.054, 0xc0bcb5);
    band(0.033, 0.033, -0.054, 0.052, 0xb0291c);
    band(0.034, 0.034, 0.019, 0.032, 0xf3c267, true);
    band(0.03, 0.033, 0.052, 0.06, 0xb3b0ac);
    band(0.009, 0.009, 0.06, 0.061, 0x383838);
  }
  return mergeGeometries(parts)
    .rotateZ(kind === CUP ? 1.41 : Math.PI / 2)
    .translate(0, kind === CAN ? 0.034 : 0.039, 0);
}

// One batch for all the paper and wrappers. Bend each corner slightly up
// from the ground and raise the middle of the puffier packets.
function wrappers(map: T.Texture, room: number) {
  const g = new T.PlaneGeometry(1, 1, 2, 2).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setY(
      i,
      i === 4 ? 0.105 : i % 2 === 1 ? 0 : 0.04 + 0.035 * Math.cos(i * 4),
    );
  g.computeVertexNormals();
  const cell = new T.InstancedBufferAttribute(new Float32Array(room * 2), 2);
  g.setAttribute("cell", cell);
  const mat = new T.MeshStandardMaterial({
    map,
    alphaTest: 0.48,
    roughness: 0.88,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      "attribute vec2 cell;\n" +
      patchShader(s.vertexShader, [
        "#include <uv_vertex>",
        "#include <uv_vertex>\nvMapUv = (cell + .015 + .97*vMapUv)*.25;",
      ]);
  };
  return { g, mat, cell };
}

export function createLitter(
  root: T.Object3D,
  open: OpenWorld,
  height: (x: number, z: number, r: number) => number,
  contact: T.Mesh<T.BufferGeometry, T.Material>,
  low: boolean,
) {
  const map = new T.TextureLoader().load("/litter.webp");
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  // Size for crowded junctions and the food-cart rows on both waterfronts.
  const room = low ? 3072 : 5120,
    propRoom = low ? 160 : 256,
    radius = low ? 42 : 68;
  function batch(name: string, g: T.BufferGeometry, m: T.Material, n: number) {
    const mesh = new T.InstancedMesh(g, m, n);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  const { g, mat, cell } = wrappers(map, room);
  const paper = batch("Roadside litter", g, mat, room);
  const plastic = new T.MeshStandardMaterial({
    color: 0xc4b8a6, // road dust
    vertexColors: true,
    roughness: 0.62,
    side: T.DoubleSide,
  });
  const props = [BOTTLE, CUP, CAN, SACK].map((kind, i) =>
    batch(
      ["Discarded bottles", "Chai cups", "Drink cans", "Tied refuse sacks"][i],
      solid(kind),
      plastic,
      propRoom,
    ),
  );
  const shade = batch(
    "Litter contacts",
    contact.geometry.rotateX(-Math.PI / 2),
    contact.material,
    room + props.length * propRoom,
  );
  shade.userData.underfoot = true;
  const batches = [paper, ...props, shade];
  const dummy = new T.Object3D(),
    tint = new T.Color();
  const normal = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  let x = Infinity,
    z = Infinity,
    retry = 0;
  function put({ x, z, street, kind, yaw, size, paving }: LitterPiece) {
    const mesh = kind < BOTTLE ? paper : props[kind - BOTTLE];
    if (mesh.count === mesh.instanceMatrix.count) return;
    const road = street && !street.fort;
    if (open.covers(x, z) && !open.streamer.tileAt(x, z)?.ready) {
      retry = 16;
      return;
    }
    if (road) {
      const on = open.streets.surfaceAt(x, z);
      if (!on || on.kerb || on.street !== street) return;
    }
    // Potholes use an illusion of depth. Leave the patch clear of the rim.
    if (street && open.bumps.at(x, z) !== 0) return;
    const floor = (u: number, v: number) =>
      road
        ? open.asphaltAt(u, v)
        : Math.max(paving ?? -Infinity, height(u, v, 0));
    const y = floor(x, z);
    if (y === null || y < -1 || (street?.fort && y > 0.02)) return;
    const dx = (floor(x + 0.12, z) ?? y) - (floor(x - 0.12, z) ?? y),
      dz = (floor(x, z + 0.12) ?? y) - (floor(x, z - 0.12) ?? y);
    if (Math.abs(dx) > 0.09 || Math.abs(dz) > 0.09) return;
    normal.set(-dx, 0.24, -dz).normalize();
    dummy.quaternion.setFromUnitVectors(up, normal);
    dummy.rotateY(yaw);
    const w = widths[kind] * size;
    // Keep scraps above the 23 mm reflection plane on Fort's wet asphalt.
    const lift = road
      ? street.layer * 0.004 + 0.007
      : street?.fort
        ? 0.025
        : 0.007;
    dummy.position.set(x, y + lift, z);
    dummy.scale.set(
      w * 1.6,
      1,
      w * (mesh === paper || kind === SACK ? 1.45 : 0.68),
    );
    dummy.updateMatrix();
    shade.setMatrixAt(shade.count++, dummy.matrix);
    dummy.position.y += 0.004;
    if (mesh === paper) {
      cell.setXY(mesh.count, kind % 4, 3 - Math.floor(kind / 4));
      dummy.scale.set(
        w,
        w * (kind < 3 || kind === 8 || kind === 9 ? 1.55 : 0.48),
        w * (0.82 + 0.21 * Math.cos(yaw)),
      );
      mesh.setColorAt(
        mesh.count,
        tint.setRGB(0.6, 0.54, 0.46).multiplyScalar(1 + 0.3 * Math.sin(yaw)),
      );
    } else dummy.scale.setScalar(size);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  }
  // Only upload the occupied part of each batch when the player moves.
  function upload(attr: T.BufferAttribute, count: number) {
    if (!count) return;
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }
  return (pos: XZ) => {
    if (Math.hypot(x - pos.x, z - pos.z) < 9 && !(retry && !--retry)) return;
    ({ x, z } = pos);
    retry = 0;
    for (const m of batches) m.count = 0;
    scatterLitter(open.streets, pos, radius, put);
    for (const m of batches) {
      m.visible = m.count > 0;
      upload(m.instanceMatrix, m.count);
    }
    upload(cell, paper.count);
    if (paper.instanceColor) upload(paper.instanceColor, paper.count);
  };
}
