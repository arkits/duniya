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
// walking along a boundary never thrashes.
//
// A mesh takes 10 to 40 ms to build, which nobody has in the middle of a drive.
// So build() may come back with a generator that does it in steps, as many an
// update as fit in `budget`. What was there before stays until ready() says
// that the new mesh can be drawn. Only where the player is about to stand on
// nothing does everything else wait for it.

import { TILE, tileKey } from "./geo.ts";
import type { Group } from "three";
import type { Held, Tile } from "../../types/open-world.ts";

interface StreamerOptions {
  keys: string[];
  fetchTile(key: string, signal: AbortSignal): Promise<Tile>;
  build(tile: Tile, level: number): Group | Generator<unknown, Group>;
  /** Asked every update until it is so. The mesh is hidden until then. */
  ready?(handle: Group): boolean;
  /** It takes over now. Anything it replaces is dropped right after. */
  show?(handle: Group, tile: Tile): void;
  /** ms an update may spend on building. */
  budget?: number;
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

const URGENT = 60; // m from a tile without a mesh at which it can't wait
const LOOKAHEAD = 5; // s of travel that count toward a tile's priority
const RETRY = 2000; // ms before a failed fetch is tried again, doubling
const TRIES = 3; // at a tile somebody is waiting for

export function createStreamer({
  keys,
  fetchTile, // (key, signal) => Promise<decoded tile>
  build, // (tile, level) => mesh handle, or the steps to it
  ready = () => true,
  show = () => {},
  drop, // (handle, tile)
  near = 260,
  far = 1800,
  slack = 120,
  parallel = 6,
  cache = 24, // decoded tiles kept after they leave the range
  budget = 3,
  now = () => performance.now(),
  pause = (ms) => new Promise((done) => setTimeout(done, ms)),
}: StreamerOptions) {
  const known = new Set(keys);
  // key -> { key, tx, tz, tile, handle, level, abort, failed, retryAt }
  const held: Map<string, Held> = new Map();
  const spare: Map<string, Tile> = new Map(); // least recently used first
  const limits = { near, far, slack };
  const at = { x: 0, z: 0 }; // the player, at the last update
  let loading = 0;
  /** The one mesh being built. */
  let job: {
    entry: Held;
    level: number;
    steps: Generator<unknown, Group>;
  } | null = null;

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
    const { next, handle, tile } = entry;
    if (next) drop(next.handle, tile!, !!handle);
    if (handle) drop(handle, tile!);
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

  /** Whether the player would step onto nothing. */
  const stranded = ({ handle, next, tx, tz }: Held) =>
    !handle && !next && tileDistance(tx, tz, at.x, at.z) < URGENT;
  /** Let a finished mesh take over once it can be drawn. */
  function present(entry: Held) {
    const { next, handle, tile } = entry;
    if (!next || !ready(next.handle)) return;
    entry.next = null;
    entry.handle = next.handle;
    entry.level = next.level;
    show(next.handle, tile!);
    if (handle) drop(handle, tile!, true);
  }
  function finish(entry: Held, level: number, handle: Group) {
    if (entry.next) drop(entry.next.handle, entry.tile!, !!entry.handle);
    entry.next = { handle, level };
    present(entry);
  }
  /** Go on with the job until it is done or it is `until`. */
  function work(until: number) {
    const { entry, level, steps } = job!;
    do {
      const { done, value } = steps.next();
      if (!done) continue;
      job = null;
      return finish(entry, level, value);
    } while (now() < until);
  }

  /** `patience` is the ms that may go into building, for a loading screen. */
  function update(x: number, z: number, vx = 0, vz = 0, patience = budget) {
    at.x = x;
    at.z = z;
    const reach = Math.ceil((far + slack) / TILE),
      cx = Math.floor(x / TILE),
      cz = Math.floor(z / TILE);
    for (const entry of held.values()) {
      entry.distance = tileDistance(entry.tx, entry.tz, x, z);
      if (entry.next) present(entry);
      if (entry.primed || job?.entry === entry) continue;
      if (!wantedLevel(entry.distance, Math.max(1, entry.level), limits))
        release(entry);
    }
    const until = now() + patience;
    if (job) work(stranded(job.entry) ? Infinity : until);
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
        if (entry.tile && (entry.next ?? entry).level === level) continue;
        const ahead = tileDistance(
          tx,
          tz,
          x + vx * LOOKAHEAD,
          z + vz * LOOKAHEAD,
        );
        jobs.push([Math.min(distance, ahead) + distance * 0.01, entry]);
      }
    jobs.sort((a, b) => a[0] - b[0]);
    for (const [, entry] of jobs) {
      if (entry.tile) {
        const urgent = stranded(entry);
        if (job && urgent) work(Infinity);
        if (job || (!urgent && now() >= until)) continue;
        const level = entry.want!,
          made = build(entry.tile, level);
        if (!("next" in made)) finish(entry, level, made);
        else {
          job = { entry, level, steps: made };
          work(urgent ? Infinity : until);
        }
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
