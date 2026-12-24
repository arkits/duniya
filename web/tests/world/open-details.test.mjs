import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import {
  CELL,
  COVER,
  SIGHTS,
  FOOTPATH,
  TILE,
  isOpen,
  tileKey,
} from "../../src/world/open/geo.ts";
import { createSim, POSE } from "../../src/crowd/crowd-ai.ts";
import { createStreetCrowd } from "../../src/crowd/street-crowd.ts";
import { loadMap } from "./load-map.mjs";
import { walks, walkPoint, followWalk } from "../../src/world/open/walks.ts";
import { glowMaterial } from "../../src/render/lamp-glow.ts";
import { createMonuments } from "../../src/world/open/monuments.ts";
import { finish } from "../../src/world/open/steps.ts";
import {
  districts,
  handcarts,
  cartVisitors,
} from "../../src/world/open/district-layout.ts";
import {
  csmt,
  end,
  lines,
  islands,
  platformEnd,
  platformTop,
  ramp,
  taxiRank,
  trackAt,
  trains,
} from "../../src/world/open/csmt-layout.ts";
import { BRIDGE, STATION, TRAIN } from "../../src/world/open/bandra-bridges.ts";
import { LAST, lineAt, railAt } from "../../src/world/open/rail-track.ts";
import { FIRST, crossings } from "../../src/world/open/rail-line.ts";
import { onPier, pier } from "../../src/world/open/pier-layout.ts";
import { waterlife } from "../../src/world/open/waterlife.ts";
import { windTime } from "../../src/render/breeze.ts";
import { kindOf, shadowKindOf } from "../../src/render/warm-up.ts";
import { SEA_LEVEL } from "../../src/render/atmosphere.ts";
import {
  LANDMARKS,
  STAIRS,
  islandHeight,
  prepareLandmarks,
} from "../../src/world/open/landmarks.ts";
import { createFareMap } from "../../src/gameplay/fare-map.ts";
import {
  parkingBays,
  pickKind,
  createStreetParking,
} from "../../src/vehicles/street-parking.ts";
import { roadBand } from "../../src/vehicles/street-traffic.ts";
import { FACADE, createFacades } from "../../src/world/open/facades.ts";
import { ownersOf } from "../../src/physics/props.ts";
import { createKit } from "../../src/world/open/mesh.ts";
import { scatter } from "../../src/world/open/scatter.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { groundPatches } from "../../src/world/open/groundcover.ts";
import { skyline } from "../../src/world/open/skyline.ts";
import { coverAt, decodeTile, groundAt } from "../../src/world/open/tile.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const streets = createStreets(map);
function readTile(key) {
  const b = readFileSync(new URL("tiles/" + key + ".bin", dir));
  return decodeTile(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    ...key.split("_").map(Number),
  );
}
const free = () => false;

test("street furniture faces traffic and leaves a continuous walking lane", () => {
  const kinds = new Set(),
    carts = [0, 0, 0];
  for (const key of map.tiles) {
    const tile = readTile(key);
    for (const p of scatter(tile, streets, key, free).furniture) {
      kinds.add(p.kind);
      if (p.kind === "cart") carts[Math.floor(p.variant * 3)]++;
      assert.ok(isOpen(p.x, p.z));
      for (const u of [-p.w / 2, 0, p.w / 2]) {
        for (const v of [-p.d / 2, 0, p.d / 2]) {
          const x = p.x + u * p.cos + v * p.sin,
            z = p.z - u * p.sin + v * p.cos;
          const on = streets.surfaceAt(x, z);
          assert.ok(on?.kerb, key);
          assert.ok(on.edge <= FOOTPATH - 1.55, key);
          assert.ok(Math.abs(on.y - p.y) < 0.1, key);
        }
      }
      assert.ok(streets.paved(p.x + p.sin * 3, p.z + p.cos * 3), key);
    }
  }
  assert.ok(
    carts.every((n) => n > 50),
    carts.join(", "),
  );
  assert.deepEqual(
    kinds,
    new Set([
      "vadapav",
      "books",
      "fish",
      "pottery",
      "shelter",
      "kiosk",
      "cart",
      "bench",
      "bins",
      "cabinet",
      "postbox",
      "juice",
      "papers",
    ]),
  );
});

test("crossings join two clear kerbs, with no parked cars or taxi pickups on the markings", () => {
  const { stops } = createFareMap({
    streets,
    places: map.places,
    covers: isOpen,
  });
  const parked = parkingBays(streets, stops);
  let count = 0;
  for (const street of streets.streets) {
    for (const c of street.crossings) {
      count++;
      const at = streets.along(street, c);
      const clear = (q) => {
        const x = q.x - at.x,
          z = q.z - at.z;
        return (
          Math.abs(x * at.dx + z * at.dz) > 5 ||
          Math.abs(z * at.dx - x * at.dz) > street.half + 1
        );
      };
      assert.ok(parked.every(clear), street.name);
      assert.ok(stops.every(clear), street.name);
      for (const s of [c - 1.5, c, c + 1.5]) {
        const p = streets.along(street, s);
        for (const off of [-street.half - 1, 0, street.half + 1]) {
          const x = p.x - p.dz * off,
            z = p.z + p.dx * off,
            on = streets.surfaceAt(x, z);
          assert.ok(
            isOpen(x, z) && on?.street === street && on.kerb === (off !== 0),
            street.name,
          );
        }
      }
    }
  }
  assert.ok(count > 650);
});

