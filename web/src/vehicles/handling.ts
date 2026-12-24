// How each vehicle drives. physics.ts turns these numbers into motion,
// impact-fx.ts into the way the body leans, and gearbox.ts into gear changes
// for the dashboard and the engine sound.
//
// The differences are drawn larger than life, so that the first corner tells
// a Swift from an Ambassador.

import type { Vehicle } from "../types/vehicles.ts";

/** How the body moves on its springs. */
export interface Ride {
  roll: number; // rad of lean per g of cornering
  pitch: number; // rad of squat or dive per g
  spring: number; // 1/s²; low floats, high is taut
  damping: number; // 1/s
  rough: number; // rad of jiggle over the road at speed
}

export interface Spec {
  accel: number; // m/s² at low speed
  top: number; // m/s
  reverseAccel: number;
  reverseTop: number;
  brake: number; // S, or W in reverse
  hardBrake: number; // Space in a straight line
  engineBrake: number;
  rolling: number;
  aero: number; // * v²
  wheelbase: number; // m
  maxSteer: number; // rad
  steerRate: number; // rad/s toward full lock
  steerReturn: number; // rad/s back to centre
  grip: number; // cornering force over weight
  slipRecovery: number; // 1/s at which a sideways slide dies away
  turnIn: number; // 1/s at which the body answers the wheel
  push: number; // 0..1, how much power washes the nose wide
  tail: number; // 0..1, how readily the back steps out
  spool: number; // 1/s at which the engine answers the pedal
  torque: number; // -1 pulls from low revs, 1 wants to be revved
  gears: number; // 1 is a belt drive, 0 has no engine
  shift: number; // s without drive at each change up
  lean: number; // two-wheelers: share of the true lean angle
  voice: number; // pitch of the engine recording
  ride: Ride;
}

const CAR: Spec = {
  accel: 6.6,
  top: 34,
  reverseAccel: 3.4,
  reverseTop: 7.5,
  brake: 9,
  hardBrake: 11.5,
  engineBrake: 0.9,
  rolling: 0.25,
  aero: 0.0016,
  wheelbase: 2.6,
  maxSteer: 0.66,
  steerRate: 3.2,
  steerReturn: 5,
  grip: 1.12,
  slipRecovery: 6.5,
  turnIn: 11,
  push: 0,
  tail: 0.45,
  spool: 7,
  torque: 0,
  gears: 4,
  shift: 0.2,
  lean: 0,
  voice: 1,
  ride: { roll: 0.055, pitch: 0.032, spring: 120, damping: 10, rough: 0.0035 },
};
const BIKE: Spec = {
  ...CAR,
  accel: 9.4,
  top: 40,
  reverseAccel: 1.6,
  reverseTop: 2.2,
  brake: 9.6,
  hardBrake: 11.4,
  engineBrake: 1.34,
  rolling: 0.21,
  wheelbase: 1.35,
  maxSteer: 0.55,
  steerRate: 2.85,
  grip: 1.17,
  slipRecovery: 9,
  turnIn: 9,
  tail: 0.3,
  spool: 11,
  torque: 0.5,
  gears: 5,
  shift: 0.12,
  lean: 0.68,
  ride: { roll: 0, pitch: 0.02, spring: 190, damping: 17, rough: 0.002 },
};
const LORRY: Spec = {
  ...CAR,
  accel: 3.5,
  top: 25,
  reverseAccel: 2.2,
  reverseTop: 4.8,
  brake: 6.6,
  hardBrake: 8.7,
  maxSteer: 0.68,
  steerRate: 1.8,
  steerReturn: 2.6,
  grip: 0.84,
  slipRecovery: 5,
  turnIn: 4,
  push: 0.1,
  tail: 0.2,
  spool: 2.6,
  torque: -0.7,
  gears: 5,
  shift: 0.45,
  ride: { roll: 0.07, pitch: 0.03, spring: 42, damping: 5.5, rough: 0.005 },
};

