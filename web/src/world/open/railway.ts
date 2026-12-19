// The double track past Bandra station, cut into the tiles it crosses: ballast,
// sleepers and rails, with masts to hold the wires over them.
import * as T from "three";
import { cream, iron } from "./district-props.ts";
import { BRIDGE, STATION } from "./bandra-bridges.ts";
import { STONE, type Workshop } from "./heritage.ts";
import { bandra } from "./footbridges.ts";
import { FIRST, crossings } from "./rail-line.ts";
import { railNet } from "./rail-net.ts";
import { BED, GAUGE, LAST, TRACKS, lineAt } from "./rail-track.ts";
import { TILE } from "./geo.ts";
import { solidBox } from "./solid-box.ts";
import type { Box, Tile } from "../../types/open-world.ts";

/** Broken stone, in monuments.ts. */
export const BALLAST = 47;
/** The same with sleepers and rails on it, in rail-net-mesh.ts. */
export const TRACK = 62;
const PIECE = 5, // m of z each ribbon spans
  SLEEPER = 0.68,
  MAST = 40;
const stone = 0x85786b,
  wood = 0x6d655c,
  steel = 0x8e8a84,
  rust = 0x5d4334;
// Bottom of the embankment's walls, where the land falls away at the nullah.
const DEEP = 3;

type Frame = { x: number; y: number; z: number; sin: number; cos: number };
/** The line at z: `cos`, `sin` point across it, to the side of larger x. */
function frameAt(z: number): Frame {
  const at = lineAt(Math.min(LAST, Math.max(FIRST, z)))!,
    n = Math.hypot(1, at.slope);
  return { x: at.x, y: at.y, z, cos: 1 / n, sin: -at.slope / n };
}
/** Join outlines across the line, given as [off, up] from left to right. */
function ribbon(a: Frame, b: Frame, outline: number[][]) {
  const position: number[] = [];
  const at = (f: Frame, [off, up]: number[]) => [
    f.x + f.cos * off,
    f.y + up,
    f.z + f.sin * off,
  ];
  for (let i = 1; i < outline.length; i++) {
    const p = at(a, outline[i - 1]),
      q = at(a, outline[i]),
      r = at(b, outline[i - 1]),
      s = at(b, outline[i]);
    position.push(...p, ...r, ...q, ...q, ...r, ...s);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute(
      new Float32Array((position.length / 3) * 2),
      2,
    ),
  );
  g.computeVertexNormals();
  return g;
}
const { half, toe, top, foot } = BED;
const bed = [
  [-toe, -DEEP],
  [-toe, -foot],
  [-half, -top],
  [half, -top],
  [toe, -foot],
  [toe, -DEEP],
];
const rails = TRACKS.flatMap((t) => [t - GAUGE / 2, t + GAUGE / 2]);

/** The ends of this stretch that no other line runs on from. */
const buffers = (
  [
    [FIRST, -1],
    [LAST, 1],
  ] as const
).filter(([z, way]) => !railNet.bedAt(lineAt(z)!.x, z + way * 6, 2));

