// Two cafés under flats, and an old Bandra bungalow with an arcaded veranda.
import * as T from "three";
import {
  bungalow,
  cafe,
  CHAIR,
  CHAIR_GAP,
  festoon,
  counter,
  menus,
  tables,
} from "./cafe-layout.ts";
import { cream, iron, props, timber, tin } from "./district-props.ts";
import {
  GLASS,
  LAMP,
  PAVING,
  STONE,
  TILE_ROOF,
  type Workshop,
} from "./heritage.ts";

const PINK = 0xff3f92,
  AMBER = 0xffa648,
  MINT = 0x3fd8b4;

export function cafes(w: Workshop) {
  const { put, box, ring, ware, fine } = w,
    { board, bar, cable } = props(w);
  const { floor: y, deck, front, back, from, middle, to, height } = cafe;
  const depth = back - front,
    inner = (front + back) / 2,
    long = to - from,
    mid = (from + to) / 2;
  // Paved forecourt, level with the footpath.
  box(
    (deck + 15.6) / 2,
    y - 0.25,
    -4.7,
    15.6 - deck,
    0.5,
    27,
    0xa9907a,
    PAVING,
  );

  // The flats: plaster, string courses, tiled window hoods and balconies.
  const plaster = 0xdcc6a0;
  box(
    inner,
    y + 3.6 + (height - 3.6) / 2,
    mid,
    depth,
    height - 3.6,
    long,
    plaster,
  );
  box(inner + 0.5, y + 1.8, mid, depth - 1, 3.6, long, 0x6d4a3a);
  for (const h of [3.62, 7.2, height])
    box(inner - 0.1, y + h, mid, depth + 0.35, 0.26, long + 0.3, cream);
  box(inner, y + height + 0.45, mid, depth - 0.3, 0.7, long - 0.3, plaster);
  for (const h of [5.2, 8.9])
    for (let i = 0; i < 4; i++) {
      const v = from + 1.9 + i * 3.07,
        open = h > 6 && i % 2 === 1; // clear of the signs below
      box(front - 0.04, y + h, v, 0.16, open ? 2.5 : 1.75, 1.5, cream);
      box(
        front - 0.1,
        y + h,
        v,
        0.14,
        open ? 2.3 : 1.55,
        1.26,
        0x31464d,
        GLASS,
      );
      box(front - 0.17, y + h, v, 0.07, open ? 2.3 : 1.55, 0.06, timber);
      put(
        new T.BoxGeometry(0.95, 0.07, 1.9).rotateZ(0.42),
        front - 0.42,
        y + h + 1.22,
        v,
        0x9d4a2e,
        TILE_ROOF,
      );
      if (!open) continue;
      box(front - 0.5, y + h - 1.3, v, 1, 0.14, 2.1, cream);
      for (const q of [-1, 1])
        bar(
          [front - 0.95, y + h - 0.3, v + q],
          [front, y + h - 0.3, v + q],
          0.05,
          iron,
        );
      box(front - 0.95, y + h - 0.3, v, 0.05, 0.05, 2.05, iron);
      for (let k = 0; k < (fine ? 12 : 5); k++)
        box(
          front - 0.95,
          y + h - 0.76,
          v - 0.98 + (k * 1.96) / (fine ? 11 : 4),
          0.025,
          0.9,
          0.025,
          iron,
        );
    }

  // Windows and a drainpipe up the gable end that faces the promenade.
  for (const h of [5.2, 8.9])
    for (const u of [inner - 1.9, inner + 1.9]) {
      box(u, y + h, from - 0.03, 1.5, 1.75, 0.14, cream);
      box(u, y + h, from - 0.08, 1.26, 1.55, 0.12, 0x31464d, GLASS);
      box(u, y + h, from - 0.14, 0.06, 1.55, 0.06, timber);
      put(
        new T.BoxGeometry(1.9, 0.07, 0.9).rotateX(-0.42),
        u,
        y + h + 1.2,
        from - 0.38,
        0x9d4a2e,
        TILE_ROOF,
      );
    }
  ring(back - 0.4, y, from - 0.14, 0.07, height, 0x6f7a74, 0.07, 0, 6);

  // Shopfronts in the recess below, each with its own colours.
  const shops = [
    {
      a: from,
      b: middle,
      wall: 0x84302a,
      trim: 0x3b2019,
      id: 16,
      neon: PINK,
      bolt: [0xd4572f, 0xf3dfbb],
    },
    {
      a: middle,
      b: to,
      wall: 0x2c938b,
      trim: 0x155a59,
      id: 17,
      neon: MINT,
      bolt: [0x2b8f7c, 0xf3ecd6],
    },
  ];
  for (const [n, s] of shops.entries()) {
    const v = (s.a + s.b) / 2,
      wide = s.b - s.a,
      x = front + 0.96;
    for (const e of [s.a + 0.25, s.b - 0.25])
      box(front + 0.45, y + 1.8, e, 1, 3.6, 0.5, s.wall);
    box(x, y + 0.45, v, 0.14, 0.9, wide - 1, s.wall);
    // A lit room behind the glass, with shelves across it.
    box(x + 0.02, y + 1.85, v, 0.06, 1.9, wide - 1.1, 0xb06a2c, LAMP);
    for (let k = 0; k < (fine ? 4 : 2); k++)
      box(x - 0.04, y + 1.2 + k * 0.45, v, 0.08, 0.05, wide - 1.2, 0x53311f);
    for (let k = 0; k <= 4; k++)
      box(
        x - 0.08,
        y + 1.8,
        v + (k / 4 - 0.5) * (wide - 1.1),
        0.1,
        2,
        0.09,
        s.trim,
      );
    if (fine)
      for (let k = 0; k < 22; k++)
        box(
          x - 0.06,
          y + 1.33 + (k % 3) * 0.45,
          v - wide / 2 + 0.95 + ((k * 0.83) % (wide - 1.9)),
          0.09,
          0.22,
          0.13,
          [0xd8542c, 0xf1ce5f, 0x6c8f3a, 0xe9dfcb, 0x7c3023][k % 5],
        );
    // Striped awning, with a scalloped lip.
    const strips = 14;
    for (let k = 0; k < strips; k++) {
      const z = s.a + 0.2 + ((k + 0.5) * (wide - 0.4)) / strips,
        d = (wide - 0.4) / strips;
      put(
        new T.BoxGeometry(2.05, 0.05, d).rotateZ(0.36),
        front - 0.92,
        y + 2.86,
        z,
        s.bolt[k % 2],
      );
      box(front - 1.88, y + 2.36, z, 0.03, 0.3, d * 0.96, s.bolt[k % 2]);
    }
    // Sign board in a tube of neon.
    const top = y + 4.06,
      len = 5;
    board(s.id, front - 0.3, top, v, len, -Math.PI / 2);
    for (const e of [-1, 1]) {
      box(front - 0.4, top + e * 0.86, v, 0.05, 0.05, len + 0.3, s.neon, LAMP);
      box(
        front - 0.4,
        top,
        v + e * (len / 2 + 0.15),
        0.05,
        1.77,
        0.05,
        s.neon,
        LAMP,
      );
    }
    if (n) continue;
    // Blade sign for the bakery counter.
    board(18, front - 1, y + 4.5, s.a - 0.06, 1.7, Math.PI);
  }

  // Juice counter: fruit in the racks, a blender, jugs on the top.
  const c = counter;
  w.stall(() => {
    box(c.u, y + c.h / 2, c.v, c.w, c.h, c.d, 0xe9a23a, tin);
    box(c.u - 0.03, y + c.h, c.v, c.w + 0.16, 0.07, c.d + 0.14, 0xdfd8c6);
    board(19, c.u - c.w / 2 - 0.04, y + 0.55, c.v, 2.5, -Math.PI / 2);
    if (fine)
      for (let i = 0; i < 30; i++)
        ware("fruit", () =>
          put(
            new T.IcosahedronGeometry(0.085, 1),
            c.u - 0.18 + (i % 3) * 0.16,
            y + c.h + 0.12 + (i % 4 === 0 ? 0.12 : 0),
            c.v - 1.85 + Math.floor(i / 3) * 0.17,
            [0xf08a1c, 0xd8361f, 0x8fb02e, 0xf2c12f][Math.floor(i / 6) % 4],
          ),
        );
    for (let i = 0; i < 4; i++)
      ware("glass", () =>
        ring(
          c.u,
          y + c.h + 0.03,
          c.v + 0.5 + i * 0.38,
          0.085,
          0.34,
          [0xe2561f, 0xc32448, 0xe8b02c, 0x8dad3c][i],
          0.11,
          GLASS,
          9,
        ),
      );
  });

  const table = (t: (typeof tables)[number]) => {
    ring(t.u, y, t.v, 0.24, 0.04, iron, 0.2, 0, 10);
    ring(t.u, y, t.v, 0.035, 0.72, iron, 0.035, 0, 6);
    ring(t.u, y + 0.71, t.v, 0.38, 0.04, timber, 0.38, 0, 16);
    for (const side of [-1, 1]) {
      const v = t.v + side * CHAIR_GAP;
      box(t.u, y + CHAIR - 0.03, v, 0.42, 0.045, 0.42, timber);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          box(t.u + a * 0.18, y + 0.21, v + b * 0.18, 0.035, 0.42, 0.035, iron);
      for (const h of [0.62, 0.78])
        box(t.u, y + h, v + side * 0.2, 0.42, 0.09, 0.03, timber);
      for (const a of [-1, 1])
        box(t.u + a * 0.19, y + 0.64, v + side * 0.2, 0.03, 0.42, 0.03, iron);
      ware("glass", () =>
        ring(
          t.u + side * 0.1,
          y + 0.75,
          t.v + side * 0.2,
          0.032,
          0.1,
          side > 0 ? cream : 0xd9772c,
          0.04,
          0,
          8,
        ),
      );
    }
    if (!t.parasol) return;
    ring(t.u, y + 0.7, t.v, 0.025, 1.75, 0xcfc4ae, 0.025, 0, 6);
    for (let k = 0; k < 8; k++)
      put(
        new T.ConeGeometry(
          1.35,
          0.5,
          2,
          1,
          true,
          (k * Math.PI) / 4,
          Math.PI / 4,
        ),
        t.u,
        y + 2.55,
        t.v,
        k % 2 ? 0xf0b62f : 0xc8402a,
      );
  };
  for (const t of tables) w.stall(() => table(t));
  // Chalked menus on the pavement.
  for (const m of menus)
    for (const side of [-1, 1]) {
      const g = new T.BoxGeometry(0.62, 1.05, 0.04).rotateX(side * 0.2);
      g.translate(0, 0, -side * 0.12).rotateY(m.turn);
      put(g, m.u, y + 0.52, m.v, 0x6d4326);
      const face = new T.BoxGeometry(0.52, 0.86, 0.05).rotateX(side * 0.2);
      face.translate(0, 0.02, -side * 0.124).rotateY(m.turn);
      put(face, m.u, y + 0.52, m.v, 0x20251f);
      for (let k = 0; k < (fine ? 5 : 0); k++) {
        const line = new T.BoxGeometry(
          k ? 0.36 - (k % 2) * 0.1 : 0.3,
          0.025,
          0.06,
        );
        line.translate(0, 0.3 - k * 0.13, 0).rotateX(side * 0.2);
        line.translate(0, 0.02, -side * 0.124).rotateY(m.turn);
        put(line, m.u, y + 0.52, m.v, k ? 0xd8d2c0 : 0xf0b94a);
      }
    }

  // Festoon lights from the awnings to posts by the kerb.
  for (const [i, v] of festoon.entries()) {
    ring(deck + 0.15, y, v, 0.05, 3.1, iron, 0.035, 0, 6);
    if (!i) continue;
    const a = festoon[i - 1],
      sag = 0.38;
    cable([deck + 0.15, y + 3.05, a], [deck + 0.15, y + 3.05, v], sag);
    const n = fine ? 9 : 4;
    for (let k = 1; k < n; k++) {
      const t = k / n;
      put(
        new T.IcosahedronGeometry(0.052, fine ? 1 : 0),
        deck + 0.15,
        y + 2.98 - 4 * sag * t * (1 - t),
        a + (v - a) * t,
        AMBER,
        LAMP,
      );
    }
  }

  // The bungalow: arcade, railed upper veranda, hipped Mangalore tiles.
  const b = bungalow,
    bd = b.back - b.front,
    bl = b.to - b.from,
    bm = (b.from + b.to) / 2,
    bu = (b.front + b.back) / 2,
    stone = 0xd7bf92;
  box(bu + 0.9, y + 3.4, bm, bd - 1.8, 6.8, bl, stone, STONE);
  box(bu, y + 0.16, bm, bd, 0.32, bl, 0x8d7a66, STONE);
  box(bu, y + 3.5, bm, bd, 0.28, bl + 0.2, cream);
  box(bu, y + 6.75, bm, bd + 0.2, 0.2, bl + 0.3, cream);
  const bays = 5,
    step = bl / bays;
  for (let i = 0; i <= bays; i++) {
    const v = b.from + i * step;
    box(b.front + 0.2, y + 1.15, v, 0.34, 2.3, 0.34, cream);
    ring(b.front + 0.2, y + 3.6, v, 0.09, 3.1, cream, 0.07, 0, 8);
    if (i === bays) continue;
    const c = v + step / 2,
      r = step / 2 - 0.17;
    // Spandrel with a round arch cut out of it.
    const arch = new T.Shape();
    arch.moveTo(-step / 2, 0);
    arch.lineTo(-r, 0);
    arch.absarc(0, 0, r, Math.PI, 0, true);
    arch.lineTo(step / 2, 0);
    arch.lineTo(step / 2, 1.2);
    arch.lineTo(-step / 2, 1.2);
    for (const off of [0.06, 0.34])
      put(
        new T.ShapeGeometry(arch, fine ? 10 : 5).rotateY(-Math.PI / 2),
        b.front + off,
        y + 2.2,
        c,
        stone,
      );
    box(
      b.front + 1.75,
      y + 1.5,
      c,
      0.12,
      2.2,
      1.1,
      i % 2 ? 0x274a44 : 0x5b3423,
    );
    box(b.front + 1.75, y + 5, c, 0.12, 1.7, 1.05, 0x2d4248, GLASS);
    for (const h of [3.85, 4.5])
      box(b.front + 0.2, y + h, c, 0.07, 0.07, step, cream);
    for (let k = 1; k < (fine ? 9 : 4); k++)
      box(
        b.front + 0.2,
        y + 4.17,
        v + (k * step) / (fine ? 9 : 4),
        0.045,
        0.6,
        0.045,
        cream,
      );
    ring(b.front + 1, y + 2.75, c, 0.07, 0.16, AMBER, 0.1, LAMP, 8);
  }
  put(
    new T.ConeGeometry(Math.SQRT2, 2.7, 4)
      .rotateY(Math.PI / 4)
      .scale(bd / 2 + 0.6, 1, bl / 2 + 0.6),
    bu,
    y + 8.18,
    bm,
    0xa5472b,
    TILE_ROOF,
  );
  // Gable over the door.
  const gable = new T.Shape();
  gable.moveTo(-1.7, 0);
  gable.lineTo(0, 1.5);
  gable.lineTo(1.7, 0);
  put(
    new T.ShapeGeometry(gable).rotateY(-Math.PI / 2),
    b.front - 0.15,
    y + 6.85,
    bm,
    cream,
  );
  for (const side of [-1, 1])
    put(
      new T.BoxGeometry(2.6, 0.12, 2.45).rotateX(side * 0.72),
      b.front + 0.9,
      y + 7.66,
      bm + side * 0.9,
      0xa5472b,
      TILE_ROOF,
    );
}
