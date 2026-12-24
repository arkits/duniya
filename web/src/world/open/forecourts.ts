// Ground the stalls, benches and planting on the same triangles as their
// occupants. The upper and lower ends of a walk may live on different tiles.
import * as T from "three";
import type { Box, Tile, Tree } from "../../types/open-world.ts";
import { approaches, gardenSeats, onApproach, stalls } from "./approaches.ts";
import { boardwalkWalls } from "./boardwalk.ts";
import { lookout } from "./creek.ts";
import { props, iron, timber, cream } from "./district-props.ts";
import { STONE, LAMP, type Workshop } from "./heritage.ts";
import { trailFeatures, trailWalls } from "./kanheri.ts";
import { TILE } from "./geo.ts";
import { groundAt } from "./tile.ts";
import { plantingWalls } from "./planting.ts";
import { airsideWalls } from "./airside.ts";
import { airfieldWalls } from "./juhu-airfield.ts";
import { netWalls } from "./rail-net.ts";
import { railwayWalls } from "./railway.ts";
import { solidBox } from "./solid-box.ts";

export const GARLAND = 37;

/** What lines a way in, in its own frame: the mesh and the walls share it. */
const BOULDERS: Record<string, { from: number; gap: number; off: number }> = {
  kanheri: { from: 15, gap: 0.94, off: 5.4 },
  gilbert: { from: 26, gap: 1.57, off: 7.3 },
};
function boulders(id: string) {
  const row = BOULDERS[id];
  if (!row) return [];
  return [-1, 1].flatMap((side) =>
    Array.from({ length: id === "kanheri" ? 20 : 29 }, (_, i) => {
      const x = side * (row.off + 1.65 * Math.cos(i * 17 + side));
      const r = 0.31 + 0.79 * Math.cos(i * 9.8 + x) ** 2;
      return { i, side, x, v: row.from + i * row.gap, r };
    }),
  );
}
const GATE = { v: 29, pillars: [2.86, 8.5] };
const lampsAt = [22, 38, 54, 70, 86, 102]; // of the airport tower
const lanternsAt = [26, 46, 63]; // of the basilica
function borders(id: string) {
  const garden = id === "pagoda",
    beds: { side: number; x: number; v: number }[] = [];
  if (!garden && id !== "planetarium") return beds;
  for (const side of [-1, 1])
    for (let v = garden ? 36 : 19; v < (garden ? 90 : 41); v += 2) {
      if (garden ? v % 22 < 5 : Math.abs(v - GATE.v) < 2) continue;
      beds.push({ side, x: side * (garden ? 5.83 : 4.39), v });
    }
  return beds;
}
const petals = [0xff8b08, 0xffcf3a, 0xb71a48, 0xfff4ce];

export function basket(
  { put, ring, ware }: Workshop,
  x: number,
  y: number,
  z: number,
  i: number,
) {
  ware("wood", () => {
    ring(x, y, z, 0.151, 0.13, 0x936036, 0.22, 0, 10);
    ring(x, y + 0.12, z, 0.229, 0.031, 0xe2b468, 0.229, 0, 10);
  });
  for (let j = 0; j < 10; j++) {
    const r = 0.054 * Math.sqrt(j),
      a = j * 2.4;
    ware("fruit", () =>
      put(
        new T.IcosahedronGeometry(0.074),
        x + r * Math.sin(a),
        y + 0.222 - 0.008 * j,
        z + r * Math.cos(a),
        petals[j === 8 ? (i + 1) % 4 : i % 4],
      ),
    );
  }
}

function offerings(w: Workshop, x: number, y: number, z: number) {
  const { put, box, ring, ware } = w,
    side = Math.sign(x);
  const { bar } = props(w);
  box(x, y + 0.88, z, 1.26, 0.11, 2.52, timber);
  for (const end of [-1, 1]) {
    for (const edge of [-1, 1])
      box(
        x + edge * 0.48,
        y + 0.41,
        z + end * 1.04,
        0.087,
        1.04,
        0.087,
        timber,
      );
    box(x, y + 1.66, z + end * 1.14, 0.065, 1.98, 0.065, iron);
    for (const edge of [-1, 1])
      bar(
        [x, y + 2.64, z + end * 1.14],
        [x + edge * 0.91, y + 2.26, z + end * 1.14],
        0.046,
        iron,
      );
  }
  for (let j = -5; j <= 5; j++) {
    const colour = j % 2 ? 0xb73d30 : 0xffd196;
    for (const edge of [-1, 1]) {
      put(
        new T.BoxGeometry(1.043, 0.038, 0.25).rotateZ(-edge * 0.397),
        x + edge * 0.47,
        y + 2.46,
        z + j * 0.25,
        colour,
      );
      box(x + edge * 0.95, y + 2.18, z + j * 0.25, 0.04, 0.18, 0.25, colour);
    }
  }
  for (let j = 0; j < 4; j++) {
    basket(w, x - side * 0.34, y + 0.94, z + j * 0.53 - 0.81, j);
    for (let k = 0; k < 5; k++) {
      const h = 0.16 + 0.036 * ((j + 3 * k) % 5),
        u = x + side * (0.08 + 0.13 * (k % 3)),
        v = z + j * 0.54 - 0.89 + 0.14 * Math.floor(k / 3);
      ware("plastic", () => {
        ring(u, y + 0.94, v, 0.047, h, cream, 0.047, 0, 7);
        ring(u, y + 0.94 + h, v, 0.023, 0.071, 0xffad36, 0, LAMP, 5);
      });
    }
    // Weight the swing by distance from the hook, keeping both ends fixed.
    for (let k = 0; k <= 20; k++) {
      const a = (k * Math.PI) / 20,
        drop = (0.58 + 0.17 * (j % 2)) * Math.sin(a);
      const bloom = new T.IcosahedronGeometry(0.069);
      const uv = bloom.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, drop);
      ware(
        "fruit",
        () =>
          put(
            bloom,
            x - side * 0.84,
            y + 2.22 - drop,
            z - 0.76 + j * 0.51 + 0.149 * Math.cos(a),
            petals[(j + Math.floor(k / 3)) % 4],
            GARLAND,
          ),
        j,
      );
    }
  }
}

