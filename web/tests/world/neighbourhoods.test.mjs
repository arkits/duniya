// The planting, animals, market yard and lakefront around the map pins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import {
  bandra,
  crossings,
  bridgeCircuit,
  onBridge,
} from "../../src/world/open/footbridges.ts";
import { bandraRank } from "../../src/world/open/bandra-autos.ts";
import { districtFolk, promenadeSeats } from "../../src/crowd/district-folk.ts";
import {
  createStreetParking,
  parkingBays,
} from "../../src/vehicles/street-parking.ts";
import {
  bungalow,
  cafe,
  CHAIR_GAP,
  festoon,
  tables,
} from "../../src/world/open/cafe-layout.ts";
import {
  approaches,
  onApproach,
  stalls,
} from "../../src/world/open/approaches.ts";
import {
  boardwalkLevel,
  deck,
  hides,
  pier as jetty,
  rails,
  screens,
} from "../../src/world/open/boardwalk.ts";
import {
  containers,
  districts,
  shores,
} from "../../src/world/open/district-layout.ts";
import { HARBOUR } from "../../src/world/open/district-layout.ts";
import { ships } from "../../src/world/open/docks.ts";
import { moodAt } from "../../src/world/open/moods.ts";
import { plumes } from "../../src/world/open/plumes.ts";
import { flocks } from "../../src/world/open/gulls.ts";
import { SEA_LEVEL } from "../../src/render/atmosphere.ts";
import { animals, createFauna } from "../../src/world/open/fauna.ts";
import { LANDMARKS, prepareLandmarks } from "../../src/world/open/landmarks.ts";
import { GARLAND } from "../../src/world/open/forecourts.ts";
import { monumentShader } from "../../src/world/open/monuments.ts";
import { createKit } from "../../src/world/open/mesh.ts";
import { lakeSeats, lakeWalk, pier } from "../../src/world/open/pier-layout.ts";
import { forestDepth, planting } from "../../src/world/open/planting.ts";
import { railwayWalls } from "../../src/world/open/railway.ts";
import { boulders, seaRocks } from "../../src/world/open/sea-rocks.ts";
import { scatter } from "../../src/world/open/scatter.ts";
import {
  autoRank,
  backdrop,
  barrier,
  buses,
  crossing,
  marketStalls,
  station,
  yardLevel,
} from "../../src/world/open/station-layout.ts";
import { depotWalk, walks, walkPoint } from "../../src/world/open/walks.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile, groundAt } from "../../src/world/open/tile.ts";
import { gunStores } from "../../src/world/open/gun-stores.ts";
import { loadMap } from "./load-map.mjs";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const streets = createStreets(map);
const keyAt = (p) => Math.floor(p.x / 512) + "_" + Math.floor(p.z / 512);
function readTile(key) {
  const b = readFileSync(new URL("tiles/" + key + ".bin", dir));
  return prepareLandmarks(
    decodeTile(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      ...key.split("_").map(Number),
    ),
  );
}
async function visit(open, p) {
  await open.prime(p.x, p.z);
  for (let i = 0; i < 7; i++) open.update(p.x, p.z);
}
const find = (id) =>
  approaches.get(id) ??
  (id === pier.id ? pier : districts.find((s) => s.id === id));
function at(s, u, v) {
  const cos = Math.cos(s.yaw),
    sin = Math.sin(s.yaw);
  return { x: s.x + u * cos + v * sin, z: s.z - u * sin + v * cos };
}

test("planting stays off the carriageway and fills the woods at Aarey", () => {
  const count = {};
  for (const key of map.tiles)
    for (const p of planting(readTile(key))) {
      count[p.kind] = (count[p.kind] ?? 0) + 1;
      assert.ok(Number.isFinite(p.y));
      if (p.kind === "shaft") continue;
      const on = streets.surfaceAt(p.x, p.z);
      assert.ok(!on || on.kerb, `${p.kind} at ${p.x},${p.z}`);
    }
  assert.ok(count.bamboo > 12 && count.fern > 150 && count.shaft > 4);
  const { x, z } = find("aarey");
  assert.equal(forestDepth(x, z), 1);
  assert.equal(forestDepth(x + 280, z), 0);
});

