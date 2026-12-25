// Nothing on the map may share a plane with something that looks different: the
// renderer picks between them pixel by pixel, which flickers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { coplanar } from "../coplanar.mjs";
import { createGateway, height } from "../../src/districts/gateway.ts";
import { TILE } from "../../src/world/open/geo.ts";
import { ekta, gate } from "../../src/world/open/ekta-layout.ts";
import { createKit } from "../../src/world/open/mesh.ts";
import { createMonuments } from "../../src/world/open/monuments.ts";
import { scatter } from "../../src/world/open/scatter.ts";
import { skyline } from "../../src/world/open/skyline.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createSignals } from "../../src/world/open/signals.ts";
import { finish } from "../../src/world/open/steps.ts";
import { createWiring } from "../../src/world/open/wires.ts";
import { decodeTile, groundAt } from "../../src/world/open/tile.ts";
import { settler } from "../../src/world/settle.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const streets = createStreets(
  JSON.parse(readFileSync(new URL("map.json", dir))),
);
const wiring = createWiring(streets, createSignals(streets));
const worst = (fights) =>
  fights
    .map(({ id, area, at: [a] }) => {
      const spot = [a.x, a.y, a.z].map((n) => n.toFixed(1)).join(", ");
      return `${id}: ${area.toFixed(2)} m², as at ${spot}`;
    })
    .join("\n");
const total = (fights) => fights.reduce((sum, f) => sum + f.area, 0);

const slab = (x, y, z, w, h, d, colour = 0xffffff) => {
  const mesh = new T.Mesh(
    new T.BoxGeometry(w, h, d),
    new T.MeshBasicMaterial({ color: colour }),
  );
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld();
  return mesh;
};

test("the scan finds surfaces in one plane, and only those", () => {
  const wall = slab(0, 5, 0, 10, 10, 1);
  const { fights } = coplanar([wall, slab(0, 5, 0, 2, 2, 1, 0xff0000)]);
  // Front and back.
  assert.ok(Math.abs(total(fights) - 8) < 0.01, worst(fights));
  for (const clear of [
    slab(0, 5, 0, 2, 2, 1.01, 0xff0000), // proud of the wall
    slab(0, 5, 1, 2, 2, 1, 0xff0000), // back to back with it
    slab(6, 5, 0, 2, 2, 1, 0xff0000), // beside it
  ])
    assert.equal(coplanar([wall, clear]).fights.length, 0);
});

test("boxes settle clear of each other's faces, however many share them", () => {
  const model = settler(),
    boxes = [
      [0, 1, 0, 4, 2, 4],
      [0, 1, 0, 4, 2, 4],
      [1, 1.5, 0, 2, 1, 4],
      [0, 3, 0, 4, 2, 4], // stands on them
      [0, 2, 0, 1, 4, 1],
    ].map((b) => model.add([...b]));
  const objects = boxes.map((b, i) => slab(...b, 0x100000 * (i + 1)));
  assert.equal(coplanar(objects).fights.length, 0);
  boxes[3].forEach((n, i) =>
    assert.ok(Math.abs(n - [0, 3, 0, 4, 2, 4][i]) < 0.02),
  );
  // Another model starts afresh.
  model.reset();
  assert.deepEqual(model.add([0, 1, 0, 4, 2, 4]), [0, 1, 0, 4, 2, 4]);
});

test("streets that meet are on different layers, all within a few centimetres", () => {
  for (const street of streets.streets) {
    assert.ok(street.layer < 8);
    for (const node of [street.a, street.b])
      for (const other of streets.at(node))
        if (other !== street) assert.notEqual(other.layer, street.layer);
  }
});

test("the Gateway and the Taj have no surfaces in one plane", async () => {
  const { root } = await createGateway(new T.Scene());
  root.updateMatrixWorld(true);
  const { x, z } = root.position;
  const { fights } = coplanar([root], {
    origin: [x, 0, z],
    ground: (u, v) => height(x - u, z - v),
  });
  assert.ok(total(fights) < 3, worst(fights));
});

for (const site of [ekta, gate])
  test(`${site.name} has no surfaces in one plane`, () => {
    const build = createMonuments(new T.MeshStandardMaterial());
    for (const fine of [true, false]) {
      const meshes = finish(
        build({ landmarks: [site], ox: 0, oz: 0 }, fine),
      ).filter((mesh) => !mesh.isInstancedMesh);
      for (const mesh of meshes) mesh.updateMatrixWorld(true);
      const { fights } = coplanar(meshes, {
        origin: [site.x, 0, site.z],
        ground: () => site.y - 4,
      });
      // The ends of the crossing, which meet at the seam between the tiles.
      assert.ok(total(fights) < 1.5, worst(fights));
    }
  });

// Between them: construction sites, hoardings, every kind of building and
// street furniture, boats, junctions, road decks and both ends of the sea link.
for (const key of ["0_-6", "-1_-8", "2_-21"])
  test(`tile ${key} has no surfaces in one plane`, () => {
    const b = readFileSync(new URL(`tiles/${key}.bin`, dir)),
      tile = decodeTile(
        b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
        ...key.split("_").map(Number),
      );
    tile.skyline ??= skyline(tile, streets);
    Object.assign(
      tile,
      scatter(tile, streets, key, () => false),
    );
    tile.wiring = finish(wiring.tile(key, () => null));
    assert.ok(tile.wiring.poles.length, "poles to test");
    const kit = createKit({
      textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
      streets,
      seaMaterial: new T.MeshBasicMaterial(),
    });
    for (const [level, most] of [
      [1, 12], // where the road runs on under itself, seen from afar
      [2, 2],
    ]) {
      const group = kit.build(tile, level, key);
      if (level === 2) {
        for (let x = 64; x < TILE; x += 128)
          for (let z = 64; z < TILE; z += 128)
            kit.focus(tile.ox + x, tile.oz + z);
        for (const mesh of group.children) mesh.visible = true;
      }
      const { fights } = coplanar([group], {
        origin: [tile.ox, 0, tile.oz],
        ground: (x, z) => groundAt(tile, x, z),
        // Leaves that grow through each other, all from one sheet.
        skip: (mesh) => mesh.name === "Ground plants",
      });
      assert.ok(total(fights) < most, `level ${level}\n${worst(fights)}`);
      kit.retire(group);
    }
  });
