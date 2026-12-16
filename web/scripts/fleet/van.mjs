import * as T from "three";
import { omniBody } from "../omni.mjs";
import { body, chrome, pi, rubber, sides, wheels } from "./body.mjs";

export function passengerOmni() {
  const { paint, glass, brake, trim, axles, wheelY, half } = omniBody();
  const { root, add, box, sign, line, surface, finish } = body(
    "MarutiOmni",
    0xf5f4ec,
    {
      model: "MarutiOmni",
      mass: 820,
      halfWidth: half,
      wheelbase: axles[1] - axles[0],
      doorZ: -0.89,
      doorCuts: [-1.61, -0.362, 0.644],
    },
  );
  add("paint", paint);
  add("glass", glass);
  add("brake", brake);
  // Pack the Omni hardware into the fleet's normalized linear RGB format.
  const source = trim.attributes.color;
  const packed = new T.Uint8BufferAttribute(
    new Uint8Array(source.count * 3),
    3,
    true,
  );
  const rgb = new T.Color();
  for (let i = 0; i < source.count; i++) {
    rgb.fromBufferAttribute(source, i);
    if (rgb.getHex() === 0x4a2523) rgb.setHex(0x37414a);
    packed.setXYZ(i, rgb.r, rgb.g, rgb.b);
  }
  trim.setAttribute("color", packed);
  add("trim", trim);
  for (const s of sides) {
    // Swept two-tone stripes below the sliding door track.
    for (const [offset, width, colour] of [
      [0, 0.096, 0x1e466d],
      [0.105, 0.041, 0x4993a6],
      [-0.046, 0.035, 0x969da5],
    ]) {
      surface(
        [colour, 0.24, 0.32],
        32,
        1,
        (u, v) => {
          const t = u + v * 0.038;
          const rise = T.MathUtils.smoothstep(t, 0.32, 0.86);
          return [
            s * (half + 0.002),
            0.7 +
              0.19 * rise +
              (offset + v * width) * (0.012 + 0.988 * Math.sin(pi * u)),
            -1.53 + 2.97 * t,
          ];
        },
        s > 0,
      );
    }
    box(rubber, s * 0.774, 0.547, 0.045, 0.023, 0.061, 1.355, 0.01);
    line(
      chrome,
      [
        [s * 0.41, 0.31, -1.84],
        [s * 0.41, 0.33, -1.99],
        [s * 0.41, 0.574, -1.99],
        [s * 0.35, 0.641, -1.99],
        [0, 0.641, -1.99],
      ],
      0.021,
    );
    box(rubber, s * 0.41, 0.449, -1.997, 0.058, 0.167, 0.058, 0.012);
  }
  sign("plate12", 0, 0.414, -1.952, 0.462, 0.13, pi);
  sign("plate12", 0, 0.703, 1.846, 0.462, 0.13);
  sign("Omni", 0.368, 0.873, 1.796, 0.213, 0.058);
  wheels(root, "steel", 0.663, wheelY, axles);
  return finish();
}