test("animal bodies, heads and tails face outwards", () => {
  // Inward winding exposes the backs of limbs through the near flank.
  // Each closed part should enclose a positive signed volume.
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (const { geometry, material } of createFauna().samples()) {
    const { position, uv } = geometry.attributes;
    const volume = new Map();
    const indices = geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const part = uv.getX(indices[i]);
      a.fromBufferAttribute(position, indices[i]);
      b.fromBufferAttribute(position, indices[i + 1]);
      c.fromBufferAttribute(position, indices[i + 2]);
      volume.set(part, (volume.get(part) ?? 0) + a.dot(b.cross(c)) / 6);
    }
    for (const [part, value] of volume)
      assert.ok(value > 0, `${material.customProgramCacheKey()} part ${part}`);
  }
});

test("animals keep clear of traffic, walls and one another", async (t) => {
  const open = await loadMap(t);
  for (const id of new Set(animals.map((a) => a.site))) {
    const s = find(id);
    await visit(open, s);
    const herd = animals.filter((a) => a.site === id);
    for (const [i, a] of herd.entries()) {
      const p = at(s, a.u, a.v),
        on = open.streets.surfaceAt(p.x, p.z);
      const label = `${a.kind} ${id} ${a.u},${a.v}`;
      assert.ok(!on || on.kerb, label);
      if (a.lift == null)
        assert.ok(open.clear({ ...p, y: open.height(p.x, p.z) }, 0.25), label);
      for (const b of herd.slice(i + 1))
        assert.ok(Math.hypot(a.u - b.u, a.v - b.v) > 0.5, label);
      for (const f of districtFolk())
        assert.ok(
          a.lift != null || Math.hypot(f.x - p.x, f.z - p.z) > 0.9,
          label + " meets a person",
        );
    }
  }
});

test("stallholders, friends and the watchman stand on clear ground", async (t) => {
  const open = await loadMap(t),
    folk = districtFolk();
  let here = null;
  for (const [i, f] of folk.entries()) {
    const key = keyAt(f);
    if (key !== here) await visit(open, f);
    here = key;
    const label = `${f.role} ${i} at ${f.x.toFixed(1)},${f.z.toFixed(1)}`;
    assert.ok(open.clear({ ...f, y: open.height(f.x, f.z) }, 0.25), label);
    const on = open.streets.surfaceAt(f.x, f.z);
    assert.ok(!on || on.kerb, label);
    if (f.server == null) continue;
    const s = folk[f.server];
    assert.equal(s.role, "vendor");
    const toward =
      (s.x - f.x) * Math.sin(f.yaw) + (s.z - f.z) * Math.cos(f.yaw);
    assert.ok(toward > 1.5 && toward < 4, label);
  }
  assert.equal(
    folk.filter((f) => f.role === "vendor").length,
    // and two at the Carter Road juice counter
    marketStalls.length + stalls.length + 2 + gunStores.size,
  );
});

test("the Borivali market can be walked from end to end", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  const under = { x: station.x + crossing.u, y: station.y, z: station.z };
  assert.ok(open.clear(under, 1, true));
  assert.ok(Math.abs(open.ray(under, { x: 0, y: 1, z: 0 }, 20) - 6) < 0.1);
  let y = open.height(station.x - 22.5, station.z + 44);
  for (let v = 44; v > -36; v -= 0.2) {
    const p = { x: station.x - 22.5, z: station.z + v, y };
    const h = open.height(p.x, p.z);
    assert.ok(open.clear(p, 0.4), "blocked at " + v);
    assert.ok(Math.abs(h - y) < 0.1, "step at " + v);
    assert.ok(Math.abs(h - station.y - yardLevel(v)) < 0.12, "level at " + v);
    y = h;
  }
  for (const s of marketStalls)
    assert.ok(
      !open.clear(
        { x: station.x + s.u, z: station.z + s.v, y: station.y + 0.2 },
        0.3,
      ),
    );
});

