// Rows of /facades.webp then /facades-2.webp, left to right. The original sheets and procedural
// walls still appear between the new ones, selected with ORIGINAL.
import { STYLE } from "./geo.ts";
import { hash } from "./scatter.ts";
import type { Streets, Tile } from "../../types/open-world.ts";

export const FACADE = {
  gothic: 0,
  deco: 1,
  timber: 2,
  shutters: 3,
  garden: 4,
  ochre: 5,
  peach: 6,
  blue: 7,
  glass: 8,
  sandstone: 9,
  sea: 10,
  loft: 11,
  mill: 12,
  dock: 13,
  patchwork: 14,
  village: 15,
  arcade: 16,
  sunburst: 17,
  bands: 18,
  gallery: 19,
  mint: 20,
  jali: 21,
  lilac: 22,
  slats: 23,
  ribbon: 24,
  bronze: 25,
  balustrade: 26,
  fins: 27,
  fishing: 28,
  indigo: 29,
  brick: 30,
  tin: 31,
} as const;
const {
  gothic,
  deco,
  timber,
  shutters,
  garden,
  ochre,
  peach,
  blue,
  glass,
  sandstone,
  sea,
  loft,
  mill,
  dock,
  patchwork,
  village,
  arcade,
  sunburst,
  bands,
  gallery,
  mint,
  jali,
  lilac,
  slats,
  ribbon,
  bronze,
  balustrade,
  fins,
  fishing,
  indigo,
  brick,
  tin,
} = FACADE;
const ORIGINAL = -1;

/** Paint on the sheeting of sheds, and of their roofs, picked by the tint. */
export const SHED_WALLS = [
  0x9da3a2, 0x7d97a8, 0xa3a89f, 0x86a08d, 0xb3a88c, 0x8c9194, 0x9a6a55,
];
export const SHED_ROOFS = [0x8d9494, 0x7c6a5f, 0x9b9f9a, 0x5d7f95, 0x8a8178];
export const shedWall = (tint: number) => SHED_WALLS[tint % SHED_WALLS.length];
export const shedRoof = (tint: number) => SHED_ROOFS[tint % SHED_ROOFS.length];

// Most of the city is flats. Give even neighbouring residential districts
// different dominant and secondary façades, then specialise by building use.
interface Palette {
  flats: [number, number, number, number];
  tower: number;
  old?: number;
  house?: number;
  workshop?: number;
  low?: number;
}
const areas = new Map<string, Palette>();
function area(names: string[], palette: Palette) {
  for (const name of names) areas.set(name, palette);
}
area(["Fort"], {
  flats: [gothic, deco, arcade, bands],
  old: gothic,
  tower: sandstone,
  workshop: mill,
});
area(["Colaba", "Gamdevi"], {
  flats: [arcade, deco, shutters, sunburst],
  old: arcade,
  tower: sea,
  house: shutters,
});
area(["Girgaon", "Nagpada", "Dongri"], {
  flats: [timber, ochre, shutters, gallery],
  old: timber,
  tower: loft,
});
area(["Bhuleshwar", "Lohar Chawl", "Kalbadevi"], {
  flats: [gallery, timber, ochre, mint],
  old: gallery,
  tower: loft,
});
area(
  ["Byculla East", "Byculla West", "Mazgaon", "Masjid Bunder", "Chinch Bunder"],
  {
    flats: [bands, timber, mill, mint],
    old: bands,
    tower: loft,
    workshop: mill,
  },
);
area(["Malabar Hill", "Cumballa Hill", "Tardeo"], {
  flats: [deco, garden, sandstone, slats],
  tower: balustrade,
  house: garden,
});
area(["Lower Parel", "Parel", "Lalbaug", "Lal Baug", "Mahalakshmi"], {
  flats: [loft, mill, jali, ochre],
  old: mill,
  tower: loft,
  workshop: mill,
});
area(["Worli", "Prabhadevi"], {
  flats: [sea, bronze, garden, loft],
  tower: sea,
  workshop: mill,
});
area(["Dadar West", "Matunga West", "Matunga East", "Sion East"], {
  flats: [sunburst, ochre, deco, mint],
  old: sunburst,
  tower: sandstone,
});
area(["Bandra West", "Kherwadi"], {
  flats: [shutters, indigo, garden, deco],
  old: shutters,
  tower: sea,
  house: shutters,
});
area(["Khar", "Santacruz West"], {
  flats: [indigo, garden, shutters, slats],
  old: shutters,
  tower: bronze,
  house: indigo,
});
area(["Juhu", "Vile Parle West"], {
  flats: [garden, slats, deco, peach],
  tower: sea,
  house: garden,
});
area(["Bandra Kurla Complex", "Bandra East"], {
  flats: [glass, ribbon, loft, fins],
  tower: glass,
});
area(["Powai", "Chandivali"], {
  flats: [sandstone, balustrade, garden, peach],
  tower: sandstone,
});
area(["Dharavi", "Kurla West", "Mahim"], {
  flats: [blue, timber, mint, ochre],
  old: timber,
  tower: loft,
  low: patchwork,
});
area(
  ["Govandi East", "Govandi West", "Mankhurd", "Shivaji Nagar", "Cheeta Camp"],
  {
    flats: [mint, blue, lilac, ochre],
    low: tin,
    tower: loft,
  },
);
area(
  [
    "Mahul",
    "Anushakti Nagar",
    "Sewri",
    "Darukhana",
    "Cotton Green",
    "Wadala",
    "Fertilizer Colony",
  ],
  {
    flats: [blue, mill, ochre, jali],
    old: mill,
    tower: loft,
    workshop: dock,
    low: brick,
  },
);
area(["MIDC", "Saki Naka", "Andheri East", "Wagle Industrial Estate"], {
  flats: [fins, blue, loft, ribbon],
  tower: fins,
  workshop: dock,
  low: brick,
});
area(["Andheri West", "Oshiwara", "Goregaon West"], {
  flats: [slats, garden, lilac, peach],
  tower: bronze,
  house: slats,
});
area(["Gorai", "Marve"], {
  flats: [fishing, village, indigo, blue],
  tower: sea,
  house: fishing,
  low: village,
});
area(["Madh", "Versova", "Malwani"], {
  flats: [village, indigo, fishing, blue],
  tower: sea,
  house: village,
  low: village,
});
area(["Borivali East", "Shimpoli"], {
  flats: [peach, mint, ochre, garden],
  tower: sea,
});
area(["Dahisar East", "Dahisar West", "Mira"], {
  flats: [lilac, peach, blue, mint],
  tower: balustrade,
});
area(["Ghatkopar", "Ghatkopar East", "Ghatkopar West", "Chembur"], {
  flats: [jali, ochre, mint, lilac],
  tower: ribbon,
});
area(["Aarey Milk Colony", "Goregaon East"], {
  flats: [garden, mint, blue, slats],
  house: village,
  tower: loft,
});

