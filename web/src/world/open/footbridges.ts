// Local X runs along each covered span, or local -Z where `turn` is set. Leave a turning circle inside
// the end rail, one lane in each direction.
import { LANDMARKS } from "./landmarks.ts";
import { BRIDGE } from "./bandra-bridges.ts";
import { station, stationSpan } from "./station-layout.ts";
import type { XZ } from "../../types/vehicles.ts";

export const bandra = LANDMARKS.find((s) => s.id === "bandraStation")!;
export const crossings = [
  { site: station, ...stationSpan, z: 0, turn: 0, count: 29 },
  ...[-1, 1].map((side) => ({
    site: bandra,
    // Over the platform and the tracks, from the landing to the far stairs.
    x: side * BRIDGE.deck,
    z: (BRIDGE.front + BRIDGE.back) / 2,
    height: BRIDGE.rise,
    length: BRIDGE.front - BRIDGE.back,
    turn: Math.PI / 2,
    count: 12,
  })),
];

export type Span = (typeof crossings)[number];

const radius = 0.73;
const RAIL = 1.47; // m from the centre line to the railings
export const bridgeCircuit = (span: Span) =>
  2 * (span.length - 3.4 + Math.PI * radius);

export function onBridge(span: Span, metres: number) {
  const half = bridgeCircuit(span) / 2,
    straight = half - Math.PI * radius;
  const d = metres % half,
    side = Math.floor(metres / half) % 2 ? -1 : 1;
  const turn = Math.max(0, (d - straight) / radius);
  const along =
    side * (Math.min(d, straight) - straight / 2 + radius * Math.sin(turn));
  const across = side * radius * Math.cos(turn);
  const ct = Math.cos(span.turn),
    st = Math.sin(span.turn);
  const u = span.x + along * ct + across * st,
    v = span.z - along * st + across * ct;
  const { x, z, yaw } = span.site,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return {
    x: x + u * c + v * s,
    z: z - u * s + v * c,
    yaw: yaw + span.turn + (side * Math.PI) / 2 + turn,
  };
}

/** May someone stand here, between the railings and short of the stairs? */
export function deckClear(span: Span, x: number, z: number, r: number) {
  const yaw = span.site.yaw,
    dx = x - span.site.x,
    dz = z - span.site.z;
  const u = dx * Math.cos(yaw) - dz * Math.sin(yaw) - span.x,
    v = dx * Math.sin(yaw) + dz * Math.cos(yaw) - span.z;
  const ct = Math.cos(span.turn),
    st = Math.sin(span.turn);
  return (
    Math.abs(u * ct - v * st) < span.length / 2 - 0.3 - r &&
    Math.abs(u * st + v * ct) < RAIL - r
  );
}

const PACE = 1.3; // m from one target to the next
/** Where somebody at `at` heads next. `route.s` is how far round they are. */
export function followBridge(span: Span, route: { s: number }, at: XZ) {
  const off = (s: number) => {
    const p = onBridge(span, s);
    return Math.hypot(p.x - at.x, p.z - at.z);
  };
  const lap = bridgeCircuit(span);
  // Pushed, or chased along the deck: join in again at the nearest point.
  if (off(route.s) > 3) {
    let best = Infinity;
    for (let s = 0; s < lap; s += 0.5) {
      const d = off(s);
      if (d < best) [best, route.s] = [d, s];
    }
  }
  route.s = (route.s + PACE) % lap;
  return onBridge(span, route.s);
}
