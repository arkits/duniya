// The fire brigade's water tender: the flat-nosed lorry cab, shuttered
// lockers, a pump panel at the back and the ladder over the roof.
import * as T from "three";
import {
  body,
  sides,
  pi,
  rubber,
  vinyl,
  steel,
  chrome,
  gold,
  cream,
} from "./body.mjs";
import { cab } from "./trucks.mjs";

const alloy = [0xb9bec2, 0.7, 0.4],
  red = [0xa81a14, 0.2, 0.36],
  ivory = [0xf2ece0, 0.12, 0.42],
  hose = [0xc9b48a, 0.02, 0.92],
  yellow = [0xf4d21f, 0.1, 0.4],
  blue = [0x214e84, 0.05, 0.4];
const START = -1.084,
  END = 3.34,
  MID = (START + END) / 2,
  SPAN = END - START,
  DECK = 2.56;

function lockers(kit) {
  const { box, sign, rod } = kit;
  box("paint", 0, 1.67, MID, 2.12, 1.3, SPAN, 0.03);
  box("paint", 0, 2.43, MID, 2.2, 0.27, SPAN, 0.035);
  box(alloy, 0, DECK, MID, 2.06, 0.03, SPAN - 0.1);
  const bays = 4,
    width = SPAN / bays;
  for (const s of sides) {
    const face = s * 1.066;
    for (let i = 0; i < bays; i++) {
      const z = START + (i + 0.5) * width,
        open = width - 0.13;
      // Slatted roller shutter in its frame, with a full-width lift bar.
      box(rubber, face, 1.69, z, 0.012, 1.13, open + 0.03);
      for (let j = 0; j < 14; j++)
        box(alloy, s * 1.074, 1.165 + j * 0.079, z, 0.026, 0.071, open, 0.009);
      box(chrome, s * 1.1, 1.19, z, 0.03, 0.034, open * 0.8, 0.012);
      for (const k of sides)
        box(
          "paint",
          s * 1.083,
          1.69,
          z + k * (width / 2 - 0.032),
          0.05,
          1.2,
          0.066,
          0.012,
        );
    }
    // Battenburg band and skirt lockers either side of the rear wheels.
    for (let j = 0; j < 22; j++)
      box(
        j % 2 ? yellow : red,
        s * 1.09,
        1.055,
        START + 0.1 + (j * (SPAN - 0.2)) / 21,
        0.02,
        0.12,
        SPAN / 22,
      );
    for (const [a, b] of [
      [START + 0.04, 1.24],
      [2.6, END - 0.08],
    ]) {
      box("paint", s * 1.02, 0.78, (a + b) / 2, 0.14, 0.44, b - a, 0.03);
      box(steel, s * 1.094, 0.86, (a + b) / 2, 0.02, 0.03, 0.18, 0.006);
      box(vinyl, s * 1.03, 0.55, (a + b) / 2, 0.18, 0.035, b - a, 0.012);
    }
    sign("fire", s * 1.103, 2.43, 0.62, 2.18, 0.236, (s * pi) / 2);
    sign("fireMarathi", s * 1.103, 2.43, 2.56, 0.98, 0.228, (s * pi) / 2);
    for (let i = 0; i <= 5; i++)
      rod(
        steel,
        [s * 1.0, DECK, START + 0.1 + i * 0.84],
        [s * 1.0, DECK + 0.26, START + 0.1 + i * 0.84],
        0.016,
      );
    rod(
      steel,
      [s * 1.0, DECK + 0.26, START + 0.1],
      [s * 1.0, DECK + 0.26, START + 4.3],
      0.02,
    );
  }
}

