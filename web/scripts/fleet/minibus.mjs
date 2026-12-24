// A tourist minibus on the ambulance's high-roof shell: a window beside each
// row of seats, and the luggage under a net on the roof.
import { body, sides, mix, pi, steel, chrome, vinyl, rubber } from "./body.mjs";
import { windowPanel } from "./coach.mjs";
import { saloon, van } from "./ambulance.mjs";

const teal = [0x0b5c78, 0.18, 0.36],
  orange = [0xe07b22, 0.16, 0.38],
  cloth = [0x2c5563, 0.02, 0.88],
  linen = [0xe9e2d0, 0.02, 0.9],
  floor = [0x4d4a46, 0.04, 0.85];
const { partition, tail } = saloon;
const WINDOWS = [partition, 0.352, 1.186, 1.94, tail];

// Four rows of recliners either side of the aisle, in a batch of its own so
// that the driver's view can borrow it.
function passengerBay({ part, box, rod }) {
  return part("PassengerBay", () => {
    box(floor, 0, 0.687, 1.047, 1.828, 0.067, 3.19);
    box(linen, 0, 2.284, 1.037, 1.6, 0.053, 3.206);
    for (const s of sides) {
      box(linen, s * 0.79, 2.09, 1.037, 0.19, 0.045, 3.1, 0.018);
      rod(steel, [s * 0.68, 2.06, -0.42], [s * 0.68, 2.06, 2.5], 0.014);
      box(floor, s * 0.905, 1.03, 1.047, 0.03, 0.62, 3.19);
    }
    for (const z of [0.08, 0.86, 1.64, 2.38])
      for (const s of sides) {
        const x = s * 0.53;
        box(vinyl, x, 0.84, z - 0.12, 0.56, 0.24, 0.34, 0.03);
        for (const k of sides) {
          const at = x + k * 0.165;
          box(cloth, at, 1.02, z - 0.14, 0.315, 0.13, 0.46, 0.05);
          box(cloth, at, 1.34, z + 0.11, 0.315, 0.62, 0.13, 0.055, 0.15);
          box(linen, at, 1.565, z + 0.074, 0.27, 0.17, 0.1, 0.03, 0.15);
        }
        rod(chrome, [x - 0.3, 1.5, z + 0.2], [x + 0.3, 1.5, z + 0.2], 0.013);
      }
  });
}

function luggage({ box, rod, line }) {
  const deck = 2.52;
  for (const s of sides) {
    rod(
      steel,
      [s * 0.7, deck + 0.14, -0.7],
      [s * 0.7, deck + 0.14, 2.3],
      0.017,
    );
    rod(steel, [s * 0.7, deck, -0.7], [s * 0.7, deck, 2.3], 0.014);
    for (let i = 0; i <= 5; i++)
      rod(
        steel,
        [s * 0.7, 2.42, -0.7 + i * 0.6],
        [s * 0.7, deck + 0.14, -0.7 + i * 0.6],
        0.014,
      );
    // The ladder up to it, on the back.
    rod(
      steel,
      [s * 0.16 - 0.56, 0.72, 2.79],
      [s * 0.16 - 0.56, 2.56, 2.76],
      0.017,
    );
  }
  for (let i = 0; i < 6; i++)
    rod(
      steel,
      [-0.72, 0.86 + i * 0.29, 2.786 - i * 0.004],
      [-0.4, 0.86 + i * 0.29, 2.786 - i * 0.004],
      0.013,
    );
  for (let i = 0; i <= 10; i++)
    rod(
      steel,
      [-0.7, deck, -0.7 + i * 0.3],
      [0.7, deck, -0.7 + i * 0.3],
      0.012,
    );
  for (const [x, z, w, h, d, colour] of [
    [-0.34, -0.34, 0.6, 0.27, 0.46, 0x6b2f2b],
    [0.32, -0.3, 0.52, 0.22, 0.6, 0x26415e],
    [-0.3, 0.32, 0.68, 0.24, 0.5, 0x2f3b33],
    [0.36, 0.44, 0.5, 0.34, 0.48, 0x9a7440],
    [0.02, 1.04, 0.74, 0.25, 0.5, 0x3b3338],
    [-0.3, 1.66, 0.56, 0.3, 0.54, 0x8d3f2f],
    [0.36, 1.62, 0.46, 0.22, 0.66, 0x4b5a63],
  ]) {
    box([colour, 0.04, 0.72], x, deck + 0.02 + h / 2, z, w, h, d, 0.05);
    box(vinyl, x, deck + 0.03 + h, z, 0.16, 0.024, 0.036, 0.01);
    for (const s of sides)
      box(
        vinyl,
        x + s * w * 0.3,
        deck + 0.02 + h / 2,
        z,
        0.03,
        h + 0.012,
        d + 0.012,
      );
  }
  for (const z of [-0.36, 0.38, 1.04, 1.64])
    line(
      [0xc9a25c, 0.02, 0.9],
      [
        [-0.7, deck + 0.02, z],
        [-0.56, deck + 0.35, z],
        [0.56, deck + 0.37, z],
        [0.7, deck + 0.02, z],
      ],
      0.008,
    );
}