/** Draws into `w`, in metres from the tile's corner. False if nothing is there. */
export function railway(w: Workshop, tile: Tile) {
  const { put, fine } = w;
  let built = false;
  const inside = (f: Frame) =>
    f.x >= tile.ox &&
    f.x < tile.ox + TILE &&
    f.z >= tile.oz &&
    f.z < tile.oz + TILE;
  const start = Math.max(0, Math.floor((tile.oz - FIRST) / PIECE) - 1),
    stop = Math.min(
      Math.ceil((LAST - FIRST) / PIECE),
      Math.ceil((tile.oz + TILE - FIRST) / PIECE) + 1,
    );
  const local = (f: Frame) => ({ ...f, x: f.x - tile.ox, z: f.z - tile.oz });
  const beam = (
    f: Frame,
    off: number,
    up: number,
    along: number,
    wide: number,
    high: number,
    deep: number,
    colour: number,
    finish = 0,
  ) =>
    w.box(
      f.x + f.cos * off - f.sin * along,
      f.y + up,
      f.z + f.sin * off + f.cos * along,
      wide,
      high,
      deep,
      colour,
      finish,
      -Math.atan2(f.sin, f.cos),
    );
  for (let i = start; i < stop; i++) {
    const z = FIRST + i * PIECE;
    if (!inside(frameAt(z + PIECE / 2))) continue;
    built = true;
    const a = local(frameAt(z)),
      b = local(frameAt(z + PIECE));
    w.later(() => {
      put(ribbon(a, b, bed), 0, 0, 0, stone, BALLAST);
      for (const r of rails) {
        const foot = [
          [r - 0.036, -0.15],
          [r - 0.036, 0],
          [r + 0.036, 0],
          [r + 0.036, -0.15],
        ];
        put(ribbon(a, b, foot.slice(1, 3)), 0, 0.002, 0, steel);
        if (fine) put(ribbon(a, b, foot), 0, 0, 0, rust);
      }
      if (!fine) return;
      const length = Math.hypot(b.x - a.x, PIECE),
        n = Math.round(length / SLEEPER);
      for (let k = 0; k < n; k++) {
        const f = local(frameAt(z + ((k + 0.5) * PIECE) / n));
        for (const t of TRACKS)
          beam(f, t, -0.17, 0, 2.6, 0.1, 0.25, k % 5 ? wood : 0x7d756b);
      }
    });
  }
  // Cantilever masts on the side away from the platform.
  for (let z = FIRST + 12; z < LAST; z += MAST) {
    const world = frameAt(mastAt(z));
    if (!inside(world)) continue;
    const f = local(world),
      side = toe + 0.35;
    beam(f, side, 2.6, 0, 0.24, 8.4, 0.24, steel);
    beam(f, side, -0.4, 0, 0.8, 0.9, 0.8, 0x9c9588, STONE);
    beam(f, side / 2 - 1.5, 6.1, 0, side + 3.2, 0.13, 0.13, steel);
    if (!fine) continue;
    beam(f, side / 2 - 1.5, 5.55, 0, side + 3.2, 0.07, 0.07, steel);
    for (const t of TRACKS) {
      beam(f, t, 5.83, 0, 0.07, 0.55, 0.07, steel);
      beam(f, t, 5.36, 0, 0.13, 0.32, 0.13, cream);
    }
  }
  if (fine) w.later(() => wires(w, tile, inside));
  for (const [z, way] of buffers) {
    const world = frameAt(z);
    if (!inside(world)) continue;
    const f = local(world);
    for (const t of TRACKS) {
      for (const r of [-0.8, 0.8])
        beam(f, t + r, 0.4, -way * 0.6, 0.16, 1.4, 0.2, iron);
      beam(f, t, 0.92, -way * 0.7, 2.5, 0.34, 0.26, 0xa8281f);
      beam(f, t, 0.92, -way * 0.84, 0.7, 0.35, 0.03, cream);
    }
  }
  return built;
}
/** The masts and the buffer stops on a tile. */
export function railwayWalls(tile: Tile) {
  const boxes: Box[] = [];
  function solid(
    f: Frame,
    off: number,
    along: number,
    w: number,
    d: number,
    top: number,
  ) {
    const x = f.x + f.cos * off - f.sin * along,
      z = f.z + f.sin * off + f.cos * along;
    if (Math.floor(x / TILE) !== tile.tx || Math.floor(z / TILE) !== tile.tz)
      return;
    const yaw = -Math.atan2(f.sin, f.cos);
    boxes.push(solidBox(x, f.y - DEEP, z, w, DEEP + top, d, yaw));
  }
  for (let z = FIRST + 12; z < LAST; z += MAST) {
    const f = frameAt(mastAt(z));
    solid(f, toe + 0.35, 0, 0.24, 0.24, 6.8);
    solid(f, toe + 0.35, 0, 0.8, 0.8, 0.05);
  }
  for (const [z, way] of buffers)
    for (const t of TRACKS) solid(frameAt(z), t, -way * 0.7, 2.5, 0.4, 1.1);
  return boxes;
}
/** Keeps a mast from standing in a street or under one of the footbridges. */
function mastAt(z: number) {
  for (const [from, to] of crossings)
    if (z > from && z < to) return z - from < to - z ? from : to;
  for (const side of [-1, 1]) {
    const deck =
      bandra.z -
      side * BRIDGE.deck * Math.sin(bandra.yaw) +
      STATION.line * Math.cos(bandra.yaw);
    if (Math.abs(z - deck) < 6) return deck + (z < deck ? -6 : 6);
  }
  return z;
}
/** A contact wire over each track, hung from one that sags between masts. */
function wires(w: Workshop, tile: Tile, inside: (f: Frame) => boolean) {
  const PARTS = 5;
  for (let z = FIRST + 12; z + MAST < LAST; z += MAST) {
    const from = mastAt(z),
      to = mastAt(z + MAST);
    for (let k = 0; k < PARTS; k++) {
      const frames = [k, k + 1].map((i) =>
        frameAt(from + ((to - from) * i) / PARTS),
      );
      if (!inside(frameAt((frames[0].z + frames[1].z) / 2))) continue;
      const [a, b] = frames.map((f) => ({
        ...f,
        x: f.x - tile.ox,
        z: f.z - tile.oz,
      }));
      const sag = (i: number) => 5.95 - 2.2 * (i / PARTS) * (1 - i / PARTS);
      for (const t of TRACKS) {
        for (const [h0, h1] of [
          [5.18, 5.18],
          [sag(k), sag(k + 1)],
        ]) {
          const strand = (up: number, f: Frame) =>
            new T.Vector3(f.x + f.cos * t, f.y + up, f.z + f.sin * t);
          const p = strand(h0, a),
            q = strand(h1, b),
            mid = p.clone().add(q).multiplyScalar(0.5),
            span = q.sub(p);
          const g = new T.BoxGeometry(0.026, span.length(), 0.026);
          g.applyQuaternion(
            new T.Quaternion().setFromUnitVectors(
              new T.Vector3(0, 1, 0),
              span.normalize(),
            ),
          );
          w.put(g, mid.x, mid.y, mid.z, iron);
        }
        if (k) beamUp(w, a, t, 5.18, sag(k));
      }
    }
  }
}
/** A dropper between the two wires. */
function beamUp(w: Workshop, f: Frame, off: number, from: number, to: number) {
  w.box(
    f.x + f.cos * off,
    f.y + (from + to) / 2,
    f.z + f.sin * off,
    0.018,
    to - from,
    0.018,
    iron,
  );
}
