import type { carLayouts } from "../../src/vehicles/car-layouts.ts";

export interface Profile {
  name: keyof typeof carLayouts;
  color: number;
  plate: number;
  mass: number;
  radius: number;
  rim: "nano" | "steel" | "split" | "trail";
  bumpers: [frontWidth: number, rearWidth: number, height: number];
  plateHeight: [front: number, rear: number];
  hatch?: [halfWidth: number, lowerEdge: number];
  axles: [number, number];
  sill: number;
  taper: number;
  // Z coordinates for each end of a pillar, measured at belt and roof respectively.
  posts: [number, number][];
  // Z, belt height and half-width along the pressed body, front to rear.
  sections: [number, number, number][];
}

export const profiles: Profile[] = [
  {
    name: "Nano",
    bumpers: [1.262, 1.369, 0.368],
    plateHeight: [0.43, 0.418],
    hatch: [0.501, 0.668],
    color: 0xffc526,
    plate: 2,
    mass: 645,
    radius: 0.26,
    rim: "nano",
    axles: [-1.121, 1.109],
    sill: 0.193,
    taper: 0.155,
    posts: [[0.123, 0.161]],
    sections: [
      [-1.494, 0.526, 0.492],
      [-1.46, 0.61, 0.596],
      [-1.377, 0.713, 0.678],
      [-1.12, 0.941, 0.737],
      [-0.734, 0.96, 0.742],
      [0.123, 1.007, 0.748],
      [0.926, 1.061, 0.749],
      [1.28, 1.071, 0.733],
      [1.446, 1.058, 0.671],
      [1.504, 1.027, 0.587],
    ],
  },
  {
    name: "Swift",
    bumpers: [1.557, 1.602, 0.363],
    plateHeight: [0.444, 0.649],
    hatch: [0.429, 0.531],
    color: 0xc81023,
    plate: 3,
    mass: 890,
    radius: 0.307,
    rim: "split",
    axles: [-1.175, 1.275],
    sill: 0.18,
    taper: 0.167,
    posts: [
      [0.171, 0.223],
      [1.085, 1.014],
    ],
    sections: [
      [-1.89, 0.698, 0.553],
      [-1.848, 0.746, 0.69],
      [-1.733, 0.816, 0.799],
      [-1.43, 0.907, 0.868],
      [-1.08, 0.963, 0.862],
      [-0.45, 0.976, 0.841],
      [0.171, 1.009, 0.845],
      [0.8, 1.084, 0.863],
      [1.24, 1.129, 0.878],
      [1.62, 1.11, 0.852],
      [1.73, 1.092, 0.81],
      [1.861, 1.028, 0.687],
      [1.89, 0.972, 0.581],
    ],
  },
  {
    name: "WagonR",
    bumpers: [1.413, 1.438, 0.363],
    plateHeight: [0.436, 0.768],
    hatch: [0.511, 0.581],
    color: 0x6995b8,
    plate: 7,
    mass: 885,
    radius: 0.285,
    rim: "steel",
    axles: [-1.067, 1.333],
    sill: 0.19,
    taper: 0.111,
    posts: [
      [0.141, 0.143],
      [1.095, 1.042],
    ],
    sections: [
      [-1.775, 0.775, 0.605],
      [-1.713, 0.842, 0.708],
      [-1.53, 0.929, 0.737],
      [-1.118, 1.014, 0.745],
      [0.141, 1.029, 0.749],
      [1.4, 1.077, 0.747],
      [1.674, 1.079, 0.726],
      [1.775, 1.052, 0.645],
    ],
  },
  {
    name: "Esteem",
    bumpers: [1.413, 1.438, 0.363],
    plateHeight: [0.436, 0.666],
    hatch: [0.413, 0.547],
    color: 0xb7b5af,
    plate: 8,
    mass: 875,
    radius: 0.284,
    rim: "steel",
    axles: [-1.226, 1.139],
    sill: 0.176,
    taper: 0.149,
    posts: [
      [0.026, 0.042],
      [0.918, 0.61],
    ],
    sections: [
      [-2.011, 0.676, 0.63],
      [-1.949, 0.709, 0.732],
      [-1.652, 0.757, 0.782],
      [-1.067, 0.83, 0.78],
      [0.026, 0.858, 0.776],
      [1.04, 0.907, 0.787],
      [1.308, 0.921, 0.78],
      [1.889, 0.912, 0.763],
      [2.011, 0.87, 0.682],
    ],
  },
  {
    name: "Thar",
    bumpers: [1.836, 1.812, 0.558],
    plateHeight: [0.539, 0.531],
    color: 0xb91e23,
    plate: 9,
    mass: 1783,
    radius: 0.388,
    rim: "trail",
    axles: [-1.244, 1.206],
    sill: 0.425,
    taper: 0.061,
    posts: [[0.366, 0.365]],
    sections: [
      [-1.816, 1.135, 0.705],
      [-1.743, 1.168, 0.75],
      [-1.123, 1.206, 0.792],
      [-0.955, 1.219, 0.827],
      [-0.722, 1.213, 0.847],
      [1.5, 1.213, 0.847],
      [1.65, 1.21, 0.836],
      [1.697, 1.191, 0.794],
    ],
  },
  {
    name: "Scorpio",
    bumpers: [1.718, 1.721, 0.541],
    plateHeight: [0.669, 0.768],
    hatch: [0.621, 0.721],
    color: 0xf2f0e9,
    plate: 10,
    mass: 1940,
    radius: 0.369,
    rim: "trail",
    axles: [-1.341, 1.339],
    sill: 0.324,
    taper: 0.102,
    posts: [
      [-0.053, -0.039],
      [0.966, 0.985],
    ],
    sections: [
      [-2.173, 1.039, 0.694],
      [-2.107, 1.1, 0.817],
      [-1.874, 1.151, 0.879],
      [-1.206, 1.208, 0.895],
      [-0.053, 1.211, 0.881],
      [0.966, 1.222, 0.894],
      [1.576, 1.25, 0.895],
      [2.128, 1.246, 0.863],
      [2.173, 1.222, 0.785],
    ],
  },
];