test("lamppost signs and bus stops use the nearest neighbourhood in the map", () => {
  const areas = new Set(),
    posters = new Set();
  let plates = 0;
  function check(p) {
    assert.ok(map.places[p.district]);
    const d = (q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
    assert.equal(d(map.places[p.district]), Math.min(...map.places.map(d)));
    areas.add(p.district);
  }
  for (const key of map.tiles) {
    const { posts, furniture } = scatter(readTile(key), streets, key, free);
    for (const p of posts)
      if (p.district >= 0) {
        check(p);
        plates++;
      }
    for (const p of furniture)
      if (p.kind === "shelter") {
        check(p);
        posters.add(Math.floor(p.variant * 4));
      }
    for (const p of [...posts, ...furniture]) {
      const on = streets.surfaceAt(p.x, p.z);
      if (!on) continue;
      for (const s of on.street.crossings) {
        const q = streets.along(on.street, s);
        const x = p.x - q.x,
          z = p.z - q.z;
        if (Math.abs(x * q.dz - z * q.dx) < on.street.half + 1.6)
          assert.ok(
            Math.abs(x * q.dx + z * q.dz) >= 1.5 + (p.w ?? 0.2) / 2,
            key,
          );
      }
    }
  }
  assert.ok(areas.size > 100 && plates > 1000);
  assert.equal(posters.size, 4);
});

test("neighbourhoods have distinct leading façades and a mix of local walls", () => {
  const facadeFor = createFacades(streets);
  const counts = new Map();
  const used = new Set();
  for (const key of map.tiles) {
    for (const b of readTile(key).buildings) {
      const name = map.places[streets.district(b.x, b.z)].name;
      const id = facadeFor(b);
      if (!counts.has(name)) counts.set(name, new Map());
      const walls = counts.get(name);
      walls.set(id, (walls.get(id) ?? 0) + 1);
      used.add(id);
    }
  }
  assert.deepEqual(used, new Set([-1, ...Object.values(FACADE)]));
  for (const [area, expected] of [
    ["Fort", FACADE.gothic],
    ["Worli", FACADE.sea],
    ["Bandra West", FACADE.shutters],
    ["Juhu", FACADE.garden],
    ["Powai", FACADE.sandstone],
    ["Dharavi", FACADE.patchwork],
    ["Lower Parel", FACADE.loft],
    ["Bandra Kurla Complex", FACADE.glass],
    ["Borivali East", FACADE.peach],
    ["Colaba", FACADE.arcade],
    ["Byculla East", FACADE.bands],
    ["Kalbadevi", FACADE.gallery],
    ["Dadar West", FACADE.sunburst],
    ["Ghatkopar", FACADE.jali],
    ["Khar", FACADE.indigo],
    ["Gorai", FACADE.fishing],
    ["Govandi East", FACADE.tin],
    ["Andheri East", FACADE.fins],
    ["Andheri West", FACADE.slats],
  ]) {
    const walls = counts.get(area);
    assert.ok(walls.size >= 4, area);
    assert.equal(walls.get(expected), Math.max(...walls.values()), area);
  }
});

test("streaming keeps wall panels, building styles and shop seeds at both detail levels", () => {
  const key = "0_-9",
    tile = readTile(key);
  Object.assign(tile, scatter(tile, streets, key, free));
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const facadeFor = createFacades(streets);
  for (const level of [1, 2]) {
    const group = kit.build(tile, level, key);
    const mesh = group.children.find((m) => m.material === kit.materials.city);
    let i = 0;
    for (let k = 0; k < mesh.count; k++) {
      const packed = mesh.instanceColor.getX(k);
      if (packed === 6) continue; // rooftop structures
      const b = tile.buildings[i++];
      assert.equal(packed % 8, b.style);
      assert.equal(Math.floor(packed / 8) - 1, facadeFor(b));
      assert.equal(Math.round(mesh.instanceColor.getY(k) * 255), b.tint);
    }
    assert.equal(i, tile.buildings.length);
    kit.retire(group);
  }
});

test("the sides of a road deck are concrete, clear of the footpath behind them", () => {
  // Both sides of the causeways at either end of the sea link.
  const spots = [
    [-198, -3842],
    [-333, -2906],
  ].map(([x, z]) => {
    const { street, s } = streets.nearest(x, z);
    // Off the seam between two segments.
    return { street, p: streets.along(street, s + 2) };
  });
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const { road, concrete } = kit.materials,
    ray = new T.Raycaster();
  for (const { street, p } of spots) {
    const key = `${Math.floor(p.x / TILE)}_${Math.floor(p.z / TILE)}`,
      tile = readTile(key);
    Object.assign(tile, scatter(tile, streets, key, free));
    for (const level of [1, 2]) {
      const group = kit.build(tile, level, key),
        meshes = group.children.filter((m) =>
          [road, concrete].includes(m.material),
        );
      group.updateMatrixWorld(true);
      for (const side of [-1, 1]) {
        const out = new T.Vector3(-p.dz * side, 0, p.dx * side);
        // Across the height of the skirt that hangs from the footpath.
        for (const lift of [-0.4, -0.1, 0.1]) {
          ray.set(
            new T.Vector3(
              p.x,
              p.y + meshes[0].position.y + lift,
              p.z,
            ).addScaledVector(out, street.half + 8),
            out.clone().negate(),
          );
          ray.far = 7;
          const hits = ray.intersectObjects(meshes, false),
            paving = hits.find((h) => h.object.material === road);
          assert.equal(hits[0]?.object.material, concrete);
          assert.ok(
            paving.distance - hits[0].distance > 0.04,
            `${street.name}, level ${level}`,
          );
        }
      }
      kit.retire(group);
    }
  }
});

test("a road deck's parapet runs up to a junction and stops where the other street begins", () => {
  // Where the sea link meets the coastal road, over the water.
  const node = map.nodes.findIndex(
    ([x, , z]) => Math.hypot(x + 416, z + 2944) < 3,
  );
  const [nx, , nz] = map.nodes[node],
    key = tileKey(Math.floor(nx / TILE), Math.floor(nz / TILE)),
    tile = readTile(key),
    kit = createKit({
      textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
      streets,
      seaMaterial: new T.MeshBasicMaterial(),
    });
  Object.assign(tile, scatter(tile, streets, key, free));
  const group = kit.build(tile, 2, key),
    walls = group.children.filter((m) => m.material === kit.materials.concrete),
    ray = new T.Raycaster(),
    down = new T.Vector3(0, -1, 0);
  group.updateMatrixWorld(true);
  const arms = streets.at(node);
  assert.equal(arms.length, 3);
  let built = 0,
    clear = 0;
  for (const street of arms)
    for (let s = 0.75; s < 20; s += 0.5) {
      const p = streets.along(
        street,
        street.a === node ? s : street.length - s,
      );
      for (const side of [-1, 1])
        for (const inside of [0.15, 0.8]) {
          const off = (street.half + FOOTPATH - inside) * side,
            x = p.x - p.dz * off,
            z = p.z + p.dx * off;
          ray.set(new T.Vector3(x, p.y + 3, z), down);
          ray.far = 2.5; // down to the paving, but not under it
          const wall = ray.intersectObjects(walls, false).length > 0;
          // Well in on another street, or clear of them all.
          const deep = streets.paved(x, z, street, FOOTPATH - 0.8),
            alone = !streets.paved(x, z, street, FOOTPATH + 0.8);
          if (deep || inside > 0.5) {
            assert.ok(!wall || !deep, `${street.name} is blocked ${s} m in`);
            if (deep) clear++;
          } else if (alone) {
            assert.ok(wall, `${street.name} has a gap ${s} m in`);
            built++;
          }
        }
    }
  assert.ok(built > 60 && clear > 20, `${built}, ${clear}`);
  kit.retire(group);
});

test("fine blocks build once on approach, hide at distance and retire with the tile", () => {
  const key = "0_-9",
    tile = readTile(key);
  Object.assign(tile, scatter(tile, streets, key, free));
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const details = (group) =>
    group.children.filter((m) => m.material === kit.materials.detail);
  function checkRoad(group) {
    const road = group.children.find((m) => m.material === kit.materials.road);
    const { crossings, position } = road.geometry.attributes;
    assert.equal(crossings.count, position.count);
    assert.ok(crossings.array.every(Number.isFinite));
    assert.ok(crossings.array.some((s, i) => i % 2 === 0 && s > 0));
  }
  const coarse = kit.build(tile, 1, key);
  checkRoad(coarse);
  kit.focus(tile.ox, tile.oz);
  assert.equal(details(coarse).length, 0);
  kit.retire(coarse);
  const group = kit.build(tile, 2, key);
  checkRoad(group);
  assert.equal(details(group).length, 0);
  const { x, z } = tile.buildings[0];
  // One block at a time, so that no frame has to build them all.
  const arrive = () => {
    for (let frame = 0; frame < 60; frame++) kit.focus(x, z);
  };
  kit.focus(x, z);
  const some = details(group).length;
  arrive();
  const first = details(group);
  assert.ok(first.length > some);
  const shapes = new Set();
  for (const m of first) {
    assert.ok(m.isInstancedMesh && (m.visible || !m.castShadow));
    assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    assert.equal(m.count, m.instanceColor.count);
    shapes.add(m.geometry.type);
  }
  for (const shape of ["BoxGeometry", "CylinderGeometry", "ConeGeometry"])
    assert.ok(shapes.has(shape), shape);
  // Railings and aerials, which cast no shadow, show on the closest blocks only.
  const thin = first.filter((m) => !m.castShadow),
    shown = first.map((m) => m.visible);
  assert.ok(thin.some((m) => m.visible) && thin.some((m) => !m.visible));
  kit.focus(x + 1000, z + 1000);
  assert.ok(first.every((m) => !m.visible));
  kit.focus(x, z);
  assert.deepEqual(
    first.map((m) => m.visible),
    shown,
  );
  assert.ok(first.every((m, i) => details(group)[i] === m));
  let disposed = 0;
  for (const m of first) m.addEventListener("dispose", () => disposed++);
  kit.retire(group);
  assert.equal(disposed, first.length);
  kit.focus(tile.ox + 256, tile.oz + 256);
  assert.equal(details(group).length, first.length);
});

test("large hoardings and connected pylons stay on dry land and clear of streets and footpaths", () => {
  const designs = new Set(),
    towers = new Map();
  let roadside = 0,
    roofs = 0,
    works = 0,
    spans = 0;
  const keyOf = (p) => p.x + "_" + p.z;
  for (const key of map.tiles) {
    const tile = prepareLandmarks(readTile(key));
    const { boards, sites, solids, towers: here } = skyline(tile, streets);
    function assertDry(x, z) {
      const where = `${key} at (${x.toFixed(2)}, ${z.toFixed(2)})`;
      const land =
        tile.cover[
          coverAt(
            Math.round((x - tile.ox) / CELL),
            Math.round((z - tile.oz) / CELL),
          )
        ];
      assert.ok(land !== COVER.sea && land !== COVER.lake, where);
      assert.ok(groundAt(tile, x, z) > SEA_LEVEL, where);
      assert.ok(
        !tile.lakes.some(
          (l) => x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1,
        ),
        where,
      );
    }
    works += sites.size;
    for (const b of boards) {
      designs.add(b.ad);
      if (b.roof) roofs++;
      else roadside++;
      assert.ok(b.width > 11 && b.lift > 3);
      assert.ok(isOpen(b.x, b.z));
      // A dry centre line can still leave a corner hanging over water.
      const steps = Math.ceil(b.width * 2);
      for (let i = 0; i <= steps; i++) {
        const u = (i / steps - 0.5) * (b.width + 0.32);
        for (const v of [-1.34, 0, 1.34])
          assertDry(b.x + u * b.cos + v * b.sin, b.z - u * b.sin + v * b.cos);
      }
    }
    for (const p of here) {
      assert.ok(Math.abs(p.y - groundAt(tile, p.x, p.z)) < 0.01, key);
      assert.ok(!towers.has(keyOf(p)));
      towers.set(keyOf(p), p);
    }
    for (const p of solids) {
      if (p.overhead) continue;
      for (const u of [-p.w / 2, 0, p.w / 2])
        for (const v of [-p.d / 2, 0, p.d / 2]) {
          const x = p.x + u * p.cos + v * p.sin,
            z = p.z - u * p.sin + v * p.cos;
          assert.ok(
            isOpen(x, z) && !streets.surfaceAt(x, z),
            `${key} at ${x.toFixed(1)}, ${z.toFixed(1)}`,
          );
          assertDry(x, z);
        }
    }
  }
  for (const p of towers.values()) {
    if (!p.next) continue;
    spans++;
    const q = towers.get(keyOf(p.next));
    assert.ok(q && p.next.y === q.y && p.next.yaw === q.yaw);
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    assert.ok(length >= 98 && length <= 190);
  }
  assert.deepEqual(designs, new Set(Array.from({ length: 12 }, (_, k) => k)));
  assert.ok(roadside > 120 && roofs > 700 && works > 400 && spans > 100);
});

test("skyline structures stream together and unfinished sites have no shop", async (t) => {
  const open = await loadMap(t);
  const x = 256,
    z = -6912;
  await open.streamer.prime(x, z, 1);
  open.update(x, z, 0, 0);
  const entry = open.streamer.held.get("0_-14");
  const tile = entry.tile;
  const { boards, solids, sites } = tile.skyline;
  assert.ok(sites.size && boards.some((b) => !b.roof));
  for (const b of sites) {
    assert.equal(
      open.frontAt({
        x: b.x + (b.sin * b.d) / 2,
        z: b.z + (b.cos * b.d) / 2,
        y: b.y + 1,
      }),
      null,
    );
    assert.ok(!open.clear(b));
  }
  for (const p of solids)
    if (!p.overhead) assert.ok(!open.clear({ x: p.x, z: p.z }));
  for (const p of boards) if (!p.roof) assert.ok(open.clear(p));
  const near = entry.handle.getObjectByName("skyline");
  assert.ok(
    near.isInstancedMesh && near.instanceMatrix.array.every(Number.isFinite),
  );
  // The fence and the floor plates share their side planes, so they may meet
  // but never overlap, which would flicker.
  const assertNoFlicker = (mesh) => {
    const m = new T.Matrix4(),
      at = new T.Vector3(),
      size = new T.Vector3(),
      turn = new T.Quaternion();
    for (const b of sites) {
      const layers = [];
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.decompose(at, turn, size);
        if (
          Math.hypot(at.x + tile.ox - b.x, at.z + tile.oz - b.z) < 0.01 &&
          Math.abs(size.x - b.w) < 0.01 &&
          Math.abs(size.z - b.d) < 0.01
        )
          layers.push([at.y - size.y / 2, at.y + size.y / 2]);
      }
      layers.sort((p, q) => p[0] - q[0]);
      assert.equal(layers.length, Math.round(b.h / 3.35) + 1);
      for (let i = 1; i < layers.length; i++)
        assert.ok(layers[i][0] > layers[i - 1][1] - 1e-3);
    }
  };
  assertNoFlicker(near);
  let disposed = false;
  near.addEventListener("dispose", () => (disposed = true));
  open.update(x + 600, z, 0, 0, Infinity);
  assert.ok(disposed);
  const far = entry.handle.getObjectByName("skyline");
  assertNoFlicker(far);
  assert.ok(far.count < near.count && far.geometry === near.geometry);
  const art = (m) => Array.from(m.instanceColor.array).filter((v) => v >= 6);
  assert.equal(art(near).length, boards.length);
  assert.deepEqual(art(near), art(far));
});

