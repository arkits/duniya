import type { Arena } from "../types/arenas.ts";

// Engine-facing seam for self-contained set pieces (boss arenas and similar).
//
// Each arena is a module that default-exports a descriptor:
//
//   export default {
//     key: "temple",            // unique id
//     digit: 5,                 // travel key (Digit5..Digit9)
//     name: "Underground Temple",   // HUD place label
//     origin: { x: 20000, z: 0 },   // world-space centre, far from the city
//     radius: 400,              // the player is "inside" within this distance
//     async create(ctx) -> instance
//   };
//
// ctx = { scene, renderer, camera, sun, loader, THREE }
//
// instance = {
//   spawn: { x, z, yaw, pitch },      // world-space, yaw as in sites[*].spawn
//   height(x, z) -> number,          // walkable ground height
//   clear(pos, radius) -> boolean,   // true when the player may stand there
//   objective: string,               // HUD objective text
//   enter(), exit(),                 // swap lighting / sky / fog in and out
//   update(dt, t, { pos, keys, camera, player }),
//   evening?: number,                // value passed to the film pass (0..1)
//   drawMap?(ctx2d, { pos, yaw }),   // draw the 400×400 minimap; blank if absent
// }
//
// Keep game rules (health, phases, attack timings) in plain functions that do
// not import three, so they can be unit tested and ported to another engine.
const modules = import.meta.glob("./*/index.ts") as Record<
  string,
  () => Promise<{ default?: Arena }>
>;

export async function loadArenas(): Promise<Arena[]> {
  const list: Arena[] = [];
  for (const [path, load] of Object.entries(modules)) {
    const mod = await load();
    if (mod.default?.key) list.push(mod.default);
    else console.warn("arena without descriptor", path);
  }
  return list.sort((a, b) => a.digit - b.digit);
}

export function arenaAt(arenas: Arena[], x: number, z: number) {
  return arenas.find(
    (a) => a.instance && Math.hypot(x - a.origin.x, z - a.origin.z) < a.radius,
  );
}