function bench({ box }: Workshop, side: number, y: number, z: number) {
  const x = side * 4.68;
  for (const end of [-1, 1]) {
    box(x, y + 0.18, z + end * 0.78, 0.42, 0.47, 0.091, iron);
    box(x + side * 0.239, y + 0.56, z + end * 0.78, 0.055, 0.89, 0.073, iron);
  }
  for (let i = 0; i < 4; i++) {
    box(x + side * (i - 1.5) * 0.137, y + 0.466, z, 0.123, 0.066, 2.11, timber);
    box(x + side * 0.266, y + 0.611 + i * 0.12, z, 0.054, 0.101, 2.11, timber);
  }
}

function gate({ box, put }: Workshop, side: number, y: number, z: number) {
  for (const u of GATE.pillars) {
    const x = u * side;
    box(x, y + 0.73, z, 0.48, 1.61, 0.48, 0xc5b699, STONE);
    box(x, y + 1.58, z, 0.58, 0.12, 0.58, cream);
    box(x, y + 1.71, z, 0.18, 0.18, 0.18, iron);
    put(new T.SphereGeometry(0.19, 10, 7), x, y + 1.94, z, 0xfff6dc);
  }
  for (const h of [0.18, 1.2])
    box(side * 5.68, y + h, z, 5.6, 0.072, 0.081, iron);
  for (let i = 0; i < 30; i++)
    box(side * (3.22 + i * 0.17), y + 0.72, z, 0.045, 1.33, 0.045, iron);
}

function border(
  { put, box }: Workshop,
  side: number,
  x: number,
  y: number,
  z: number,
) {
  box(x - side * 0.54, y + 0.043, z, 0.146, 0.355, 1.98, 0xbfae95, STONE);
  for (let i = 0; i < 6; i++) {
    const v = z - 0.824 + i * 0.33,
      tone = Math.sin(z * 43 + i * 9);
    put(
      new T.DodecahedronGeometry(0.56)
        .scale(1, 0.79 + 0.13 * tone, 0.86)
        .rotateY(i * 4),
      x,
      y + 0.25,
      v,
      tone > 0 ? 0x577127 : 0x395327,
    );
    for (let j = 0; j < 3; j++)
      put(
        new T.IcosahedronGeometry(0.068),
        x - side * (0.23 + 0.14 * Math.sin(i + j * 2)),
        y + 0.542 + 0.09 * tone + 0.05 * Math.cos(j * 5),
        v + 0.12 * (j - 1),
        petals[(i + j + Math.floor(z)) % 4],
      );
  }
}