function roofGear(kit) {
  const { box, rod, add, ring } = kit;
  // Two sections of ladder on gallows ahead of and behind the lockers.
  for (const z of [-1.0, 1.2, 3.1]) {
    for (const x of [-0.92, -0.18])
      rod(steel, [x, DECK, z], [x, 3.06, z], 0.024);
    rod(steel, [-0.92, 3.06, z], [-0.18, 3.06, z], 0.024);
  }
  for (const [half, y, a, b] of [
    [0.26, 3.12, -2.75, 3.3],
    [0.19, 3.22, -2.2, 3.05],
  ]) {
    for (const s of sides)
      box(alloy, -0.55 + s * half, y, (a + b) / 2, 0.036, 0.085, b - a, 0.012);
    for (let z = a + 0.15; z < b; z += 0.3)
      rod(alloy, [-0.55 - half, y, z], [-0.55 + half, y, z], 0.016);
  }
  // Water monitor on its turntable.
  add(
    steel,
    new T.CylinderGeometry(0.2, 0.24, 0.09, 20).translate(
      0.45,
      DECK + 0.05,
      0.1,
    ),
  );
  add(
    red,
    new T.CylinderGeometry(0.085, 0.1, 0.36, 14).translate(
      0.45,
      DECK + 0.27,
      0.1,
    ),
  );
  add(
    red,
    new T.SphereGeometry(0.13, 14, 10).translate(0.45, DECK + 0.47, 0.1),
  );
  rod(red, [0.45, DECK + 0.47, 0.1], [0.45, DECK + 0.67, -0.62], 0.068, 14);
  rod(
    chrome,
    [0.45, DECK + 0.66, -0.58],
    [0.45, DECK + 0.73, -0.86],
    0.048,
    14,
  );
  ring(steel, 0.45, DECK + 0.44, 0.33, 0.13, 0.014);
  // Flaked hose in its tray, and a rolled tarpaulin.
  box(vinyl, 0.45, DECK + 0.06, 2.1, 0.86, 0.09, 1.7, 0.02);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 3 - (i % 2); j++)
      box(
        hose,
        0.12 + i * 0.13,
        DECK + 0.14 + j * 0.055,
        2.1,
        0.11,
        0.05,
        1.6,
        0.022,
      );
  rod(
    [0x5b5f45, 0.02, 0.92],
    [0.1, DECK + 0.14, 0.95],
    [0.86, DECK + 0.14, 0.95],
    0.12,
    12,
  );
}

function pumpPanel(kit) {
  const { box, disc, ring, sign, rod, line } = kit;
  const z = END + 0.006;
  box(alloy, 0, 1.66, z, 1.32, 1.06, 0.05, 0.012);
  for (const [x, y, r] of [
    [-0.42, 2.0, 0.095],
    [-0.16, 2.0, 0.095],
    [0.1, 2.03, 0.062],
    [0.28, 2.03, 0.062],
    [0.46, 2.03, 0.062],
  ]) {
    ring(chrome, x, y, z + 0.04, r, 0.013);
    disc(ivory, x, y, z + 0.034, r, 0.014);
    rod(red, [x, y, z + 0.044], [x + r * 0.5, y + r * 0.55, z + 0.044], 0.005);
    disc(vinyl, x, y, z + 0.044, r * 0.14, 0.01);
  }
  // Four deliveries with blank caps, a suction inlet and their hand wheels.
  for (let i = 0; i < 4; i++) {
    const x = -0.45 + i * 0.3;
    disc(steel, x, 1.46, z + 0.07, 0.062, 0.12);
    disc(red, x, 1.46, z + 0.145, 0.074, 0.05);
    for (const s of sides)
      box(red, x + s * 0.074, 1.46, z + 0.145, 0.03, 0.03, 0.046);
    ring(red, x, 1.72, z + 0.08, 0.066, 0.011);
    rod(steel, [x, 1.72, z], [x, 1.72, z + 0.08], 0.011);
    for (const s of sides)
      rod(red, [x, 1.72, z + 0.08], [x + s * 0.06, 1.72, z + 0.08], 0.007);
  }
  disc(steel, 0, 1.23, z + 0.07, 0.096, 0.13);
  disc(vinyl, 0, 1.23, z + 0.15, 0.108, 0.05);
  for (const s of sides) {
    // Coiled hoses hang on hooks, over the chevrons.
    for (let i = 0; i < 4; i++)
      ring(
        hose,
        s * 0.85,
        1.62,
        z + 0.045 + (i % 2) * 0.02,
        0.1 + i * 0.035,
        0.019,
      );
    box(steel, s * 0.85, 1.82, z + 0.06, 0.05, 0.05, 0.1, 0.01);
    sign("hazard", s * 0.87, 1.18, z + 0.012, 0.36, 0.238);
    sign("101", s * 0.82, 2.07, z + 0.012, 0.26, 0.18);
    rod(chrome, [s * 1.0, 1.3, z + 0.07], [s * 1.0, 2.3, z + 0.07], 0.017);
  }
  sign("fire", 0, 2.43, END + 0.008, 1.94, 0.225);
  box(steel, 0, 0.96, END + 0.12, 2.06, 0.045, 0.34, 0.012);
  for (let i = -8; i <= 8; i++)
    box(rubber, i * 0.12, 0.985, END + 0.12, 0.05, 0.012, 0.3);
  line(
    steel,
    [
      [-0.95, 0.96, END + 0.27],
      [-0.95, 0.72, END + 0.27],
      [-0.55, 0.72, END + 0.27],
      [-0.55, 0.96, END + 0.27],
    ],
    0.018,
  );
}