test("street vendors serve customers on the pavement and stop when their stall breaks", async (t) => {
  const open = await loadMap(t);
  const pos = { x: 288, z: -96 };
  await open.prime(pos.x, pos.z);
  open.update(pos.x, pos.z, 0, 0);
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const sim = createSim({ rnd });
  const resident = (role) => sim.add({ x: 0, z: 0, role });
  const crowd = createStreetCrowd({
    sim,
    rnd,
    walkers: Array.from({ length: 78 }, () => resident("walker")),
    circles: Array.from({ length: 10 }, () => [
      resident("group"),
      resident("group"),
    ]),
    open: {
      ...open,
      ready: (x, z) => open.streamer.tileAt(x, z)?.ready,
      clear: (x, z, r) => open.clear({ x, z }, r),
    },
  });
  const update = () => crowd.update(pos, { x: 0, z: -1 });
  update();
  const serving = crowd.parties.filter((p) => p.stall);
  assert.ok(serving.length);
  assert.equal(new Set(serving.map((p) => p.stall)).size, serving.length);
  for (const {
    members: [vendor, customer],
    stall,
  } of serving) {
    assert.equal(vendor.pose, POSE.vend);
    assert.equal(vendor.guest, customer);
    assert.equal(customer.server, vendor);
    for (const p of [vendor, customer]) {
      assert.ok(open.streets.surfaceAt(p.x, p.z)?.kerb);
      assert.ok(open.clear(p, 0.3));
      assert.ok(Math.hypot(p.x - stall.x, p.z - stall.z) < 2);
    }
  }
  const {
    members: [seller, buyer],
    stall,
  } = serving[0];
  stall.broken = true;
  update();
  assert.equal(seller.guest, null);
  assert.equal(buyer.server, null);
  assert.notEqual(seller.pose, POSE.vend);
  crowd.reset();
  assert.ok(crowd.parties.every((p) => !p.stall && p.out));
});

test("parapets stand where the edge of a deck stops people, and nowhere else", () => {
  const kit = createKit({
      textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
      streets,
      seaMaterial: new T.MeshBasicMaterial(),
    }),
    ray = new T.Raycaster(),
    down = new T.Vector3(0, -1, 0);
  let agreed = 0,
    wrong = 0;
  // Ramps and embankments: the Coastal Road, Lal Bahadur Shastri Marg and
  // Swami Vivekanand Road.
  for (const [cx, cz] of [
    [-448, -2107],
    [1920, -5286],
    [701, -7928],
  ]) {
    const key = tileKey(Math.floor(cx / TILE), Math.floor(cz / TILE)),
      tile = readTile(key);
    Object.assign(tile, scatter(tile, streets, key, free));
    const group = kit.build(tile, 2, key),
      walls = group.children.filter(
        (m) => m.material === kit.materials.concrete,
      );
    group.updateMatrixWorld(true);
    for (const { street, k } of streets.inTile(key)) {
      if (street.span) continue;
      for (let s = street.s[k] + 0.25; s < street.s[k + 1]; s += 0.5) {
        const p = streets.along(street, s);
        for (const side of [-1, 1]) {
          const at = (inside) => {
            const off = (street.half + FOOTPATH - inside) * side;
            return [p.x - p.dz * off, p.z + p.dx * off];
          };
          const [wx, wz] = at(0.15),
            [x, z] = at(0.55);
          if (
            Math.floor(x / TILE) !== tile.tx ||
            Math.floor(z / TILE) !== tile.tz ||
            streets.paved(wx, wz, street, FOOTPATH + 0.8)
          )
            continue;
          ray.set(new T.Vector3(wx, p.y + 3, wz), down);
          ray.far = 2.5;
          const wall = ray.intersectObjects(walls, false).length > 0,
            on = streets.surfaceAt(x, z),
            // The rule clear() goes by.
            stops = on.y - groundAt(tile, x, z) > 1.5 && on.edge < 0.6;
          if (wall !== stops) wrong++;
          else if (wall) agreed++;
        }
      }
    }
    kit.retire(group);
  }
  assert.ok(agreed > 300 && wrong < 0.03 * agreed, `${agreed}, ${wrong}`);
});

test("furniture blocks movement while all ten map arrivals stay clear", async (t) => {
  const open = await loadMap(t);
  let checked = 0;
  for (const sight of SIGHTS) {
    const p = open.arrival(sight);
    await open.prime(p.x, p.z);
    // Build the tiles touching the destination before checking collisions.
    for (let k = 0; k < 4; k++) open.update(p.x, p.z);
    assert.ok(open.clear(p, 0.4), sight.name);
    const tile = open.streamer.tileAt(p.x, p.z);
    for (const item of tile.furniture) {
      // The road segment owns the stall, but the kerb may lie just over a
      // seam. Exercise the collision with the tile under the kerb ready.
      if (!open.streamer.tileAt(item.x, item.z)?.ready) {
        await open.prime(item.x, item.z);
        for (let k = 0; k < 4; k++) open.update(item.x, item.z);
        assert.ok(open.streamer.tileAt(item.x, item.z).ready);
      }
      assert.equal(open.clear(item, 0.3), false, item.kind);
      assert.equal(
        open.clear({ ...item, y: item.y + item.h + 0.1 }, 0.3),
        true,
        item.kind,
      );
      checked++;
    }
  }
  assert.ok(checked > 100);
});

