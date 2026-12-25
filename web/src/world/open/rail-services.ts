// Which trains run where. scripts/mumbai/rail-net.mjs lays whole tracks and
// platforms for them, and train-routes.ts turns those into the ways they run.
// Real stations, though not all of them: at a third of the distances they would
// be closer together than a train takes to stop.
import { toWorld } from "./geo.ts";

export interface Service {
  id: "western" | "central" | "main";
  name: string;
  /** Of its line on the maps and its signs. */
  colour: number;
  /** A point that its line passes. */
  via: readonly [x: number, z: number];
  /** In the order they come along the line. `built` ones were made by hand. */
  stations: readonly { name: string; z: number; built?: boolean }[];
  /** Where trains turn round, other than at CSMT. */
  turns: readonly string[];
  /** How many of them are running. */
  trains: number;
}
const at = (name: string, lat: number, built = false) => ({
  name,
  z: toWorld(lat, 72.85).z,
  built,
});

export const SERVICES: readonly Service[] = [
  {
    id: "western",
    name: "Western line",
    colour: 0xc8443a,
    via: [926, -8040],
    stations: [
      at("Borivali", 19.229),
      at("Kandivali", 19.206),
      at("Malad", 19.187),
      at("Goregaon", 19.1648),
      at("Andheri", 19.1197),
      at("Santacruz", 19.0818),
      at("Bandra", 19.054444, true),
      at("Dadar", 19.0186),
      at("Lower Parel", 18.9955),
      at("Mumbai Central", 18.9697),
    ],
    turns: ["Borivali", "Mumbai Central"],
    trains: 11,
  },
  {
    id: "central",
    name: "Central line",
    colour: 0xd99a2b,
    via: [3664, -6658],
    stations: [
      at("Kurla", 19.0654),
      at("Ghatkopar", 19.0858),
      at("Vikhroli", 19.1113),
      at("Bhandup", 19.1431),
      at("Mulund", 19.1726),
    ],
    turns: ["Kurla", "Mulund"],
    trains: 5,
  },
  {
    id: "main",
    name: "Main line",
    colour: 0x4b86c6,
    via: [327, -1866],
    stations: [
      at("CSMT", 18.9414, true),
      at("Byculla", 18.978),
      at("Parel", 18.997),
    ],
    turns: ["Parel"],
    trains: 2,
  },
];
