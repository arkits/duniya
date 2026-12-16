// Local X runs along each covered span, or local -Z where `turn` is set. Leave a turning circle inside
// the end rail, one lane in each direction.
import { LANDMARKS } from "./landmarks.ts";
import { BRIDGE } from "./bandra-bridges.ts";
import { station, stationSpan } from "./station-layout.ts";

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

const radius = 0.73;
export const bridgeCircuit = (span: (typeof crossings)[number]) =>
  2 * (span.length - 3.4 + Math.PI * radius);

export function onBridge(span: (typeof crossings)[number], metres: number) {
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
