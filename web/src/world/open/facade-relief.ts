// What stands where in the photographs of /facades.webp, /facades-2.webp and,
// from SHEET on, /b7d3.jpg, the four that the first buildings had. From TOWER
// on they are the thirds of /tower.webp, and from SHACK on the three of homes
// in /shops/frontages.webp.
// scripts/mumbai/relief.mjs turns the openings into the depth map that the
// `city` material of mesh.ts looks into, and details.ts hangs hoods and
// condensers where the photographs have them. Measure these again if a
// photograph changes.
import { FACADE } from "./facades.ts";
import { STYLE } from "./geo.ts";

/** x0, x1, y0, y1 in thousandths of the photo, from its top left. */
export type Rect = readonly [number, number, number, number];
type Span = readonly [number, number];

/** A group of openings the same distance behind the wall. */
export interface Openings {
  /** Metres behind the wall. */
  depth: number;
  rects: readonly Rect[];
  /** How far the top drops towards the sides, where it is an arch. */
  arch?: number;
  /** The top edge from left to right, added to each opening's own. */
  top?: readonly number[];
}
export interface Hood {
  rect: Rect;
  colour: number;
  /** How far it stands out, in metres. */
  reach: number;
  /** It slopes from the top of the rect to the bottom. A ledge lies flat. */
  slope?: boolean;
  /** Corrugated sheet, clay tiles or canvas; otherwise plain concrete. */
  finish?: "iron" | "tiles" | "canvas";
}
export interface Relief {
  openings: readonly Openings[];
  hoods?: readonly Hood[];
  condensers?: readonly Rect[];
  /** The windows where a balcony can be built on, as columns of the photo. */
  balconies?: readonly Span[];
  /** Where one room ends and the next begins, if not between the openings. */
  walls?: readonly number[];
  /** Metres of wall that it shows, if not those of PANEL. */
  size?: { wide: number; high: number };
}

/** The first of the four photographs on /b7d3.jpg. */
export const SHEET = 32;
/** The first of the thirds of /tower.webp, any three storeys high. */
export const TOWER = 36;
/** The first of the photographs of two homes by two, in rooms of a shack. */
export const SHACK = 39;
/** Photographs across the depth map and down it. */
export const ATLAS = { columns: 8, rows: 6 };
/** The deepest opening that the map can hold, in metres. */
export const DEEPEST = 1.2;
/** Metres to the edge of an opening, at most, in the map. */
export const ROOM = 1.5;
/** A photograph shows this much wall: three storeys. */
export const PANEL = { wide: 12, high: 9 };

/** A room of a shack, in metres. mesh.ts and details.ts fit whole ones in. */
export const HOME = { wide: 2.9, high: 2.8 };
const HOMES = { wide: 2 * HOME.wide, high: 2 * HOME.high };

const grid = (columns: readonly Span[], rows: readonly Span[]): Rect[] =>
  rows.flatMap(([y0, y1]) => columns.map(([x0, x1]): Rect => [x0, x1, y0, y1]));
const hoods = (
  columns: readonly Span[],
  rows: readonly Span[],
  about: Omit<Hood, "rect">,
) => grid(columns, rows).map((rect): Hood => ({ rect, ...about }));
const ledge = (colour: number, reach: number) => ({ colour, reach });

/** A third of the tower: every storey is laid out alike. */
const tower = (
  balconies: readonly Span[],
  windows: readonly Span[],
): Relief => {
  const storeys = (y0: number, y1: number) =>
    [0, 1, 2].map((k): Span => [(k * 1000 + y0) / 3, (k * 1000 + y1) / 3]);
  return {
    openings: [
      { depth: 1, rects: grid(balconies, storeys(68, 538)) },
      { depth: 0.2, rects: grid(windows, storeys(86, 918)) },
    ],
  };
};
const homes = (...rects: Rect[]): Relief => ({
  openings: [{ depth: 0.26, rects }],
  size: HOMES,
});

const CREAM = 0xd6ccb4,
  MOSSY = 0x7d776a,
  RUST = 0x8a7164,
  CLAY = 0xa8553a,
  TARP = 0x1f5cae;

