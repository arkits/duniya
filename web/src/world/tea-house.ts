import { whiten } from "../render/shared-shaders.ts";
import * as T from "three";
import { createVendorModels } from "../districts/chowpatty-vendors.ts";
import { cookingSteam, steamSource } from "../districts/chowpatty-steam.ts";
import { windTime, windMaterial, windDepth } from "../render/breeze.ts";
import { addShelf } from "../physics/shelves.ts";
import { TEA_HOUSE } from "./shop-layout.ts";

/** world()'s box: centre, size and colour. */
type Box = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  colour: number,
) => void;

// Cut a serving window into the rendered shell. The counter, stove and
// shopkeeper all fit behind the existing step and building boundary.
export function teaHouseShell(box: Box, height: number, colour: number) {
  const { x, z, depth } = TEA_HOUSE;
  const side = 11.97;
  const wall = x + 0.015 + depth / 2;
  box(x + 6 + depth / 2, height / 2, z + 3, side - depth, height, side, colour);
  box(wall, (height + 2.74) / 2, z + 3, depth, height - 2.74, side, colour);
  for (const [centre, width] of [
    [-2.87, 0.23],
    [5.87, 6.23],
  ]) {
    box(wall, 1.37, z + centre, depth, 2.74, width, colour);
  }
}

export function teaCounter(scene: T.Object3D, box: Box) {
  const { x, z, depth } = TEA_HOUSE;
  const scale = 0.69;
  // Match the kettle's floor-standing milk cans to the raised threshold.
  const counterHeight = 1.115;
  const top = 0.2465 + counterHeight * scale;
  const timber = 0x583625,
    enamel = 0x215348,
    brass = 0xc99648;
  // Along the front, up, and out towards the street.
  const at = (
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    colour: number,
  ) => box(x - v, y, z + u, d, h, w, colour);
  at(0, 0.177, -depth / 2, 5.52, 0.139, depth, 0x55493c);
  at(0, 0.61, -0.36, 5.43, 0.73, 0.74, timber);
  // Painted recessed panels, brass rails and the stone serving ledge.
  for (let i = -3; i <= 3; i++) {
    const u = i * 0.77;
    at(u, 0.616, 0.018, 0.704, 0.58, 0.035, enamel);
    at(u, 0.616, 0.04, 0.622, 0.496, 0.02, 0x163630);
    at(u, 0.616, 0.055, 0.592, 0.465, 0.019, enamel);
    for (const s of [-1, 1])
      at(u + s * 0.315, 0.854, 0.06, 0.026, 0.026, 0.012, brass);
  }
  for (const y of [0.303, 0.925]) at(0, y, 0.024, 5.44, 0.023, 0.048, brass);
  at(0, top - 0.035, -0.325, 5.49, 0.07, 0.89, 0x373331);
  at(0, top - 0.018, 0.119, 5.49, 0.01, 0.009, 0xad9b7b);
  // Tile the reveals and frame the opening under a timber lintel.
  for (const s of [-1, 1]) {
    at(s * 2.705, 1.437, 0.002, 0.099, 2.42, 0.158, enamel);
    for (let i = 0; i < 8; i++)
      at(
        s * 2.748,
        1.121 + i * 0.194,
        -depth / 2,
        0.045,
        0.186,
        depth,
        i === 5 ? enamel : 0xd8c3a1,
      );
  }
  at(0, 2.644, -depth / 2, 5.5, 0.116, depth, timber);
  const tubes = new T.InstancedMesh(
    new T.CylinderGeometry(0.022, 0.022, 1.45, 8),
    new T.MeshBasicMaterial({ color: 0xffedc4 }),
    2,
  );
  const socket = new T.Matrix4().makeRotationX(Math.PI / 2);
  for (const [i, u] of [-1.32, 1.32].entries()) {
    at(u, 2.57, -0.24, 1.58, 0.05, 0.132, 0x625d4f);
    tubes.setMatrixAt(i, socket.setPosition(x + 0.24, 2.531, z + u));
  }
  whiten(tubes);
  scene.add(tubes, snackStrips());
  const food = createVendorModels(undefined, counterHeight);
  const hot = [];
  for (const [kind, offset, size] of [
    ["vada", -1.52, 0.8],
    ["chai", 1.54, scale],
  ] as const) {
    const model = food(kind);
    model.name = "fort-" + kind;
    model.rotation.y = -Math.PI / 2;
    model.scale.setScalar(size);
    model.position.set(x - 0.12 + 0.84 * size, top + 0.002, z + offset);
    hot.push(steamSource(model, kind));
    scene.add(model);
    addShelf(
      model,
      food.shelf(kind, model, [
        new T.Matrix4()
          .makeScale(0.89, top, 5.49)
          .setPosition(x + 0.325, top / 2, z),
      ]),
    );
  }
  const steam = cookingSteam(hot, windTime, 4);
  steam.name = "fort-tea-steam";
  scene.add(steam);
}

