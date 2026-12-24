import * as T from "three";
import {
  body,
  wheels,
  sides,
  mix,
  pi,
  steel,
  chrome,
  vinyl,
  rubber,
  amber,
  lens,
} from "./body.mjs";
import { lowerBody, windowPanel, wipers, samples } from "./coach.mjs";

const green = [0x075945, 0.16, 0.36],
  yellow = [0xffd836, 0.085, 0.39],
  white = [0xe6ebe8, 0.07, 0.39],
  teal = [0x148490, 0.03, 0.66],
  blue = [0x214e84, 0.025, 0.58],
  red = [0xc92720, 0.12, 0.38];
const partition = -0.548,
  tail = 2.693;

// A single removable batch shared between the exterior and the driver's
// view. Leave a clear sightline through the partition to the rear windows.
function patientBay({ part, box, rod, line, disc, add }) {
  return part("PatientBay", () => {
    box([0x677979, 0.07, 0.82], 0, 0.687, 1.047, 1.828, 0.067, 3.19);
    box(white, 0, 2.284, 1.037, 1.796, 0.053, 3.206);
    box(white, 0, 0.996, partition, 1.797, 0.645, 0.065);
    box(white, 0, 2.144, partition, 1.788, 0.272, 0.066);
    for (const s of sides) {
      box(white, s * 0.712, 1.663, partition, 0.371, 0.708, 0.069);
      box(steel, s * 0.53, 1.66, partition, 0.021, 0.713, 0.084);
      box(white, s * 0.886, 1.481, 0.76, 0.054, 1.548, 2.581);
      box(white, s * 0.886, 1.059, 2.345, 0.054, 0.702, 0.616);
      box(white, s * 0.886, 2.103, 2.345, 0.054, 0.324, 0.616);
      box(white, s * 0.886, 1.673, 2.604, 0.055, 0.576, 0.11);
      box(white, s * 0.446, 1.058, 2.639, 0.881, 0.687, 0.042);
      box(white, s * 0.446, 2.073, 2.639, 0.887, 0.401, 0.042);
      box(white, s * 0.829, 1.632, 2.64, 0.138, 0.508, 0.045);
      box(white, s * 0.056, 1.632, 2.64, 0.102, 0.508, 0.045);
      line(
        steel,
        [
          [s * 0.383, 2.24, -0.195],
          [s * 0.383, 2.166, -0.195],
          [s * 0.383, 2.166, 2.276],
          [s * 0.383, 2.24, 2.276],
        ],
        0.019,
      );
    }
    for (const z of [0, 0.88, 1.76]) {
      box(steel, 0, 2.25, z, 0.314, 0.042, 0.516, 0.016);
      box(lens, 0, 2.222, z, 0.276, 0.022, 0.454, 0.01);
    }
    // The stretcher sits on a folding scissor frame with four castors.
    const x = 0.265;
    box(steel, x, 0.912, 1.326, 0.588, 0.061, 1.962, 0.022);
    box(red, x, 1.051, 1.331, 0.645, 0.089, 2.029, 0.027);
    box(blue, x, 1.14, 1.332, 0.571, 0.106, 1.917, 0.05);
    box(white, x, 1.219, 0.594, 0.469, 0.105, 0.379, 0.05);
    for (const s of sides) {
      const dx = x + s * 0.251;
      for (const t of sides) {
        const z = 1.324 + t * 0.719;
        rod(steel, [dx, 0.794, z], [dx, 1.029, 1.324 - t * 0.719], 0.019);
        add(
          rubber,
          new T.CylinderGeometry(0.064, 0.064, 0.036, 12)
            .rotateZ(pi / 2)
            .translate(dx, 0.781, z),
        );
      }
      line(
        chrome,
        [
          [dx, 1.045, 0.873],
          [dx, 1.315, 0.873],
          [dx, 1.346, 0.924],
          [dx, 1.346, 1.768],
          [dx, 1.315, 1.814],
          [dx, 1.045, 1.814],
        ],
        0.016,
      );
      box(vinyl, x, 1.198, 1.417 + s * 0.329, 0.594, 0.016, 0.073, 0.006);
    }
    box(white, -0.608, 0.912, 1.298, 0.484, 0.38, 1.88, 0.026);
    box(blue, -0.602, 1.144, 1.298, 0.48, 0.115, 1.824, 0.052);
    box(blue, -0.798, 1.403, 1.298, 0.109, 0.464, 1.856, 0.039);
    // Cabinets and handles, equipment console, two cylinders and curtains.
    for (const z of [-0.196, 0.346, 0.888, 1.43]) {
      box(white, 0.726, 1.984, z, 0.262, 0.443, 0.531, 0.017);
      box(teal, 0.589, 1.989, z, 0.021, 0.387, 0.478, 0.01);
      box(steel, 0.568, 1.879, z, 0.036, 0.024, 0.134, 0.008);
    }
    box(white, -0.579, 1.124, -0.142, 0.535, 0.809, 0.561, 0.034);
    box(teal, -0.574, 1.036, 0.147, 0.477, 0.508, 0.029, 0.012);
    box(vinyl, -0.593, 1.703, -0.077, 0.377, 0.314, 0.221, 0.036);
    box([0x214941, 0.07, 0.25], -0.593, 1.715, 0.038, 0.312, 0.201, 0.009);
    line(
      [0x66e589, 0, 0.6],
      [
        [-0.732, 1.7, 0.05],
        [-0.645, 1.7, 0.05],
        [-0.608, 1.779, 0.05],
        [-0.573, 1.657, 0.05],
        [-0.554, 1.7, 0.05],
        [-0.457, 1.7, 0.05],
      ],
      0.005,
    );
    for (const x of [0.415, 0.669]) {
      add(
        white,
        new T.CapsuleGeometry(0.102, 0.584, 4, 12).translate(x, 1.118, -0.214),
      );
      rod(green, [x, 1.261, -0.214], [x, 1.412, -0.214], 0.105, 12);
      box(steel, x, 1.548, -0.214, 0.056, 0.111, 0.056);
      disc(chrome, x, 1.593, -0.184, 0.048, 0.041);
      disc(lens, x, 1.593, -0.158, 0.038, 0.012);
    }
    for (const s of sides)
      for (let i = 0; i < 5; i++)
        box(
          teal,
          s * (0.412 + i * 0.021),
          1.661,
          partition + 0.053 + 0.017 * (i % 2),
          0.037,
          0.675,
          0.042,
          0.013,
        );
  });
}

