// What the stalls sell and what it does to a stomach. Most meals go down
// well. Some come back up. Pure data and functions, no three.js.
//
//   const stomach = createStomach()
//   stomach.eat(dish)       -> false while there is something else going on
//   stomach.step(dt, held)  -> what happened: "bite", "done", "gurgle",
//                              "heave" or "relief". `held` puts off being sick,
//                              for as long as the player is not on their feet
//   stomach.phase, .t, .dish, .bites, .heaves
//   stomach.drop()          stops eating; what is down stays down
//   stomach.reset()

export type Serving = "bun" | "plate" | "glass" | "stick" | "fruit" | "coconut";
export interface Dish {
  /** As it reads after the verb: "Eat vada pav". */
  name: string;
  drink?: boolean;
  /** Chance, 0..1, that it does not stay down. */
  risk: number;
  /** What it looks like in the hand. */
  serving: Serving;
  colour: number;
}
const dish = (
  name: string,
  risk: number,
  serving: Serving,
  colour: number,
  drink = false,
): Dish => ({ name, risk, serving, colour, drink });

export const DISHES = {
  vadapav: dish("vada pav", 0.25, "bun", 0xc9802a),
  chai: dish("cutting chai", 0.08, "glass", 0xb06a35, true),
  orange: dish("santra", 0.08, "fruit", 0xe08a24),
  fruit: dish("fruit", 0.1, "fruit", 0xb7aa48),
  coconut: dish("coconut water", 0.06, "coconut", 0x6f9a3a, true),
  soda: dish("nimbu soda", 0.2, "glass", 0xd8dc8e, true),
  sugarcane: dish("sugarcane juice", 0.25, "glass", 0xa9b04a, true),
  juice: dish("fresh juice", 0.2, "glass", 0xff9212, true),
  bhaji: dish("pav bhaji", 0.2, "plate", 0xc2421d),
  bhel: dish("bhel puri", 0.25, "plate", 0xd8a94c),
  gola: dish("kala khatta gola", 0.3, "stick", 0x5b1f4d),
  kulfi: dish("kulfi", 0.18, "stick", 0xefe0b8),
  puri: dish("pani puri", 0.45, "plate", 0x7c8f3a),
  sev: dish("sev puri", 0.25, "plate", 0xe0b045),
  corn: dish("bhutta", 0.08, "stick", 0xe8b93a),
  falooda: dish("falooda", 0.25, "glass", 0xe6668f, true),
  sandwich: dish("masala sandwich", 0.18, "bun", 0x5f8f3a),
  dosa: dish("Mysore dosa", 0.14, "plate", 0xc98a35),
  ragda: dish("ragda pattice", 0.24, "plate", 0xcf8b3a),
  paan: dish("masala paan", 0.16, "fruit", 0x2f6b2f),
  farsan: dish("farsan", 0.12, "plate", 0xd79a35),
} satisfies Record<string, Dish>;
export type DishName = keyof typeof DISHES;

export const BITES = 3;
const EVERY = 0.8, // s between bites
  FIRST = 0.55, // s to the first one
  EATING = FIRST + (BITES - 1) * EVERY + 0.55;
export const HEAVES = 3;
const HEAVE = [0.55, 1.55, 2.5], // s into being sick
  SICK = 3.7,
  RELIEF = 1.2; // s to straighten up again

export type Phase = "idle" | "eating" | "queasy" | "sick" | "relief";
export type StomachEvent = "bite" | "done" | "gurgle" | "heave" | "relief";

export function createStomach(random: () => number = Math.random) {
  let phase: Phase = "idle",
    dish: Dish | null = null,
    t = 0, // s in this phase
    bites = 0,
    heaves = 0,
    doomed = false,
    warning = 0, // s from the first gurgle to the pavement
    meals = 0;
  function enter(next: Phase) {
    phase = next;
    t = 0;
  }
  return {
    eat(next: Dish) {
      if (phase !== "idle") return false;
      dish = next;
      bites = heaves = 0;
      // The first one is always good: that is how they get you.
      doomed = meals++ > 0 && random() < next.risk;
      enter("eating");
      return true;
    },
    step(dt: number, held = false): StomachEvent | null {
      if (phase === "idle") return null;
      t += dt;
      if (phase === "eating") {
        if (bites < BITES && t >= FIRST + bites * EVERY) {
          bites++;
          return "bite";
        }
        if (t < EATING) return null;
        enter(doomed ? "queasy" : "idle");
        warning = 2.8 + 1.6 * random();
        return doomed ? "gurgle" : "done";
      }
      if (phase === "queasy") {
        if (t >= warning && !held) enter("sick");
        return null;
      }
      if (phase === "sick") {
        if (heaves < HEAVES && t >= HEAVE[heaves]) {
          heaves++;
          return "heave";
        }
        if (t < SICK) return null;
        enter("relief");
        return "relief";
      }
      if (t >= RELIEF) enter("idle");
      return null;
    },
    drop() {
      if (phase === "eating") enter("idle");
    },
    reset() {
      enter("idle");
      dish = null;
      bites = heaves = 0;
    },
    get phase() {
      return phase;
    },
    /** s since the phase began. */
    get t() {
      return t;
    },
    get dish() {
      return dish;
    },
    get bites() {
      return bites;
    },
    get heaves() {
      return heaves;
    },
    /** Of the bite or gulp under way: 1 with the food at the mouth. */
    get lift() {
      if (phase !== "eating") return 0;
      const near = Math.min(
        ...Array.from({ length: BITES }, (_, i) =>
          Math.abs(t - FIRST - i * EVERY),
        ),
      );
      return Math.max(0, 1 - near / 0.36);
    },
    /** 1 as the stomach turns over, back to 0 before the next time. */
    get spasm() {
      if (phase !== "sick") return 0;
      let k = 0;
      for (const at of HEAVE) {
        const d = t - at;
        k = Math.max(k, d < 0 ? 1 + d / 0.3 : 1 - d / 0.65);
      }
      return Math.max(0, k);
    },
  };
}
