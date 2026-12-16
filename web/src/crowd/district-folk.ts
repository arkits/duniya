// People with a place of their own around the district pins: stallholders and
// their customers, the estate watchman, auto drivers between fares, couples at
// the lake railing. Plain positions; crowd.ts spawns them with everyone else.
import { districts } from "../world/open/district-layout.ts";
import { lakeWalk, pier } from "../world/open/pier-layout.ts";
import { marketStalls, STALL } from "../world/open/station-layout.ts";

export type Folk = {
  x: number;
  z: number;
  yaw: number;
  role: "vendor" | "ordering" | "idle" | "group" | "watchman";
  /** Who they are serving or being served by, as an index into the list. */
  server?: number;
  /** Friends who share a label stand and talk. */
  circle?: string;
};

export function districtFolk(): Folk[] {
  const folk: Folk[] = [];
  function add(
    id: string,
    u: number,
    v: number,
    yaw: number,
    role: Folk["role"],
    more: Partial<Folk> = {},
  ) {
    const s = id === pier.id ? pier : districts.find((s) => s.id === id)!;
    const cos = Math.cos(s.yaw),
      sin = Math.sin(s.yaw);
    folk.push({
      x: s.x + u * cos + v * sin,
      z: s.z - u * sin + v * cos,
      yaw: s.yaw + yaw,
      role,
      ...more,
    });
    return folk.length - 1;
  }
  const circle = (
    id: string,
    u: number,
    v: number,
    n: number,
    label: string,
  ) => {
    for (let k = 0; k < n; k++) {
      const a = k * ((Math.PI * 2) / n) + u;
      const r = n > 2 ? 0.68 : 0.5;
      add(id, u + Math.sin(a) * r, v + Math.cos(a) * r, a + Math.PI, "group", {
        circle: label,
      });
    }
  };
  for (const s of marketStalls) {
    const facing = (s.side * Math.PI) / 2,
      counter = STALL.d / 2;
    const server = add(
      "borivali",
      s.u - s.side * (counter + 0.42),
      s.v + (s.i % 3) * 0.3 - 0.3,
      facing,
      "vendor",
    );
    const at = (gap: number, off: number, role: Folk["role"], more = {}) =>
      add(
        "borivali",
        s.u + s.side * (counter + gap),
        s.v + off,
        -facing + off * s.side * 0.2,
        role,
        more,
      );
    if (s.i % 5 !== 4) at(0.62, (s.i % 3) * 0.3 - 0.1, "ordering", { server });
    if (s.i % 2 === 0) at(0.7, s.i % 4 ? 1.15 : -1.2, "idle");
    if (s.i % 4 === 1) at(0.86, -1.1, "idle");
  }
  circle("borivali", -22.4, -11.2, 3, "drivers");
  circle("borivali", -21.8, -24.5, 2, "drivers by the bus");
  circle("borivali", -24.6, -1.4, 3, "stairs");
  circle("borivali", -34.4, 24, 2, "shops");
  circle("borivali", -35, -13, 3, "shops further on");

  // The watchman stands beside the open leaf of the gate, facing the road.
  add("malabar", 10.9, -4.6, -Math.PI / 2 - 0.15, "watchman");
  circle("malabar", 9.4, -14.5, 2, "evening walkers");

  circle("aarey", 12.5, 2.9, 2, "dairy");
  add("aarey", 17.1, 15.2, -2.4, "idle"); // with the cattle

  // Evening company along the sea walls.
  for (const [id, u, spots] of [
    ["carter", -14.75, [-31, -24.5, -13, -3, 9, 21]],
    ["worli", -16.95, [-26, -15, -4, 8, 24]],
  ] as [string, number, number[]][])
    for (const [i, v] of spots.entries())
      if (i % 3 === 2) circle(id, u + 0.85, v, 3, id + v);
      else
        for (const k of [0, 1])
          add(id, u, v + k * 0.66, -Math.PI / 2 + (k - 0.5) * 0.5, "idle");

  const rail = -lakeWalk.depth + 0.72;
  for (const [u, n] of [
    [-5.6, 2],
    [-17.2, 2],
    [-27.4, 1],
    [-33.8, 2],
    [-45, 2],
    [10.6, 1],
  ])
    for (let k = 0; k < n; k++)
      add("powai", u + k * 0.62, rail, Math.PI - 0.25 + k * 0.5, "idle");
  return folk;
}
