import { carLayouts } from "./car-layouts.ts";

// Right-hand eye points in body space. Glass stations follow the exterior
// builders in scripts/fleet, omni.mjs and tempo.py, measured in metres.
// "front" and "header" are the bottom and top of the windscreen along Z.
// The shared driver rig uses the Premier's eye height and longitudinal origin.
const layouts = {
  Taxi: { eye: [0.323, 1.225, 0.03], rear: 1.38 },
  Ambassador: {
    eye: [0.375, 1.29, -0.063],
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
    front: -1.01,
    header: -0.44,
    roof: 1.405,
    width: 0.68,
    rear: 1.481,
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

for (const [model, layout] of Object.entries(layouts))
  Object.assign(layout, { model });

export function cabinFor(car) {
  const data = car?.userData;
  if (!data || data.bike || data.auto || data.parkedBus) return null;
  const key = data.cabin ?? data.model;
  if (key === "PatrolSUV") return layouts.Bolero;
  return Object.hasOwn(layouts, key) ? layouts[key] : null;
}