// Sachets hang in continuous heat-sealed strips. Taper each pocket into
// the crimp at either end, with a common wind weight across the join.
function snackStrips() {
  const strip = new T.PlaneGeometry(0.146, 0.76, 8, 48);
  const { position, uv } = strip.attributes;
  const colour: number[] = [],
    flex: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i),
      t = 1 - uv.getY(i);
    const v = (t * 4) % 1;
    const ridge = Math.sin(Math.PI * u);
    const pillow = Math.sin(Math.PI * v) * ridge;
    const crimp = v < 0.1 || v > 0.9;
    const pleat = Math.cos(u * Math.PI * 8);
    position.setXYZ(
      i,
      position.getX(i) * (1 - 0.09 * pillow),
      -0.76 * t,
      0.039 * pillow + 0.003 * pleat + 0.021 * t * t,
    );
    const label = Math.hypot((u - 0.5) * 0.84, v - 0.46) < 0.28;
    const pigment = new T.Color(
      crimp
        ? 0xb77028
        : label
          ? v > 0.4 && v < 0.55
            ? 0x7c2411
            : 0xffefb2
          : 0xffb532,
    );
    pigment.multiplyScalar(
      0.62 + 0.44 * ridge + (crimp ? 0.24 * pleat : 0.09 * pleat),
    );
    colour.push(...pigment);
    flex.push(0.086 * t * t);
  }
  strip.setAttribute("color", new T.Float32BufferAttribute(colour, 3));
  strip.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
  strip.computeVertexNormals();
  const foil = windMaterial(
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.14,
    }),
  );
  const styles = [
    [-2.49, 1, 0xffc774],
    [-2.29, 0.88, 0xf26849],
    [2.1, 0.79, 0x8ed47e],
    [2.29, 1, 0xffefba],
    [2.47, 0.9, 0xef7641],
  ];
  const packets = new T.InstancedMesh(strip, foil, styles.length);
  packets.name = "fort-snack-strips";
  packets.castShadow = packets.receiveShadow = true;
  packets.customDepthMaterial = windDepth;
  for (const [i, [u, length, dye]] of styles.entries()) {
    const matrix = new T.Matrix4().makeRotationY(
      -Math.PI / 2 + Math.sin(i * 13) * 0.36,
    );
    matrix.scale(new T.Vector3(1, length, 1));
    packets.setMatrixAt(
      i,
      matrix.setPosition(TEA_HOUSE.x, 2.63, TEA_HOUSE.z + u),
    );
    packets.setColorAt(i, new T.Color(dye));
    addShelf(packets, {
      sphere: new T.Sphere(
        new T.Vector3(TEA_HOUSE.x, 2.25, TEA_HOUSE.z + u),
        0.5,
      ),
      wares: [
        { stuff: "plastic", string: i, pieces: [{ mesh: packets, index: i }] },
      ],
      fixed: [],
    });
  }
  return packets;
}