test("Borivali queues and walking routes clear the parked buses and autos", () => {
  function check({ x, z }) {
    for (const bus of buses)
      assert.ok(
        Math.abs(x - station.x - bus.u) > 1.67 ||
          Math.abs(z - station.z - bus.v) > 4.45,
        `bus at ${x},${z}`,
      );
    for (const auto of autoRank) {
      const dx = x - auto.x,
        dz = z - auto.z,
        c = Math.cos(auto.yaw),
        s = Math.sin(auto.yaw);
      assert.ok(
        Math.abs(dx * c - dz * s) > 1.05 || Math.abs(dx * s + dz * c) > 1.85,
        `auto at ${x},${z}`,
      );
    }
  }
  for (const f of districtFolk()) {
    if (Math.hypot(f.x - station.x, f.z - station.z) > 60) continue;
    check(f);
    assert.ok(Math.abs(f.z - station.z - crossing.v) > crossing.depth / 2);
  }
  for (const walk of walks.filter((w) => w.id === "borivali"))
    for (const off of [0.75, 1.5, 2.25])
      for (let s = walk.start; s <= walk.end; s += 0.25)
        check(walkPoint({ walk, off, s, dir: 1 }));
  assert.ok(
    depotWalk.start < crossing.u - crossing.width / 2 &&
      depotWalk.end > crossing.u + crossing.width / 2,
  );
  assert.equal(depotWalk.z, station.z + crossing.v);
});

test("autos wait in their rank without parking on one another", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  const cars = buses.map(({ u, v }) => {
      const bus = new T.Group();
      bus.position.set(station.x + u, station.y + yardLevel(v), station.z + v);
      return bus;
    }),
    autos = [];
  const parking = createStreetParking(
    open,
    [],
    cars,
    (kind, rank) => {
      const car = new T.Group();
      if (rank) autos.push(car);
      return car;
    },
    { ranks: autoRank },
  );
  parking.update({ x: station.x - 20, z: station.z }, null, []);
  assert.equal(autos.length, autoRank.length);
  for (const a of autos)
    for (const b of cars)
      if (a !== b) assert.ok(a.position.distanceTo(b.position) > 2.9);
  assert.ok(parkingBays(open.streets, []).every((b) => !b.rank));
});

test("the Powai lakefront is level from the bank to the railing", async (t) => {
  const open = await loadMap(t);
  await visit(open, pier);
  const z = pier.z - 4;
  for (let u = lakeWalk.west + 1; u < lakeWalk.east - 1; u += 0.25) {
    const p = { x: pier.x + u, z, y: pier.y };
    assert.equal(open.height(p.x, p.z), pier.y);
    assert.ok(open.clear(p, 0.4), "blocked at " + u);
  }
  const rail = (u) => ({
    x: pier.x + u,
    y: pier.y,
    z: pier.z - lakeWalk.depth - 0.4,
  });
  assert.ok(!open.clear(rail(-30), 0.36), "the lake is fenced off");
  for (const u of lakeSeats)
    assert.ok(!open.clear({ x: pier.x + u, y: pier.y, z: pier.z - 1.2 }, 0.2));
});

