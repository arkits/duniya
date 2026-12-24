// Every weapon as it is shown and sold: the wheel, the read-out in the corner
// and the gun stores all take their words, colours and prices from here.
//
// No three.js import. How they handle is in shooting.ts and melee.ts.
import { CLAWS, KUKRI, TALWAR, WHIP } from "./melee.ts";
import { loadout } from "./shooting.ts";
import type { Move } from "./melee.ts";
import type { Blade, Gun, Weapon } from "../types/shooting.ts";

interface Article {
  name: string;
  type: string;
  accent: string;
  price: number; // ₹
  /** What the shopkeeper says of it. */
  pitch: string;
}

export const arsenal: Record<Weapon, Article> = {
  pistol: {
    name: loadout.pistol.name,
    type: "Sidearm",
    accent: "#ffbb55",
    price: 150,
    pitch: "Straight-shooting. Good for a first gun.",
  },
  katta: {
    name: loadout.katta.name,
    type: "Country pistol",
    accent: "#e07b39",
    price: 100,
    pitch: "Made in a back room from steering rod. One shot, so aim.",
  },
  revolver: {
    name: loadout.revolver.name,
    type: "Service revolver",
    accent: "#4fc3b5",
    price: 250,
    pitch: "Peacock grips, six rounds. Every film hero had one.",
  },
  smg: {
    name: loadout.smg.name,
    type: "Machine pistol",
    accent: "#d4c4a2",
    price: 350,
    pitch: "Small enough for a coat. Empties itself in three seconds.",
  },
  ak: {
    name: loadout.ak.name,
    type: "Assault rifle",
    accent: "#ff7043",
    price: 700,
    pitch: "Painted by a truck artist. Sand and sea do not bother it.",
  },
  m4: {
    name: loadout.m4.name,
    type: "Carbine",
    accent: "#e8c766",
    price: 800,
    pitch: "Quick and exact. Garud on the side for luck.",
  },
  rocket: {
    name: loadout.rocket.name,
    type: "Rocket launcher",
    accent: "#ff5a36",
    price: 1500,
    pitch: "Stand well back from whatever you point it at.",
  },
  kukri: {
    name: "Kukri",
    type: "Blade",
    accent: "#79dac4",
    price: 80,
    pitch: "Gorkha steel. Close work.",
  },
  talwar: {
    name: "Talwar",
    type: "Sword",
    accent: "#d9e2ea",
    price: 300,
    pitch: "Brass hilt, Udaipur blade. Longer than any knife.",
  },
  whip: {
    name: "Chabuk",
    type: "Whip",
    accent: "#c9764a",
    price: 120,
    pitch: "Two and a half metres of plaited leather, with bells on.",
  },
  claws: {
    name: "Bagh Nakh",
    type: "Tiger claws",
    accent: "#f0a030",
    price: 180,
    pitch: "The old Maratha way. One for each fist.",
  },
};

const blades: Record<Blade, Move[]> = {
  kukri: KUKRI,
  talwar: TALWAR,
  whip: WHIP,
  claws: CLAWS,
};

const share = (v: number) => Math.min(1, Math.max(0.06, v));
const mean = (moves: Move[], of: (m: Move) => number) =>
  moves.reduce((sum, m) => sum + of(m), 0) / moves.length;

/** The three bars on a price card, 0..1 each. */
export function bars(kind: Weapon): [string, number][] {
  const gun: Gun | undefined = loadout[kind];
  if (!gun) {
    const moves = blades[kind as Blade];
    return [
      ["Damage", share(mean(moves, (m) => m.harm))],
      ["Reach", share(mean(moves, (m) => m.reach) / 3.5)],
      ["Speed", share(0.3 / mean(moves, (m) => m.time))],
    ];
  }
  // Sustained rounds a second: what is in the magazine, over the time to
  // empty it and fill it again.
  const pace = gun.capacity / (gun.capacity * gun.interval + gun.reload);
  return [
    ["Damage", gun.rocket ? 1 : share(gun.power / 8)],
    ["Accuracy", share(1 - gun.spread / 0.0125)],
    ["Rate of fire", share(pace / 7.5)],
  ];
}

export const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