const suburbs = [peach, blue, garden, ochre, deco, mint, jali, lilac, slats];
const towers = [sea, glass, loft, sandstone, ribbon, bronze, balustrade, fins];
function palette({ name, x, z }: Streets["places"][number]): Palette {
  const local = areas.get(name);
  if (local) return local;
  // Draw without replacement once per place, independently of the map order.
  const pool = suburbs.slice();
  const draw = (salt: number) =>
    pool.splice(Math.floor(hash(x, z, salt) * pool.length), 1)[0];
  return {
    flats: [draw(0), draw(1), draw(2), draw(3)],
    tower: towers[Math.floor(hash(x, z, 4) * towers.length)],
  };
}

// Keep secondary choices related to the dominant material on a street.
const alternate: Record<number, number> = {
  [gothic]: bands,
  [arcade]: gothic,
  [bands]: arcade,
  [timber]: gallery,
  [gallery]: timber,
  [sunburst]: deco,
  [mill]: bands,
  [sea]: bronze,
  [bronze]: sea,
  [glass]: ribbon,
  [ribbon]: glass,
  [sandstone]: balustrade,
  [balustrade]: sandstone,
  [loft]: bronze,
  [fins]: ribbon,
  [shutters]: indigo,
  [indigo]: shutters,
  [garden]: slats,
  [slats]: garden,
  [fishing]: village,
  [village]: fishing,
  [patchwork]: brick,
  [brick]: tin,
  [tin]: patchwork,
};
export function createFacades(streets: Streets) {
  const palettes = streets.places.map(palette);
  return (b: Tile["buildings"][number]) => {
    const p = palettes[streets.district(b.x, b.z)];
    if (!p) return ORIGINAL;
    // Independent of the shop seed and of tile load order. A street can
    // share a finish without every building looking identical.
    const t = hash(Math.round(b.x * 10), Math.round(b.z * 10), 931);
    if (t < 0.14) return ORIGINAL;
    const mix = (main: number, accent: number) =>
      t < 0.55 ? main : t < 0.82 ? alternate[main] : accent;
    switch (b.style) {
      case STYLE.heritage:
        return mix(p.old ?? timber, deco);
      case STYLE.tower:
        return mix(p.tower, p.tower === glass ? fins : glass);
      case STYLE.shanty:
        return mix(p.low ?? patchwork, p.low === village ? tin : village);
      case STYLE.shed:
        return t < 0.7
          ? (p.workshop ?? dock)
          : p.workshop === mill
            ? dock
            : mill;
      case STYLE.bungalow:
        return mix(p.house ?? shutters, p.house === garden ? deco : garden);
      default:
        return p.flats[t < 0.5 ? 0 : t < 0.72 ? 1 : t < 0.88 ? 2 : 3];
    }
  };
}

// The shop atlas has four sets of trades, from old arcades and bazaars
// to contemporary avenues and coastal lanes. Follow the local architecture.
const shopLooks = new Map<number, number>();
for (const id of [gothic, deco, timber, arcade, sunburst, bands, gallery])
  shopLooks.set(id, 0);
for (const id of [
  ochre,
  blue,
  mill,
  dock,
  patchwork,
  mint,
  jali,
  lilac,
  brick,
  tin,
])
  shopLooks.set(id, 1);
for (const id of [...towers, garden, slats]) shopLooks.set(id, 2);
for (const id of [shutters, village, indigo, fishing]) shopLooks.set(id, 3);
export function shopLook(wall: number, style: number) {
  return (
    shopLooks.get(wall) ??
    (style === STYLE.heritage ? 0 : style === STYLE.tower ? 2 : 1)
  );
}
