// The vada pav stand: batata vadas frying in a kadhai, trays of pav, chutneys
// and a red and yellow sign. Drawn from boxes, cylinders and balls, so that
// the streamed streets (open/details.ts) and the Fort (fort-stands.ts) can
// each put it in their own batches. Metres from the middle of the stand on
// the ground, with +Z facing the customer.

import type { WareOf } from "../physics/shelves.ts";

export type StandPart = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  colour: number,
  finish?: number,
  pitch?: number,
  roll?: number,
  spin?: number,
) => void;
/** What a stand is built with. The unit shapes are 1 m across. */
export interface StandKit {
  box: StandPart;
  drum: StandPart;
  oval: StandPart;
  /** The wide sign, on a panel facing the customer. */
  sign(x: number, y: number, z: number, w: number, h: number): void;
  ware: WareOf;
}

/** Its footprint and height. */
export const STAND = Object.freeze({ w: 2.1, d: 1, h: 2.55 });
const RED = 0xb3211c,
  YELLOW = 0xf0b32c,
  STEEL = 0x858b8a,
  DARK = 0x2c2a28,
  VADA = [0xa8611a, 0x935012, 0xb97024],
  PAV = [0xc98a49, 0xd69c5a, 0xb9773a];

/** `t`, 0 to 1, varies the stock from one stand to the next. */
export function vadaPavStand(t: number, kit: StandKit) {
  const { box, drum, oval, sign, ware } = kit;
  const some = (colours: number[], i: number) =>
    colours[Math.floor(((t + i * 0.618) % 1) * colours.length)];
  // The cart: a red body on a dark plinth under a steel worktop.
  box(0, 0.08, 0, 1.92, 0.16, 0.8, DARK);
  box(0, 0.51, 0, 2, 0.74, 0.88, RED);
  box(0, 0.905, 0, 2.08, 0.055, 0.96, STEEL);
  sign(0, 0.53, 0.452, 1.72, 0.43);
  // The roof on four posts, striped by its own panels.
  for (const side of [-1, 1])
    for (const z of [-0.42, 0.42])
      box(side * 0.98, 1.6, z, 0.05, 1.36, 0.05, STEEL);
  for (let i = 0; i < 8; i++)
    box(
      (i - 3.5) * 0.27,
      2.3,
      0.05,
      0.268,
      0.05,
      1.24,
      i % 2 ? RED : YELLOW,
      0,
      0.09,
    );
  sign(0, 2.27, 0.665, 2.12, 0.53);

  // The kadhai on its burner, full of hot oil.
  drum(-0.62, 0.975, -0.05, 0.4, 0.085, 0.4, DARK);
  drum(-0.62, 1.08, -0.05, 0.62, 0.13, 0.62, 0x3b3835);
  drum(-0.62, 1.143, -0.05, 0.55, 0.014, 0.55, 0x9a5a14);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + t * 6,
      r = 0.06 + 0.022 * i;
    ware("fruit", () =>
      oval(
        -0.62 + r * Math.cos(a),
        1.16,
        -0.05 + r * Math.sin(a),
        0.1,
        0.085,
        0.1,
        some(VADA, i),
      ),
    );
  }
  // A heap of them on a tray.
  box(-0.03, 0.951, 0.02, 0.46, 0.035, 0.46, 0xa3a8a6);
  for (let layer = 0; layer < 3; layer++) {
    const n = 4 - layer;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        ware("fruit", () =>
          oval(
            -0.03 + (i - (n - 1) / 2) * 0.103,
            1.012 + layer * 0.074,
            0.02 + (j - (n - 1) / 2) * 0.103,
            0.102,
            0.09,
            0.102,
            some(VADA, i * 5 + j * 3 + layer),
          ),
        );
  }
  // Ladi pav, still in slabs, at the back and ready to hand at the front.
  for (let layer = 0; layer < 3; layer++)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++)
        ware("fruit", () =>
          oval(
            0.42 + i * 0.128,
            0.975 + layer * 0.086,
            -0.3 + j * 0.128,
            0.14,
            0.105,
            0.14,
            some(PAV, i * 3 + j + layer * 7),
          ),
        );
  // Three made up on squares of newspaper, each with a fried chilli.
  for (let i = 0; i < 3; i++) {
    const x = 0.41 + i * 0.2,
      z = 0.31;
    box(x, 0.937, z, 0.17, 0.008, 0.17, 0xdcd6c4, 0, 0, 0, 0.3 * i - 0.2);
    ware("fruit", () => {
      oval(x, 0.968, z, 0.125, 0.062, 0.125, some(PAV, i));
      oval(x, 1.004, z + 0.012, 0.112, 0.075, 0.112, some(VADA, i));
      oval(x, 1.045, z - 0.008, 0.128, 0.075, 0.128, some(PAV, i + 1));
      drum(
        x + 0.078,
        0.958,
        z + 0.02,
        0.018,
        0.1,
        0.018,
        0x3f7a2c,
        0,
        Math.PI / 2,
      );
    });
  }
  // Green, garlic and tamarind chutney.
  for (const [i, colour] of [0x4c8a34, 0xa83218, 0x4d2715].entries()) {
    const x = -0.75 + i * 0.19;
    drum(x, 0.968, 0.36, 0.15, 0.072, 0.15, 0x9da3a1);
    drum(x, 1.001, 0.36, 0.125, 0.014, 0.125, colour);
  }
}