function nose(kit, plate, rescue) {
  const { box, disc, ring, sign, line, surface } = kit;
  box("paint", 0, 0.539, -2.672, 1.879, 0.384, 0.222, 0.09);
  box(vinyl, 0, 0.684, -2.786, 1.155, 0.081, 0.014, 0.007);
  box(vinyl, 0, 0.474, -2.783, 0.823, 0.109, 0.018, 0.009);
  sign(plate, 0, 0.509, -2.801, 0.469, 0.131, pi);
  box(chrome, 0, 0.951, -2.678, 1.266, 0.361, 0.091, 0.042);
  box(rubber, 0, 0.95, -2.719, 1.206, 0.301, 0.041, 0.02);
  box("paint", 0, 0.948, -2.746, 1.214, 0.044, 0.028, 0.014);
  ring(chrome, 0, 0.948, -2.769, 0.105, 0.016);
  disc(vinyl, 0, 0.948, -2.765, 0.101, 0.025);
  line(
    chrome,
    [
      [-0.052, 0.892, -2.783],
      [-0.006, 1.008, -2.783],
      [0.069, 1.008, -2.783],
    ],
    0.012,
  );
  box(chrome, 0.012, 0.954, -2.785, 0.094, 0.015, 0.017);
  sign("force", 0, 1.183, -2.684, 0.579, 0.086, pi);
  for (const s of sides) {
    const x = s * 0.757;
    box(steel, x, 0.995, -2.652, 0.261, 0.501, 0.139, 0.059);
    box(lens, x, 0.994, -2.713, 0.223, 0.464, 0.035, 0.017);
    for (const [y, r] of [
      [1.04, 0.088],
      [0.863, 0.06],
    ]) {
      ring(chrome, x, y, -2.746, r, 0.014);
      disc(steel, x, y, -2.739, r, 0.019);
      disc(lens, x, y, -2.753, 0.67 * r, 0.02);
    }
    box(amber, x, 1.189, -2.736, 0.204, 0.043, 0.021, 0.007);
    box(steel, x, 0.605, -2.784, 0.325, 0.046, 0.019, 0.006);
    disc(chrome, x, 0.469, -2.784, 0.064, 0.023);
    disc(lens, x, 0.469, -2.8, 0.046, 0.027);
    for (const y of [0.959, 1.004, 1.049])
      box(vinyl, s * 0.944, y, -2.319, 0.015, 0.022, 0.211, 0.006);
  }
  // Fibreglass brow above the windscreen.
  surface("paint", 16, 6, (u, v) => {
    const k = u * 2 - 1;
    return [
      k * mix(0.907, 0.803, v),
      2.158 + 0.245 * v + 0.064 * (1 - k * k) * v,
      -1.617 + 0.116 * v,
    ];
  });
  if (!rescue) return;
  box(red, 0, 2.317, -1.581, 1.182, 0.187, 0.073, 0.029, 0.36);
  sign("emergency", 0, 2.317, -1.66, 1.16, 0.173, pi);
}