test("distant woods trade leaf cards for solid crowns", () => {
  const aarey = find("aarey"),
    key = keyAt(aarey),
    tile = readTile(key);
  Object.assign(
    tile,
    scatter(tile, streets, key, () => false),
  );
  const kit = createKit({
    textures: { sprays: new T.Texture(), groundcover: new T.Texture() },
    streets,
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const group = kit.build(tile, 2, key);
  const shown = (material) =>
    group.children
      .filter((m) => m.isInstancedMesh && m.material === material && m.visible)
      .reduce((n, m) => n + m.count, 0);
  kit.focus(aarey.x, aarey.z);
  const near = shown(kit.materials.leaves);
  assert.ok(near > 0);
  kit.focus(aarey.x + 2000, aarey.z);
  assert.ok(shown(kit.materials.leaves) > near);
  const names = new Set(group.children.map((m) => m.name));
  for (const n of ["planting-bamboo", "planting-fern", "animal-cow"])
    assert.ok(names.has(n), n);
  kit.retire(group);
});

test("the low sun belongs to the west coast and Powai, and fades before Fort", () => {
  const mood = (id, y = 2) => moodAt(find(id).x, y, find(id).z);
  for (const id of ["juhu", "carter", "worli", "powai"])
    assert.ok(mood(id).golden > 0.7, id);
  for (const id of ["dharavi", "aarey", "borivali", "malabar", "trombay"])
    assert.equal(mood(id).golden, 0, id);
  assert.deepEqual(moodAt(0, 0, 0), {
    forest: 0,
    golden: 0,
    dusk: 0,
    lookout: 0,
  });
  assert.equal(mood("trombay", 118).lookout, 1);
  assert.equal(mood("trombay", 20).lookout, 0);
  // The damp of the woods stays among the trees.
  assert.equal(mood("aarey", find("aarey").y + 2).forest, 1);
  assert.equal(mood("aarey", find("aarey").y + 60).forest, 0);
  // No visible jump anywhere on the way out.
  const { x, z } = find("juhu");
  for (let d = 0; d < 600; d += 4)
    assert.ok(
      Math.abs(moodAt(x + d, 2, z).golden - moodAt(x + d + 4, 2, z).golden) <
        0.02,
    );
});

test("the Trombay docks open onto deep water without a tear between tiles", () => {
  const docks = find("harbour"),
    tiles = new Map();
  const load = (x, z) => {
    const key = keyAt({ x, z });
    if (!tiles.has(key)) tiles.set(key, readTile(key));
    return tiles.get(key);
  };
  for (let u = -140; u <= 140; u += 20)
    for (let v = HARBOUR.quay - 18; v > -210; v -= 20) {
      const p = at(docks, u, v),
        tile = load(p.x, p.z);
      assert.ok(groundAt(tile, p.x, p.z) < SEA_LEVEL - 1.5, `${u},${v}`);
      assert.ok(!streets.paved(p.x, p.z));
    }
  for (const s of ships)
    for (let d = -0.5; d <= 0.5; d += 0.1) {
      const p = at(
        docks,
        s.u + d * s.length * Math.cos(s.turn),
        s.v - d * s.length * Math.sin(s.turn),
      );
      assert.ok(
        groundAt(load(p.x, p.z), p.x, p.z) < SEA_LEVEL - 1,
        `ship at ${s.u},${s.v}`,
      );
    }
  // The apron behind the quay stays dry.
  const apron = at(docks, 0, -40);
  assert.ok(groundAt(load(apron.x, apron.z), apron.x, apron.z) > -0.3);
  const [a, b] = [load(3583, -2900), load(3585, -2900)];
  assert.notEqual(a, b);
  for (let z = -3060; z < -2570; z += 8)
    if (keyAt({ x: 3583, z }) === a.tx + "_" + a.tz)
      assert.ok(
        Math.abs(groundAt(a, 3584 - 1e-4, z) - groundAt(b, 3584, z)) < 0.02,
        "seam at " + z,
      );
});

test("spray breaks outside the sea walls and gulls keep to the shore", async (t) => {
  const open = await loadMap(t);
  const spray = plumes.filter((p) => p.kind === "spray");
  assert.equal(spray.length, 12 + 16);
  for (const p of spray) {
    await visit(open, p);
    assert.ok(!open.streets.surfaceAt(p.x, p.z));
    assert.ok(open.height(p.x, p.z) < p.y + 1.6, `${p.x},${p.z}`);
  }
  for (const f of flocks) assert.ok(find(f.site) && f.y > 6);
  assert.ok(plumes.some((p) => p.kind === "steam"));
});

test("the Carter Road cafés have a cleared plot, open tables and customers", async (t) => {
  const carter = find("carter"),
    tile = readTile(keyAt(carter));
  for (const b of tile.buildings) {
    const dx = b.x - carter.x,
      dz = b.z - carter.z;
    const u = dx * carter.cos - dz * carter.sin,
      v = dx * carter.sin + dz * carter.cos;
    const r = Math.hypot(b.w, b.d) / 2;
    assert.ok(
      u - r > bungalow.back ||
        v - r > bungalow.to ||
        v + r < cafe.from ||
        u + r < 0,
      `${u},${v}`,
    );
  }
  const open = await loadMap(t);
  await visit(open, carter);
  const seated = promenadeSeats().flat();
  for (const table of tables) {
    const floor = at(carter, table.u, table.v);
    assert.ok(!open.clear(floor, 0.2));
    for (const side of table.seats) {
      const p = at(carter, table.u, table.v + side * CHAIR_GAP);
      assert.ok(open.clear(p, 0.25), `chair at ${table.v}`);
      const guest = seated.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.01);
      // Everyone looks across their own table.
      assert.ok(
        Math.sin(guest.yaw) * (floor.x - p.x) +
          Math.cos(guest.yaw) * (floor.z - p.z) >
          0.8,
      );
    }
  }
  // The footpath in front stays open from end to end.
  for (let v = -20; v < 10; v += 1) {
    const p = at(carter, 7.4, v);
    assert.ok(open.clear(p, 0.3), `footpath at ${v}`);
  }
});

test("dusk surrounds Powai and the airport, leaving daytime districts clear", () => {
  const airport = approaches.get("tower");
  assert.equal(moodAt(airport.x, 3, airport.z).dusk, 1);
  assert.equal(moodAt(pier.x, 16, pier.z).dusk, 1);
  for (const id of ["juhu", "carter", "worli", "aarey"])
    assert.equal(moodAt(find(id).x, 2, find(id).z).dusk, 0, id);
});

test("the tidal flock has one reflection per wader and a separate flying formation", async (t) => {
  const open = await loadMap(t);
  const creek = find("creek");
  await visit(open, creek);
  const flight = open.root.getObjectByName("Flamingos in flight");
  const reflections = open.root.getObjectByName("Wader reflections");
  const waders = open.root.getObjectsByProperty(
    "name",
    "Thane Creek Flamingos",
  );
  assert.equal(flight.count, 16);
  assert.ok(flight.boundingSphere.radius >= 29);
  assert.equal(
    reflections.count,
    waders.reduce((n, g) => n + g.count, 0),
  );
  assert.equal(reflections.material.depthWrite, false);
  for (const mesh of [flight, reflections]) {
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  }
});

test("the wind weights hold the garlands by their hooks in both shadow and colour passes", async (t) => {
  const open = await loadMap(t);
  const site = open.landmarks.find((s) => s.id === "basilica");
  await visit(open, site.sight);
  const mesh = open.root.getObjectByName(
    "basilica court " + keyAt(site.sight).replace("_", " "),
  );
  const { uv } = mesh.geometry.attributes;
  const weights = [];
  for (let i = 0; i < uv.count; i++)
    if (uv.getX(i) === GARLAND) weights.push(uv.getY(i));
  assert.equal(Math.min(...weights), 0);
  assert.ok(Math.max(...weights) > 0.7);
  const shader = { ...T.ShaderLib.depth, uniforms: {} };
  mesh.customDepthMaterial.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes(monumentShader.vertex));
});