function beacons(kit) {
  const { box, root } = kit;
  const y = 2.79,
    z = -2.46;
  box(vinyl, 0, y - 0.075, z, 1.62, 0.05, 0.27, 0.018);
  box(ivory, 0, y, z, 0.32, 0.12, 0.23, 0.026);
  for (const s of sides) {
    const m = new T.MeshStandardMaterial({
      color: s < 0 ? 0xb01812 : 0x194aa5,
      emissive: s < 0 ? 0xff2a12 : 0x156aff,
      emissiveIntensity: 0.11,
      roughness: 0.2,
      metalness: 0.32,
    });
    // vehicle-visuals.ts flashes whatever wears this material.
    m.name = "AmbulanceBeacon";
    const beacon = kit.part(
      s < 0 ? "FireBeaconLeft" : "FireBeaconRight",
      () => {
        box(blue, 0.48 * s, y, z, 0.62, 0.13, 0.24, 0.045);
        box(blue, 0.93 * s, DECK + 0.33, END - 0.1, 0.16, 0.15, 0.16, 0.05);
      },
    );
    beacon.material = m;
    root.add(beacon);
  }
}

export function fireEngine() {
  const kit = body("FireEngine", 0xb3170f, {
    model: "FireEngine",
    truck: true,
    halfWidth: 1.123,
    wheelbase: 4.119,
    // Where the beacons are, red then blue, for patrol-lights.ts.
    lamps: sides.flatMap((s) => [
      [0.48 * s, 2.79, -2.46],
      [0.93 * s, DECK + 0.33, END - 0.1],
    ]),
    mass: 11800,
    doorZ: -2.188,
  });
  cab(kit, true, {
    trim: ivory,
    plate: "plate25",
    banner: "fireFront",
    nameplate: "fireMarathi",
    door: "101",
    garland: false,
  });
  lockers(kit);
  roofGear(kit);
  pumpPanel(kit);
  beacons(kit);
  // The bell on the front bumper, brass, as on the old tenders.
  const bell = new T.LatheGeometry(
    [
      [0.02, 0.12],
      [0.05, 0.11],
      [0.066, 0.03],
      [0.098, -0.05],
    ].map(([r, y]) => new T.Vector2(r, y)),
    20,
  );
  kit.add(gold, bell.translate(0.78, 0.84, -3.4));
  kit.rod(cream, [0.78, 0.95, -3.4], [0.78, 1.02, -3.24], 0.014);
  return kit.finish();
}