function beacons(kit) {
  const { box, root } = kit;
  box(vinyl, 0, 2.48, -1.463, 1.228, 0.039, 0.253, 0.019);
  box(steel, 0, 2.547, -1.463, 0.258, 0.095, 0.212, 0.026);
  for (const s of sides) {
    const m = new T.MeshStandardMaterial({
      color: 0x194aa5,
      emissive: 0x156aff,
      emissiveIntensity: 0.11,
      roughness: 0.2,
      metalness: 0.32,
    });
    m.name = "AmbulanceBeacon";
    const beacon = kit.part(s < 0 ? "BeaconLeft" : "BeaconRight", () => {
      box(blue, 0.371 * s, 2.55, -1.463, 0.485, 0.106, 0.224, 0.044);
      box(blue, 0.656 * s, 2.459, 2.354, 0.284, 0.091, 0.203, 0.034);
    });
    beacon.material = m;
    root.add(beacon);
    for (let i = 0; i < 4; i++)
      box(chrome, s * (0.191 + i * 0.116), 2.551, -1.464, 0.008, 0.112, 0.228);
  }
}

const axles = [-1.849, 1.501],
  radius = 0.358,
  front = -2.063,
  header = -1.617;
/** Longitudinal ends of the bodywork behind the cab. */
export const saloon = { partition, tail };

