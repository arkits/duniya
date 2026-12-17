// Decides which map tiles to fetch, build, refine and drop as the player
// moves. Plain logic with no three.js, DOM or fetch, so it can be tested.
//
//   const s = createStreamer({ keys, fetchTile, build, drop, near, far })
//   s.update(x, z, vx, vz)   call every frame
//
// Each tile is wanted at one of three levels by its distance from the player:
//   2  full detail, within `near`     1  streets and buildings, within `far`
//   0  not held (the overview mesh stands in for it)
// Tiles are fetched nearest first, weighted toward where the player is going.
// A tile is dropped or coarsened only once it is `slack` beyond its limit, so
// walking along a boundary never thrashes. One mesh is built per update.

import { TILE, tileKey } from "./geo.ts";
import type { Group } from "three";
import type { Held, Tile } from "../../types/open-world.ts";

interface StreamerOptions {
  keys: string[];
  fetchTile(key: string, signal: AbortSignal): Promise<Tile>;
  build(tile: Tile, level: number): Group;
  drop(handle: Group, tile: Tile, replaced?: boolean): void;
  near?: number;
  far?: number;
  slack?: number;
  parallel?: number;
  /** Decoded tiles kept after they leave the range. */
  cache?: number;
  now?: () => number;
  pause?: (ms: number) => Promise<unknown>;
}

/** Distance from a point to a tile's square. */
export function tileDistance(tx: number, tz: number, x: number, z: number) {
  return Math.hypot(
    Math.max(tx * TILE - x, 0, x - (tx + 1) * TILE),
    Math.max(tz * TILE - z, 0, z - (tz + 1) * TILE),
  );
}

export function wantedLevel(
  distance: number,
  level: number,
  { near, far, slack }: { near: number; far: number; slack: number },
) {
  if (distance <= near + (level === 2 ? slack : 0)) return 2;
  return distance <= far + (level >= 1 ? slack : 0) ? 1 : 0;
}

const LOOKAHEAD = 5; // s of travel that count toward a tile's priority
const RETRY = 2000; // ms before a failed fetch is tried again, doubling
const TRIES = 3; // at a tile somebody is waiting for

export function createStreamer({
  keys,
  fetchTile, // (key, signal) => Promise<decoded tile>
  build, // (tile, level) => mesh handle
  drop, // (handle, tile)
  near = 260,
  far = 1800,
  slack = 120,
  parallel = 6,
  cache = 24, // decoded tiles kept after they leave the range
  now = () => performance.now(),
  pause = (ms) => new Promise((done) => setTimeout(done, ms)),
}: StreamerOptions) {
  const known = new Set(keys);
  // key -> { key, tx, tz, tile, handle, level, abort, failed, retryAt }
  const held: Map<string, Held> = new Map();
  const spare: Map<string, Tile> = new Map(); // least recently used first
  const limits = { near, far, slack };
  let loading = 0;

  function load(entry: Held) {
    const { key } = entry;
    if (spare.has(key)) {
      entry.tile = spare.get(key)!;
      spare.delete(key);
      return Promise.resolve(entry.tile);
    }
    loading++;
    const abort = (entry.abort = new AbortController());
    entry.pending = fetchTile(key, abort.signal)
      .then((tile) => {
        entry.tile = tile;
        entry.failed = 0;
      })
      .catch(() => {
        if (abort.signal.aborted) return;
        entry.failed = (entry.failed ?? 0) + 1;
        // Up to 8 s: nobody can move where a tile is missing, so it has to
        // come soon after the connection does.
        entry.retryAt = now() + RETRY * 2 ** Math.min(2, entry.failed - 1);
      })
      .finally(() => {
        loading--;
        entry.abort = entry.pending = null;
      });
    return entry.pending;
  }
  async function insist(entry: Held) {
    for (let k = 0; k < TRIES && !entry.tile; k++) {
      if (k) await pause(400 * k);
      await (entry.pending ?? load(entry));
    }
  }
  function release(entry: Held) {
    entry.abort?.abort();
    if (entry.handle) drop(entry.handle, entry.tile!);
    if (entry.tile) {
      spare.set(entry.key, entry.tile);
      if (spare.size > cache) spare.delete(spare.keys().next().value!);
    }
    held.delete(entry.key);
  }
  function entryFor(tx: number, tz: number): Held | null {
    const key = tileKey(tx, tz);
    if (!known.has(key)) return null;
    let entry = held.get(key);
    if (!entry) held.set(key, (entry = { key, tx, tz, tile: null, level: 0 }));
    return entry;
  }

  function update(x: number, z: number, vx = 0, vz = 0) {
    const reach = Math.ceil((far + slack) / TILE),
      cx = Math.floor(x / TILE),
      cz = Math.floor(z / TILE);
    for (const entry of held.values()) {
      entry.distance = tileDistance(entry.tx, entry.tz, x, z);
      if (entry.primed) continue;
      if (!wantedLevel(entry.distance, Math.max(1, entry.level), limits))
        release(entry);
    }
    const jobs: [number, Held][] = [];
    for (let tz = cz - reach; tz <= cz + reach; tz++)
      for (let tx = cx - reach; tx <= cx + reach; tx++) {
        const distance = tileDistance(tx, tz, x, z);
        const key = tileKey(tx, tz);
        const level = wantedLevel(distance, held.get(key)?.level ?? 0, limits);
        if (!level) continue;
        const entry = entryFor(tx, tz);
        if (!entry) continue;
        entry.want = level;
        if (entry.tile && entry.level === level) continue;
        const ahead = tileDistance(
          tx,
          tz,
          x + vx * LOOKAHEAD,
          z + vz * LOOKAHEAD,
        );
        jobs.push([Math.min(distance, ahead) + distance * 0.01, entry]);
      }
    jobs.sort((a, b) => a[0] - b[0]);
    let built = false;
    for (const [, entry] of jobs) {
      if (entry.tile) {
        if (built) continue;
        const old = entry.handle;
        entry.handle = build(entry.tile, entry.want!);
        entry.level = entry.want!;
        if (old) drop(old, entry.tile, true);
        built = true;
      } else if (
        !entry.abort &&
        loading < parallel &&
        !(entry.failed && now() < entry.retryAt!)
      )
        load(entry);
    }
    return jobs.length;
  }

  return {
    update,
    /**
     * Fetch everything within `radius` before the player arrives. Updates from
     * where the player still is leave these tiles alone until all are here, or
     * would not come: ask tileAt().
     */
    async prime(x: number, z: number, radius = 420) {
      const list: Held[] = [];
      const r = Math.ceil(radius / TILE) + 1;
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const tx = Math.floor(x / TILE) + dx,
            tz = Math.floor(z / TILE) + dz;
          if (tileDistance(tx, tz, x, z) > radius) continue;
          const entry = entryFor(tx, tz);
          if (entry) list.push(entry);
        }
      for (const entry of list) entry.primed = (entry.primed ?? 0) + 1;
      await Promise.all(list.map(insist));
      for (const entry of list) entry.primed!--;
    },
    /** The decoded tile under a point, or null while it is not loaded. */
    tileAt(x: number, z: number) {
      return (
        held.get(tileKey(Math.floor(x / TILE), Math.floor(z / TILE)))?.tile ??
        null
      );
    },
    /** False only where the map has no tile at all (open sea). */
    has: (x: number, z: number) =>
      known.has(tileKey(Math.floor(x / TILE), Math.floor(z / TILE))),
    held,
    get loading() {
      return loading;
    },
  };
}