test("commuters stay on both station decks and face along the turns", () => {
  for (const span of crossings) {
    const { site } = span,
      c = Math.cos(site.yaw),
      s = Math.sin(site.yaw);
    const lap = bridgeCircuit(span);
    for (let i = 0; i <= 400; i++) {
      const d = (lap * i) / 400,
        p = onBridge(span, d),
        q = onBridge(span, d + 0.001);
      const dx = p.x - site.x,
        dz = p.z - site.z;
      const u = dx * c - dz * s - span.x,
        v = dx * s + dz * c - span.z;
      const [along, across] = span.turn ? [v, u] : [u, v];
      assert.ok(Math.abs(along) < span.length / 2 - 0.85);
      assert.ok(Math.abs(across) < 1);
      const forward =
        (q.x - p.x) * Math.sin(p.yaw) + (q.z - p.z) * Math.cos(p.yaw);
      assert.ok(Math.abs(forward - 0.001) < 1e-7);
    }
    const start = onBridge(span, 0),
      end = onBridge(span, lap);
    assert.ok(Math.hypot(start.x - end.x, start.z - end.z) < 1e-7);
  }
});

test("Bandra's waiting autos are real ones, on the sloping forecourt off the street", async (t) => {
  const open = await loadMap(t);
  await visit(open, bandra);
  const cars = [],
    made = [];
  const parking = createStreetParking(
    open,
    [],
    cars,
    (kind, rank) => {
      const car = new T.Group();
      if (rank) made.push(kind);
      return car;
    },
    { ranks: [...autoRank, ...bandraRank] },
  );
  parking.update(bandra, null, []);
  assert.equal(made.length, bandraRank.length);
  // The kind after those at the kerb and the black autos.
  assert.ok(made.every((kind) => kind === 2));
  for (const b of bandraRank) {
    const car = cars.find((c) => c.position.x === b.x && c.position.z === b.z);
    car.updateMatrixWorld(true);
    for (const [u, v] of [
      [-0.669, 0.803],
      [0.669, 0.803],
      [0, -1.09],
    ]) {
      const tyre = new T.Vector3(u, 0, v).applyMatrix4(car.matrixWorld);
      const under = open.height(tyre.x, tyre.z);
      assert.ok(Math.abs(tyre.y - under) < 0.04, `${tyre.y - under}`);
      assert.ok(!streets.surfaceAt(tyre.x, tyre.z));
    }
    // Nobody stands in one, and the way in stays open.
    const inside = ({ x, z }) => {
      const dx = x - b.x,
        dz = z - b.z,
        c = Math.cos(b.yaw),
        s = Math.sin(b.yaw);
      return Math.abs(dx * c - dz * s) < 0.9 && Math.abs(dx * s + dz * c) < 1.6;
    };
    for (const f of districtFolk()) assert.ok(!inside(f), `${f.x},${f.z}`);
    for (const walk of walks.filter((w) => w.id === "bandraStation"))
      for (const off of [0.75, 1.5, 2.25])
        for (let s = walk.start; s <= walk.end; s += 0.25)
          assert.ok(!inside(walkPoint({ walk, off, s, dir: 1 })));
  }
});