test("landmark pins face clear walks, solid exteriors and a flock over water", async (t) => {
  const open = await loadMap(t);
  assert.equal(open.landmarks.filter((s) => !s.cricket).length, 14);
  assert.equal(open.landmarks.filter((s) => s.cricket === "maidan").length, 4);
  assert.equal(
    open.landmarks.filter((s) => s.cricket && s.cricket !== "maidan").length,
    2,
  );
  for (const site of open.landmarks) {
    const { sight: p, name, approach } = site;
    await open.prime(p.x, p.z);
    // Finish the adjoining tiles too, including the far bank of the lake.
    open.update(p.x, p.z, 0, 0, 1000);
    assert.ok(open.clear(p, 0.4), name);
    assert.equal(open.place(p.x, p.z), name);
    const tile = open.streamer.tileAt(site.x, site.z);
    assert.equal(
      tile.landmarks.filter((s) => s.id === site.id).length,
      1,
      name,
    );
    const models = open.root.getObjectsByProperty("name", name);
    for (const model of models)
      assert.ok(
        model.geometry.attributes.position.array.every(Number.isFinite),
        name,
      );
    if (site.wetland) {
      assert.equal(models.length, 2);
      const matrix = new T.Matrix4();
      let count = 0;
      for (const group of models) {
        for (let i = 0; i < group.count; i++) {
          group.getMatrixAt(i, matrix);
          const [x, y, z] = matrix.elements.slice(12, 15);
          assert.ok(open.height(tile.ox + x, tile.oz + z) < y);
          count++;
        }
      }
      assert.ok(count > 20);
      continue;
    }
    assert.equal(models.length, 1, name);
    const dir = { x: -Math.sin(p.yaw), y: 0, z: -Math.cos(p.yaw) };
    for (let d = 0; d < approach - site.yard; d++) {
      assert.ok(
        open.clear({ x: p.x + d * dir.x, z: p.z + d * dir.z }, 0.4),
        name + " at " + d,
      );
    }
    if (site.cricket) {
      const c = Math.cos(site.yaw),
        s = Math.sin(site.yaw);
      const at = (x, z) => ({
        x: site.x + x * c + z * s,
        z: site.z - x * s + z * c,
      });
      const stadium = site.cricket !== "maidan";
      const level = open.height(site.x, site.z);
      // Leave a clear path through the gate, with level turf on both sides of the wicket.
      for (let z = -site.approach; z <= site.yard; z++) {
        const point = at(0, z);
        assert.ok(open.clear(point, 0.4), name + " at " + z);
        if (Math.abs(z) <= site.approach)
          assert.equal(open.height(point.x, point.z), level, name);
      }
      for (let x = -site.approach; x <= site.approach; x += 4) {
        const q = at(x, 0);
        assert.ok(open.clear(q, 0.4), name);
        assert.equal(open.height(q.x, q.z), level, name);
      }
      assert.ok(!open.clear(stadium ? at(50, 50) : at(0, -37), 0.3), name);
      continue;
    }
    assert.equal(open.clear(site, 0.3), false, name);
    const hit = open.ray(
      { ...p, y: open.height(p.x, p.z) + 1.65 },
      dir,
      approach,
    );
    assert.ok(
      hit >= approach - site.yard && hit < approach,
      name + " at " + hit,
    );
  }
});

test("CSMT has a clear taxi lane, solid trains and walkable ramps above level track beds", async (t) => {
  const open = await loadMap(t);
  await open.prime(csmt.x, csmt.z);
  open.update(csmt.x, csmt.z);
  const tile = open.streamer.tileAt(csmt.x, csmt.z);
  const at = (u, v) => ({ x: csmt.x - v, z: csmt.z + u });
  const cars = [];
  const parking = createStreetParking(
    open,
    [],
    cars,
    (kind) => Object.assign(new T.Group(), { kind }),
    {
      reserved: taxiRank.map((b) => ({ ...b, kind: 1 })),
      shares: [1, 0],
    },
  );
  parking.update(at(-72, 31), null, []);
  for (const bay of taxiRank) {
    assert.ok(
      cars.some(
        (car) =>
          car.kind === 1 &&
          Math.hypot(bay.x - car.position.x, bay.z - car.position.z) < 0.01,
      ),
    );
    assert.ok(open.clear(bay, 1, true));
    assert.ok(Math.abs(open.height(bay.x, bay.z) - bay.y) < 0.001);
  }
  for (let u = -125; u <= 30; u++)
    assert.ok(open.clear(at(u, 31), 1.3, true), "taxi lane at " + u);
  for (const { u, v } of trains) {
    assert.ok(!open.clear(at(u, v), 0.3));
    assert.ok(!open.clear(at(u, v), 1, true));
  }
  for (const v of islands) {
    for (let k = 0; k <= ramp; k++) {
      const p = at(platformEnd - k, v + 2);
      assert.ok(
        Math.abs(
          open.height(p.x, p.z) - (csmt.level + (platformTop * k) / ramp),
        ) < 0.001,
      );
      assert.ok(open.clear({ ...p, y: open.height(p.x, p.z) }, 0.3));
      if (k > 0) assert.ok(!open.clear(p, 1, true));
    }
  }
  for (const i of lines.keys())
    for (let u = end; u <= -33; u += 2) {
      const p = at(u, trackAt(i, u));
      assert.ok(Math.abs(groundAt(tile, p.x, p.z) - csmt.level) < 0.001);
      assert.ok(!open.streets.surfaceAt(p.x, p.z));
      if (u < -144 && u > end + 3)
        assert.ok(open.clear(p, 1), "track " + i + " at " + u);
    }
});

test("shore and hill plants follow terrain and keep off pavements at both detail levels", () => {
  // Juhu, Powai and Aarey. Cover the four quadrants of the atlas.
  const kinds = new Set();
  for (const [key, x, z] of [
    ["0_-12", 65, -6078],
    ["5_-14", 2953, -6909],
    ["4_-16", 2048, -7928],
  ]) {
    const tile = readTile(key);
    const patch = (low) =>
      groundPatches(
        tile,
        streets,
        Math.floor(x / 128) * 128,
        Math.floor(z / 128) * 128,
        128,
        low,
      );
    const high = patch(false),
      low = patch(true);
    assert.ok(low.plants.length > 0 && high.plants.length > low.plants.length);
    const positions = new Set(high.plants.map((p) => p.x + "," + p.z));
    for (const p of low.plants) assert.ok(positions.has(p.x + "," + p.z));
    for (const p of [...high.plants, ...high.stones]) {
      if (p.type != null) kinds.add(p.type);
      assert.equal(p.y, groundAt(tile, p.x, p.z));
      assert.ok(!streets.paved(p.x, p.z, null, FOOTPATH + p.width / 2));
      for (const lake of tile.lakes) {
        if (p.x >= lake.x0 && p.x < lake.x1 && p.z >= lake.z0 && p.z < lake.z1)
          assert.ok(p.y >= lake.y - 0.38);
      }
    }
  }
  assert.deepEqual(kinds, new Set([0, 1, 2, 3]));
});

test("ground plants stream in a forest block with no buildings and retire with it", () => {
  const key = "4_-16",
    tile = readTile(key);
  const atlas = new T.Texture();
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: atlas },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  Object.assign(tile, { buildings: [], posts: [], trees: [], furniture: [] });
  const group = kit.build(tile, 2, key);
  const plants = () => group.children.filter((m) => m.material.map === atlas);
  assert.equal(plants().length, 0);
  kit.focus(tile.ox + 64, tile.oz + 64);
  const first = plants();
  assert.ok(first.length > 0);
  let retired = 0;
  for (const m of first) {
    assert.ok(m.isInstancedMesh && m.visible);
    assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    assert.ok(m.geometry.attributes.flex.array.includes(0));
    m.addEventListener("dispose", () => retired++);
  }
  kit.focus(tile.ox + 1024, tile.oz);
  assert.ok(first.every((m) => !m.visible));
  kit.retire(group);
  assert.equal(retired, first.length);
});