/** Vehicles told apart by what they are rather than by a model name. */
export const SPECS = {
  // Kaali-peeli: a Padmini tuned by twenty years of fares. Rear-drive, with
  // the lock to turn round in one go outside Churchgate.
  taxi: { ...CAR, accel: 7.8, maxSteer: 0.72, turnIn: 12, spool: 10 },
  bike: BIKE,
  // Light and upright: goes wherever it is pointed.
  bicycle: {
    ...BIKE,
    accel: 2.6,
    top: 9.4,
    reverseAccel: 1.1,
    reverseTop: 1.35,
    brake: 4.2,
    hardBrake: 6.6,
    engineBrake: 0, // Freewheel when the rider stops pedalling.
    rolling: 0.17,
    aero: 0.008,
    wheelbase: 1.1,
    maxSteer: 0.61,
    steerRate: 3.25,
    steerReturn: 4.6,
    grip: 0.85,
    turnIn: 12,
    tail: 0.25,
    spool: 5,
    torque: 0,
    gears: 0,
    shift: 0,
    lean: 0.6,
    ride: { roll: 0, pitch: 0.008, spring: 260, damping: 22, rough: 0.003 },
  },
  // Small wheels and a belt drive: flicks between cars, never changes gear.
  scooter: {
    ...BIKE,
    accel: 5.8,
    top: 23,
    reverseAccel: 1.45,
    reverseTop: 1.8,
    brake: 7.5,
    hardBrake: 9.4,
    engineBrake: 1.2,
    rolling: 0.23,
    aero: 0.0026,
    wheelbase: 1.16,
    maxSteer: 0.63,
    steerRate: 3.8,
    grip: 1.02,
    slipRecovery: 8,
    turnIn: 14,
    spool: 4.5,
    torque: 0,
    gears: 1,
    shift: 0,
    lean: 0.6,
    voice: 1.22,
    ride: { roll: 0, pitch: 0.018, spring: 150, damping: 13, rough: 0.0035 },
  },
  // One front wheel on handlebars: spins round in its own length, then leans
  // out and picks up the inside wheel if it is hurried.
  rickshaw: {
    ...CAR,
    accel: 5.4,
    top: 19,
    reverseAccel: 2.6,
    reverseTop: 5,
    brake: 7,
    hardBrake: 9,
    engineBrake: 1.3,
    rolling: 0.35,
    aero: 0.0045,
    wheelbase: 1.95,
    maxSteer: 0.88,
    steerRate: 4.8,
    steerReturn: 6.5,
    grip: 0.92,
    slipRecovery: 5.5,
    turnIn: 15,
    tail: 0.5,
    torque: 0.4,
    shift: 0.16,
    ride: { roll: 0.125, pitch: 0.04, spring: 75, damping: 5.5, rough: 0.006 },
  },
  // Goods carrier: short gears, light tail, driver sitting on the front axle.
  tempo: {
    ...LORRY,
    accel: 4.3,
    top: 24,
    maxSteer: 0.7,
    steerRate: 2.4,
    steerReturn: 3.6,
    grip: 0.94,
    turnIn: 7,
    tail: 0.45,
    spool: 4,
    gears: 4,
    shift: 0.3,
    voice: 1.14,
    ride: { roll: 0.08, pitch: 0.04, spring: 65, damping: 6, rough: 0.006 },
  },
} satisfies Record<string, Spec>;

const BOLERO: Spec = {
  ...CAR,
  accel: 5.7,
  top: 33,
  maxSteer: 0.64,
  steerRate: 2.5,
  steerReturn: 3.9,
  grip: 1.02,
  slipRecovery: 5.6,
  turnIn: 7,
  spool: 3.4,
  torque: -0.6,
  gears: 5,
  shift: 0.26,
  voice: 0.86,
  ride: { roll: 0.075, pitch: 0.042, spring: 75, damping: 6.5, rough: 0.005 },
};