test("stalls along the ways in stop people and cars, and leave the path open", async (t) => {
  const open = await loadMap(t);
  for (const id of new Set(stalls.map((s) => s.id))) {
    await visit(open, approaches.get(id));
    for (const s of stalls.filter((s) => s.id === id))
      for (const du of [-0.5, 0, 0.5])
        for (const dv of [-1.1, 0, 1.1]) {
          const p = at(approaches.get(id), s.u + du, s.v + dv);
          const label = `${id} ${s.u + du},${s.v + dv}`;
          assert.ok(
            !open.clear({ ...p, y: open.height(p.x, p.z) }, 0.1),
            label,
          );
          assert.ok(!open.clear(p, 0.1, true), label);
        }
  }
  for (const walk of walks.filter((w) => approaches.has(w.id))) {
    await visit(open, approaches.get(walk.id));
    for (const off of [0.8, 1.5, 2.2])
      for (let s = walk.start; s <= walk.end; s += 0.5) {
        const p = walkPoint({ walk, off, s, dir: 1 });
        if (!open.streamer.tileAt(p.x, p.z)?.ready) continue;
        assert.ok(
          open.clear({ ...p, y: open.height(p.x, p.z) }, 0.25),
          `${walk.id} walk at ${s}, ${off}`,
        );
      }
  }
});

/** Whether the player can stand at a point of a site. */
function standing(open, s, u, v) {
  const p = at(s, u, v);
  return open.clear({ ...p, y: open.height(p.x, p.z) }, 0.3);
}