export function minibus() {
  const kit = body("Traveller", 0xf1efe6, {
    model: "Traveller",
    halfWidth: 0.962,
    mass: 2980,
    wheelbase: 3.35,
    doorZ: -1.259,
    doorCuts: [-1.927, partition],
  });
  const { root, box, surface, sign } = kit;
  van(kit, { plate: "plate26" });
  for (const s of sides) {
    for (let i = 1; i < WINDOWS.length; i++)
      windowPanel(
        kit,
        (u, v) => [
          s * mix(0.941, 0.907, v),
          1.355 + 0.803 * v,
          mix(WINDOWS[i - 1], WINDOWS[i], u),
        ],
        { left: 0.06, right: 0.06, top: 0.1, bottom: 0.06, bead: 0.018 },
      );
    // Curtains drawn back to the pillars.
    for (let i = 1; i < WINDOWS.length; i++)
      for (let j = 0; j < 4; j++)
        box(
          orange,
          s * (0.868 + 0.012 * (j % 2)),
          1.72,
          WINDOWS[i - 1] + 0.075 + j * 0.03,
          0.02,
          0.62,
          0.034,
          0.009,
        );
    // The two ribbons rise along the side and widen towards the tail.
    for (const [low, high, colour] of [
      [0, 0.15, teal],
      [0.175, 0.225, orange],
    ])
      surface(
        colour,
        40,
        1,
        (u, v) => {
          const t = u * u * (3 - 2 * u);
          return [
            s * 0.9665,
            0.8 + 0.2 * t + mix(low, high, v) * (0.25 + 0.85 * t),
            mix(-1.44, 2.55, u),
          ];
        },
        s > 0,
      );
    box(teal, s * 0.913, 2.181, 0.517, 0.034, 0.066, 4.247, 0.014);
    sign("tours", s * 0.9695, 0.655, 0.42, 1.16, 0.18, (s * pi) / 2);
    box(vinyl, s * 0.965, 1.241, 1.262, 0.033, 0.053, 0.201, 0.012);
  }
  // Destination board on the brow, and the operator on the rear doors.
  box(vinyl, 0, 2.327, -1.594, 0.98, 0.196, 0.072, 0.026, 0.36);
  sign("tourist", 0, 2.327, -1.668, 0.52, 0.17, pi);
  sign("tours", 0.3, 0.985, 2.7, 0.84, 0.13);
  sign("Traveller", 0.56, 0.78, 2.7, 0.29, 0.07);
  box(teal, 0, 0.682, 2.699, 1.814, 0.05, 0.016);
  box(rubber, 0, 0.42, -0.02, 0.6, 0.18, 1.4);
  luggage(kit);
  root.add(passengerBay(kit));
  return kit.finish();
}
