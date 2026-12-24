// Vada pav stands on the Fort's pavements. They come after the trees, lamps
// and shop clutter, and each takes the first gap along its kerb that is wide
// enough. The streamed map places its own (open/scatter.ts).

import * as T from "three";
import { AVENUES, COLUMNS, HALF, ROWS, STREETS } from "./fort-plan.ts";
import { STAND, vadaPavStand } from "./vada-pav.ts";
import type { StandPart } from "./vada-pav.ts";
import type { Declare, Post, Prop } from "../physics/props.ts";
import type { Put } from "../types/dressing.ts";

interface Site {
  x: number;
  z: number;
  /** The customer's side, towards the shops. */
  yaw: number;
}
const KERBSIDE = HALF + 0.94, // m from the middle of the road, like the carts
  CORNER = 15, // m kept clear of a junction's centre
  MARKET = 72, // the avenue with the fruit carts: one on every stretch
  GROUND = 0.11;

/** Whether a stand and whoever is ordering have room there. */
function roomFor(
  { x, z, yaw }: Site,
  posts: readonly Post[],
  props: readonly Prop[],
) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  // Distance from a point to the footprint, with a step's depth in front.
  const gap = (a: number, b: number) => {
    const u = Math.abs((a - x) * c - (b - z) * s),
      v = (a - x) * s + (b - z) * c;
    return Math.hypot(
      Math.max(0, u - STAND.w / 2),
      Math.max(0, v - STAND.d / 2 - 0.6, -v - STAND.d / 2),
    );
  };
  return (
    posts.every(([a, b, r = 0.15]) => gap(a, b) > r + 0.3) &&
    props.every((p) => gap(p.x, p.z) > Math.hypot(p.w, p.d) / 2 + 0.1)
  );
}

export function standSites(
  posts: readonly Post[],
  props: readonly Prop[],
): Site[] {
  const sites: Site[] = [];
  function along(length: number, from: number, at: (s: number) => Site) {
    const span = length - 2 * CORNER;
    for (let i = 0; i <= span; i++) {
      const site = at(CORNER + ((from + i) % span));
      if (roomFor(site, posts, props)) return sites.push(site);
    }
  }
  let n = 0;
  for (const x of AVENUES)
    for (const side of [-1, 1]) {
      if (!x && side < 0) continue; // the promenade
      for (const j of ROWS)
        if (++n % 2 || x === MARKET)
          along(84, x === MARKET ? 26 : 9 + ((n * 17) % 40), (s) => ({
            x: x + side * KERBSIDE,
            z: 84 * j + s,
            yaw: (side * Math.PI) / 2,
          }));
    }
  for (const z of STREETS)
    for (const side of [-1, 1])
      for (const i of COLUMNS)
        if (++n % 2)
          along(72, (n * 13) % 40, (s) => ({
            x: 72 * i + s,
            z: z + side * KERBSIDE,
            yaw: side > 0 ? 0 : Math.PI,
          }));
  return sites;
}

export function fortStands({
  put,
  base,
  plane,
  shade,
  print,
  posts,
  props,
  declare,
}: {
  put: Put;
  base: T.Material;
  plane: T.BufferGeometry;
  shade: T.Material;
  /** The street-print.webp atlas. */
  print: T.Texture;
  posts: Post[];
  props: readonly Prop[];
  declare: Declare;
}) {
  const block = new T.BoxGeometry(),
    tin = new T.CylinderGeometry(0.5, 0.5, 1, 18),
    ball = new T.IcosahedronGeometry(0.5, 2),
    board = new T.PlaneGeometry(),
    food = new T.MeshStandardMaterial({ roughness: 0.66 }),
    paint = new T.MeshStandardMaterial({ map: print, roughness: 0.6 });
  // The sign is the bottom fifth of the atlas.
  const { uv } = board.attributes;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 0.008 + 0.984 * uv.getX(i), 0.2 * (0.008 + 0.984 * uv.getY(i)));
  const turn = new T.Quaternion(),
    angle = new T.Euler();
  const sites = standSites(posts, props);
  for (const [n, { x, z, yaw }] of sites.entries()) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const part =
      (geometry: T.BufferGeometry, material: T.Material): StandPart =>
      (u, y, v, w, h, d, colour, _finish, pitch = 0, roll = 0, spin = 0) =>
        put(
          geometry,
          material,
          colour,
          x + u * c + v * s,
          GROUND + y,
          z - u * s + v * c,
          w,
          h,
          d,
          turn.setFromEuler(angle.set(pitch, yaw + spin, roll, "YXZ")).clone(),
        );
    const shape = { ...STAND, yaw, y: GROUND };
    declare("vadapav", x, z, shape, () => {
      part(plane, shade)(0, 0.005, 0, 2.9, 1.8, 1, 0xffffff, 0, -Math.PI / 2);
      for (let i = -2.5; i <= 2.5; i++)
        for (const v of [-0.28, 0, 0.28])
          posts.push([x + 0.34 * i * c + v * s, z - 0.34 * i * s + v * c, 0.2]);
      vadaPavStand((n * 0.618) % 1, {
        box: part(block, base),
        drum: part(tin, food),
        oval: part(ball, food),
        sign(u, y, v, w, h) {
          part(block, base)(u, y, v, w, h, 0.03, 0xb3211c);
          part(board, paint)(u, y, v + 0.017, w, h, 1, 0xffffff);
        },
        ware: (_stuff, draw) => draw(),
      });
    });
  }
  return sites;
}