test("Kanheri Caves Road loops back at a flush crossing onto the trail", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "kanheri");
  await open.prime(site.x, site.z);
  for (let i = 0; i < 5; i++) open.update(site.x, site.z);
  const roads = open.streets.streets.filter(
    (s) => s.name === "Kanheri Caves Road",
  );
  const loop = roads.find((s) => s.a === s.b);
  assert.ok(loop);
  const climb = roads.find((s) => s.b === loop.a && s !== loop);
  assert.ok(climb);
  assert.ok(climb.half < 5.9 && loop.half === climb.half);
  assert.ok(Math.abs(climb.y.at(-2) - loop.y[0]) < 0.3);
  for (let s = 0; s < loop.length; s += 0.5) {
    const p = open.streets.along(loop, s);
    for (const side of [-1, 1]) {
      const x = p.x - side * 2 * p.dz,
        z = p.z + side * 2 * p.dx;
      assert.equal(open.streets.surfaceAt(x, z)?.kerb, false);
      assert.ok(open.clear({ x, z }, 1.1, true), "blocked lane at " + s);
    }
  }
  assert.equal(loop.crossings.length, 1);
  const crossing = open.streets.along(loop, loop.crossings[0]);
  assert.ok(Math.abs(crossing.x - site.x) < 0.5);
  let last = crossing.y;
  for (let z = crossing.z; z <= site.sight.z; z += 0.1) {
    const y = open.height(site.x, z);
    assert.ok(Math.abs(y - last) < 0.1, "step at " + z);
    assert.ok(open.clear({ x: site.x, z, y }, 0.4));
    last = y;
  }
  const clear = (u, v) => open.clear({ x: site.x - u, z: site.z - v }, 0.32);
  assert.ok(clear(6.9, 42.8), "open shelter");
  assert.ok(!clear(6.9, 41.5) && !clear(-6.9, 42), "bench and ticket window");
  for (const side of [-1, 1]) {
    const outerPost = open.height(site.x - side * 16.7, site.z - 14.32);
    assert.ok(
      Math.abs(outerPost - open.height(site.x, site.z)) < 0.01,
      "level gallery floor",
    );
    assert.ok(clear(side * 10.2, 14.32), "gallery entrance");
    assert.ok(!clear(side * 11.5, 14.32), "gallery post");
    assert.ok(!clear(side * 12.8, 12.28), "votive stupa");
  }
});

test("walk from the Kanheri trail through the doorway and around the stupa", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "kanheri");
  await open.prime(site.x, site.z);
  for (let i = 0; i < 5; i++) open.update(site.x, site.z);
  const point = (x, z) => ({ x: site.x - x, z: site.z - z });
  let height = open.height(site.sight.x, site.sight.z);
  function walk(x, z) {
    const p = point(x, z),
      y = open.height(p.x, p.z);
    assert.ok(open.clear({ ...p, y: height }, 0.36), JSON.stringify({ x, z }));
    assert.ok(Math.abs(height - y) < 0.105, "step at " + z);
    height = y;
  }
  const door = point(0, 9.5);
  const headroom = open.ray(
    { ...door, y: open.height(door.x, door.z) + 1.7 },
    { x: 0, y: 1, z: 0 },
    10,
  );
  assert.ok(headroom > 2.9 && headroom < 3.1);
  for (let z = site.approach; z > 3.5; z -= 0.1) walk(0, z);
  for (let i = 0; i <= 360; i++) {
    const a = (i * Math.PI) / 180;
    walk(3.5 * Math.sin(a), 3.5 * Math.cos(a));
  }
  for (let z = 3.5; z < site.approach; z += 0.1) walk(0, z);
  for (const [x, z] of [
    [2.8, 12.5],
    [4.8, -4],
    [0, 0],
    [7, 1],
    [0, -9],
  ])
    assert.ok(!open.clear(point(x, z), 0.32));
});

const inStation = (s) => (u, v) => ({
  x: s.x + u * Math.cos(s.yaw) + v * Math.sin(s.yaw),
  z: s.z - u * Math.sin(s.yaw) + v * Math.cos(s.yaw),
});
test("the Bandra porch and galleries remain walkable between the baggage and station wall", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "bandraStation");
  await open.prime(site.x, site.z);
  for (let i = 0; i < 6; i++) open.update(site.x, site.z);
  const point = inStation(site);
  const gallery = point(9, 5.42);
  const headroom = open.ray(
    { ...gallery, y: open.height(gallery.x, gallery.z) + 1.7 },
    { x: 0, y: 1, z: 0 },
    10,
  );
  assert.ok(headroom > 2.2 && headroom < 2.4);
  for (let z = 18; z > 5; z -= 0.25) assert.ok(open.clear(point(0, z), 0.36));
  for (let x = -21.5; x <= 21.5; x += 0.2)
    assert.ok(open.clear(point(x, 5.42), 0.36));
  for (const [x, z] of [
    [0, 3],
    [4.3, 9.3],
    [-7.8, 8.3],
    [13, 8.35],
  ])
    assert.ok(!open.clear(point(x, z), 0.32));
});

test("both Bandra footbridges can be walked over the tracks and back, and under", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "bandraStation");
  await open.prime(site.x, site.z);
  for (let i = 0; i < 6; i++) open.update(site.x, site.z);
  const base = open.height(site.x, site.z);
  const point = inStation(site);
  // Take a line of points as a walker would, carrying the height of the feet.
  function walk(from, to, y, r = 0.36) {
    const steps = Math.ceil(
      Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.05,
    );
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const u = from[0] + (to[0] - from[0]) * k,
        v = from[1] + (to[1] - from[1]) * k;
      const p = point(u, v);
      assert.ok(open.clear({ ...p, y }, r), `blocked at ${u}, ${v}, ${y}`);
      const next = open.height(p.x, p.z, y);
      assert.ok(Math.abs(next - y) < 0.12, `${next - y} step at ${u}, ${v}`);
      const boot = open.height(p.x, p.z, y, true);
      assert.ok(Math.abs(boot - next) < 0.2, `boot at ${u}, ${v}`);
      y = next;
    }
    return y;
  }
  for (const side of [-1, 1]) {
    const route = [
      [13, 10.8],
      [BRIDGE.deck, 10.8],
      [BRIDGE.deck, -36],
    ].map(([u, v]) => [side * u, v]);
    let y = walk(
      route[0],
      route[1],
      open.height(...Object.values(point(...route[0]))),
    );
    assert.ok(Math.abs(y - base - BRIDGE.rise) < 0.01);
    y = walk(route[1], route[2], y);
    assert.ok(y - base < -1.1, "down behind the tracks");
    y = walk(route[2], route[1], y);
    y = walk(route[1], route[0], y);
    assert.ok(Math.abs(y - base) < 0.05);
    // Nobody leaves by the railings.
    const up = base + BRIDGE.rise;
    for (const [u, v] of [
      [25, 12.3],
      [25, 9.2],
      [31.1, 10.8],
      [25.9, 0],
      [29.1, -12],
      [25.9, -25],
    ]) {
      const p = point(side * u, v);
      for (const y of [up, up + 0.9])
        assert.ok(
          !open.clear({ ...p, y: v < BRIDGE.back ? y - 2 : y }, 0.32),
          `${u}, ${v}`,
        );
    }
    // Under the landing there is headroom, under the first steps there is not.
    const below = point(side * 25, 10.8);
    assert.equal(
      open.height(below.x, below.z, base),
      open.height(below.x, below.z),
    );
    assert.ok(open.clear({ ...below, y: base }, 0.32));
    assert.ok(!open.clear({ ...point(side * 17, 10.8), y: base }, 0.32));
    // The crowd and the traffic keep off the steps.
    for (const [u, v] of [
      [15, 10.8],
      [BRIDGE.deck, -31],
    ]) {
      const p = point(side * u, v);
      assert.ok(!open.clear(p, 0.3));
      assert.ok(!open.clear({ ...p, y: base }, 1, true));
    }
    // The only way across: the train fills the tracks between the bridges.
    for (let u = 0; u < 48; u++) {
      const p = point(side * u, TRAIN.v);
      assert.ok(!open.clear({ ...p, y: base }, 0.32));
    }
  }
});

test("the railway runs clear of every building, flush with the roads it crosses", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "bandraStation");
  const point = inStation(site);
  // Straight past the platform, with the train over the first track.
  for (let u = -50; u <= 50; u += 5) {
    const p = point(u, STATION.line);
    assert.ok(Math.abs(railAt(p.x, p.z).off) < 0.06, `bend at ${u}`);
  }
  const seen = new Set();
  let crossings = 0;
  for (let z = FIRST; z <= LAST; z += 2) {
    const at = lineAt(z);
    const tile = prepared(at.x, z);
    if (!seen.has(tile)) {
      seen.add(tile);
      for (const b of tile.buildings)
        for (
          let k = Math.max(FIRST, b.z - 25);
          k < Math.min(LAST, b.z + 25);
          k++
        ) {
          const p = lineAt(k),
            dx = p.x - b.x,
            dz = k - b.z;
          const gap = Math.hypot(
            Math.max(0, Math.abs(dx * b.cos - dz * b.sin) - b.w / 2),
            Math.max(0, Math.abs(dx * b.sin + dz * b.cos) - b.d / 2),
          );
          assert.ok(gap > 5, `building ${b.x}, ${b.z} on the line`);
        }
    }
    const on = streets.surfaceAt(at.x, z);
    if (on && !on.kerb) {
      crossings++;
      assert.ok(Math.abs(at.y - on.y) < 0.12, `rails ${at.y - on.y} at ${z}`);
    } else
      for (const off of [-4, 0, 4])
        assert.ok(
          groundAt(tile, at.x + off, z) < at.y - 0.17 || on,
          `ballast buried at ${z - site.z}`,
        );
  }
  assert.ok(crossings > 5);
});
function prepared(x, z) {
  const key = tileKey(Math.floor(x / TILE), Math.floor(z / TILE));
  if (!prepared[key]) prepared[key] = prepareLandmarks(readTile(key));
  return prepared[key];
}