/** The modelled bodies. Each keeps its own measured wheelbase. */
export const MODELS: Record<string, Spec> = {
  // The barge: slow to answer, wallows, then slides for a long time.
  Ambassador: {
    ...CAR,
    accel: 4.9,
    top: 31,
    brake: 7.6,
    maxSteer: 0.6,
    steerRate: 2,
    steerReturn: 3.2,
    grip: 0.95,
    slipRecovery: 4,
    turnIn: 5.5,
    tail: 0.65,
    spool: 4.5,
    torque: -0.4,
    shift: 0.34,
    voice: 0.88,
    ride: { roll: 0.105, pitch: 0.055, spring: 40, damping: 4, rough: 0.003 },
  },
  // Feather weight on thin tyres: darts about, runs out of breath early.
  Maruti800: {
    ...CAR,
    accel: 6.3,
    top: 32,
    maxSteer: 0.68,
    steerRate: 4,
    steerReturn: 6,
    grip: 1.07,
    turnIn: 16,
    push: 0.12,
    tail: 0.3,
    spool: 10,
    torque: 0.5,
    voice: 1.16,
    ride: { roll: 0.06, pitch: 0.04, spring: 150, damping: 10, rough: 0.0055 },
  },
  // Two cylinders behind the seats: the smallest turning circle of the cars,
  // a light nose and a tail that comes round when provoked.
  Nano: {
    ...CAR,
    accel: 5,
    top: 28,
    maxSteer: 0.78,
    steerRate: 4.2,
    steerReturn: 6,
    grip: 1,
    slipRecovery: 5,
    turnIn: 15,
    tail: 0.75,
    spool: 8,
    torque: 0.3,
    voice: 1.1,
    ride: { roll: 0.085, pitch: 0.045, spring: 110, damping: 8, rough: 0.005 },
  },
  // The hot hatch: lots of grip and a sharp nose, flat in corners.
  Swift: {
    ...CAR,
    accel: 8.1,
    top: 41,
    brake: 10.2,
    hardBrake: 12.4,
    maxSteer: 0.64,
    steerRate: 4,
    steerReturn: 6,
    grip: 1.34,
    slipRecovery: 8.5,
    turnIn: 17,
    push: 0.1,
    tail: 0.35,
    spool: 11,
    torque: 0.45,
    gears: 5,
    shift: 0.12,
    voice: 1.04,
    ride: { roll: 0.032, pitch: 0.024, spring: 210, damping: 19, rough: 0.003 },
  },
  // Tall and narrow: willing, but it leans on its door handles.
  WagonR: {
    ...CAR,
    accel: 6.5,
    top: 35,
    maxSteer: 0.7,
    steerRate: 3.5,
    grip: 1.05,
    turnIn: 12,
    push: 0.16,
    tail: 0.25,
    spool: 9,
    torque: 0.2,
    gears: 5,
    shift: 0.18,
    voice: 1.08,
    ride: { roll: 0.095, pitch: 0.042, spring: 95, damping: 8, rough: 0.004 },
  },
  // The tuner's saloon needs revs to reach its stride.
  // Low and stable, it runs wide if thrown in on the power.
  Esteem: {
    ...CAR,
    accel: 7.6,
    top: 45,
    brake: 9.4,
    maxSteer: 0.61,
    grip: 1.2,
    slipRecovery: 6.5,
    turnIn: 11,
    push: 0.2,
    tail: 0.35,
    spool: 9,
    torque: 0.8,
    gears: 5,
    shift: 0.15,
    voice: 1.1,
    ride: {
      roll: 0.042,
      pitch: 0.028,
      spring: 150,
      damping: 14,
      rough: 0.0025,
    },
  },
  // Short gearing and a firm chassis. The turbo comes on a beat after the pedal.
  EvoIX: {
    ...CAR,
    accel: 10.4,
    top: 55,
    brake: 11.6,
    hardBrake: 13.5,
    maxSteer: 0.612,
    steerRate: 3.9,
    steerReturn: 6.2,
    grip: 1.42,
    turnIn: 16,
    slipRecovery: 9,
    push: 0.075,
    tail: 0.38,
    spool: 5.3,
    torque: 0.52,
    gears: 5,
    shift: 0.107,
    voice: 0.93,
    ride: {
      roll: 0.026,
      pitch: 0.021,
      spring: 236,
      damping: 21,
      rough: 0.0038,
    },
  },
  Santro: {
    ...CAR,
    accel: 6.15,
    top: 33,
    maxSteer: 0.72,
    steerRate: 3.7,
    grip: 1.04,
    turnIn: 13,
    push: 0.15,
    tail: 0.24,
    spool: 8,
    gears: 5,
    voice: 1.13,
    ride: { roll: 0.082, pitch: 0.047, spring: 102, damping: 8, rough: 0.0043 },
  },
  // The diesel hatch pulls early and pushes wide on its front tyres.
  Indica: {
    ...CAR,
    accel: 5.8,
    top: 34,
    maxSteer: 0.675,
    grip: 1.08,
    turnIn: 10,
    push: 0.23,
    tail: 0.22,
    spool: 5,
    torque: -0.53,
    gears: 5,
    voice: 0.86,
    ride: { roll: 0.073, pitch: 0.041, spring: 96, damping: 9, rough: 0.004 },
  },
  Octavia: {
    ...CAR,
    accel: 7.35,
    top: 44,
    brake: 9.8,
    maxSteer: 0.628,
    grip: 1.21,
    turnIn: 12,
    push: 0.19,
    tail: 0.29,
    spool: 3.7,
    torque: -0.47,
    gears: 5,
    shift: 0.166,
    voice: 0.84,
    ride: {
      roll: 0.046,
      pitch: 0.027,
      spring: 157,
      damping: 15,
      rough: 0.0027,
    },
  },
  Corolla: {
    ...CAR,
    accel: 7.43,
    top: 42,
    brake: 9.35,
    maxSteer: 0.64,
    grip: 1.16,
    turnIn: 10,
    push: 0.14,
    tail: 0.31,
    spool: 7.5,
    torque: 0.25,
    gears: 5,
    shift: 0.162,
    voice: 0.99,
    ride: {
      roll: 0.062,
      pitch: 0.033,
      spring: 114,
      damping: 12,
      rough: 0.0024,
    },
  },
  // Short, square and diesel: shoves off the line and swings its tail.
  // The taxi firms' favourite: heavy, unhurried and never upset by a bump.
  Innova: {
    ...CAR,
    accel: 6.7,
    top: 41,
    brake: 9,
    maxSteer: 0.65,
    steerRate: 2.8,
    grip: 1.09,
    turnIn: 8,
    push: 0.17,
    tail: 0.3,
    spool: 3.2,
    torque: -0.7,
    gears: 5,
    shift: 0.2,
    voice: 0.88,
    ride: { roll: 0.08, pitch: 0.036, spring: 72, damping: 9, rough: 0.0022 },
  },
  // Light on its feet, and all its power is at the top of the dial.
  City: {
    ...CAR,
    accel: 8,
    top: 47,
    brake: 10,
    maxSteer: 0.63,
    steerRate: 3.6,
    grip: 1.25,
    slipRecovery: 7.5,
    turnIn: 13.5,
    push: 0.13,
    tail: 0.3,
    spool: 10,
    torque: 0.9,
    gears: 5,
    shift: 0.13,
    voice: 1.09,
    ride: {
      roll: 0.044,
      pitch: 0.027,
      spring: 165,
      damping: 16,
      rough: 0.0026,
    },
  },
  // Sits high but corners like a hatchback, with an automatic's soft shift.
  Creta: {
    ...CAR,
    accel: 7.6,
    top: 43,
    brake: 9.8,
    maxSteer: 0.66,
    steerRate: 3.2,
    grip: 1.17,
    turnIn: 11.5,
    push: 0.16,
    tail: 0.28,
    spool: 5.5,
    torque: -0.2,
    gears: 5,
    shift: 0.22,
    voice: 0.95,
    ride: { roll: 0.066, pitch: 0.034, spring: 118, damping: 12, rough: 0.003 },
  },
  Thar: {
    ...BOLERO,
    accel: 6.9,
    top: 34,
    maxSteer: 0.68,
    steerRate: 3.2,
    steerReturn: 4.6,
    grip: 1.1,
    slipRecovery: 5,
    turnIn: 10,
    tail: 0.8,
    spool: 4,
    torque: -0.9,
    ride: { roll: 0.07, pitch: 0.05, spring: 100, damping: 7, rough: 0.007 },
  },
  // Two tonnes and a turbo: a pause, then a surge that keeps coming.
  Scorpio: {
    ...BOLERO,
    accel: 7.3,
    top: 40,
    brake: 8.6,
    steerRate: 2.4,
    grip: 1.04,
    turnIn: 6.5,
    tail: 0.5,
    spool: 1.9,
    torque: -0.3,
    voice: 0.92,
    ride: { roll: 0.1, pitch: 0.055, spring: 55, damping: 5.5, rough: 0.0035 },
  },
  Bolero: BOLERO,
  // The same jeep with a police engine, better tyres and stiffer springs.
  PatrolSUV: {
    ...BOLERO,
    accel: 7.2,
    top: 37,
    steerRate: 3,
    steerReturn: 4.6,
    grip: 1.16,
    slipRecovery: 6.5,
    turnIn: 10,
    spool: 6,
    ride: { roll: 0.06, pitch: 0.036, spring: 110, damping: 10, rough: 0.004 },
  },
  // An unmarked Scorpio with the engine it should have had.
  CIDSUV: {
    ...BOLERO,
    accel: 8.1,
    top: 43,
    brake: 9,
    steerRate: 2.9,
    steerReturn: 4.4,
    grip: 1.15,
    slipRecovery: 6.2,
    turnIn: 9,
    tail: 0.45,
    spool: 4.5,
    torque: -0.2,
    voice: 0.9,
    ride: { roll: 0.07, pitch: 0.042, spring: 90, damping: 8.5, rough: 0.0035 },
  },
  // Four tonnes of armour on big tyres: slow to wind up, hard to stop or push.
  ArmyALSV: {
    ...BOLERO,
    accel: 5.4,
    top: 31,
    brake: 7.6,
    steerRate: 2.4,
    steerReturn: 3.8,
    grip: 1.06,
    turnIn: 6.5,
    spool: 2.8,
    torque: -0.8,
    voice: 0.78,
    ride: { roll: 0.06, pitch: 0.036, spring: 70, damping: 8, rough: 0.005 },
  },
  // Thin tyres, rear drive and a column shift: gentle drifts at low speed.
  Padmini: {
    ...CAR,
    accel: 5,
    top: 30,
    brake: 7.4,
    maxSteer: 0.7,
    steerRate: 2.8,
    grip: 0.96,
    slipRecovery: 4.8,
    turnIn: 9,
    tail: 0.7,
    spool: 6,
    shift: 0.32,
    voice: 0.97,
    ride: { roll: 0.07, pitch: 0.042, spring: 80, damping: 7, rough: 0.0045 },
  },
  // The driver sits ahead of the front wheels, so it turns under the seat,
  // rocks on its springs and stands on its nose when braked.
  MarutiOmni: {
    ...CAR,
    accel: 5.2,
    top: 28,
    brake: 7.8,
    maxSteer: 0.76,
    steerRate: 3.8,
    grip: 0.97,
    slipRecovery: 5.5,
    turnIn: 13,
    tail: 0.55,
    spool: 9,
    torque: 0.3,
    voice: 1.14,
    ride: { roll: 0.09, pitch: 0.068, spring: 85, damping: 6, rough: 0.006 },
  },
  // Built to keep a patient still: strong brakes, soft springs, long body.
  Ambulance: {
    ...LORRY,
    accel: 5,
    top: 33,
    reverseTop: 5.2,
    brake: 8.4,
    hardBrake: 10.4,
    maxSteer: 0.7,
    steerRate: 2.5,
    steerReturn: 3.6,
    grip: 1,
    turnIn: 6.5,
    spool: 3.4,
    torque: -0.4,
    shift: 0.24,
    voice: 1.2,
    ride: { roll: 0.085, pitch: 0.04, spring: 48, damping: 6, rough: 0.0025 },
  },
  // Four rows of seats and the luggage on the roof: it leans, and takes a
  // while to get going.
  Traveller: {
    ...LORRY,
    accel: 4.4,
    top: 31,
    reverseTop: 5,
    brake: 7.6,
    hardBrake: 9.6,
    maxSteer: 0.7,
    steerRate: 2.3,
    steerReturn: 3.4,
    grip: 0.96,
    turnIn: 5.6,
    spool: 3,
    torque: -0.5,
    shift: 0.3,
    voice: 1.12,
    ride: { roll: 0.105, pitch: 0.045, spring: 52, damping: 5.5, rough: 0.004 },
  },
  // Two cylinders and a load of milk: slow, but it turns in its own length.
  Ace: {
    ...CAR,
    accel: 4.3,
    top: 24,
    brake: 7,
    maxSteer: 0.8,
    steerRate: 3.4,
    grip: 0.93,
    slipRecovery: 5,
    turnIn: 9.5,
    tail: 0.6,
    spool: 5,
    torque: -0.8,
    shift: 0.26,
    voice: 0.98,
    ride: { roll: 0.08, pitch: 0.05, spring: 90, damping: 6, rough: 0.0075 },
  },
  // The strongest engine on this chassis, and four tonnes of water behind it.
  FireEngine: {
    ...LORRY,
    accel: 4.6,
    top: 30,
    brake: 7.4,
    hardBrake: 9.6,
    steerRate: 2.1,
    grip: 0.9,
    turnIn: 4.6,
    spool: 3.4,
    shift: 0.3,
    voice: 0.92,
    ride: { roll: 0.08, pitch: 0.034, spring: 46, damping: 6, rough: 0.0045 },
  },
  // Loaded: everything has to be thought of one corner in advance.
  Punjab: { ...LORRY, accel: 3.2, top: 23, turnIn: 3.2, voice: 0.94 },
  // A full tank puts the weight high above the rear axle.
  WaterTanker: {
    ...LORRY,
    accel: 2.8,
    top: 21,
    brake: 5.8,
    hardBrake: 7.8,
    turnIn: 3.5,
    voice: 0.89,
    ride: { roll: 0.093, pitch: 0.041, spring: 38, damping: 5, rough: 0.004 },
  },
  // The same truck with an empty bed: livelier, and the back skips about.
  Konkan: {
    ...LORRY,
    accel: 4,
    top: 26,
    steerRate: 2,
    grip: 0.88,
    turnIn: 5,
    tail: 0.5,
    spool: 3.2,
    shift: 0.38,
    ride: { roll: 0.055, pitch: 0.035, spring: 70, damping: 5.5, rough: 0.008 },
  },
  Tractor: {
    ...LORRY,
    accel: 2.9,
    top: 9.2,
    reverseAccel: 1.7,
    reverseTop: 3.6,
    engineBrake: 1.32,
    brake: 5.2,
    hardBrake: 7.1,
    maxSteer: 0.68,
    steerRate: 2.2,
    grip: 0.95,
    turnIn: 8,
    spool: 4,
    torque: -1,
    gears: 4,
    shift: 0.3,
    voice: 0.82,
    ride: { roll: 0.03, pitch: 0.03, spring: 130, damping: 6, rough: 0.014 },
  },
  // Seven tonnes steered by the small wheels, with the bucket hung out front.
  Loader: {
    ...LORRY,
    accel: 2.5,
    top: 11,
    reverseAccel: 2.1,
    reverseTop: 5.5,
    engineBrake: 1.5,
    brake: 5.6,
    hardBrake: 7.4,
    maxSteer: 0.74,
    steerRate: 1.9,
    grip: 0.92,
    turnIn: 6,
    spool: 3,
    torque: -1,
    gears: 4,
    shift: 0.4,
    voice: 0.72,
    ride: { roll: 0.035, pitch: 0.045, spring: 95, damping: 5, rough: 0.013 },
  },
  // Two bullocks: they set off when they feel like it and stop much the same.
  BullockCart: {
    ...LORRY,
    accel: 1.36,
    top: 2.45,
    reverseAccel: 1.04,
    reverseTop: 0.97,
    brake: 2.1,
    hardBrake: 3.22,
    rolling: 0.08,
    engineBrake: 1.18,
    maxSteer: 0.77,
    steerRate: 1.54,
    steerReturn: 2.16,
    turnIn: 6,
    torque: 0,
    gears: 0,
    shift: 0,
    ride: { roll: 0.02, pitch: 0.02, spring: 60, damping: 5, rough: 0.012 },
  },
  // Long and low: thumps off the line, then takes its time to lie over.
  Avenger: {
    ...BIKE,
    accel: 7.4,
    top: 35,
    maxSteer: 0.51,
    steerRate: 2.2,
    grip: 1.03,
    slipRecovery: 7,
    turnIn: 5.5,
    tail: 0.45,
    spool: 7,
    torque: -0.6,
    shift: 0.2,
    lean: 0.5,
    voice: 0.8,
    ride: { roll: 0, pitch: 0.014, spring: 90, damping: 9, rough: 0.0025 },
  },
};

