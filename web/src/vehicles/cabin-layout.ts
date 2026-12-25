import { carLayouts } from "./car-layouts.ts";
import type { Vehicle } from "../types/vehicles.ts";

/** Right-hand eye point and glass stations of a cabin, metres in body space. */
export interface CabinLayout {
  model: string;
  eye: Vec3;
  rear: number;
  front: number;
  header: number;
  roof: number;
  width: number;
  wall?: number;
  nose?: number;
  seat: number; // colours
  dash: number;
  trim: number;
  accent: number;
  wheel: string;
  /** Centre, radius and tilt of the exterior model's steering wheel. */
  column?: [...centre: Vec3, radius: number, tilt: number];
  badge: string;
  /** The part of the exterior model that shows behind the driver. */
  bay?: string;
  [detail: string]: any;
}

// Right-hand eye points in body space. Glass stations follow the exterior
// builders in scripts/fleet, omni.mjs and tempo.py, measured in metres.
// "front" and "header" are the bottom and top of the windscreen along Z.
// The shared driver rig uses the Premier's eye height and longitudinal origin.
const layouts: Record<
  string,
  Partial<CabinLayout> & Pick<CabinLayout, "eye" | "rear">
> = {
  Taxi: { eye: [0.323, 1.225, 0.03], rear: 1.38 },
  Padmini: {
    eye: [0.338, 1.188, -0.038],
    column: [0.338, 1.008, -0.428, 0.181, -0.428],
    front: -0.903,
    header: -0.598,
    roof: 1.459,
    width: 0.684,
    rear: 1.192,
    back: 0.824,
    nose: -1.91,
    seat: 0x955634,
    dash: 0x322e2c,
    trim: 0x308c94,
    accent: 0xe4c8a3,
    wheel: "classic",
    badge: "PREMIER",
  },
  Ambulance: {
    eye: [0.431, 1.673, -1.107],
    column: [0.431, 1.463, -1.622, 0.158, -0.53],
    front: -2.063,
    header: -1.617,
    roof: 2.25,
    width: 0.891,
    rear: 2.66,
    wall: -0.548,
    nose: -2.656,
    seat: 0x354459,
    dash: 0x303b45,
    trim: 0x7d8c91,
    accent: 0x219695,
    wheel: "utility",
    badge: "FORCE",
    bay: "PatientBay",
  },
  Ambassador: {
    eye: [0.375, 1.29, -0.063],
    column: [0.389, 1.008, -0.539, 0.158, -0.53],
    front: -0.93,
    header: -0.49,
    roof: 1.59,
    width: 0.773,
    rear: 1.42,
    nose: -2.12,
    seat: 0x784433,
    dash: 0x3c3030,
    trim: 0x994f29,
    accent: 0xc49c55,
    wheel: "classic",
    badge: "HM",
  },
  Maruti800: {
    eye: [0.317, 1.152, -0.054],
    column: [0.324, 0.934, -0.619, 0.158, -0.53],
    front: -1.01,
    header: -0.44,
    roof: 1.405,
    width: 0.68,
    rear: 1.503,
    back: 1.187,
    nose: -1.59,
    seat: 0x4e5d6a,
    dash: 0x303842,
    trim: 0x4e5761,
    accent: 0xa6b2bc,
    wheel: "bar",
    badge: "MARUTI",
  },
  ...carLayouts,
  Bolero: {
    eye: [0.38, 1.5, -0.091],
    column: [0.385, 1.173, -0.634, 0.158, -0.53],
    front: -1.025,
    header: -0.65,
    roof: 1.893,
    width: 0.807,
    rear: 1.853,
    nose: -1.89,
    seat: 0x8e805f,
    dash: 0x41413b,
    trim: 0xb6a481,
    accent: 0xb2abab,
    wheel: "utility",
    badge: "BOLERO",
  },
  Omni: {
    eye: [0.352, 1.416, -0.74],
    column: [0.352, 1.144, -1.192, 0.162, -0.63],
    front: -1.675,
    header: -1.224,
    roof: 1.75,
    width: 0.735,
    rear: 1.612,
    seat: 0x673735,
    dash: 0x353336,
    trim: 0x655957,
    accent: 0xb48b54,
    wheel: "bar",
    badge: "OMNI",
  },
  Ace: {
    eye: [0.33, 1.408, -0.8],
    column: [0.33, 1.11, -1.26, 0.158, -0.53],
    front: -1.64,
    header: -1.27,
    roof: 1.735,
    width: 0.668,
    rear: 1.8,
    wall: -0.42,
    nose: -1.87,
    seat: 0x3d4148,
    dash: 0x33363b,
    trim: 0x6a6f74,
    accent: 0x9ba4ab,
    wheel: "bar",
    badge: "ACE",
  },
  Tempo: {
    eye: [0.39, 1.637, -1.022],
    front: -1.951,
    header: -1.693,
    roof: 2.05,
    width: 0.835,
    rear: 2.15,
    wall: -0.57,
    seat: 0x514d3b,
    dash: 0x273739,
    trim: 0xbdb398,
    accent: 0xc7662f,
    wheel: "utility",
    badge: "SAHYADRI",
  },
  Punjab: {
    eye: [0.473, 2.014, -1.507],
    column: [0.473, 1.661, -1.923, 0.158, -0.53],
    front: -2.311,
    header: -2.24,
    roof: 2.53,
    width: 0.945,
    rear: 3.34,
    wall: -0.978,
    nose: -3.26,
    seat: 0x603125,
    dash: 0x213537,
    trim: 0x126760,
    accent: 0xe6ae49,
    wheel: "truck",
    badge: "PUNJAB",
  },
  Konkan: {
    eye: [0.473, 2.064, -2.286],
    column: [0.473, 1.678, -2.836, 0.158, -0.53],
    front: -3.224,
    header: -3.153,
    roof: 2.586,
    width: 1.01,
    rear: 3.34,
    wall: -1.208,
    seat: 0x244d53,
    dash: 0x45342a,
    trim: 0x9c3922,
    accent: 0x32a6a8,
    wheel: "truck",
    badge: "KONKAN",
  },
};