test("the Bandra platform is level, and reached by its ramps but not from the track", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "bandraStation");
  await open.prime(site.x, site.z);
  for (let i = 0; i < 6; i++) open.update(site.x, site.z);
  const base = open.height(site.x, site.z),
    point = inStation(site);
  for (let u = -51; u <= 51; u++) {
    const p = point(u, -10.9);
    assert.ok(Math.abs(open.height(p.x, p.z) - base) < 0.001);
    assert.ok(open.clear({ ...p, y: base }, 0.32), `blocked at ${u}`);
  }
  for (const side of [-1, 1]) {
    let y = base;
    for (let u = 51; u < 62; u += 0.1) {
      const p = point(side * u, -9.5);
      assert.ok(open.clear({ ...p, y }, 0.32), `ramp at ${side * u}`);
      const next = open.height(p.x, p.z);
      assert.ok(Math.abs(next - y) < 0.25, `${next - y} at ${side * u}`);
      y = next;
    }
    const track = point(side * 50.5, STATION.edge - 0.6),
      onto = point(side * 50.5, STATION.edge + 0.2);
    const low = open.height(track.x, track.z);
    assert.ok(low < base - 0.9);
    assert.ok(!open.clear({ ...onto, y: low }, 0.32));
  }
});

test("only the paving meets the Haji Ali courtyard walking plane at both detail levels", () => {
  const build = createMonuments(new T.MeshStandardMaterial());
  const site = LANDMARKS.find((s) => s.id === "hajiAli");
  const tile = { landmarks: [site], ox: site.x, oz: site.z };
  // Probe the local mesh before applying the island's rotation and lift.
  const caster = new T.Raycaster(
    new T.Vector3(),
    new T.Vector3(0, -1, 0),
    0,
    1.1,
  );
  for (const fine of [false, true]) {
    const [mesh] = finish(build(tile, fine));
    for (const x of [-12, 0, 12]) {
      caster.ray.origin.set(x, 1, 13);
      const hits = caster.intersectObject(mesh);
      assert.equal(
        hits.length,
        1,
        `overlapping surfaces at x=${x}, fine=${fine}`,
      );
      assert.ok(Math.abs(hits[0].point.y) < 0.001);
    }
  }
});

test("the entire Haji Ali walk reaches the mainland footpath without a step into the sea", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "hajiAli");
  await open.prime(site.x, site.z);
  for (let k = 0; k < 6; k++) open.update(site.x, site.z);
  const point = (u, v) => ({
    x: site.x + u * Math.cos(site.yaw) + v * Math.sin(site.yaw),
    z: site.z - u * Math.sin(site.yaw) + v * Math.cos(site.yaw),
  });
  let y = open.height(site.x, site.z);
  for (let v = 8; v < 140; v += 0.25) {
    const p = point(0, v),
      h = open.height(p.x, p.z);
    assert.ok(open.clear(p, 0.35), "blocked at " + v);
    assert.ok(Math.abs(h - y) < 0.27, "jump at " + v + " to " + h);
    y = h;
  }
  const land = point(0, 139);
  assert.ok(open.streets.surfaceAt(land.x, land.z)?.kerb);
  assert.ok(!open.clear(point(0, 65), 1, true));
  assert.ok(!open.clear(point(3, 65), 0.35));
});

test("Gilbert Hill steps connect the street level with the summit in both directions", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "gilbert");
  await open.prime(site.x, site.z);
  for (let k = 0; k < 6; k++) open.update(site.x, site.z);
  const point = (r, a) => ({
    x: site.x + Math.sin(a) * r,
    z: site.z + Math.cos(a) * r,
  });
  const route = [],
    mid = (STAIRS.inner + STAIRS.outer) / 2,
    angle = STAIRS.end + STAIRS.landing / 2;
  for (let a = STAIRS.start - 0.05; a < angle; a += 0.004)
    route.push(point(mid, a));
  for (let r = mid; r > 7; r -= 0.09) route.push(point(r, angle));
  let y = open.height(route[0].x, route[0].z);
  for (const p of [...route, ...route.slice().reverse()]) {
    assert.ok(
      open.clear({ ...p, y }, 0.32),
      "blocked at " + JSON.stringify({ ...p, y }),
    );
    const next = open.height(p.x, p.z);
    assert.ok(
      Math.abs(next - y) < 0.06,
      "step at " + JSON.stringify({ ...p, y, next }),
    );
    y = next;
  }
  assert.ok(!open.clear(point(mid, 0), 0.32));
  assert.ok(!open.clear(point(mid, STAIRS.start), 1, true));
  assert.ok(
    !open.clear(
      { x: site.x - 4.4, z: site.z + 4, y: open.height(site.x, site.z) },
      0.32,
    ),
  );
});

test("parking keeps all four corners on asphalt, outside traffic lanes and taxi stops", () => {
  const { stops } = createFareMap({
    streets,
    places: map.places,
    covers: isOpen,
  });
  const bays = parkingBays(streets, stops);
  assert.ok(bays.length > 6000);
  for (const b of bays) {
    const on = streets.surfaceAt(b.x, b.z);
    const street = on.street;
    assert.ok(street.class < 2);
    // Half as wide as a car themselves, from those that pass close by.
    for (const wide of [0.39, 0.85, 1.2])
      assert.ok(
        street.half + FOOTPATH - on.edge - roadBand(street, wide)[1] >
          wide + 0.9,
        street.name,
      );
    assert.ok(
      !stops.some((q) => (q.x - b.x) ** 2 + (q.z - b.z) ** 2 < 9 ** 2),
      street.name,
    );
    const sin = Math.sin(b.yaw),
      cos = Math.cos(b.yaw);
    for (const u of [-0.9, 0.9])
      for (const v of [-2.2, 2.2]) {
        const road = streets.surfaceAt(
          b.x + cos * u + sin * v,
          b.z - sin * u + cos * v,
        );
        assert.ok(road?.street === street && !road.kerb, street.name);
      }
  }
});

test("drivable parked vehicles follow the player across districts within a fixed budget", async (t) => {
  const open = await loadMap(t);
  const { stops } = createFareMap({
    streets: open.streets,
    places: map.places,
    covers: isOpen,
  });
  const cars = [];
  let created = 0,
    active;
  const parking = createStreetParking(
    open,
    stops,
    cars,
    () => {
      created++;
      return new T.Group();
    },
    { low: true },
  );
  for (const sight of SIGHTS) {
    // Parking is tested on the road network. The Trombay overlook is
    // several hundred metres from its nearest kerb.
    const p =
      sight.name === "Trombay Hill"
        ? open.kerbside(sight.x, sight.z)
        : open.arrival(sight);
    await open.prime(p.x, p.z);
    for (let k = 0; k < 6; k++) open.update(p.x, p.z);
    if (active) active.position.set(p.x, open.height(p.x, p.z), p.z);
    parking.update(p, active, []);
    assert.ok(
      cars.length >= 4 && cars.length <= 12,
      sight.name + " " + cars.length,
    );
    assert.ok(created <= 12);
    if (active) {
      assert.ok(cars.includes(active));
      assert.equal(active.position.x, p.x);
      assert.equal(active.position.z, p.z);
    }
    for (const car of cars) {
      assert.ok(car.visible);
      if (car !== active) assert.ok(open.clear(car.position, 1, true));
      for (const other of cars)
        if (car !== other)
          assert.ok(car.position.distanceTo(other.position) >= 6);
    }
    active ??= cars[0];
  }
  parking.update({ x: 76, z: 31 }, null, []);
  assert.equal(cars.length, 0);
});

