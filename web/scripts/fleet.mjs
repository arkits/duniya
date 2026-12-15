// node web/scripts/fleet.mjs — a single GLB with independently
// cloneable vehicle roots, a shared sign atlas and shared wheel geometry.
import { writeFileSync } from "node:fs";
import { createCanvas, ImageData } from "@napi-rs/canvas";
import { Scene } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { passengerCars } from "./fleet/cars.mjs";
import { modelCars } from "./fleet/shell.ts";
import { trucks } from "./fleet/trucks.mjs";

const scene = new Scene();
for (const root of [...passengerCars(), ...modelCars(), ...trucks()]) {
  root.position.x = scene.children.length * 3.4;
  scene.add(root);
  console.log(
    root.name,
    root.children.reduce((sum, o) => sum + o.geometry.index.count / 3, 0),
    "triangles",
  );
}
globalThis.document = { createElement: () => createCanvas(1, 1) };
globalThis.ImageData = ImageData;
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const glb = await new GLTFExporter().parseAsync(scene, {
  binary: true,
  trs: true,
});
writeFileSync(
  new URL("../public/models/fleet.glb", import.meta.url),
  new Uint8Array(glb),
);
console.log(glb.byteLength, "bytes");
