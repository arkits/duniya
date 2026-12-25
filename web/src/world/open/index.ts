// The open world: Mumbai from Colaba to the Sanjay Gandhi hills, streamed in
// around the player in 512 m tiles. Fort, Chowpatty, the Gateway and the Sea
// Link keep their own modules; coast.ts asks this one about everywhere else.
//
//   const open = await createOpenWorld(scene, options)
//   open.covers(x, z)             true where this map is in charge
//   open.height(x, z, feet)       ground or street height, or the footbridge
//                                 that someone with their feet there is on
//   open.clear(q, r, drive)       may a disc stand here?
//   open.roof(x, z, feet)         the top of what stands there, for landing on
//   open.ray(o, d, reach)         distance to a building, or Infinity
//   open.shot(o, d, reach)        the same for a bullet, which finds its own way
//                                 between the goods on a stall
//   open.shelves                  those stalls (physics/shelves.ts)
//   open.frontAt(point)           the shop in a wall there, or null
//   open.bumps                    potholes and speed breakers (road-bumps.ts)
//   open.update(x, z, vx, vz)     every frame: stream, and show or hide
//   await open.prime(x, z)        before a teleport
//   open.place(x, z), open.street(x, z), open.paint(ctx, ...)   HUD and maps
import { treeMaterials } from "../trees.ts";
import { paintCricket } from "./cricket-layout.ts";
import { paintAirport, paintStands } from "./airfield.ts";
import { createAirplanes } from "./airplanes.ts";
import { airportDistance } from "./airport-layout.ts";
import { csmtFloor, inTerminus } from "./csmt-layout.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import { inShader } from "../../render/texture-budget.ts";
import * as T from "three";
import { bedWalls, sceneryWalls } from "./forecourts.ts";
import { BOUNDS, CELL, COVER, FOOTPATH, TILE, isOpen, tileKey } from "./geo.ts";
import { coverAt, decodeTile, groundAt } from "./tile.ts";
import { districts as scenes, promenade } from "./district-layout.ts";
import { ekta, memorialFloor } from "./ekta-layout.ts";
import { loadEkta } from "./ekta.ts";
import { pier, onPier } from "./pier-layout.ts";
import { createStreets, PARAPET } from "./streets.ts";
import { createRoadBumps } from "../road-bumps.ts";
import { COVERED } from "./road-mesh.ts";
import { DROP, WALL, deckBoxes, deckLamps, deckBlocks } from "./decks.ts";
import { createStreamer } from "./streamer.ts";
import { STREET_INK, streetWidth } from "./inks.ts";
import { createPlans } from "./plans.ts";
import {
  preparePump,
  clearDriveways,
  onForecourt,
  pumpWalls,
  paintPumps,
} from "./petrol.ts";
import { loadPetrolPumps } from "./petrol-mesh.ts";
import {
  STORE_NAME,
  clearDoorway,
  inStore,
  paintStores,
  prepareStore,
  storeWalls,
} from "./gun-stores.ts";
import { loadGunStores } from "./gun-store-mesh.ts";
import { createKit } from "./mesh.ts";
import {
  LANDMARKS,
  CAUSEWAY,
  island,
  footbridge,
  footbridgeClear,
  footbridgeUnder,
  hillHeight,
  islandHeight,
  madeGround,
  platform,
  foundations,
  prepareLandmarks,
} from "./landmarks.ts";
import { skyline } from "./skyline.ts";
import { boardwalk } from "./boardwalk.ts";
import { seaRocks } from "./sea-rocks.ts";
import { FIRST, STEP, points } from "./rail-line.ts";
import { throughRoutes } from "./rail-net.ts";
import { SEA_LINK, toSiteX, toSiteZ } from "../sites.ts";
import { seaLinkClear } from "../../districts/sealink.ts";
import { createSignals } from "./signals.ts";
import { createWiring, POLE } from "./wires.ts";
import { LAMPS, offPoles, scattering } from "./scatter.ts";
import { shopDisplays } from "../shop-displays.ts";
import { facadeAtlases } from "../facade-atlas.ts";
import { cityFront } from "../storefronts.ts";
import { ownersOf } from "../../physics/props.ts";
import { hideBroken, lift, lower } from "../../render/owned.ts";
import {
  EAVE,
  FOOTHOLD,
  createRoofs,
  gap,
  strike,
  strikeFittings,
  topAt,
} from "../roofs.ts";
import { roofOf } from "./rooftops.ts";
import type {
  Box,
  Furniture,
  Pole,
  Solid,
  Tile,
  Viewpoint,
} from "../../types/open-world.ts";
import type { Point, XZ } from "../../types/vehicles.ts";
import type { Roof } from "../roofs.ts";
import type { Part, Prop, Yard } from "../../physics/props.ts";

const HASH = 24; // m, building and post buckets
const bucket = (x: number, z: number) =>
  (Math.floor(x / HASH) + 4096) * 8192 + Math.floor(z / HASH) + 4096;
