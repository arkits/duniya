import { createCanvas } from "@napi-rs/canvas";
import { fitJunctions as fit } from "../../web/src/world/fort-junctions.js";

export function fitJunctions(scene, posts) {
  return fit(scene, posts, createCanvas);
}
