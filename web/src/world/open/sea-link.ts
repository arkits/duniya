// The two cable fans visible from Worli. Build each tower in the same
// concrete batch as the section of road carrying its feet. All anchors
// follow the curve and rise of the baked deck, even across a tile edge.
import { Vector3 } from "three";
import type { Street } from "../../types/streets.ts";
import { FOOTPATH } from "./geo.ts";

type Quad = (
  a: number[],
  b: number[],
  c: number[],
  d: number[],
  nx: number,
  ny: number,
  nz: number,
) => void;

export function stayTower(
  road: Street,
  k: number,
  ox: number,
  oz: number,
  fine: boolean,
  quad: Quad,
) {
  if (road.name !== "Rajiv Gandhi Sea Link" || road.length < 1000) return;
  // Choose the deck supports nearest the two stations along the span.
  const s = road.s[k];
  if (
    k % 2 ||
    k < 7 ||
    k + 7 >= road.n ||
    ![196, 364].some(
      (target) =>
        target >= (road.s[k - 2] + s) * 0.5 &&
        target < (road.s[k + 2] + s) * 0.5,
    )
  )
    return;

  function at(index: number, offset: number, lift: number) {
    const i = Math.floor(index),
      f = index - i;
    const dx = road.x[i + 1] - road.x[i - 1],
      dz = road.z[i + 1] - road.z[i - 1];
    const pos = (values: Float32Array) =>
      values[i] + f * (values[i + 1] - values[i]);
    const scale = offset / Math.hypot(dx, dz);
    return new Vector3(
      pos(road.x) - ox - dz * scale,
      pos(road.y) + lift,
      pos(road.z) - oz + dx * scale,
    );
  }
  // Closed, tapered members. The two end sections use the same axes to
  // keep the corners aligned on the oblique legs and the horizontal tie.
  function member(a: Vector3, b: Vector3, width: number, tip = width) {
    const along = b.clone().sub(a).normalize();
    const u = new Vector3(0, 1, 0).cross(along);
    if (u.lengthSq() < 0.001) u.set(1, 0, 0);
    u.normalize();
    const v = along.clone().cross(u);
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const ring = (c: Vector3, w: number) =>
      corners.map(([i, j]) =>
        c
          .clone()
          .addScaledVector(u, w * i * 0.5)
          .addScaledVector(v, w * j * 0.5),
      );
    const base = ring(a, width),
      cap = ring(b, tip);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const n = base[j]
        .clone()
        .sub(base[i])
        .cross(cap[i].clone().sub(base[i]))
        .normalize();
      quad(
        base[i].toArray(),
        base[j].toArray(),
        cap[j].toArray(),
        cap[i].toArray(),
        n.x,
        n.y,
        n.z,
      );
    }
    if (width > 0.5)
      quad(
        cap[0].toArray(),
        cap[1].toArray(),
        cap[2].toArray(),
        cap[3].toArray(),
        along.x,
        along.y,
        along.z,
      );
  }
  const edge = road.half + FOOTPATH;
  member(at(k, -edge - 2, -1.5), at(k, edge + 2, -1.5), 2.6);
  member(at(k, -10.8, 12.6), at(k, 10.8, 12.6), 1.32);
  for (const side of [-1, 1]) {
    const foot = side * (edge + 0.94);
    member(at(k, foot, -12), at(k, foot, 1.4), 3.82, 3.21);
    member(at(k, foot, 0.9), at(k, side * 1.32, 34.6), 2.92, 1.97);
    member(at(k, side * 1.32, 33.8), at(k, side * 0.98, 49), 2.14, 1.73);
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        const anchor = at(k + dir * (i * 0.5 + 1), side * (edge - 0.18), 0.82);
        const socket = at(k, side * (1.32 - 0.031 * i), 35 + i * 1.18);
        member(anchor, socket, fine ? 0.18 : 0.29);
        if (fine)
          member(anchor, anchor.clone().lerp(socket, 0.058), 0.43, 0.29);
      }
    }
  }
}