/**
 * 0..1, how fast it feels: a share of real speed, and a share of what this
 * vehicle can do, so that a rickshaw flat out is a thrill as well.
 */
export function rushOf(car: Pick<Vehicle, "userData">, speed: number) {
  const v = Math.abs(speed);
  return Math.min(
    1,
    0.65 * (v / 36) ** 1.2 + 0.35 * Math.min(1, v / specFor(car).top) ** 2,
  );
}

const fitted = new Map<string, Spec>();
/** How `car` drives. The same object every time for the same kind. */
export function specFor(car: Pick<Vehicle, "userData">): Spec {
  const u = car.userData;
  if (u?.bicycle) return SPECS.bicycle;
  if (u?.scooter) return SPECS.scooter;
  if (u?.model) {
    let spec = fitted.get(u.model);
    if (!spec) {
      const base =
        MODELS[u.model] ?? (u.truck ? LORRY : u.bike ? BIKE : SPECS.taxi);
      spec = { ...base, wheelbase: u.wheelbase ?? base.wheelbase };
      fitted.set(u.model, spec);
    }
    return spec;
  }
  if (u?.bike) return SPECS.bike;
  if (u?.cabin === "Tempo") return SPECS.tempo;
  if (u?.cabin === "Omni") return MODELS.MarutiOmni;
  // Autos are told by their short capsule.
  return (u?.half ?? 1.19) < 0.9 ? SPECS.rickshaw : SPECS.taxi;
}