layouts.WaterTanker = {
  ...layouts.Konkan,
  header: -2.889,
  seat: 0x463730,
  trim: 0xb3421c,
  accent: 0x36bcbc,
  badge: "JALDHARA",
};
layouts.FireEngine = {
  ...layouts.Konkan,
  seat: 0x2f3136,
  dash: 0x2b2c30,
  trim: 0x9b1d15,
  accent: 0xe9dfca,
  badge: "FIRE",
};
layouts.Traveller = {
  ...layouts.Ambulance,
  seat: 0x2c5563,
  dash: 0x3a3b3d,
  trim: 0x9a958a,
  accent: 0xe07b22,
  bay: "PassengerBay",
};
layouts.MarutiOmni = {
  ...layouts.Omni,
  seat: 0x37414a,
  trim: 0x47515b,
  accent: 0x9da8b2,
  badge: "MARUTI",
};
// The seat and the wheel are those of scripts/bus.py.
layouts.BESTBus = {
  eye: [0.78, 2.2, -4.13],
  column: [0.78, 1.86, -4.57, 0.172, -0.6],
  front: -4.98,
  header: -4.96,
  roof: 2.633,
  width: 1.16,
  rear: 4.9,
  back: 4.9,
  seat: 0x4b4437,
  dash: 0x37342f,
  trim: 0x34584e,
  accent: 0xd6ae52,
  wheel: "truck",
  badge: "BEST",
  bay: "Bus passengers",
};
for (const [model, layout] of Object.entries(layouts))
  Object.assign(layout, { model });
// The jeep modelled in districts/gateway-police.ts, with the Bolero's cabin.
layouts.PatrolSUV = {
  ...layouts.Bolero,
  eye: [0.41, 1.5, -0.091],
  column: [0.41, 1.316, -0.533, 0.166, -0.43],
};

// The CID's unmarked Scorpio, and the army's armoured truck
// (scripts/forces/vehicles.mjs).
layouts.CIDSUV = {
  ...layouts.Scorpio,
  seat: 0x1f2022,
  trim: 0x2b2d31,
  accent: 0x5b6068,
};
layouts.ArmyALSV = {
  eye: [0.466, 1.79, -0.24],
  column: [0.466, 1.477, -0.656, 0.158, -0.53],
  front: -1.198,
  header: -0.864,
  roof: 2.02,
  width: 0.91,
  rear: 2.2,
  nose: -2.65,
  seat: 0x3d3a2e,
  dash: 0x2c2f26,
  trim: 0x5c6146,
  accent: 0x8b8c74,
  wheel: "truck",
  badge: "ALSV",
  model: "ArmyALSV",
};

export function cabinFor(car: Vehicle | null | undefined): CabinLayout | null {
  const data = car?.userData;
  if (!data || data.bike || data.auto) return null;
  return cabinOf(data.cabin ?? data.model);
}
export function cabinOf(key = ""): CabinLayout | null {
  return Object.hasOwn(layouts, key) ? (layouts[key] as CabinLayout) : null;
}

/** The wheel a driver seen from outside holds on to. */
export function steeringWheel({ eye, column }: CabinLayout) {
  // Cars built from car-layouts.ts place theirs by the eye point, as does
  // coachwork.ts for the taxis and the tempo.
  const [x, y, z, radius, tilt] = column ?? [
    eye[0],
    eye[1] - 0.312,
    eye[2] - 0.458,
    0.166,
    -0.39,
  ];
  return { centre: [x, y, z] as Vec3, radius, tube: 0.017, tilt };
}
