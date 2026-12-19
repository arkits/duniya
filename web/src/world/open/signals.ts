// Traffic lights of the streamed map: which junctions have them, where they
// stand and what they show. Positions come from the street network alone. No
// three.js, so traffic and the tests share it; mesh.ts draws them.
import { isOpen, TILE, tileKey } from "./geo.ts";
import { atGrade } from "./streets.ts";
import { STOP } from "../fort-plan.ts";
import { CYCLE, signalAspect } from "../signal-cycle.ts";
import type { Streets } from "../../types/open-world.ts";
import type { Signal, Street } from "../../types/streets.ts";

/** m from the middle of a zebra to the line painted before it. */
export const STOP_LINE = 2.5;
const APART = 45; // m between junctions with lights
const BARE = 12; // m from the junction, to stop where there is no zebra

export function createSignals(streets: Streets) {
  const byTile = new Map<string, Signal[]>(),
    junctions: Signal[][] = [],
    // By street: the light at its end, then the one at its start.
    lights = new Map<Street, (Signal | undefined)[]>();

  /** Lights for every street into a junction, or null if it needs none. */
  function plan(node: number): Signal[] | null {
    const arms = streets.at(node);
    if (arms.length < 3 || !arms.every(atGrade)) return null;
    const [, level] = streets.nodes[node];
    const ways = arms
      .filter((street) => street.a !== street.b && street.length > 30)
      .map((street) => {
        const first = street.a === node,
          near = (s: number) => (first ? s : street.length - s),
          zebra = street.crossings.find((s) => near(s) < 30),
          room = zebra === undefined ? BARE : near(zebra) + STOP_LINE,
          stop = first ? room : street.length - room;
        return {
          street,
          dir: first ? -1 : 1,
          stop,
          zebra: zebra !== undefined,
          out: streets.leaving(street, node),
        };
      });
    if (ways.filter((w) => w.zebra).length < 2) return null;
    // The widest street, then the straightest way through, sets one half of
    // the cycle. Streets across it get the other.
    let main = ways[0],
      best = -Infinity;
    for (const p of ways)
      for (const q of ways) {
        if (p === q) continue;
        const score =
          Math.min(p.street.half, q.street.half) -
          2 * (p.out.x * q.out.x + p.out.z * q.out.z);
        if (score > best) [best, main] = [score, p];
      }
    const signals: Signal[] = [];
    for (const { street, dir, stop, out } of ways) {
      const along = Math.abs(out.x * main.out.x + out.z * main.out.z),
        p = streets.along(street, stop),
        // The left-hand kerb of those on their way in.
        off = -(street.half + 0.62) * dir,
        x = p.x - p.dz * off,
        z = p.z + p.dx * off,
        on = streets.surfaceAt(x, z);
      if (!isOpen(x, z) || !on?.kerb || Math.abs(on.y - level) > 2.5) continue;
      signals.push({
        x,
        y: on.y,
        z,
        yaw: Math.atan2(-p.dx * dir, -p.dz * dir),
        street,
        dir,
        stop,
        node,
        axis: along > Math.SQRT1_2 ? 0 : 1,
        offset: (node * 11) % CYCLE,
      });
    }
    return signals.some((s) => s.axis) && signals.some((s) => !s.axis)
      ? signals
      : null;
  }

  // Busier junctions choose first, so a pair close together shares one set.
  const planned = streets.nodes
    .map((_, node) => plan(node))
    .filter((p) => p !== null)
    .sort((a, b) => b.length - a.length);
  const at = (s: Signal) => streets.nodes[s.node];
  for (const signals of planned) {
    const [x, , z] = at(signals[0]);
    if (
      junctions.some((j) => {
        const [u, , v] = at(j[0]);
        return Math.hypot(u - x, v - z) < APART;
      })
    )
      continue;
    junctions.push(signals);
    for (const signal of signals) {
      const key = tileKey(
        Math.floor(signal.x / TILE),
        Math.floor(signal.z / TILE),
      );
      if (!byTile.has(key)) byTile.set(key, []);
      byTile.get(key)!.push(signal);
      const ends = lights.get(signal.street) ?? [];
      ends[signal.dir > 0 ? 0 : 1] = signal;
      lights.set(signal.street, ends);
    }
  }

  // The Fort's, at each of its crossroads. fort-junctions.ts draws them.
  for (const street of streets.fort)
    for (const dir of [1, -1]) {
      const node = dir > 0 ? street.b : street.a;
      if (streets.ways(node).length < 4) continue;
      const stop = dir > 0 ? street.length - STOP : STOP,
        { x, y, z, dx, dz } = streets.along(street, stop),
        ends = lights.get(street) ?? [];
      ends[dir > 0 ? 0 : 1] = {
        x,
        y,
        z,
        yaw: Math.atan2(-dx * dir, -dz * dir),
        street,
        dir,
        stop,
        node,
        axis: dx ? 1 : 0,
        offset: 0,
      };
      lights.set(street, ends);
    }

  const clock = { value: 0 };
  return {
    junctions,
    /** s, for the shader that lights them. Runs round, to keep its precision. */
    clock,
    tick(dt: number) {
      clock.value = (clock.value + dt) % CYCLE;
    },
    inTile: (key: string) => byTile.get(key) ?? [],
    /** The light for those who drive this way along a street, if any. */
    ahead: (street: Street, dir: number) =>
      lights.get(street)?.[dir > 0 ? 0 : 1] ?? null,
    /** 0 red, 1 amber, 2 green. */
    aspect: (signal: Signal) =>
      signalAspect(signal.axis, clock.value + signal.offset),
  };
}
export type Signals = ReturnType<typeof createSignals>;
