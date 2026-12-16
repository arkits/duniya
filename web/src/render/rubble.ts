// What broken masonry and felled trees are made of: chunks of wall and the
// jagged stump a trunk leaves. Drawn through render/wreckage.ts like every
// other piece.
//
//   const { chunk, stump } = rubble();      { geometry, material }, unit sized
//   chunk   about 1 m across; tinted per instance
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

export function rubble(): { chunk: Stock; stump: Stock } {
  return {
    chunk: {
      geometry: chunkGeometry(),
      material: new T.MeshStandardMaterial({
        roughness: 0.96,
        flatShading: true,
      }),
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