const SEABED = -8;
const WADE = -1.15; // lowest ground a person or car may stand on
const PATIENCE = 20e3; // ms a tile may take to arrive
const STOREY = 2; // m, lower than any roof
const CLIMB = { foot: 1.1, drive: 0.62 }; // steepest rise per metre

export const RANGES = Object.freeze({
  high: { near: 230, far: 1800, parallel: 6, cache: 24 },
  low: { near: 130, far: 900, parallel: 4, cache: 8 },
});

export async function createOpenWorld(
  scene: T.Scene,
  {
    seaMaterial,
    wear,
    quality = "high",
    resolve = (url: string) => url,
    base = "/mumbai/",
  }: {
    seaMaterial: T.ShaderMaterial;
    /** Cracks and oil: roadWear(). */
    wear?: T.Texture;
    quality?: string;
    /** Where a baked file is served from. */
    resolve?: (url: string) => string;
    base?: string;
  },
) {
  const get = async (name: string, signal?: AbortSignal) => {
    const res = await fetch(resolve(base + name), { signal });
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return res;
  };
  const texture = async (url: string) => {
    const t = await new T.TextureLoader().loadAsync(url);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const [
    map,
    overview,
    asphalt,
    facade,
    [neighbourhoods, neighbourhoods2],
    relief,
    tower,
    sprays,
    frond,
    groundcover,
    floor,
    print,
    districts,
    frontages,
    displays,
    hoardings,
    boards,
    chart,
    pumps,
    armouries,
    bronze,
    { bark },
  ] = await Promise.all([
    get("map.json").then((r) => r.json()),
    get("overview.bin").then((r) => r.arrayBuffer()),
    texture("/asphalt.jpg").then(inShader),
    texture("/b7d3.jpg").then(inShader),
    facadeAtlases(),
    // Distances rather than colours.
    new T.TextureLoader().loadAsync("/facade-relief.png").then(inShader),
    texture("/tower.webp").then(inShader),
    texture("/sprays.png"),
    texture("/frond.png"),
    texture("/groundcover.webp"),
    texture("/forest-floor.webp"),
    texture("/street-print.webp"),
    texture("/districts.webp"),
    texture("/shops/frontages.webp"),
    shopDisplays(),
    texture("/hoardings.webp"),
    texture("/place-boards.webp"),
    new T.ImageLoader().loadAsync(base + "chart.webp"),
    loadPetrolPumps(resolve("/models/bhar-lo.glb")),
    loadGunStores(
      resolve("/models/gun-store.glb"),
      seaMaterial?.uniforms?.evening,
    ),
    loadEkta(resolve("/models/ekta.glb")),
    treeMaterials(),
  ]);
  const streets = createStreets(map),
    bumps = createRoadBumps(streets),
    signals = createSignals(streets),
    wiring = createWiring(streets, signals);
  const kit = createKit({
    textures: {
      asphalt,
      facade,
      neighbourhoods,
      neighbourhoods2,
      relief,
      tower,
      sprays,
      frond,
      groundcover,
      floor,
      print,
      districts,
      frontages,
      displays,
      hoardings,
      boards,
      wear,
      bark: bark.map!, // shared with the trees of the Fort
    },
    streets,
    low: quality === "low",
    seaMaterial,
    clock: signals.clock,
  });
  const root = new T.Group();
  root.name = "open world";
  scene.add(root);
  const far = kit.overview(overview, map.tiles);
  for (const mesh of far.meshes) root.add(mesh);

  // Solid things from the tiles in memory.
  const solids: Map<number, Solid[]> = new Map();
  const spread = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    fn: (k: number) => void,
  ) => {
    for (let i = Math.floor(x0 / HASH); i <= Math.floor(x1 / HASH); i++)
      for (let j = Math.floor(z0 / HASH); j <= Math.floor(z1 / HASH); j++)
        fn(bucket(i * HASH, j * HASH));
  };
  const airplanes = createAirplanes(root, kit.materials.monument, (box) => {
    const radius = Math.hypot(box.w, box.d) / 2;
    const keys: number[] = [];
    spread(
      box.x - radius,
      box.x + radius,
      box.z - radius,
      box.z + radius,
      (k) => {
        let list = solids.get(k);
        if (!list) solids.set(k, (list = []));
        list.push(box);
        keys.push(k);
      },
    );
    return () => {
      for (const key of keys) {
        const list = solids.get(key)!;
        list.splice(list.indexOf(box), 1);
        if (!list.length) solids.delete(key);
      }
    };
  });
  function* register(tile: Tile) {
    tile.buckets = new Set();
    const add = (item: Solid, x0: number, x1: number, z0: number, z1: number) =>
      spread(x0, x1, z0, z1, (k) => {
        let list = solids.get(k);
        if (!list) solids.set(k, (list = []));
        list.push(item);
        tile.buckets.add(k);
      });
    const addBox = (b: Box) => {
      const ex = (Math.abs(b.cos) * b.w + Math.abs(b.sin) * b.d) / 2,
        ez = (Math.abs(b.sin) * b.w + Math.abs(b.cos) * b.d) / 2;
      b.tile = tile;
      add(b, b.x - ex, b.x + ex, b.z - ez, b.z + ez);
    };
    tile.skyline ??= skyline(tile, streets);
    yield;
    tile.skyline.solids.forEach(addBox);
    tile.buildings.forEach(addBox);
    for (const site of tile.landmarks) foundations(site).forEach(addBox);
    sceneryWalls(tile).forEach(addBox);
    if (tile.petrol) pumpWalls(tile.petrol).forEach(addBox);
    if (tile.armoury) storeWalls(tile.armoury).forEach(addBox);
    const key = tileKey(tile.tx, tile.tz);
    deckBoxes(streets, key).forEach(addBox);
    tile.deckPosts = deckLamps(streets, key);
    yield;
    Object.assign(
      tile,
      yield* scattering(tile, streets, key, (x, z, r) => !!building(x, z, r)),
    );
    yield;
    clearDriveways(tile);
    clearDoorway(tile);
    // Copies, which stay broken for as long as the tile does.
    const lights = signals.inTile(key).map((s) => ({ ...s }));
    tile.signals = lights;
    const free = (p: XZ) =>
      lights.every((s) => Math.hypot(s.x - p.x, s.z - p.z) > 2.2);
    tile.posts = tile.posts.filter(free);
    const { boards, towers } = tile.skyline;
    const panels = boards
      .filter((b) => !b.roof)
      .map((b) => ({ ...b, w: b.width, d: 2, h: 1 }));
    tile.trees = tile.trees.filter(
      (t) =>
        free(t) &&
        towers.every((p) => Math.hypot(p.x - t.x, p.z - t.z) > 6) &&
        panels.every((p) => gap(p, t.x, t.z) > 2.5),
    );
    bedWalls(tile.trees).forEach(addBox);
    tile.furniture = tile.furniture.filter(free);
    tile.furniture.forEach(addBox);
    for (const p of lights) {
      const item: Pole = Object.assign(p, {
        kind: "signal",
        r: 0.17,
        w: 0.34,
        d: 0.34,
        h: 6.6,
        tile,
      });
      add(item, p.x - 0.2, p.x + 0.2, p.z - 0.2, p.z + 0.2);
    }
    // Concrete: they stop a car dead and never come down.
    tile.wiring = yield* wiring.tile(key, (x, z) => {
      const b = solid(x, z, 0, (s) => s.style != null && s.tile === tile);
      return b ? b.y + b.h : null;
    });
    const { poles } = tile.wiring;
    tile.posts = offPoles(tile.posts, poles);
    for (const p of poles) {
      const r = p.model === 2 ? 0.12 : 0.15,
        item: Pole = {
          x: p.x,
          y: p.y,
          z: p.z,
          kind: "utility",
          r,
          h: p.model === 2 ? POLE.serviceHeight : POLE.height,
          tile,
        };
      add(item, p.x - r, p.x + r, p.z - r, p.z + r);
    }
    for (const p of tile.posts) {
      const item: Pole = Object.assign(p, {
        kind: "lamp",
        r: 0.11,
        w: 0.22,
        d: 0.22,
        h: 7.6,
        tile,
      });
      add(item, p.x - 0.2, p.x + 0.2, p.z - 0.2, p.z + 0.2);
    }
    for (const t of tile.trees) {
      const item: Pole = Object.assign(t, {
        kind: t.palm ? "palm" : "tree",
        r: 0.07 * t.size,
        w: 0.14 * t.size,
        d: 0.14 * t.size,
        h: 2.1 * t.size,
        yaw: 6.28 * t.tone,
        tile,
      });
      add(item, t.x - 0.4, t.x + 0.4, t.z - 0.4, t.z + 0.4);
    }
    tile.ready = true;
  }
  function unregister(tile: Tile) {
    tile.ready = false;
    for (const k of tile.buckets) {
      const left = solids.get(k)!.filter((s) => s.tile !== tile);
      if (left.length) solids.set(k, left);
      else solids.delete(k);
    }
    tile.trees = tile.posts = tile.furniture = tile.buckets = null!;
    tile.wiring = undefined;
  }
  function solid(
    x: number,
    z: number,
    r: number,
    test: (s: Solid) => boolean,
  ): Solid | null {
    let hit: Solid | null = null;
    spread(x - r, x + r, z - r, z + r, (k) => {
      if (hit) return;
      for (const s of solids.get(k) ?? [])
        if (
          !s.broken &&
          (s.r ? Math.hypot(x - s.x, z - s.z) - s.r : gap(s as Box, x, z)) <
            r &&
          test(s)
        ) {
          hit = s;
          return;
        }
    });
    return hit;
  }
  const flatTop = (b: Box) => ({ y: b.y + b.h, flat: !!b.flat, fittings: [] });
  const inReach =
    (all: boolean) =>
    (x: number, z: number, r: number, fn: (b: Box, roof: Roof) => void): void =>
      spread(x - r, x + r, z - r, z + r, (k) => {
        for (const b of (solids.get(k) ?? []) as Box[])
          if (b.r || b.broken) continue;
          else if (b.style != null) fn(b, roofOf(b));
          else if (all || b.flat) fn(b, flatTop(b));
      });
  // The roofs people walk on, and whatever skids could come down on.
  const roofs = createRoofs(inReach(false)),
    tops = createRoofs(inReach(true));
  // Street furniture that breaks: the Yard of physics/props.ts. Its props
  // are the scattered items themselves and last as long as their tile does.
  const drawn = new Map<Tile, T.Group>(); // tile -> the group that draws it
  function instancesOf(
    prop: Prop,
    fn: (mesh: T.InstancedMesh, i: number) => void,
  ) {
    for (const mesh of drawn.get(prop.tile)?.children ?? [])
      ownersOf(mesh)?.forEach((owner, i) => {
        if (owner === prop) fn(mesh as T.InstancedMesh, i);
      });
  }
  const yard: Yard = {
    near(x0, z0, x1, z1, fn) {
      const met = new Set<Box | Pole>();
      spread(x0, x1, z0, z1, (k) => {
        for (const s of solids.get(k) ?? [])
          if (s.kind && s.style == null && !met.has(s)) {
            met.add(s);
            fn(s as Furniture);
          }
      });
    },
    take(prop) {
      const parts: Part[] = [];
      instancesOf(prop, (mesh, i) => {
        const part = lift(mesh, i);
        // What stands in for a tree from afar is no piece of it.
        if (part && !mesh.userData.standIn) parts.push(part);
      });
      return parts;
    },
    mend: (prop) => instancesOf(prop, lower),
  };
  const building = (x: number, z: number, r: number) =>
    solid(x, z, r, (s) => s.style != null);

  async function fetchTile(key: string, signal?: AbortSignal) {
    // One that hangs has to fail before it can be tried again.
    const late = new AbortController(),
      give = () => late.abort(signal?.reason),
      timer = setTimeout(give, PATIENCE);
    signal?.addEventListener("abort", give);
    try {
      const data = await (
        await get("tiles/" + key + ".bin", late.signal)
      ).arrayBuffer();
      return prepareStore(
        preparePump(
          prepareLandmarks(
            decodeTile(data, ...(key.split("_").map(Number) as Vec2)) as Tile,
          ),
        ),
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", give);
    }
  }
  /** Whether something new can be drawn without a stall. */
  let admit = (_root: T.Object3D) => true;
  const streamer = createStreamer({
    keys: map.tiles,
    ...(RANGES[quality as keyof typeof RANGES] ?? RANGES.high),
    fetchTile,
    *build(tile: Tile, level: number) {
      if (!tile.ready) yield* register(tile);
      const group = yield* kit.steps(tile, level, tileKey(tile.tx, tile.tz));
      pumps.add(group, tile, level === 2);
      armouries.add(group, tile, level === 2);
      bronze.add(group, tile);
      return group;
    },
    ready: (group: T.Group) => admit(group),
    show(group: T.Group, tile: Tile) {
      // What has been broken since it was built.
      for (const o of group.children)
        if (o.isInstancedMesh) hideBroken(o as T.InstancedMesh);
      root.add(group);
      drawn.set(tile, group);
      far.show(tileKey(tile.tx, tile.tz), false);
    },
    drop(group: T.Group, tile: Tile, replaced: boolean) {
      kit.retire(group);
      if (replaced) return;
      drawn.delete(tile);
      far.show(tileKey(tile.tx, tile.tz), true);
      unregister(tile);
    },
  });

  const ground = (
    x: number,
    z: number,
    tile: Tile | null = streamer.tileAt(x, z),
  ) => {
    return tile
      ? groundAt(tile, x, z)
      : streamer.has(x, z)
        ? far.height(x, z)
        : SEABED;
  };
  // Floors with a sheer edge. A body hangs back from one it could not step up
  // to, and leans on one it stands at the edge of until it is clear of it.
  const ledge = (tile: Tile | null, x: number, z: number) =>
    platform(tile, x, z) ?? boardwalk(tile, x, z);
  const EDGE = 0.22,
    KNEE = 0.45;
  function ledgeBeside(x: number, z: number, test: (floor: number) => boolean) {
    const tile = streamer.tileAt(x, z);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4,
        floor = ledge(tile, x + EDGE * Math.cos(a), z + EDGE * Math.sin(a));
      if (floor !== null && test(floor)) return floor;
    }
    return null;
  }
  // `boot` asks for the tread of a stair rather than the grade through them.
  function height(x: number, z: number, feet?: number, boot = false) {
    const floor = floorAt(x, z, feet, boot);
    // Up on a roof, or on the way down past one.
    if (feet === undefined || feet < floor + STOREY) return floor;
    return Math.max(floor, roofs.under(x, z, feet, EAVE)?.y ?? floor);
  }
  function floorAt(x: number, z: number, feet?: number, boot = false) {
    const on = streets.surfaceAt(x, z, feet),
      tile = streamer.tileAt(x, z);
    if (feet !== undefined) {
      const floor = footbridgeUnder(tile, x, z, feet, boot);
      if (floor !== null) return floor;
      if (!boot && !on && ledge(tile, x, z) === null) {
        const held = ledgeBeside(
          x,
          z,
          (level) => level < feet + 0.02 && level > feet - 0.1,
        );
        if (held !== null) return Math.max(held, ground(x, z, tile));
      }
    }
    if (tile?.petrol && onForecourt(tile.petrol, x, z)) return tile.petrol.y;
    if (tile?.armoury && onForecourt(tile.armoury, x, z)) return tile.armoury.y;
    if (on)
      return (
        Math.max(on.y, ground(x, z, tile)) +
        (on.kerb || on.street!.deck ? 0 : bumps.at(x, z))
      );
    // The doorstep, up to where the paving starts.
    if (tile?.armoury && onForecourt(tile.armoury, x, z, 0.5))
      return tile.armoury.y;
    if (onPier(x, z)) return pier.y;
    const memorial = memorialFloor(x, z);
    if (memorial !== null) return memorial;
    const bed = ground(x, z, tile);
    return (
      promenade(x, z) ??
      seaRocks(x, z, bed, boot) ??
      islandHeight(x, z) ??
      hillHeight(tile, x, z) ??
      Math.max(bed, boardwalk(tile, x, z) ?? madeGround(tile, x, z) ?? SEABED)
    );
  }
  /** The asphalt on the ground as it is drawn, or null until it is. */
  function asphaltAt(x: number, z: number) {
    const tile = streamer.tileAt(x, z);
    if (!tile?.ready) return null;
    const on = streets.surfaceAt(x, z);
    return on && Math.max(on.y, ground(x, z, tile) + COVERED);
  }
  /** The lake over a point, if one is drawn there: its still level. */
  function lake(x: number, z: number) {
    for (const l of streamer.tileAt(x, z)?.lakes ?? [])
      if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) return l.y;
    return null;
  }
  // `wet` is for someone who can swim: only solid things stop them. With
  // `drive` as well it is for a car, which may go down a bank near the water
  // that it could not climb.
  function clear(
    { x, z, y }: XZ & { y?: number },
    r = 0.3,
    drive = false,
    wet = false,
  ) {
    const edge = 40;
    if (
      x < BOUNDS.x0 + edge ||
      x > BOUNDS.x1 - edge ||
      z < BOUNDS.z0 + edge ||
      z > BOUNDS.z1 - edge
    )
      return false;
    if (drive && csmtFloor(x, z, r) !== null) return false;
    const tile = streamer.tileAt(x, z);
    // Hold everyone at the edge of what has arrived, so nobody ends up
    // standing inside a building that loads around them.
    if (!tile?.ready) return wet && !streamer.has(x, z);
    // Over the railings of a pier at the top of a jump, not through them. The
    // water under a deck is closed.
    const past = (floor: number) => wet && (y ?? floor) > floor + 0.35,
      below = (floor: number) => wet && (y ?? floor) < floor - 0.9;
    if (!footbridgeClear(tile, x, z, r, drive ? null : (y ?? null)))
      return false;
    const on = streets.surfaceAt(x, z, y),
      up = !!on?.street!.deck;
    if (up) {
      // Between the parapets, which begin where the ramp is a step high.
      const { y: road, edge } = on!;
      if (
        edge < r + PARAPET / 2 &&
        (y ?? road) < road + WALL - 0.05 &&
        road - (streets.surfaceAt(x, z)?.y ?? -Infinity) > DROP
      )
        return false;
    } else if (y !== undefined && footbridgeUnder(tile, x, z, y) !== null) {
      // Up on a footbridge the ground below does not matter.
    } else if (
      y !== undefined &&
      !drive &&
      y > ground(x, z, tile) + STOREY &&
      roofs.under(x, z, y, EAVE)
    ) {
      // Nor does it up on a roof, where other things are in the way.
      if (roofs.blocked(x, z, r, y)) return false;
    } else if (on) {
      if (below(on.y)) return false;
      // The sea link has crash barriers and a median of its own.
      if (on.street!.span) {
        const u = toSiteX(SEA_LINK, x, z),
          v = toSiteZ(SEA_LINK, x, z);
        if (!seaLinkClear(u, v, r)) return past(on.y);
      } // Parapets line the decks.
      else if (on.y - groundAt(tile, x, z) > 1.5 && on.edge < r + 0.3)
        return past(on.y);
    } else if (promenade(x, z) !== null) {
      if (drive || below(promenade(x, z)!)) return false;
    } else if (memorialFloor(x, z) !== null) {
      if (drive || below(ekta.y)) return false;
      if (memorialFloor(x, z, r + 0.2) === null && !past(ekta.y)) return false;
    } else if (onPier(x, z)) {
      if (drive || below(pier.y)) return false;
      if (!onPier(x, z, r + 0.1) && !past(pier.y)) return false;
    } else if (islandHeight(x, z) !== null) {
      const deck = islandHeight(x, z)!;
      if (drive || below(deck)) return false;
      if (islandHeight(x, z, r) === null && !past(deck)) return false;
    } else if (boardwalk(tile, x, z) !== null) {
      const deck = boardwalk(tile, x, z)!;
      if (drive || deck > (y ?? deck) + KNEE) return false;
    } else {
      const stair = hillHeight(tile, x, z);
      if (
        stair !== null &&
        (drive ||
          stair > (y ?? groundAt(tile, x, z)) + 0.45 ||
          hillHeight(tile, x, z, r) === null)
      )
        return false;
      const bed = groundAt(tile, x, z),
        rocks = seaRocks(x, z, bed),
        here = rocks ?? bed;
      if (here < WADE && !wet) return false;
      if (rocks !== null && drive) return false;
      const i = Math.round((x - tile.ox) / 8),
        j = Math.round((z - tile.oz) / 8);
      if (tile.cover[coverAt(i, j)] === COVER.lake && !wet) return false;
      const rise = Math.hypot(
        ground(x + 1, z) - ground(x - 1, z),
        ground(x, z + 1) - ground(x, z - 1),
      );
      // Steep banks are nothing to someone the water carries, and boulders
      // are for scrambling over.
      if (rocks === null && rise / 2 > (drive ? CLIMB.drive : CLIMB.foot)) {
        if (!wet) return false;
        if (
          drive &&
          (here > (y ?? here) + 0.5 || here > (lake(x, z) ?? SEA_LEVEL) + 4)
        )
          return false;
      }
    }
    // Cars are kept off whatever stands on the ground, however low.
    const feet = drive && !wet && !up ? -Infinity : (y ?? -Infinity);
    if (
      y !== undefined &&
      !drive &&
      !on &&
      ledgeBeside(x, z, (floor) => floor > y + KNEE) !== null
    )
      return false;
    return !solid(
      x,
      z,
      r,
      (s) =>
        feet < (s.profile ? topAt(s, x, z) - FOOTHOLD : s.y + s.h) &&
        (s.style != null ||
          (!s.overhead &&
            !(up && s.deck) &&
            !(s.hung && feet + 1.9 < s.y) &&
            // Those who keep to the ground have to get back to their chairs.
            !(s.seat && y === undefined && !drive))),
    );
  }

  const seen: Set<Solid> = new Set();
  /**
   * Distance along a unit ray to the first wall, for the camera and shots.
   * `fixed` leaves out street furniture.
   */
  function ray(
    o: Point,
    d: Point,
    reach: number,
    pad = 0,
    fixed = false,
    through: (b: Box) => boolean = () => false,
  ) {
    let best = Infinity;
    const ex = o.x + d.x * reach,
      ez = o.z + d.z * reach;
    if (!isOpen(o.x, o.z) && !isOpen(ex, ez)) return best;
    seen.clear();
    spread(
      Math.min(o.x, ex) - pad,
      Math.max(o.x, ex) + pad,
      Math.min(o.z, ez) - pad,
      Math.max(o.z, ez) + pad,
      (k) => {
        for (const b of (solids.get(k) ?? []) as Box[]) {
          if (b.r || b.broken || (fixed && b.kind) || seen.has(b)) continue;
          seen.add(b);
          let near = strike(b, o, d, pad);
          if (b.style != null)
            near = Math.min(
              near,
              strikeFittings(b, roofOf(b), o, d, reach, pad),
            );
          if (near < best && !through(b)) best = near;
        }
      },
    );
    return best <= reach ? best : Infinity;
  }

  // People and cars keep out of a box round each stall. Bullets meet the stall
  // itself, and what is on it, in gameplay/wares.ts.
  function stocked(b: Box) {
    if (b.style != null || b.deck || !(b.kind || b.landmark)) return false;
    for (const { sphere, prop, wares } of kit.shelves)
      if (
        prop
          ? prop === b
          : b.landmark && gap(b, sphere.center.x, sphere.center.z) === 0
      ) {
        for (let o = wares[0].pieces[0].mesh.parent; o; o = o.parent)
          if (!o.visible) return false;
        return wares[0].pieces[0].mesh.visible;
      }
    return false;
  }
  const shot = (o: Point, d: Point, reach: number) =>
    ray(o, d, reach, 0, false, stocked);

  /** The shop whose front a point on a wall is part of, or null. */
  function frontAt(point: Point) {
    const b = building(point.x, point.z, 0.06);
    return b && cityFront(b as Box, point);
  }

  // --- Names ---------------------------------------------------------------
  let label = { x: Infinity, z: 0, text: "" };
  function place(x: number, z: number) {
    const pump = streamer.tileAt(x, z)?.petrol;
    if (pump && onForecourt(pump, x, z)) return "Bhar Lo Petroleum";
    if (inStore(x, z)) return STORE_NAME;
    if (memorialFloor(x, z) !== null) return ekta.name;
    if (onPier(x, z) || Math.hypot(x - pier.x, z - pier.z) < 8)
      return pier.name;
    for (const site of scenes)
      if (Math.hypot(x - site.x, z - site.z) < 48) return site.name;
    for (const site of LANDMARKS)
      if (
        site !== ekta &&
        ((site.id === "csmt" && inTerminus(x, z)) ||
          Math.hypot(x - site.x, z - site.z) <
            Math.max(site.approach, site.yard) + 8)
      )
        return site.name;
    if (airportDistance(x, z) >= 0) return "Mumbai Airport";
    if (Math.hypot(x - label.x, z - label.z) < 12) return label.text;
    let best = null,
      least = Infinity;
    for (const p of map.places) {
      // Stay with the current name until another is clearly closer.
      const d = Math.hypot(p.x - x, p.z - z) - (p.name === label.text ? 40 : 0);
      if (d < least) [least, best] = [d, p];
    }
    label = { x, z, text: best?.name ?? "Mumbai" };
    return label.text;
  }

  // --- Drawing on the minimap and the city map -----------------------------
  const plans = createPlans({
    keys: map.tiles,
    held: (key) => streamer.held.get(key)?.tile,
    fetchTile,
    foundations,
    scale: quality === "low" ? 0.125 : 0.25,
  });
  const strokes: Map<string, Path2D[]> = new Map();
  let railway: Path2D | null = null;
  const trail = (key: string) => {
    let set = strokes.get(key);
    if (set) return set;
    set = STREET_INK.map(() => new Path2D());
    for (const { street, k } of streets.inTile(key)) {
      set[street.class].moveTo(street.x[k], street.z[k]);
      set[street.class].lineTo(street.x[k + 1], street.z[k + 1]);
    }
    const over = new Path2D();
    for (const { street, k } of streets.decksIn(key)) {
      over.moveTo(street.x[k], street.z[k]);
      over.lineTo(street.x[k + 1], street.z[k + 1]);
    }
    set.push(over);
    strokes.set(key, set);
    return set;
  };
  /**
   * Draw the region [x0, x1] x [z0, z1] in world units. `unit` is the world
   * size of a screen pixel on the full map.
   */
  function paint(
    c: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    unit = 0,
  ) {
    const sx = chart.width / (BOUNDS.x1 - BOUNDS.x0),
      a = Math.max(BOUNDS.x0, x0),
      b = Math.min(BOUNDS.x1, x1),
      e = Math.max(BOUNDS.z0, z0),
      f = Math.min(BOUNDS.z1, z1);
    if (a >= b || e >= f) return;
    c.drawImage(
      chart,
      (a - BOUNDS.x0) * sx,
      (e - BOUNDS.z0) * sx,
      (b - a) * sx,
      (f - e) * sx,
      a,
      e,
      b - a,
      f - e,
    );
    // Under the streets, which are drawn wider than life when zoomed out.
    const airport = a < 2030 && b > 800 && e < -5320 && f > -6100;
    if (airport) paintAirport(c);
    plans.paint(c, a, b, e, f, unit);
    paintStands(
      c,
      airplanes
        .map((a) => a.f)
        .filter(
          (p) =>
            !p.airborne &&
            p.x > a - 32 &&
            p.x < b + 32 &&
            p.z > e - 32 &&
            p.z < f + 32,
        ),
    );
    paintCricket(c, a, b, e, f);
    if (!railway) {
      railway = new Path2D();
      railway.moveTo(points[0][0], FIRST);
      for (let i = 1; i < points.length; i++)
        railway.lineTo(points[i][0], FIRST + i * STEP);
      for (const { line, from, to } of throughRoutes()) {
        railway.moveTo(line.x[from], line.z[from]);
        for (let i = from + 1; i <= to; i++)
          railway.lineTo(line.x[i], line.z[i]);
      }
    }
    {
      c.lineCap = "butt";
      c.lineWidth = Math.max(8, 3 * unit);
      c.strokeStyle = "#2f373c";
      c.stroke(railway);
      c.lineWidth = Math.max(4, 1.6 * unit);
      c.strokeStyle = "#c4cacf";
      c.setLineDash([Math.max(6, 4 * unit), Math.max(6, 4 * unit)]);
      c.stroke(railway);
      c.setLineDash([]);
    }
    c.lineCap = "round";
    for (let level = 0; level < STREET_INK.length; level++) {
      c.strokeStyle = STREET_INK[level];
      c.lineWidth = streetWidth(level, unit);
      for (let tz = Math.floor(e / TILE); tz * TILE < f; tz++)
        for (let tx = Math.floor(a / TILE); tx * TILE < b; tx++)
          c.stroke(trail(tileKey(tx, tz))[level]);
    }
    // The flyovers over them, between dark edges.
    c.lineCap = "butt";
    for (const [ink, wide] of [
      ["#20272b", 1],
      [STREET_INK[2], 0.62],
    ] as const) {
      c.strokeStyle = ink;
      c.lineWidth = streetWidth(1, unit) * wide;
      for (let tz = Math.floor(e / TILE); tz * TILE < f; tz++)
        for (let tx = Math.floor(a / TILE); tx * TILE < b; tx++)
          c.stroke(trail(tileKey(tx, tz))[STREET_INK.length]);
    }
    c.save();
    c.fillStyle = "#cdbfa4";
    c.fillRect(
      pier.x - pier.half,
      pier.z - pier.walk,
      2 * pier.half,
      pier.walk,
    );
    c.fillRect(
      pier.x - pier.wing,
      pier.z - pier.tip,
      2 * pier.wing,
      pier.tip - pier.walk,
    );
    c.fillRect(ekta.x - 66, ekta.z - 66, 132, 136);
    c.fillRect(ekta.x - 7, ekta.z + 70, 14, 222);
    c.fillRect(ekta.x - 32, ekta.z + 292, 64, 70);
    c.translate(island.x, island.z);
    c.rotate(-island.yaw);
    c.fillRect(-20, -18, 40, 36);
    c.fillRect(-CAUSEWAY.width / 2, 18, CAUSEWAY.width, CAUSEWAY.end - 18);
    c.restore();
    paintPumps(c, a, b, e, f, unit);
    paintStores(c, a, b, e, f, unit);
  }

  return {
    map,
    airplanes,
    landmarks: LANDMARKS,
    streets,
    bumps,
    asphaltAt,
    signals,
    streamer,
    root,
    yard,
    covers: isOpen,
    height,
    /** The steps or deck of a footbridge over a point, or null. */
    footbridge: (x: number, z: number) =>
      footbridge(streamer.tileAt(x, z), x, z),
    /** The earth itself, whatever is built over it: a bed, under water. */
    ground(x: number, z: number) {
      const bed = ground(x, z);
      return seaRocks(x, z, bed) ?? bed;
    },
    lake,
    clear,
    /** The highest thing below a pair of skids, or null for the ground. */
    roof: (x: number, z: number, feet: number) => tops.under(x, z, feet),
    ray,
    shot,
    pumpFire: pumps.fire,
    /** The blades of the ceiling fan in the gun stores. */
    shopFan: armouries.fan,
    shelves: kit.shelves,
    frontAt,
    place,
    /** Land rather than sea, anywhere on the map, to within a block. */
    dry: (x: number, z: number) => far.height(x, z) > -1,
    /** COVER of the nearest grid corner, or null where nothing is loaded. */
    coverAt(x: number, z: number) {
      const tile = streamer.tileAt(x, z);
      return tile
        ? tile.cover[
            coverAt(
              Math.round((x - tile.ox) / CELL),
              Math.round((z - tile.oz) / CELL),
            )
          ]
        : null;
    },
    street: (x: number, z: number, feet?: number) =>
      streets.surfaceAt(x, z, feet)?.street?.name ?? "",
    /** The flyovers over a square of ground, for the physics. */
    blocks: (x: number, z: number, size: number) =>
      deckBlocks(streets, x, z, size),
    paint,
    /** @param patience ms for building tiles, if not the usual few */
    update(x: number, z: number, vx: number, vz: number, patience?: number) {
      const jobs = streamer.update(x, z, vx, vz, patience);
      kit.focus(x, z, admit);
      for (const plane of airplanes) plane.show(x, z);
      return jobs;
    },
    /** From now on nothing new shows before `ask` says it may. */
    admitBy(ask: (root: T.Object3D) => boolean) {
      admit = ask;
    },
    /** Everything the map is painted with. */
    textures: [
      ...kit.textures,
      pumps.atlas,
      ...armouries.textures,
      ...bronze.textures,
    ],
    /** One of each rare thing on it, to prepare behind the loading screen. */
    samples: kit.samples,
    prime: (x: number, z: number) => streamer.prime(x, z),
    arrival({ name, x, z }: XZ & { name: string }): Viewpoint | null {
      if (name === pier.name)
        return { x: pier.x, z: pier.z + 1, yaw: 0, pitch: 0.06 };
      return scenes.find((s) => s.name === name)?.sight ?? this.kerbside(x, z);
    },
    /** A spot on the footpath nearest to a point, facing along the street. */
    kerbside(x: number, z: number): Viewpoint | null {
      const at = streets.nearest(x, z, 900);
      if (!at) return null;
      // Halfway between a lamp and a tree.
      const gap = LAMPS / 2,
        s = (Math.floor(at.s / gap) + 0.5) * gap;
      const p = streets.along(at.street, s),
        off = at.street.half + FOOTPATH / 2;
      return {
        x: p.x - p.dz * off,
        z: p.z + p.dx * off,
        yaw: Math.atan2(-p.dx, -p.dz),
      };
    },
  };
}
