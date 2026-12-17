// What broken masonry, looted shops and felled trees are made of. Drawn
// through render/wreckage.ts like every other piece.
//
//   const { lumps, stump } = rubble();      { geometry, material }, unit sized
//   lumps   by shape, 1 m across each way, tinted per instance: a chunk of
//           wall, a box, a ball, a tin, a shard of glass, a bent slat, a
//           curved sherd of a clay pot
//   stump   1 m in radius and 1 m to its highest splinter, foot at y = 0

import * as T from "three";
import type { Part } from "../physics/props.ts";

export type Stock = Pick<Part, "geometry" | "material">;

const noise = (k: number) => {
  const v = Math.sin(k * 91.7 + 4.1) * 43758.5453;
  return v - Math.floor(v);
};

function chunkGeometry() {
  const g = new T.DodecahedronGeometry(0.5, 0),
    { position } = g.attributes,
    p = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    // Corners shared by several faces have to move together.
    const k = Math.round(
      1e3 * p.x + 2e3 * Math.round(p.y * 50) + 77 * Math.round(p.z * 50),
    );
    p.multiplyScalar(0.72 + 0.42 * noise(k));
    position.setXYZ(i, p.x * 1.1, p.y * 0.72, p.z * 0.9);
  }
  g.computeVertexNormals();
  return g;
}

function stumpGeometry() {
  const SIDES = 11,
    position: number[] = [],
    color: number[] = [];
  const bark = new T.Color(0x4b3a2c),
    wood = new T.Color(0xb98f5c),
    heart = new T.Color(0x8a6238);
  const rim = Array.from({ length: SIDES }, (_, i) => {
    const a = (i / SIDES) * 2 * Math.PI;
    return {
      x: Math.cos(a),
      z: Math.sin(a),
      // Split along the grain: long splinters next to short ones.
      y: 0.42 + 0.58 * noise(i) ** 1.6,
    };
  });
  const face = (c: T.Color, ...corners: number[][]) => {
    for (const p of corners) {
      position.push(...p);
      color.push(c.r, c.g, c.b);
    }
  };
  for (let i = 0; i < SIDES; i++) {
    const a = rim[i],
      b = rim[(i + 1) % SIDES],
      foot = 1.22;
    const al = [a.x * foot, 0, a.z * foot],
      bl = [b.x * foot, 0, b.z * foot],
      at = [a.x * 0.96, a.y, a.z * 0.96],
      bt = [b.x * 0.96, b.y, b.z * 0.96];
    face(bark, al, at, bl, bl, at, bt);
    const inner = [0.45 * (a.x + b.x) * 0.5, 0.36, 0.45 * (a.z + b.z) * 0.5];
    face(wood, at, inner, bt);
    const next = rim[(i + 2) % SIDES];
    face(
      heart,
      bt,
      inner,
      [0.45 * (b.x + next.x) * 0.5, 0.36, 0.45 * (b.z + next.z) * 0.5],
      [0, 0.3, 0],
      [0.45 * (b.x + next.x) * 0.5, 0.36, 0.45 * (b.z + next.z) * 0.5],
      inner,
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

/** A slat of a roller shutter, folded where it was hit. */
function slatGeometry() {
  const g = new T.BoxGeometry(1, 1, 0.14, 10, 2, 1),
    { position } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i);
    // A sharp fold off centre, and the curve a slat is rolled with.
    position.setZ(
      i,
      position.getZ(i) + 2.2 * Math.abs(x + 0.1) - 0.7 + 0.5 * (0.25 - y * y),
    );
  }
  g.computeVertexNormals();
  return g;
}

/** A sliver with three corners, lying flat. */
function shardGeometry() {
  const g = new T.CylinderGeometry(0.5, 0.5, 1, 3),
    { position } = g.attributes;
  for (let i = 0; i < position.count; i++)
    if (position.getX(i) > 0.2) position.setX(i, position.getX(i) * 1.5);
  return g.toNonIndexed();
}

/** A piece of a pot's wall: curved, thin and with a broken outline. */
function sherdGeometry() {
  const g = new T.BoxGeometry(1, 0.14, 1, 4, 1, 4),
    { position } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    // Ragged edges: corners pulled in by different amounts.
    const k = Math.round(x * 8) * 31 + Math.round(z * 8) * 7;
    const rim =
      Math.max(Math.abs(x), Math.abs(z)) > 0.45 ? 0.7 + 0.4 * noise(k) : 1;
    position.setXYZ(
      i,
      x * rim,
      position.getY(i) - 0.45 * (x * x + z * z),
      z * rim,
    );
  }
  g.computeVertexNormals();
  return g;
}

export type Shape =
  | "chunk"
  | "box"
  | "ball"
  | "tin"
  | "shard"
  | "slat"
  | "sherd";

export function rubble(): { lumps: Record<Shape, Stock>; stump: Stock } {
  // Packaging, fruit and crockery can all share one finish.
  const goods = new T.MeshStandardMaterial({ roughness: 0.55 }),
    sheet = new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.45 });
  return {
    lumps: {
      chunk: {
        geometry: chunkGeometry(),
        material: new T.MeshStandardMaterial({
          roughness: 0.96,
          flatShading: true,
        }),
      },
      box: { geometry: new T.BoxGeometry(1, 1, 1), material: goods },
      ball: { geometry: new T.SphereGeometry(0.5, 14, 10), material: goods },
      tin: {
        geometry: new T.CylinderGeometry(0.5, 0.5, 1, 14),
        material: goods,
      },
      shard: {
        geometry: shardGeometry(),
        material: new T.MeshStandardMaterial({
          roughness: 0.06,
          metalness: 0.1,
          envMapIntensity: 1.6,
        }),
      },
      slat: { geometry: slatGeometry(), material: sheet },
      sherd: {
        geometry: sherdGeometry(),
        material: new T.MeshStandardMaterial({
          roughness: 0.92,
          flatShading: true,
        }),
      },
    },
    stump: {
      geometry: stumpGeometry(),
      material: new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        side: T.DoubleSide,
      }),
    },
  };
}