test("the queue barrier at Borivali is solid and lets every auto out", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  for (let v = barrier.from; v <= barrier.to; v += 0.5) {
    assert.ok(!standing(open, station, barrier.u, v), `barrier at ${v}`);
    assert.ok(!open.clear(at(station, barrier.u, v), 0.3), `resident at ${v}`);
  }
  for (const [i, auto] of autoRank.entries()) {
    // Forward from its place in the rank, round whatever is in front.
    const step = 0.5,
      seen = new Set(["0,0"]),
      queue = [[0, 0]];
    const free = (x, z) =>
      open.clear({ x, z }, 0.75, true) &&
      autoRank.every((o, k) => {
        if (k === i) return true;
        const dx = x - o.x,
          dz = z - o.z,
          c = Math.cos(o.yaw),
          s = Math.sin(o.yaw);
        return (
          Math.hypot(
            Math.max(0, Math.abs(dx * c - dz * s) - 0.65),
            Math.max(0, Math.abs(dx * s + dz * c) - 1.35),
          ) > 0.75
        );
      });
    let out = false;
    for (const [a, b] of queue) {
      const road = open.streets.surfaceAt(auto.x + a * step, auto.z + b * step);
      if (road && !road.kerb) {
        out = true;
        break;
      }
      if (queue.length > 9000) break;
      for (const [p, q] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const key = `${a + p},${b + q}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (free(auto.x + (a + p) * step, auto.z + (b + q) * step))
          queue.push([a + p, b + q]);
      }
    }
    assert.ok(out, `auto ${i} is shut in`);
  }
});

test("café chairs stop the player and leave residents a way to their seats", async (t) => {
  const open = await loadMap(t),
    carter = find("carter");
  await visit(open, carter);
  for (const { u, v } of tables)
    for (const side of [-1, 1]) {
      const p = at(carter, u, v + side * (CHAIR_GAP + 0.12));
      const on = { ...p, y: open.height(p.x, p.z) };
      assert.ok(!open.clear(on, 0.1), `chair ${u},${v} ${side}`);
      assert.ok(open.clear(p, 0.02), `resident's chair ${u},${v} ${side}`);
    }
  for (const v of festoon)
    assert.ok(!standing(open, carter, cafe.deck + 0.15, v), `post ${v}`);
});

test("rocks below the sea wall hold up whoever climbs them, and no cars", async (t) => {
  const open = await loadMap(t);
  for (const shore of shores) {
    await visit(open, shore);
    let dry = 0;
    for (const { u, v, y, shape } of boulders(shore)) {
      if (Math.abs(v) > 38) continue;
      const p = at(shore, u, v);
      shape.computeBoundingBox();
      const top = shore.y + y + shape.boundingBox.max.y;
      const boot = seaRocks(p.x, p.z, -50, true);
      // A taller neighbour may lie over it.
      assert.ok(boot > shore.y + y + 0.3, `${shore.id} ${u},${v}`);
      assert.ok(boot < top + 1, `${shore.id} ${u},${v}`);
      const height = open.height(p.x, p.z);
      const earth = groundAt(open.streamer.tileAt(p.x, p.z), p.x, p.z);
      // Some are buried in the bank.
      assert.ok(
        Math.abs(height - Math.max(boot, earth)) < 0.6,
        `${shore.id} ${u},${v}`,
      );
      assert.ok(!open.clear({ ...p, y: height }, 0.9, true));
      if (open.clear({ ...p, y: height }, 0.3)) dry++;
    }
    assert.ok(dry > 50, `${shore.id}: ${dry}`);
  }
});

test("masts, containers, hedges and bamboo are solid", async (t) => {
  const open = await loadMap(t);
  const harbour = find("harbour");
  await visit(open, harbour);
  for (const { u, v, dv } of containers)
    assert.ok(!standing(open, harbour, u, v + dv), `containers at ${u}`);
  for (const id of ["malabar", "aarey", "powai"]) {
    const s = find(id);
    await visit(open, s);
    const tile = open.streamer.tileAt(s.x, s.z);
    let count = 0;
    for (const { kind, x, z } of planting(tile))
      if (kind === "hedge" || kind === "bamboo") {
        count++;
        assert.ok(
          !open.clear({ x, z, y: open.height(x, z) }, 0.3),
          `${kind} ${id}`,
        );
      }
    assert.ok(count > 5, id);
  }
  const bandraYard = find("bandraStation");
  await visit(open, bandraYard);
  let masts = 0;
  for (const dx of [-1, 0, 1])
    for (const dz of [-1, 0, 1]) {
      const tile = open.streamer.tileAt(
        bandraYard.x + dx * 200,
        bandraYard.z + dz * 200,
      );
      if (!tile?.ready) continue;
      for (const { x, z } of railwayWalls(tile)) {
        masts++;
        assert.ok(!open.clear({ x, z, y: open.height(x, z) }, 0.3), "mast");
      }
    }
  assert.ok(masts > 0);
});

test("the creek boardwalk carries you out to both hides, between its rails", async (t) => {
  const open = await loadMap(t);
  const creek = approaches.get("creek");
  await visit(open, creek);
  const level = boardwalkLevel(open.streamer.tileAt(creek.x, creek.z));
  const on = (u, v) => onApproach("creek", u, v);
  const free = (u, v, y = level) => open.clear({ ...on(u, v), y }, 0.32);
  // Off the bank, along the deck, down the pier and into each hide.
  let y = open.height(on(-3, 20).x, on(-3, 20).z);
  const route = [
    [-3, 20],
    [-3, 15.5],
    [jetty.u, 15.5],
    [jetty.u, hides[0]],
    [-11, hides[0]],
    [jetty.u, hides[0]],
    [jetty.u, hides[1]],
    [-11, hides[1]],
  ];
  for (let i = 1; i < route.length; i++)
    for (let k = 0; k <= 40; k++) {
      const [u, v] = [0, 1].map(
        (c) => route[i - 1][c] + ((route[i][c] - route[i - 1][c]) * k) / 40,
      );
      assert.ok(free(u, v, y), `${u},${v}`);
      const { x, z } = on(u, v);
      const next = open.height(x, z, y);
      assert.ok(Math.abs(next - y) < 0.3, `step at ${u},${v}`);
      y = next;
      if (v < deck[2]) assert.ok(Math.abs(y - level) < 0.01, `${u},${v}`);
    }
  for (const [u0, v0, u1, v1] of [
    ...rails,
    ...screens.map((s) => [s.u0, s.v0, s.u1, s.v1]),
  ])
    for (const k of [0.1, 0.5, 0.9])
      assert.ok(!free(u0 + (u1 - u0) * k, v0 + (v1 - v0) * k));
  // No cars, and nobody up through the boards.
  assert.ok(!open.clear({ ...on(jetty.u, 8), y: level }, 0.9, true));
  assert.ok(!open.clear({ ...on(jetty.u, 8), y: level - 2 }, 0.3, false, true));
});

test("nobody leans into the side of a platform, or is stuck stepping off it", async (t) => {
  const open = await loadMap(t);
  const s = find("bandraStation");
  const station = LANDMARKS.find((l) => l.id === s.id);
  await visit(open, s);
  const { x, z } = at(station, 45, -6.8);
  const top = open.height(x, z);
  for (const side of [-1, 1]) {
    let y = top,
      dropped = false;
    for (let d = 0; d <= 0.8; d += 0.02) {
      const p = at(station, side * 45, -6.8 + d);
      const ground = open.height(p.x, p.z, y);
      if (ground < y - 0.5) dropped = true;
      y = Math.min(y, ground);
      assert.ok(open.clear({ ...p, y }, 0.32), `${side} ${d}`);
    }
    assert.ok(dropped);
    const p = at(station, side * 45, -6.4);
    assert.ok(!open.clear({ ...p, y }, 0.32), "beside the platform");
  }
});

test("sheets behind the Borivali sellers are solid", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  for (const { u, v, side, i } of marketStalls)
    if (backdrop(i))
      for (const d of [-1.3, 1.3])
        assert.ok(!standing(open, station, u - side * 1.9, v + d));
});

test("the Borivali yard meets the highway's footpath at a kerb", async (t) => {
  const open = await loadMap(t);
  await visit(open, station);
  for (let v = -38; v <= 45; v += 1) {
    let u = -16,
      on = null;
    while (!on && u < -12) {
      u += 0.05;
      on = open.streets.surfaceAt(station.x + u, station.z + v);
    }
    const drop = on.y - open.height(station.x + u - 0.3, station.z + v);
    assert.ok(drop > 0.1 && drop < 0.3, `${drop} at ${v}`);
  }
});
