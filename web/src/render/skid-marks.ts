// Rubber left on the road by sliding tyres.
//
//   const marks = createSkidMarks(scene, ground);
//   marks.update(active)     once per frame, after the physics
//   marks.clear()
//
// One mesh holds a ring of short quads, and the oldest are painted over.

import * as T from "three";
import type { Vehicle, XZ } from "../types/vehicles.ts";

const ROOM = 1200; // quads
const STEP = 0.22; // m between two cross-sections
const FAINT = 0.12; // below this a tyre leaves nothing

interface Track {
  x: number;
  z: number;
  left: number[]; // the two corners the next quad starts from
  right: number[];
  strength: number;
}

/** Where the back tyres stand and how wide they are, in the car's space. */
export function rearTyres({ userData: u }: Vehicle) {
  const z = (u.wheelbase ?? (u.bike ? 1.35 : u.auto ? 1.95 : 2.4)) / 2,
    width = u.truck ? 0.34 : u.bike ? 0.09 : 0.16;
  if (u.bike) return { at: [{ x: 0, z }], width };
  const x = (u.halfWidth ?? (u.auto ? 0.66 : 0.8)) - 0.12;
  return {
    at: [
      { x: -x, z },
      { x, z },
    ],
    width,
  };
}

export function createSkidMarks(
  scene: T.Object3D,
  ground: (x: number, z: number) => number,
) {
  const position = new T.BufferAttribute(new Float32Array(ROOM * 12), 3),
    color = new T.BufferAttribute(new Float32Array(ROOM * 16), 4),
    index = new Uint16Array(ROOM * 6);
  for (let i = 0; i < ROOM; i++)
    index.set(
      [0, 1, 2, 2, 1, 3].map((k) => 4 * i + k),
      6 * i,
    );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", position.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute("color", color.setUsage(T.DynamicDrawUsage));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      side: T.DoubleSide,
      forceSinglePass: true, // flat, so there is no far side to draw first
    }),
  );
  mesh.name = "Skid marks";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.userData.always = mesh.userData.underfoot = true;
  scene.add(mesh);

  let next = 0,
    used = 0,
    tracks: (Track | null)[] = [],
    owner: Vehicle | null = null;

  function quad(from: Track, to: Track) {
    [from.left, from.right, to.left, to.right].forEach((p, i) => {
      position.setXYZ(4 * next + i, p[0], p[1], p[2]);
      const a = i < 2 ? from.strength : to.strength;
      color.setXYZW(4 * next + i, 0.012, 0.011, 0.011, 0.5 * a);
    });
    position.addUpdateRange(12 * next, 12);
    color.addUpdateRange(16 * next, 16);
    position.needsUpdate = color.needsUpdate = true;
    next = (next + 1) % ROOM;
    used = Math.max(used, next || ROOM);
    geometry.setDrawRange(0, 6 * used);
  }

  return {
    mesh,
    get count() {
      return used;
    },
    update(active: Vehicle | null) {
      if (active !== owner) {
        owner = active;
        tracks = [];
      }
      const u = active?.userData,
        skid = u?.afloat || u?.roll ? 0 : (u?.physics?.skid ?? 0);
      if (!active || skid < FAINT) {
        tracks.fill(null);
        return;
      }
      const { at, width } = rearTyres(active),
        sin = Math.sin(active.rotation.y),
        cos = Math.cos(active.rotation.y);
      at.forEach((tyre, i) => {
        const x = active.position.x + cos * tyre.x + sin * tyre.z,
          z = active.position.z - sin * tyre.x + cos * tyre.z,
          last = tracks[i];
        const dx = x - (last?.x ?? x),
          dz = z - (last?.z ?? z),
          moved = Math.hypot(dx, dz);
        if (last && moved < STEP) return;
        // Across the way the tyre travels, whichever way it points.
        const across: XZ =
          last && moved < 4
            ? { x: -dz / moved, z: dx / moved }
            : { x: cos, z: -sin };
        const corner = (side: number) => {
          const cx = x + (side * across.x * width) / 2,
            cz = z + (side * across.z * width) / 2;
          return [cx, ground(cx, cz) + 0.014, cz];
        };
        const here: Track = {
          x,
          z,
          left: corner(-1),
          right: corner(1),
          // It starts faintly rather than with a square edge.
          strength: last ? Math.min(1, skid * 1.3) : 0,
        };
        // A jump is a respawn, not a skid.
        if (last && moved < 4) quad(last, here);
        tracks[i] = here;
      });
    },
    clear() {
      next = used = 0;
      tracks = [];
      geometry.setDrawRange(0, 0);
    },
  };
}