/** What every body on the high-roof van has in common, up to the cab doors. */
export function van(kit, { plate, rescue = false }) {
  const { root, box, rod, line, surface } = kit;
  const { side } = lowerBody(kit, {
    axles,
    radius,
    sill: 0.307,
    roll: 0.021,
    crown: 0.015,
    lip: 0.091,
    front,
    rear: tail - 0.004,
    sections: [
      [-2.656, 1.237, 0.857],
      [-2.543, 1.293, 0.942],
      [-2.348, 1.325, 0.953],
      [front, 1.355, 0.959],
      [partition, 1.355, 0.962],
      [1.9, 1.355, 0.962],
      [2.584, 1.355, 0.962],
      [tail, 1.355, 0.94],
    ],
  });
  const screen = (u, v) => {
    const x = 2 * u - 1;
    return [
      x * mix(0.938, 0.907, v),
      1.355 + 0.803 * v + 0.015 * (1 - x * x) * (1 - v),
      mix(front, header, v) - 0.068 * (1 - x * x) * Math.sin(v * pi),
    ];
  };
  windowPanel(kit, screen, {
    bead: 0.018,
    left: 0.039,
    right: 0.039,
    top: 0.066,
    bottom: 0.039,
  });
  wipers(kit, screen);
  nose(kit, plate, rescue);
  for (const s of sides) {
    const cab = (u, v) => [
      s * mix(0.938, 0.907, v),
      1.355 + 0.803 * v,
      mix(mix(front, header, v), partition, u),
    ];
    windowPanel(kit, cab, {
      left: 0.109,
      right: 0.072,
      top: 0.075,
      bottom: 0.051,
      bead: 0.018,
    });
    surface("paint", 16, 6, (u, v) => [
      s * mix(0.907, 0.803, v),
      2.158 + 0.245 * v,
      mix(header + 0.116 * v, tail - 0.071 * v, u),
    ]);
    surface("paint", 8, 6, (u, v) => [
      s * mix(0.938, 0.907, v),
      1.355 + 0.803 * v,
      mix(front, header, v) + 0.019 * u,
    ]);
    // Door gaps, latches, footboard, mirrors and indicators.
    for (const cut of [-1.927, partition])
      line(
        vinyl,
        samples(16, (t) => side(s, cut, t)),
        0.005,
      );
    line(
      vinyl,
      samples(8, (v) => cab(1, v)),
      0.005,
    );
    for (const z of [-0.709, 0.075]) {
      box(vinyl, s * 0.965, 1.241, z, 0.033, 0.053, 0.201, 0.012);
      box(steel, s * 0.989, 1.249, z, 0.018, 0.013, 0.137, 0.004);
    }
    box(steel, s * 0.892, 0.307, -0.739, 0.19, 0.049, 1.212, 0.022);
    box(vinyl, s * 0.972, 0.34, -0.739, 0.029, 0.026, 1.182);
    for (const y of [1.358, 1.537])
      rod(vinyl, [s * 0.932, y, -1.774], [s * 1.13, y, -1.759], 0.02);
    box(rubber, s * 1.129, 1.492, -1.751, 0.193, 0.291, 0.101, 0.029);
    box(steel, s * 1.129, 1.493, -1.697, 0.157, 0.251, 0.012, 0.005);
    box(amber, s * 0.968, 1.141, -1.694, 0.016, 0.039, 0.101, 0.007);
    for (const z of [-1.258, 0.516, 2.283])
      box(amber, s * 0.858, 2.337, z, 0.061, 0.055, 0.136, 0.014);
    // Each rear door carries a separate rubber-mounted window.
    windowPanel(kit, (u, v) => [s * 0.919 * u, 1.355 + 0.803 * v, tail], {
      left: 0.11,
      right: 0.16,
      bottom: 0.064,
      top: 0.243,
      bead: 0.019,
    });
    box(chrome, s * 0.832, 0.999, 2.707, 0.139, 0.531, 0.073, 0.033);
    for (const [y, m] of [
      [0.828, "brake"],
      [0.958, lens],
      [1.089, "brake"],
      [1.183, amber],
    ])
      box(m, s * 0.832, y, 2.75, 0.112, 0.1, 0.035, 0.014);
    for (const y of [0.774, 1.644])
      box(steel, s * 0.888, y, tail + 0.025, 0.094, 0.07, 0.061, 0.013);
  }
  surface(
    "paint",
    18,
    16,
    (u, v) => {
      const k = u * 2 - 1;
      return [
        k * 0.803,
        2.403 + 0.064 * (1 - k * k),
        mix(-1.501, tail - 0.071, v),
      ];
    },
    true,
  );
  surface("paint", 18, 4, (u, v) => {
    const k = u * 2 - 1;
    return [
      k * mix(0.907, 0.803, v),
      2.158 + 0.245 * v + 0.064 * (1 - k * k) * v,
      tail - 0.071 * v,
    ];
  });
  box("paint", 0, 0.515, tail, 1.883, 0.271, 0.177, 0.058);
  box(rubber, 0, 0.379, 2.742, 1.353, 0.082, 0.209, 0.019);
  box(vinyl, 0, 1.416, 2.698, 0.012, 1.492, 0.013);
  box(vinyl, -0.092, 1.204, 2.71, 0.106, 0.127, 0.029, 0.012);
  kit.sign(plate, 0, 0.529, 2.787, 0.464, 0.127);
  // Driver compartment.
  box(vinyl, 0, 0.768, -1.33, 1.801, 0.088, 1.512);
  kit.cabin(0.431, 1.423, -1.862, -0.812, 2.188, false);
  for (const s of sides)
    box(vinyl, s * 0.432, 1.063, -1.043, 0.579, 0.144, 0.529, 0.066);
  wheels(root, "steel", 0.821, radius, axles);
}

