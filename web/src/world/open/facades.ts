// Rows of /facades.webp, left to right. The original sheets and procedural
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
} = FACADE;
const ORIGINAL = -1;

// Most of the city is flats. Give even neighbouring residential districts
// different dominant and secondary façades, then specialise by building use.
interface Palette {
  flats: [number, number, number];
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
  flats: [gothic, deco, timber],
  old: gothic,
  tower: sandstone,
  workshop: mill,
});
area(["Colaba", "Gamdevi"], {
  flats: [deco, shutters, gothic],
  old: deco,
  tower: sea,
  house: shutters,
});
area(
  ["Girgaon", "Bhuleshwar", "Nagpada", "Lohar Chawl", "Kalbadevi", "Dongri"],
  { flats: [timber, ochre, shutters], old: timber, tower: loft },
);
area(
  ["Byculla East", "Byculla West", "Mazgaon", "Masjid Bunder", "Chinch Bunder"],
  { flats: [ochre, timber, mill], old: gothic, tower: loft, workshop: mill },
);
area(["Malabar Hill", "Cumballa Hill", "Tardeo"], {
  flats: [deco, garden, sandstone],
  tower: sandstone,
  house: garden,
});
area(["Lower Parel", "Parel", "Lalbaug", "Lal Baug", "Mahalakshmi"], {
  flats: [loft, mill, ochre],
  old: mill,
  tower: loft,
  workshop: mill,
});
area(["Worli", "Prabhadevi"], {
  flats: [sea, garden, loft],
  tower: sea,
  workshop: mill,
});
area(["Dadar West", "Matunga West", "Matunga East", "Sion East"], {
  flats: [ochre, deco, blue],
  old: deco,
  tower: sandstone,
});
area(["Bandra West", "Khar", "Kherwadi"], {
  flats: [shutters, garden, deco],
  old: shutters,
  tower: sea,
  house: shutters,
});
area(["Juhu", "Santacruz West", "Vile Parle West"], {
  flats: [garden, deco, peach],
  tower: sea,
  house: garden,
});
area(["Bandra Kurla Complex", "Bandra East"], {
  flats: [glass, loft, garden],
  tower: glass,
});
area(["Powai", "Chandivali"], {
  flats: [sandstone, garden, peach],
  tower: sandstone,
});
area(["Dharavi", "Kurla West", "Mahim"], {
  flats: [blue, timber, ochre],
  old: timber,
  tower: loft,
  low: patchwork,
});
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
  { flats: [blue, mill, ochre], old: mill, tower: loft, workshop: dock },
);
area(["MIDC", "Saki Naka", "Andheri East", "Wagle Industrial Estate"], {
  flats: [blue, loft, peach],
  tower: glass,
  workshop: dock,
});
area(["Gorai", "Marve", "Madh", "Versova", "Malwani"], {
  flats: [village, shutters, blue],
  tower: sea,
  house: village,
  low: village,
});
area(["Borivali East", "Dahisar West", "Dahisar East", "Shimpoli"], {
  flats: [peach, ochre, garden],
  tower: sea,
});
area(["Aarey Milk Colony", "Goregaon East"], {
  flats: [garden, blue, peach],
  house: village,
  tower: loft,
});

const suburbs = [peach, blue, garden, ochre, deco];
function palette({ name, x, z }: Streets["places"][number]): Palette {
  const local = areas.get(name);
  if (local) return local;
  const i = Math.floor(hash(x, z) * suburbs.length);
  const j =
    (i + 1 + Math.floor(hash(x, z, 1) * (suburbs.length - 1))) % suburbs.length;
  return {
    flats: [suburbs[i], suburbs[j], hash(x, z, 2) < 0.5 ? loft : sandstone],
    tower: [sea, glass, loft, sandstone][Math.floor(hash(x, z, 3) * 4)],
  };
}

export function createFacades(streets: Streets) {
  const palettes = streets.places.map(palette);
  return (b: Tile["buildings"][number]) => {
    const p = palettes[streets.district(b.x, b.z)];
    if (!p) return ORIGINAL;
    // Independent of the shop seed and of tile load order. A street can
    // share a finish without every building looking identical.
    const t = hash(Math.round(b.x * 10), Math.round(b.z * 10), 931);
    if (t < 0.18) return ORIGINAL;
    switch (b.style) {
      case STYLE.heritage:
        return t < 0.7 ? (p.old ?? timber) : t < 0.86 ? gothic : deco;
      case STYLE.tower:
        return t < 0.75 ? p.tower : t < 0.88 ? sea : glass;
      case STYLE.shanty:
        return t < 0.7 ? (p.low ?? patchwork) : t < 0.86 ? village : ORIGINAL;
      case STYLE.shed:
        return t < 0.78
          ? (p.workshop ?? dock)
          : p.workshop === mill
            ? dock
            : mill;
      case STYLE.bungalow:
        return t < 0.68 ? (p.house ?? shutters) : t < 0.85 ? village : garden;
      default:
        return p.flats[t < 0.59 ? 0 : t < 0.84 ? 1 : 2];
    }
  };
}
