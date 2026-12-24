// Shared construction for the Padmini and the high-roof van. Lengths are
// metres. The shoulder and wheel openings are sampled on the same stations.
import * as T from "three";
import { sides, pi, mix, rubber, vinyl, chrome, steel } from "./body.mjs";

export const samples = (n, fn) =>
  Array.from({ length: n + 1 }, (_, i) => fn(i / n));

export function lowerBody(
  kit,
  { axles, radius, sill, front, rear, sections, roll, crown, lip },
) {
  const { line, surface, box } = kit;
  const arch = radius + lip;
  const start = sections[0][0],
    end = sections.at(-1)[0];
  const track = new T.CatmullRomCurve3(
    sections.map((p) => new T.Vector3(...p)),
    false,
    "catmullrom",
    0.32,
  );
  function section(z) {
    const j = Math.max(
      1,
      sections.findIndex((row) => row[0] >= Math.min(z, end)),
    );
    const a = sections[j - 1][0],
      b = sections[j][0];
    return track.getPoint((j - 1 + (z - a) / (b - a)) / (sections.length - 1));
  }
  function side(s, z, t) {
    const { y: top, z: w } = section(z);
    const d = Math.min(...axles.map((a) => Math.abs(z - a)));
    const low = d <= arch ? radius + Math.sqrt(arch * arch - d * d) : sill;
    return [
      s * (w - roll * (t ** 8 + 0.4 * (1 - t) ** 6)),
      mix(low, top, t),
      z,
    ];
  }
  function deck(u, z) {
    const { y: top, z: w } = section(z),
      x = 2 * u - 1;
    return [x * (w - roll), top + crown * (1 - x * x), z];
  }
  const cuts = new Set([
    front,
    rear,
    ...sections.map((p) => p[0]),
    ...samples(86, (u) => mix(start, end, u)),
  ]);
  for (const a of axles) {
    for (const z of samples(30, (t) => a + arch * Math.cos(t * pi)))
      cuts.add(z);
    for (const s of sides) cuts.add(a + s * (arch + 0.001));
  }
  const zs = [...cuts].sort((a, b) => a - b);
  const at = (u) => zs[Math.round(u * (zs.length - 1))];
  for (const s of sides) {
    surface("paint", zs.length - 1, 10, (u, v) => side(s, at(u), v), s > 0);
    surface(rubber, zs.length - 1, 1, (u, v) => {
      const [x, y, z] = side(s, at(u), 0);
      return [x - s * v * 0.267, y, z];
    });
    for (const a of axles) {
      const edge = (u, v) => {
        const angle = u * pi,
          r = arch + v * lip * 0.64,
          z = a + r * Math.cos(angle);
        return [
          s * (section(z).z + 0.02 * (1 - v * v)),
          radius + r * Math.sin(angle),
          z,
        ];
      };
      surface("paint", 32, 3, edge);
      surface("paint", 32, 1, (u, v) => {
        const [x, y, z] = edge(u, 0);
        return [x - s * 0.056 * v, y, z];
      });
    }
    const z = s < 0 ? start : end;
    surface(
      "paint",
      18,
      14,
      (u, v) => deck(u, mix(z, s < 0 ? front : rear, v)),
      s < 0,
    );
    surface(
      "paint",
      18,
      10,
      (u, v) => {
        const [x, y] = side(1, z, v),
          k = 2 * u - 1;
        return [k * x, y + crown * (1 - k * k) * v, z];
      },
      s < 0,
    );
    line(
      vinyl,
      samples(18, (t) => deck(0.5 + 0.376 * s, mix(start + 0.036, front, t))),
      0.0035,
    );
  }
  const middle = (start + end) / 2;
  box(
    rubber,
    0,
    sill + 0.086,
    middle,
    section(middle).z * 2 - 0.461,
    0.159,
    end - start - 0.243,
    0.034,
  );
  return { deck, side, section };
}

// Map an inset rounded opening into an arbitrary four-sided panel. The
// painted returns and rubber bead meet the glass along the same boundary.
export function windowPanel(
  { surface, line },
  point,
  {
    left = 0.065,
    right = 0.065,
    bottom = 0.08,
    top = 0.08,
    bead = 0.013,
    bright = false,
  } = {},
) {
  const inset = (v) =>
    0.052 *
    (1 -
      Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - Math.min(v, 1 - v) * 7) ** 2)));
  const window = (u, v) =>
    point(
      mix(left + inset(v), 1 - right - inset(v), u),
      mix(bottom, 1 - top, v),
    );
  surface("glass", 12, 18, window);
  for (const s of [0, 1]) {
    surface("paint", 12, 2, (u, v) => point(u, s ? 1 - top * v : bottom * v));
    surface("paint", 2, 18, (u, v) =>
      point(
        s ? 1 - u * (right + inset(v)) : u * (left + inset(v)),
        mix(bottom, 1 - top, v),
      ),
    );
    for (const edge of [
      samples(18, (t) => window(s, t)),
      samples(12, (t) => window(t, s)),
    ]) {
      line(rubber, edge, bead);
      if (bright)
        line(
          chrome,
          edge.map(([x, y, z]) => [x * 1.012, y, z * 1.008]),
          bead * 0.62,
        );
    }
  }
}

export function wipers(kit, screen) {
  for (const x of [0.25, 0.72]) {
    const point = (u, v) => {
      const [a, b, z] = screen(u, v);
      return [a, b, z - 0.014];
    };
    kit.rod(steel, point(x, 0.072), point(x + 0.039, 0.164), 0.008);
    kit.line(
      rubber,
      samples(9, (t) => point(x - 0.159 + 0.397 * t, 0.128 + t * 0.066)),
      0.009,
    );
  }
}
