import * as T from "three";
import { ball, batch, mesh, patch, ring, sweep } from "../temple/sculpt.ts";
import { glowTexture } from "../temple/textures.ts";
import { haze } from "../temple/vfx.ts";
import { rng } from "../temple/layout.ts";
import { joint, overlay, point, flowing } from "./sculpt.ts";
import type { Materials } from "./blade.ts";

const { sin, cos, PI, abs, exp, sqrt } = Math;
const bump = (d: number, r: number) => exp(-((d / r) ** 2));

export function head(
  parent: T.Group,
  m: Materials,
  maps: Record<string, T.Texture<HTMLImageElement>>,
  clock: { value: T.Vector2 },
) {
  const { pivot, parts: g } = joint(parent, "Simhika · head", 0, 342, 0);
  const portrait = new T.MeshStandardMaterial({
    map: maps.face,
    roughness: 0.56,
    emissiveMap: maps.face,
    emissive: 0x887395,
  });
  // The front projection ends at the temples, with sculpted lids, brow,
  // cheekbones, nose bridge, nostrils, lips and chin underneath.
  const skin = patch(96, 84, (u, v) => {
    const a = (u - 0.5) * 2 * PI,
      y = 275 + v * 70;
    const jaw = sqrt(Math.min(1, (1 - v) * 3.5));
    const x = sin(a) * (21 + 4 * sin(PI * v)) * (0.16 + 0.84 * jaw);
    const nose =
      bump(x, 4) * (9 * bump(y - 320, 4) + 5 * bump(y - 313, 9)) +
      3 * bump(abs(x) - 4, 2) * bump(y - 321, 2);
    const lips =
      3.5 * bump(x, 8) * bump(y - 331, 3) + 2 * bump(x, 6) * bump(y - 339, 4);
    const sockets =
      3 *
      bump(abs(x) - 11, 7) *
      (bump(y - 303 + 0.25 * abs(x), 3) - bump(y - 307, 4));
    const cheeks = 3 * bump(abs(x) - 13, 8) * bump(y - 315, 5);
    const z =
      5 +
      cos(a) * (23 + 5 * jaw) +
      Math.max(0, cos(a)) * (nose + lips + sockets + cheeks);
    return point(x, y, z);
  });
  const { position, uv } = skin.attributes;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 0.5 + position.getX(i) / 46, (position.getY(i) - 607) / 52);
  mesh(g, portrait, skin);
  const rand = rng(51);
  const hair = new T.MeshStandardMaterial({ color: 0x151022, roughness: 0.33 });
  const locks = flowing(hair.clone(), clock, true);
  const horn = new T.MeshStandardMaterial({
    map: maps.silk,
    color: 0x997eae,
    roughness: 0.42,
  });
  const eyes = [];
  ball(g, hair, 0, 646, -8, 31, 41, 29);
  ring(g, m.bronze, 0, 666, 0, 28, 4);
  overlay(g, m.ornament, [9, 0, 162, 175], (u, v) => {
    const a = (u - 0.5) * 2.55;
    return [64 * sin(a), 201 + 113 * v, 38 * cos(a) + v * 10 - 8];
  });
  ball(g, m.gem, 0, 676, 38, 3.8, 5.3, 3.3);
  for (const s of [-1, 1]) {
    const glow = haze(g, glowTexture(), new T.Color(1.1, 0.08, 2.55), 21, 0.6);
    glow.position.set(s * 10.8, 643, 34);
    glow.scale.y = 11;
    eyes.push(glow);
    // Horns grow in three progressively shorter ridged arcs on each side.
    for (const [i, path] of [
      [
        [17, 276, 0],
        [29, 257, -4],
        [35, 231, -6],
        [22, 204, -4],
        [23, 187, 0],
        [30, 171, 9],
      ],
      [
        [23, 282, -9],
        [43, 267, -13],
        [60, 251, -10],
        [58, 225, -3],
        [67, 208, 4],
      ],
      [
        [24, 294, -12],
        [43, 288, -16],
        [65, 280, -7],
        [74, 262, 1],
      ],
    ].entries()) {
      const knots = path.map(([x, y, z]) => point(s * x, y, z));
      const radius = (t: number) =>
        (13 - i * 2.2) * (1 - t) ** 0.78 * (1 + 0.079 * sin(t * PI * 43));
      sweep(g, horn, knots, radius, 116, 14);
      sweep(
        g,
        m.bronze,
        knots.slice(0, 2),
        (t) => radius(t * 0.22) * (1.04 + 0.08 * cos(t * PI * 8)),
        32,
      );
    }
    ball(g, m.skin, 25 * s, 636, 4, 5, 10, 5);
    ring(g, m.gold, s * 27, 617, 19, 5, 1.3, true).scale.y = 1.56;
    ball(g, m.bronze, s * 27, 617, 19, 4, 6, 2);
    ball(g, m.gold, s * 27, 607, 19, 1.6, 3, 1.6);
    // Separate tapered locks fan out behind the shoulders.
    for (let i = 0; i < 48; i++) {
      const fan = rand(),
        phase = rand() * PI * 2,
        l = 78 + rand() * 119;
      const knots = Array.from({ length: 14 }, (_, j) => {
        const t = j / 13;
        return point(
          s *
            (19 +
              t ** 1.15 * l * (0.73 + 0.19 * fan) +
              9 * sin(t * 11 + phase) * t),
          285 +
            23 * sqrt(t) +
            t * (148 - 172 * fan) +
            t * 21 * sin(t * 9 + phase),
          -3 - t * 54 + 16 * sin(phase + t * 6),
        );
      });
      sweep(
        g,
        locks,
        knots,
        (t) => (i < 16 ? 6.7 : 1.1 + rand() * 0.6) * (1 - t ** 1.55),
        34,
        6,
      );
    }
    for (let i = 0; i < 5; i++)
      sweep(
        g,
        locks,
        [
          point(22 * s, 291, 14),
          point(27 * s, 307, 13),
          point(s * (32 + i), 325, 6),
          point(s * (48 + 3 * i), 335, 2),
          point(s * (72 + 3 * i), 323, -6),
          point(s * (87 + 4 * i), 302 + i * 4, 0),
        ],
        (t) => (3 - i * 0.4) * (1 - t * t),
      );
  }
  batch(g);
  return { pivot, eyes };
}