export const RELIEF: Record<number, Relief> = {
  [FACADE.gothic]: {
    openings: [
      {
        depth: 0.34,
        arch: 90,
        rects: grid(
          [
            [80, 210],
            [318, 447],
            [555, 685],
            [792, 922],
          ],
          [
            [112, 325],
            [460, 675],
            [810, 1000],
          ],
        ),
      },
    ],
  },
  [FACADE.deco]: {
    openings: [
      {
        depth: 0.22,
        rects: grid(
          [
            [52, 250],
            [396, 622],
            [760, 950],
          ],
          [
            [100, 268],
            [424, 594],
            [754, 912],
          ],
        ),
      },
      {
        depth: 0.14,
        arch: 100,
        rects: grid(
          [
            [302, 350],
            [664, 712],
          ],
          [
            [152, 206],
            [476, 530],
            [798, 852],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [12, 285],
        [364, 650],
        [728, 990],
      ],
      [
        [70, 86],
        [398, 414],
        [727, 742],
      ],
      ledge(CREAM, 0.5),
    ),
  },
  [FACADE.timber]: {
    openings: [
      {
        depth: 0.95,
        rects: grid(
          [
            [45, 260],
            [284, 503],
            [524, 736],
            [758, 964],
          ],
          [
            [38, 224],
            [376, 547],
            [700, 878],
          ],
        ),
      },
    ],
  },
  [FACADE.shutters]: {
    openings: [
      {
        depth: 0.27,
        arch: 14,
        rects: grid(
          [
            [112, 243],
            [437, 570],
            [762, 895],
          ],
          [
            [76, 218],
            [402, 548],
            [732, 886],
          ],
        ),
      },
    ],
  },
  // The ceilings start a little below the edge of the slab, so that looking up
  // at them never finds its white face.
  [FACADE.garden]: {
    openings: [
      {
        depth: 1.05,
        top: [
          23, 7, 0, 0, 7, 23, 29, 29, 31, 31, 31, 31, 31, 31, 31, 29, 19, 11, 9,
          13, 25,
        ],
        rects: [[16, 984, 67, 244]],
      },
      {
        depth: 1.05,
        top: [
          12, 4, 0, 0, 4, 12, 16, 16, 16, 18, 18, 18, 18, 18, 18, 16, 10, 4, 2,
          6, 14,
        ],
        rects: [[16, 984, 408, 580]],
      },
      {
        depth: 1.05,
        top: [
          10, 4, 2, 0, 0, 10, 12, 12, 12, 12, 12, 12, 12, 12, 14, 12, 6, 0, 2,
          4, 8,
        ],
        rects: [[16, 984, 749, 906]],
      },
    ],
    walls: [335, 645],
  },
  [FACADE.ochre]: {
    openings: [
      {
        depth: 0.24,
        rects: grid(
          [
            [40, 225],
            [312, 448],
            [540, 718],
            [798, 970],
          ],
          [
            [110, 260],
            [443, 596],
            [767, 905],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [14, 238],
        [286, 468],
        [520, 738],
        [780, 990],
      ],
      [
        [70, 100],
        [402, 434],
        [732, 760],
      ],
      { colour: 0x8c5a4e, reach: 0.6, slope: true },
    ),
    condensers: [
      [318, 405, 214, 274],
      [818, 895, 556, 620],
      [597, 674, 893, 952],
    ],
    balconies: [
      [40, 225],
      [540, 718],
    ],
  },
  [FACADE.peach]: {
    openings: [
      {
        depth: 0.95,
        rects: grid(
          [
            [73, 303],
            [394, 640],
            [736, 984],
          ],
          [
            [52, 219],
            [394, 561],
            [729, 895],
          ],
        ),
      },
    ],
  },
  [FACADE.blue]: {
    openings: [
      {
        depth: 0.2,
        rects: grid(
          [
            [16, 224],
            [302, 488],
            [537, 725],
            [806, 990],
          ],
          [
            [86, 250],
            [412, 586],
            [740, 925],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [4, 236],
        [296, 497],
        [528, 736],
        [790, 996],
      ],
      [
        [62, 78],
        [392, 406],
        [718, 732],
      ],
      ledge(0x7a8085, 0.5),
    ),
    condensers: [
      [110, 200, 222, 285],
      [815, 905, 550, 613],
      [895, 985, 880, 940],
    ],
    balconies: [
      [302, 488],
      [537, 725],
    ],
  },
  [FACADE.glass]: {
    openings: [
      {
        depth: 0.14,
        rects: grid(
          [
            [52, 300],
            [318, 500],
            [516, 700],
            [716, 952],
          ],
          [
            [32, 330],
            [368, 666],
            [702, 984],
          ],
        ),
      },
    ],
  },
  [FACADE.sandstone]: {
    openings: [
      {
        depth: 0.4,
        rects: grid(
          [
            [68, 238],
            [310, 480],
            [555, 725],
            [797, 958],
          ],
          [
            [76, 334],
            [412, 670],
            [742, 985],
          ],
        ),
      },
    ],
  },
  [FACADE.sea]: {
    openings: [
      {
        depth: 1.05,
        rects: grid(
          [
            [28, 258],
            [273, 500],
            [516, 735],
            [751, 968],
          ],
          [
            [48, 233],
            [388, 562],
            [718, 892],
          ],
        ),
      },
    ],
  },
  [FACADE.loft]: {
    openings: [
      {
        depth: 0.3,
        rects: grid(
          [
            [48, 226],
            [290, 480],
            [540, 728],
            [790, 972],
          ],
          [
            [58, 328],
            [398, 662],
            [726, 980],
          ],
        ),
      },
    ],
  },
  [FACADE.mill]: {
    openings: [
      {
        depth: 0.32,
        arch: 34,
        rects: grid(
          [
            [71, 312],
            [398, 638],
            [724, 966],
          ],
          [
            [100, 320],
            [456, 680],
            [810, 950],
          ],
        ),
      },
    ],
  },
  [FACADE.dock]: {
    openings: [
      {
        depth: 0.15,
        rects: grid(
          [
            [45, 245],
            [287, 485],
            [528, 728],
            [767, 965],
          ],
          [
            [134, 254],
            [482, 602],
            [828, 944],
          ],
        ),
      },
    ],
  },
  [FACADE.patchwork]: {
    openings: [
      {
        depth: 0.2,
        rects: [
          [66, 172, 98, 226],
          [276, 480, 92, 262],
          [588, 686, 126, 226],
          [846, 925, 130, 226],
          [70, 200, 428, 540],
          [274, 504, 446, 590],
          [592, 702, 430, 560],
          [808, 930, 436, 562],
          [68, 188, 776, 918],
          [280, 490, 814, 934],
          [584, 698, 780, 912],
        ],
      },
    ],
    hoods: [
      ...hoods(
        [[256, 514]],
        [
          [32, 96],
          [366, 446],
          [698, 812],
        ],
        { colour: TARP, reach: 0.85, slope: true, finish: "canvas" },
      ),
      {
        rect: [572, 708, 92, 126],
        colour: RUST,
        reach: 0.45,
        slope: true,
        finish: "iron",
      },
      ...(
        [
          [52, 192, 90, 98],
          [60, 206, 420, 429],
          [572, 720, 416, 426],
          [764, 946, 424, 434],
          [54, 202, 760, 770],
          [566, 712, 764, 774],
          [788, 962, 768, 778],
        ] as Rect[]
      ).map((rect) => ({ rect, ...ledge(MOSSY, 0.36) })),
    ],
    balconies: [[592, 702]],
  },
  [FACADE.village]: {
    openings: [
      {
        depth: 0.24,
        rects: grid(
          [
            [75, 188],
            [315, 442],
            [580, 696],
            [818, 940],
          ],
          [
            [108, 254],
            [430, 584],
            [772, 920],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [30, 222],
        [274, 476],
        [532, 728],
        [780, 984],
      ],
      [
        [42, 90],
        [366, 414],
        [700, 754],
      ],
      { colour: CLAY, reach: 0.62, slope: true, finish: "tiles" },
    ),
  },
  [FACADE.arcade]: {
    openings: [
      {
        depth: 0.34,
        arch: 62,
        rects: grid(
          [
            [98, 215],
            [350, 468],
            [575, 695],
            [805, 925],
          ],
          [
            [86, 274],
            [442, 634],
            [808, 980],
          ],
        ),
      },
    ],
  },
  [FACADE.sunburst]: {
    openings: [
      {
        depth: 0.26,
        rects: grid(
          [
            [97, 262],
            [375, 505],
            [598, 725],
            [818, 945],
          ],
          [
            [138, 306],
            [493, 652],
            [851, 1000],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [86, 268],
        [366, 516],
        [588, 734],
        [810, 956],
      ],
      [
        [118, 133],
        [474, 487],
        [834, 846],
      ],
      ledge(CREAM, 0.34),
    ),
  },
  [FACADE.bands]: {
    openings: [
      {
        depth: 0.36,
        arch: 88,
        rects: grid(
          [
            [104, 292],
            [411, 605],
            [718, 918],
          ],
          [
            [86, 330],
            [432, 664],
            [766, 994],
          ],
        ),
      },
    ],
  },
  [FACADE.gallery]: {
    openings: [
      {
        depth: 0.12,
        rects: grid(
          [
            [44, 255],
            [296, 512],
            [552, 776],
            [812, 970],
          ],
          [
            [90, 250],
            [432, 590],
            [766, 925],
          ],
        ),
      },
    ],
    hoods: hoods(
      [[0, 1000]],
      [
        [12, 26],
        [348, 362],
        [688, 702],
      ],
      ledge(0x6b5638, 0.5),
    ),
  },
  [FACADE.mint]: {
    openings: [
      {
        depth: 0.36,
        rects: grid(
          [
            [43, 280],
            [518, 740],
            [808, 960],
          ],
          [
            [90, 252],
            [438, 596],
            [790, 943],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [26, 298],
        [500, 756],
        [793, 980],
      ],
      [
        [56, 80],
        [396, 422],
        [744, 768],
      ],
      ledge(0xb4ae97, 0.42),
    ),
    balconies: [
      [43, 280],
      [518, 740],
    ],
  },
  [FACADE.jali]: {
    openings: [
      {
        depth: 0.34,
        rects: grid(
          [
            [278, 475],
            [762, 965],
          ],
          [
            [88, 252],
            [424, 596],
            [768, 940],
          ],
        ),
      },
      {
        depth: 0.1,
        rects: grid(
          [
            [26, 222],
            [532, 712],
          ],
          [
            [56, 308],
            [390, 654],
            [740, 990],
          ],
        ),
      },
    ],
  },
  [FACADE.lilac]: {
    openings: [
      {
        depth: 0.18,
        rects: grid(
          [
            [55, 195],
            [278, 473],
            [558, 698],
            [788, 968],
          ],
          [
            [105, 260],
            [434, 588],
            [772, 922],
          ],
        ),
      },
    ],
    hoods: [
      ...hoods(
        [
          [46, 200],
          [550, 708],
        ],
        [
          [90, 101],
          [414, 425],
          [750, 761],
        ],
        ledge(0xb5b0a8, 0.45),
      ),
      ...hoods(
        [
          [268, 482],
          [776, 982],
        ],
        [
          [62, 82],
          [386, 412],
          [720, 737],
        ],
        { colour: 0x8b9296, reach: 0.6, slope: true, finish: "iron" },
      ),
    ],
    condensers: grid(
      [
        [70, 135],
        [632, 697],
      ],
      [
        [212, 253],
        [544, 588],
        [876, 924],
      ],
    ),
    balconies: [[278, 473]],
  },
  [FACADE.slats]: {
    openings: [
      {
        depth: 1.05,
        rects: [
          [290, 718, 40, 194],
          [290, 718, 372, 522],
          [290, 718, 700, 854],
        ],
      },
      {
        depth: 0.26,
        rects: grid(
          [
            [30, 152],
            [848, 973],
          ],
          [
            [70, 258],
            [390, 588],
            [722, 922],
          ],
        ),
      },
    ],
  },
  [FACADE.ribbon]: {
    openings: [
      {
        depth: 0.24,
        rects: [
          [0, 1000, 84, 289],
          [0, 1000, 390, 604],
          [0, 1000, 711, 917],
        ],
      },
    ],
  },
  [FACADE.bronze]: {
    openings: [
      {
        depth: 1.1,
        rects: grid(
          [
            [66, 314],
            [368, 652],
            [698, 946],
          ],
          [
            [50, 214],
            [366, 528],
            [688, 852],
          ],
        ),
      },
    ],
  },
  [FACADE.balustrade]: {
    openings: [
      {
        depth: 0.28,
        rects: grid(
          [
            [65, 218],
            [315, 462],
            [557, 700],
            [795, 940],
          ],
          [
            [90, 254],
            [425, 598],
            [768, 916],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [36, 240],
        [288, 490],
        [532, 726],
        [770, 968],
      ],
      [
        [68, 82],
        [400, 414],
        [742, 756],
      ],
      ledge(0xcfc6b2, 0.3),
    ),
  },
  [FACADE.fins]: {
    openings: [
      {
        depth: 0.42,
        rects: grid(
          [
            [65, 234],
            [292, 478],
            [534, 721],
            [779, 945],
          ],
          [
            [42, 304],
            [370, 634],
            [704, 964],
          ],
        ),
      },
    ],
  },
  [FACADE.fishing]: {
    openings: [
      {
        depth: 0.22,
        rects: grid(
          [
            [65, 205],
            [322, 446],
            [596, 684],
            [812, 943],
          ],
          [
            [118, 292],
            [477, 652],
            [820, 975],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [26, 240],
        [278, 490],
        [530, 746],
        [772, 985],
      ],
      [
        [42, 98],
        [398, 456],
        [746, 806],
      ],
      { colour: 0xb85a34, reach: 0.65, slope: true, finish: "tiles" },
    ),
  },
  [FACADE.indigo]: {
    openings: [
      {
        depth: 0.26,
        arch: 24,
        rects: [
          ...grid(
            [
              [70, 192],
              [832, 950],
            ],
            [
              [90, 280],
              [455, 640],
              [803, 965],
            ],
          ),
          ...grid(
            [
              [306, 442],
              [567, 706],
            ],
            [
              [70, 228],
              [440, 590],
              [786, 924],
            ],
          ),
        ],
      },
    ],
  },
  [FACADE.brick]: {
    openings: [
      {
        depth: 0.18,
        rects: grid(
          [
            [60, 228],
            [305, 465],
            [560, 718],
            [802, 955],
          ],
          [
            [104, 250],
            [422, 580],
            [766, 896],
          ],
        ),
      },
    ],
    hoods: hoods(
      [
        [34, 250],
        [290, 480],
        [540, 745],
        [784, 975],
      ],
      [
        [70, 98],
        [378, 412],
        [728, 762],
      ],
      { colour: RUST, reach: 0.6, slope: true, finish: "iron" },
    ),
    balconies: [
      [60, 228],
      [560, 718],
    ],
  },
  [FACADE.tin]: {
    openings: [
      {
        depth: 0.2,
        rects: [
          [78, 190, 105, 220],
          [308, 478, 150, 248],
          [575, 695, 110, 238],
          [848, 958, 146, 218],
          [75, 190, 425, 508],
          [315, 440, 430, 550],
          [575, 700, 440, 570],
          [892, 992, 476, 560],
          [75, 190, 765, 895],
          [305, 473, 802, 905],
          [578, 698, 770, 905],
          [856, 958, 796, 892],
        ],
      },
    ],
    hoods: [
      ...(
        [
          [264, 502, 52, 148, 0x8a3b4a],
          [820, 985, 85, 148, TARP],
          [278, 512, 706, 800, 0x3a55a8],
          [834, 976, 752, 798, 0x3f55a5],
        ] as const
      ).map(([a, b, c, d, colour]): Hood => ({
        rect: [a, b, c, d],
        colour,
        reach: 0.75,
        slope: true,
        finish: "canvas",
      })),
      ...(
        [
          [56, 208, 92, 101],
          [558, 712, 100, 109],
          [54, 210, 408, 417],
          [300, 460, 418, 426],
          [556, 712, 430, 440],
          [54, 212, 750, 760],
          [556, 712, 758, 768],
        ] as Rect[]
      ).map((rect) => ({ rect, ...ledge(MOSSY, 0.36) })),
    ],
    balconies: [[75, 190]],
  },
  [SHEET]: {
    openings: [
      {
        depth: 0.32,
        rects: grid(
          [
            [85, 222],
            [315, 452],
            [563, 700],
            [788, 925],
          ],
          [
            [135, 288],
            [432, 590],
            [742, 898],
          ],
        ),
      },
    ],
  },
  [SHEET + 1]: {
    openings: [
      {
        depth: 0.24,
        rects: grid(
          [
            [50, 208],
            [300, 455],
            [545, 718],
            [802, 962],
          ],
          [
            [115, 254],
            [428, 570],
            [742, 883],
          ],
        ),
      },
    ],
  },
  [SHEET + 2]: {
    openings: [
      {
        depth: 0.36,
        arch: 66,
        rects: grid(
          [
            [78, 222],
            [315, 455],
            [553, 695],
            [788, 925],
          ],
          [
            [77, 268],
            [424, 618],
            [770, 968],
          ],
        ),
      },
    ],
  },
  [SHEET + 3]: {
    openings: [
      {
        depth: 0.24,
        rects: grid(
          [
            [22, 252],
            [308, 497],
            [540, 732],
            [788, 975],
          ],
          [
            [92, 268],
            [408, 597],
            [740, 925],
          ],
        ),
      },
    ],
  },
  // Balconies above their glass railings, and windows down to the floor.
  [TOWER]: tower(
    [
      [48, 254],
      [768, 969],
    ],
    [
      [318, 481],
      [526, 714],
    ],
  ),
  [TOWER + 1]: tower(
    [[507, 721]],
    [
      [31, 230],
      [281, 450],
      [782, 975],
    ],
  ),
  [TOWER + 2]: tower(
    [
      [24, 227],
      [758, 947],
    ],
    [
      [285, 483],
      [529, 699],
    ],
  ),
  [SHACK]: homes(
    [23, 485, 79, 360],
    [546, 982, 83, 383],
    [28, 487, 600, 874],
    [551, 966, 597, 870],
  ),
  [SHACK + 1]: homes(
    [46, 480, 105, 393],
    [543, 974, 102, 367],
    [48, 486, 621, 895],
    [546, 977, 621, 893],
  ),
  [SHACK + 2]: homes(
    [28, 481, 99, 363],
    [545, 985, 128, 363],
    [28, 487, 606, 880],
    [551, 972, 634, 822],
  ),
};

/** Where the rooms of a photograph are divided, left to right in thousandths. */
export function roomWalls({ openings, walls }: Relief): readonly number[] {
  if (walls) return walls;
  const found: number[] = [];
  let end = Infinity;
  for (const [x0, x1] of openings
    .flatMap((o) => o.rects)
    .sort((a, b) => a[0] - b[0])) {
    if (x0 >= end) found.push((end + x0) / 2);
    end = end === Infinity ? x1 : Math.max(end, x1);
  }
  // Glass from end to end.
  return found.length ? found : [250, 500, 750];
}

const fract = (v: number) => v - Math.floor(v);
/** A building: its size, its style and the seed of its paint. */
interface Walls {
  w: number;
  h: number;
  d: number;
  style: number;
  tint: number;
}

/**
 * How mesh.ts lays the photograph `wall` out on the front of a building. The
 * `city` shader says the same in GLSL.
 */
export function layOut({ w, h, style, tint }: Walls, wall: number) {
  const seed = tint / 255,
    wide = Math.floor(w * 2 + 0.5) / 2,
    height = Math.floor(h + 0.5);
  const start = style <= STYLE.tower && height >= 6 ? 3.65 : 0;
  const floors = Math.max(1, Math.floor((height - start) / 3 + 0.5)),
    panels = Math.max(
      1,
      Math.floor(wide / (style === STYLE.shanty ? 9 : PANEL.wide) + 0.5),
    );
  const storey = (height - start) / floors,
    panel = wide / panels;
  const mirrored = fract(seed * 5 + 0.45) < 0.5,
    tile = wall % 16;
  const stagger = (tile >= 3 && tile < 8) || tile >= 14 || wall === 2,
    shift = Math.floor(fract(seed * 11) * 3);
  return {
    start,
    floors,
    panels,
    storey,
    panel,
    /** The middle of a place in the photo, on one of the panels. */
    across(x: number, p: number) {
      const at = (p + x / 1000) / panels;
      return ((mirrored ? 1 - at : at) - 0.5) * wide;
    },
    /** Every spot on the front where a part of the photo shows, and its size. */
    *spots([x0, x1, y0, y1]: Rect) {
      const up = 3 * (1 - (y0 + y1) / 2000),
        row = Math.floor(up);
      for (let p = 0; p < panels; p++)
        for (let f = 0; f < floors; f++)
          if ((f + shift + (stagger ? p : 0)) % 3 === row)
            yield {
              u: this.across((x0 + x1) / 2, p),
              y: start + storey * (f + up - row),
              w: ((x1 - x0) / 1000) * panel,
              h: ((y1 - y0) / 1000) * 3 * storey,
            };
    },
  };
}