test("cars down the street are drawn where the real ones will stand", async (t) => {
  const open = await loadMap(t),
    cars = [],
    far = [],
    shares = [1, 1, 0.2];
  const parking = createStreetParking(
    open,
    [],
    cars,
    (kind) => Object.assign(new T.Group(), { kind }),
    { shares, far: (kind, places) => (far[kind] = places) },
  );
  const p = open.arrival(SIGHTS.find((s) => s.name === "Dadar") ?? SIGHTS[0]),
    at = (m) => new T.Vector3().setFromMatrixPosition(m);
  await open.prime(p.x, p.z);
  for (let k = 0; k < 6; k++) open.update(p.x, p.z, 0, 0, Infinity);
  let swaps = 0,
    was = null;
  for (let x = 0; x <= 160; x += 4) {
    const spot = { x: p.x + x, z: p.z };
    parking.update(spot, null, []);
    assert.equal(far.length, shares.length + 2);
    const places = far.flatMap((list, kind) =>
      list.map((m) => ({ kind, at: at(m) })),
    );
    if (was)
      for (const car of cars)
        if (!was.cars.includes(car)) {
          // It takes the place of one like it, so nobody sees it arrive.
          assert.ok(
            was.places.some(
              (o) =>
                o.kind === car.kind && o.at.distanceTo(car.position) < 0.01,
            ),
          );
          swaps++;
        }
    for (const o of places)
      assert.ok(cars.every((c) => c.position.distanceTo(o.at) > 4));
    was = { places, cars: [...cars] };
  }
  assert.ok(swaps > 0);
  assert.ok(
    was.places.some((o) => Math.hypot(o.at.x - p.x - 160, o.at.z - p.z) > 200),
  );
});

test("kinds of cars are as common as their shares", () => {
  const seen = [0, 0, 0];
  for (let i = 0; i < 1000; i++) seen[pickKind([1, 3, 1], i / 1000)]++;
  assert.deepEqual(seen, [200, 600, 200]);
  assert.equal(pickKind([1, 1], 1), 1);
});

test("Powai Lake opens on the bank with a continuous walk to the pavilion", async (t) => {
  const open = await loadMap(t);
  const start = open.arrival(SIGHTS.find((s) => s.name === pier.name));
  assert.equal(start.yaw, 0);
  assert.equal(start.x, pier.x);
  await open.prime(start.x, start.z);
  for (let i = 0; i < 6; i++) open.update(start.x, start.z);
  let y = open.height(start.x, start.z + 3);
  for (let z = start.z + 3; z > pier.z - pier.tip + 0.5; z -= 0.1) {
    const h = open.height(start.x, z);
    assert.ok(open.clear({ x: start.x, z, y }, 0.36), "blocked at " + z);
    assert.ok(Math.abs(h - y) < 0.25, "step at " + z);
    if (z < pier.z) assert.equal(h, pier.y);
    y = h;
  }
  const deck = { x: pier.x, z: pier.z - 27, y };
  assert.equal(open.place(deck.x, deck.z), pier.name);
  assert.equal(open.clear(deck, 0.36, true), false);
  for (const x of [3.52, -3.52, 6.85, -6.85])
    assert.ok(!open.clear({ ...deck, x: deck.x + x }, 0.36));
  assert.ok(open.clear({ ...deck, x: deck.x + 5 }, 0.36));
  assert.ok(!open.clear({ ...deck, z: pier.z - pier.tip - 1 }, 0.36));
  const roof = open.ray({ ...deck, y: y + 1.7 }, { x: 0, y: 1, z: 0 }, 10);
  assert.ok(roof > 1.5 && roof < 1.7);
});

test("floating scenery stays over open water and low detail retains a subset at all ten lakes", () => {
  const counts = { launch: 0, skiff: 0, lilies: 0, ducks: 0 },
    levels = new Set();
  for (const key of map.tiles) {
    const tile = prepareLandmarks(readTile(key));
    const all = waterlife(tile, streets);
    const low = waterlife(tile, streets, true);
    for (const item of low) {
      assert.deepEqual(
        item,
        all.find((p) => p.x === item.x && p.z === item.z),
      );
      counts[item.kind]++;
      if (item.y !== SEA_LEVEL) levels.add(item.y);
    }
    for (const { kind, x, y, z } of all) {
      const sea = y === SEA_LEVEL;
      assert.ok(isOpen(x, z));
      assert.ok(!streets.paved(x, z, null, sea ? 15 : 6));
      if (sea) {
        assert.ok(kind === "launch" || kind === "skiff");
        assert.equal(islandHeight(x, z, -7), null);
      } else {
        assert.ok(!onPier(x, z, -3.4));
        assert.ok(
          tile.lakes.some(
            (l) =>
              l.y === y &&
              x - 3.4 > l.x0 &&
              x + 3.4 < l.x1 &&
              z - 3.4 > l.z0 &&
              z + 3.4 < l.z1,
          ),
          key,
        );
      }
      const r = sea ? 7 : 3.4;
      for (const dx of [-r, 0, r])
        for (const dz of [-r, 0, r])
          assert.ok(groundAt(tile, x + dx, z + dz) < y, key);
    }
  }
  assert.equal(levels.size, 10);
  assert.ok(Object.values(counts).every((n) => n > 40));
});