export function forecourt(w: Workshop, tile: Tile, id: string) {
  let built = false;
  function place(x: number, z: number, fn: (y: number) => void) {
    const pos = onApproach(id, x, z),
      dx = pos.x - tile.ox,
      dz = pos.z - tile.oz;
    if (dx < 0 || dx >= TILE || dz < 0 || dz >= TILE) return;
    w.later(() => fn(groundAt(tile, pos.x, pos.z)));
    built = true;
  }
  if (id === "kanheri") {
    for (const f of trailFeatures)
      place(f.x, f.z, (y) => f.draw(w, f.x, y, f.z));
    // Follow the grade at each post. Two timber rails step down with the trail.
    for (const side of [-1, 1]) {
      const x = side * 2.65;
      let last: number;
      for (let v = 15; v <= 35; v += 2)
        place(x, v, (y) => {
          w.box(x, y + 0.39, v, 0.145, 1.39, 0.145, timber);
          w.box(x, y + 1.1, v, 0.18, 0.081, 0.18, cream);
          if (v > 15)
            for (const h of [0.47, 0.94])
              props(w).bar([x, last + h, v - 2], [x, y + h, v], 0.1, timber);
          last = y;
        });
    }
  }
  if (id === "creek") place(0, 16, (y) => lookout(w, y));
  stalls.forEach(({ id: where, u, v }, i) => {
    if (id === where)
      place(u, v, (y) => {
        if (id === "basilica") w.stall(() => offerings(w, u, y, v));
        else props(w).cart(u, y, v, i, true);
      });
  });
  if (id === "pagoda")
    for (const { side, v } of gardenSeats)
      place(side * 4.68, v, (y) => bench(w, side, y, v));
  for (const { i, side, x, v, r } of boulders(id))
    place(x, v, (y) => {
      w.put(
        new T.DodecahedronGeometry(r).rotateY(i).scale(1.22, 0.89, 1.37),
        x,
        y - 0.17,
        v,
        0x80705e,
        35,
      );
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4;
        const leaf = new T.OctahedronGeometry(0.49)
          .scale(0.213, 1, 0.094)
          .rotateZ(0.79 + 0.44 * Math.sin(k))
          .rotateY(a);
        w.put(
          leaf,
          x - side * r - 0.32 * Math.cos(a),
          y + 0.24,
          v + 0.32 * Math.sin(a),
          k % 2 ? 0x627333 : 0x42512b,
        );
      }
    });
  for (const side of [-1, 1]) {
    if (id === "tower")
      for (const v of lampsAt) {
        const x = side * 5.47;
        place(x, v, (y) => {
          w.ring(x, y - 0.31, v, 0.102, 6.45, iron, 0.063, 0, 8);
          w.box(x - side * 0.62, y + 6.12, v, 1.37, 0.093, 0.093, iron);
          w.box(x - side * 1.29, y + 6.079, v, 0.76, 0.161, 0.34, iron);
          w.box(
            x - side * 1.29,
            y + 5.974,
            v,
            0.71,
            0.076,
            0.29,
            0xffd798,
            LAMP,
          );
        });
      }
    if (id === "planetarium")
      place(side * 3, GATE.v, (y) => gate(w, side, y, GATE.v));
    if (id === "basilica")
      for (const v of lanternsAt)
        place(side * 5.76, v, (y) => props(w).lantern(side * 5.76, y, v, 3.22));
  }
  for (const { side, x, v } of borders(id))
    place(x, v, (y) => border(w, side, x, y, v));
  return built;
}

export const courts = [
  "kanheri",
  "gilbert",
  "tower",
  "creek",
  "planetarium",
  "pagoda",
  "basilica",
  "bandraStation",
].map((id) => approaches.get(id)!);

/** Solid boxes for all of that whose middle is on a tile. */
function forecourtWalls(tile: Tile) {
  const boxes: Box[] = [];
  for (const { id, yaw } of courts) {
    const solid = (
      u: number,
      v: number,
      w: number,
      d: number,
      h: number,
      bottom = -0.6,
    ) => {
      const { x, z } = onApproach(id, u, v),
        dx = x - tile.ox,
        dz = z - tile.oz;
      if (dx < 0 || dx >= TILE || dz < 0 || dz >= TILE) return;
      const y = groundAt(tile, x, z) + bottom;
      const box = solidBox(x, y, z, w, h - bottom, d, yaw);
      if (bottom > 0) box.overhead = true;
      boxes.push(box);
    };
    if (id === "kanheri") {
      trailWalls(solid);
      for (const side of [-1, 1])
        for (let v = 16; v <= 34; v += 2) solid(side * 2.65, v, 0.16, 2, 1.1);
    }
    for (const s of stalls) if (s.id === id) solid(s.u, s.v, 1.3, 2.52, 1.35);
    for (const b of boulders(id)) {
      const top = 0.89 * b.r - 0.17;
      if (top > 0.3) solid(b.x, b.v, 1.95 * b.r, 2.2 * b.r, top);
      // The clump of leaves on the side of the path.
      solid(b.x - b.side * b.r, b.v, 0.8, 0.8, 0.55);
    }
    for (const b of borders(id)) solid(b.x, b.v, 1.14, 2, 0.7);
    if (id === "pagoda")
      for (const { side, v } of gardenSeats)
        solid(side * 4.75, v, 0.7, 2.11, 1);
    for (const side of [-1, 1]) {
      if (id === "tower")
        for (const v of lampsAt) solid(side * 5.47, v, 0.2, 0.2, 6);
      if (id === "basilica")
        for (const v of lanternsAt) solid(side * 5.76, v, 0.22, 0.22, 3.2);
      if (id === "planetarium") {
        for (const u of GATE.pillars) solid(side * u, GATE.v, 0.5, 0.5, 2);
        solid(side * 5.68, GATE.v, 5.6, 0.1, 1.35);
      }
    }
  }
  return boxes;
}

/** Low beds under the palms on the planted walks, drawn in mesh.ts. */
export function bedWalls(trees: Tree[]) {
  return trees.flatMap(({ x, y, z, palm, bedYaw }) =>
    palm && bedYaw != null
      ? [solidBox(x, y - 0.6, z, 1.7, 1.35, 9.4, bedYaw)]
      : [],
  );
}
/** Everything else on a tile that somebody could walk into. */
export const sceneryWalls = (tile: Tile) => [
  ...forecourtWalls(tile),
  ...boardwalkWalls(tile),
  ...plantingWalls(tile),
  ...railwayWalls(tile),
  ...netWalls(tile),
  ...airfieldWalls(tile),
  ...airsideWalls(tile),
];