export function ambulance() {
  const kit = body("Ambulance", 0xf6f6f3, {
    model: "Ambulance",
    halfWidth: 0.962,
    mass: 2820,
    wheelbase: 3.35,
    doorZ: -1.259,
    doorCuts: [-1.927, partition],
  });
  const { root, box, sign, surface, finish } = kit;
  van(kit, { plate: "plate14", rescue: true });
  for (const s of sides) {
    const rearWindow = (u, v) => [
      s * mix(0.941, 0.907, v),
      1.355 + 0.803 * v,
      mix(1.942, tail, u),
    ];
    windowPanel(kit, rearWindow, {
      left: 0.132,
      right: 0.17,
      top: 0.202,
      bottom: 0.081,
      bead: 0.022,
    });
    surface("paint", 16, 2, (u, v) => [
      s * mix(0.941, 0.907, v),
      1.355 + 0.803 * v,
      mix(partition, 1.942, u),
    ]);
    // Pressed panel above the treatment bay.
    box("paint", s * 0.939, 1.749, 0.692, 0.041, 0.735, 2.388, 0.022);
    // Maharashtra 108 livery. Reflective rear corner checkerboard.
    box(green, s * 0.913, 2.181, 0.517, 0.034, 0.086, 4.247, 0.014);
    for (const [a, b] of [
      [-1.391, 1.042],
      [1.96, 2.59],
    ])
      box(green, s * 0.959, 0.424, (a + b) / 2, 0.013, 0.196, b - a);
    box(steel, s * 0.963, 0.924, 0.299, 0.009, 0.018, 4.502);
    for (let j = 0; j < 12; j++)
      box(
        j % 2 ? green : yellow,
        s * (0.958 - (0.04 * Math.max(0, j - 6)) / 5),
        0.568 + j * 0.134,
        2.597,
        0.028,
        0.134,
        0.123,
      );
    sign("service", s * 0.962, 1.883, 0.671, 1.817, 0.476, (s * pi) / 2);
    sign("108", s * 0.968, 1.181, 0.671, 0.591, 0.295, (s * pi) / 2);
    sign("star", s * 0.971, 1.153, 1.626, 0.359, 0.359, (s * pi) / 2);
    sign("star", s * 0.491, 1.193, 2.7, 0.249, 0.249);
  }
  box(green, 0, 0.682, 2.699, 1.814, 0.063, 0.016);
  box(green, 0, 2.149, 2.696, 1.804, 0.073, 0.019);
  sign("ambulance", 0, 2, 2.704, 1.272, 0.162);
  sign("rescue", 0, 0.961, 2.709, 0.766, 0.164);
  box("paint", 0, 2.473, 0.616, 1.121, 0.221, 0.837, 0.083);
  for (let i = -4; i <= 4; i++)
    box(vinyl, 0.102 * i, 2.505, 0.196, 0.064, 0.078, 0.013, 0.006);
  beacons(kit);
  root.add(patientBay(kit));
  return finish();
}