test("water models reuse geometry across tile loads and release instance buffers", () => {
  const kit = createKit({
    textures: { sprays: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const seen = new Set();
  for (const key of ["5_-14", "0_-12"]) {
    const tile = prepareLandmarks(readTile(key));
    Object.assign(tile, { buildings: [], posts: [], trees: [], furniture: [] });
    const water = (g) =>
      g.children.filter((m) =>
        ["skiff", "launch", "lilies", "ducks"].includes(m.name),
      );
    const far = kit.build(tile, 1, key);
    assert.equal(water(far).length, 0);
    kit.retire(far);
    const models = new Map();
    for (let i = 0; i < 2; i++) {
      const group = kit.build(tile, 2, key);
      const meshes = water(group);
      let retired = 0;
      for (const mesh of meshes) {
        seen.add(mesh.name);
        assert.ok(mesh.isInstancedMesh && mesh.count > 0);
        assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
        assert.ok(
          mesh.geometry.attributes.position.array.every(Number.isFinite),
        );
        if (i) assert.equal(mesh.geometry, models.get(mesh.name));
        models.set(mesh.name, mesh.geometry);
        mesh.addEventListener("dispose", () => retired++);
      }
      kit.retire(group);
      assert.equal(retired, meshes.length);
    }
  }
  assert.deepEqual(seen, new Set(["skiff", "launch", "lilies", "ducks"]));
});

test("market sellers and their customers face the counter from clear ground", async (t) => {
  const open = await loadMap(t);
  for (const site of new Set(handcarts.map((c) => c.site))) {
    await open.prime(site.x, site.z);
    for (let i = 0; i < 7; i++) open.update(site.x, site.z);
    for (const cart of handcarts.filter((c) => c.site === site)) {
      const { vendor, customer } = cartVisitors(cart);
      const x = site.x + cart.x * site.cos + cart.z * site.sin;
      const z = site.z - cart.x * site.sin + cart.z * site.cos;
      for (const visitor of [vendor, customer]) {
        const label =
          site.id +
          " " +
          cart.x +
          "," +
          cart.z +
          " " +
          (visitor === vendor ? "vendor" : "customer");
        assert.ok(open.clear(visitor, 0.3), label);
        assert.ok(!open.streets.surfaceAt(visitor.x, visitor.z), label);
        const toward =
          (x - visitor.x) * Math.sin(visitor.yaw) +
          (z - visitor.z) * Math.cos(visitor.yaw);
        assert.ok(toward > 0.7, label);
      }
    }
  }
});

test("district shaders receive the live wind clock", () => {
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  kit.materials.monument.onBeforeCompile(shader);
  assert.equal(shader.uniforms.breeze, windTime);
});

test("market fabrics have anchored and loose edges in the merged meshes", () => {
  const build = createMonuments(new T.MeshStandardMaterial());
  for (const [id, cloth] of [
    ["dharavi", 27],
    ["juhu", 28],
  ]) {
    const site = districts.find((s) => s.id === id);
    const [{ geometry, customDepthMaterial }] = finish(
      build({ landmarks: [site], ox: 0, oz: 0 }, true),
    );
    const depth = { ...T.ShaderLib.depth, uniforms: {} };
    customDepthMaterial.onBeforeCompile(depth);
    assert.equal(depth.uniforms.breeze, windTime);
    for (const a of Object.values(geometry.attributes))
      assert.ok(a.array.every(Number.isFinite), id);
    const { uv } = geometry.attributes;
    const rows = new Set();
    for (let i = 0; i < uv.count; i++)
      if (Math.floor(uv.getX(i)) === cloth) rows.add(uv.getY(i));
    assert.ok(rows.has(0) && rows.has(1) && rows.size >= 4, id);
  }
});

test("the lanterns of the promenades light the paving around them", () => {
  const build = createMonuments(new T.MeshStandardMaterial());
  for (const id of ["worli", "carter", "csmt"])
    for (const fine of [true, false]) {
      const site = [...LANDMARKS, ...districts].find((s) => s.id === id);
      const [model, light] = finish(
        build({ landmarks: [site], ox: 0, oz: 0 }, fine),
      );
      assert.equal(light?.material, glowMaterial, id);
      assert.deepEqual(light.position, model.position);
      assert.equal(light.rotation.y, model.rotation.y);
      const m = new T.Matrix4();
      for (let i = 0; i < light.count; i++) {
        light.getMatrixAt(i, m);
        // The volume hangs from the flame down to the paving.
        const foot = m.elements[13] + light.geometry.userData.ground.x;
        if (id === "csmt") assert.ok(Math.abs(foot) < 0.45, `${foot}`);
      }
    }
});

test("no landmark is built in one go", () => {
  const build = createMonuments(new T.MeshStandardMaterial());
  for (const id of [
    "antilia",
    "hajiAli",
    "borivali",
    "pagoda",
    "dharavi",
    "csmt",
  ]) {
    const site = [...LANDMARKS, ...districts].find((s) => s.id === id);
    const steps = build({ landmarks: [site], ox: 0, oz: 0 }, true);
    let count = 0;
    while (!steps.next().done) count++;
    assert.ok(count > 20, `${id}: ${count} steps`);
  }
});

test("the loading screen gets a sample of everything rare", async (t) => {
  const scene = new T.Scene(),
    open = await loadMap(t, scene);
  const look = (o) => [o.material.uuid, kindOf(o), shadowKindOf(o)].join();
  const samples = new Set(open.samples().map(look));
  const rare =
    /^(animal-|planting-|plumes|gulls|Flamingos|Thane Creek|Wader|Dharavi)/;
  const met = new Set();
  for (const id of [
    "aarey",
    "borivali",
    "creek",
    "dharavi",
    "juhu",
    "carter",
  ]) {
    const { x, z } = [...LANDMARKS, ...districts].find((s) => s.id === id);
    await open.prime(x, z);
    for (let k = 0; k < 4; k++) open.update(x, z, 0, 0, 5000);
    scene.traverse((o) => {
      if (!o.isMesh || !rare.test(o.name)) return;
      met.add(o.name.split("-")[0]);
      assert.ok(samples.has(look(o)), o.name);
    });
  }
  for (const name of ["animal", "planting", "gulls", "Flamingos in flight"])
    assert.ok(met.has(name), name);
});

test("district walking routes turn back clear of traffic, vendor carts and the water", async (t) => {
  const open = await loadMap(t);
  for (const walk of walks) {
    await open.prime(walk.x, walk.z);
    for (let i = 0; i < 7; i++) open.update(walk.x, walk.z);
    for (const off of [0.75, 1.5, 2.25]) {
      const r = { walk, off, dir: 1, s: walk.start };
      const dirs = new Set();
      for (let i = 0; i < 30; i++) {
        const a = walkPoint(r),
          b = followWalk(r);
        dirs.add(r.dir);
        for (let j = 0; j <= 16; j++) {
          const x = a.x + ((b.x - a.x) * j) / 16,
            z = a.z + ((b.z - a.z) * j) / 16;
          const surface = open.streets.surfaceAt(x, z);
          assert.ok(
            !surface || (walk.id === "borivali" && surface.kerb),
            walk.id + " " + x + "," + z,
          );
          assert.ok(open.clear({ x, z }, 0.32), walk.id + " " + x + "," + z);
        }
      }
      assert.equal(dirs.size, 2);
    }
  }
});

test("the station leaves clearance for buses and the sea walks have solid outside walls", async (t) => {
  const open = await loadMap(t);
  for (const s of districts) {
    await open.prime(s.x, s.z);
    for (let i = 0; i < 6; i++) open.update(s.x, s.z);
    const at = (u, v) => ({
      x: s.x + u * s.cos + v * s.sin,
      z: s.z - u * s.sin + v * s.cos,
    });
    const tile = open.streamer.tileAt(s.x, s.z);
    assert.equal(tile.landmarks.filter((l) => l.id === s.id).length, 1);
    if (s.sight) {
      assert.deepEqual(
        open.arrival(SIGHTS.find((p) => p.name === s.name)),
        s.sight,
      );
      assert.ok(open.clear(s.sight, 0.4), s.name);
    }
    if (s.id === "borivali") {
      for (let x = -9; x <= 9; x += 3) assert.ok(open.clear(at(x, 0), 1, true));
      const gap = open.ray({ ...at(0, 0), y: s.y }, { x: 0, y: 1, z: 0 }, 20);
      assert.ok(gap >= 5.9 && gap < 6.1);
      assert.ok(!open.clear(at(17.4, 12), 0.34));
    }
    if ("edge" in s) {
      for (let v = -38; v <= 38; v++) {
        const p = at(-s.edge - 3, v);
        assert.ok(open.clear(p, 0.36), s.id);
        assert.ok(!open.clear(p, 1, true));
        assert.ok(!open.clear(at(-s.edge - 6.64, v), 0.36));
      }
    }
    if (s.id === "trombay") {
      assert.ok(open.height(s.x, s.z) > 110);
      assert.ok(!open.clear(at(0, -6), 0.32));
    }
  }
});

test("furniture on the streamed map breaks, and its tile remembers", async (t) => {
  const open = await loadMap(t);
  const p = open.arrival(SIGHTS[0]);
  await open.prime(p.x, p.z);
  for (let k = 0; k < 4; k++) open.update(p.x, p.z);
  const props = [];
  open.yard.near(p.x - 300, p.z - 300, p.x + 300, p.z + 300, (q) =>
    props.push(q),
  );
  assert.equal(new Set(props).size, props.length);
  const near = (kind) =>
    props
      .filter((q) => q.kind === kind)
      .sort(
        (a, b) =>
          Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z),
      )[0];
  const lamp = near("lamp");
  assert.ok(lamp);
  assert.ok(!open.clear({ x: lamp.x, z: lamp.z }, 0.3));
  const parts = open.yard.take(lamp);
  lamp.broken = true;
  assert.ok(parts.length >= 1, "its post, and its plate if it has one");
  const e = parts[0].matrix.elements;
  assert.ok(Math.hypot(e[12] - lamp.x, e[14] - lamp.z) < 3);
  assert.ok(open.clear({ x: lamp.x, z: lamp.z }, 0.3), "no longer in the way");
  assert.equal(open.yard.take(lamp).length, 0);
  open.yard.mend(lamp);
  lamp.broken = false;
  assert.equal(open.yard.take(lamp).length, parts.length);
  open.yard.mend(lamp);
});

test("a tree felled in the woods takes its distant stand-in along", () => {
  const tile = readTile(
    map.tiles.find((key) => {
      const t = readTile(key);
      Object.assign(t, scatter(t, streets, key, free));
      return t.trees.length > 500;
    }),
  );
  const key = tileKey(tile.tx, tile.tz);
  Object.assign(tile, scatter(tile, streets, key, free));
  const felled = tile.trees.find((t) => !t.palm);
  felled.broken = true;
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const group = kit.build(tile, 2, key),
    clumps = group.children.filter((m) => m.userData.standIn),
    m = new T.Matrix4();
  assert.ok(clumps.length);
  let gone = 0;
  for (const mesh of clumps)
    ownersOf(mesh).forEach((owner, i) => {
      mesh.getMatrixAt(i, m);
      assert.equal(m.determinant() === 0, owner === felled);
      if (owner === felled) gone++;
    });
  assert.equal(gone, 1);
  kit.retire(group);
});

test("footpaths drop their kerbs to let the railway across", () => {
  let crossed = 0;
  for (const [from, to] of crossings)
    for (let z = from; z < to; z += 0.5) {
      const at = lineAt(z),
        on = streets.surfaceAt(at.x, z);
      if (!on) continue;
      crossed++;
      // The rails show above the paving without standing proud of it.
      assert.ok(at.y - on.y > 0 && at.y - on.y < 0.2, `${z}: ${at.y - on.y}`);
    }
  assert.ok(crossed > 40, `${crossed} points`);
});

test("every pin on the map can be reached by road", async (t) => {
  const open = await loadMap(t);
  const pins = [
    ...SIGHTS.map((s) => ({ name: s.name, ...open.arrival(s) })),
    ...open.landmarks.map(({ name, sight }) => ({ ...sight, name })),
  ];
  assert.ok(pins.length >= 19);
  for (const { name, x, z } of pins) {
    await open.prime(x, z);
    open.update(x, z, 0, 0);
    // Walk out from the pin, round whatever is in the way, to the asphalt.
    const seen = new Set(["0_0"]),
      queue = [[0, 0]];
    let reached = false;
    for (const [i, j] of queue) {
      const on = open.streets.surfaceAt(x + i, z + j);
      if (on && !on.kerb) {
        reached = true;
        break;
      }
      for (const [u, v] of [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ]) {
        // Haji Ali is at the far end of its causeway, 100 m from the road.
        const k = u + "_" + v;
        if (seen.has(k) || Math.hypot(u, v) > 100) continue;
        seen.add(k);
        if (open.clear({ x: x + u, z: z + v }, 0.4)) queue.push([u, v]);
      }
    }
    assert.ok(reached, name);
  }
});
