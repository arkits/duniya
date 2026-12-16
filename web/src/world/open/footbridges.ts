// Local X runs along each covered span. Leave a turning circle inside
// the end rail, one lane in each direction.
import { LANDMARKS } from "./landmarks.ts";
import { station } from "./station-layout.ts";

export const bandra = LANDMARKS.find((s) => s.id === "bandraStation")!;
export const crossings = [
  { site: station, x: 0, z: 0, height: 6.86, length: 39, count: 17 },
  ...[-1, 1].map((side) => ({
    site: bandra,
    x: side * 33,
    z: 10.8,
    height: 6.28,
    length: 19,
    count: 9,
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
  const u =
    span.x +
    side * (Math.min(d, straight) - straight / 2 + radius * Math.sin(turn));
  const v = span.z + side * radius * Math.cos(turn);
  const { x, z, yaw } = span.site,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return {
    x: x + u * c + v * s,
    z: z - u * s + v * c,
    yaw: yaw + (side * Math.PI) / 2 + turn,
  };
}
