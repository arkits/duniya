// node web/scripts/fleet.mjs — a single GLB with independently
// cloneable vehicle roots, a shared sign atlas and shared wheel geometry.
import { readFileSync, writeFileSync } from "node:fs";
import { createCanvas, ImageData, loadImage } from "@napi-rs/canvas";
import { Scene } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { passengerCars } from "./fleet/cars.mjs";
import { modelCars } from "./fleet/shell.ts";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { trucks, waterTanker } from "./fleet/trucks.mjs";
import { tractor } from "./fleet/tractor.mjs";
import { bullockCart } from "./fleet/cart.mjs";
import { passengerOmni } from "./fleet/van.mjs";
import { padmini } from "./fleet/padmini.mjs";
import { ambulance } from "./fleet/ambulance.mjs";
import { minibus } from "./fleet/minibus.mjs";
import { miniTruck } from "./fleet/mini-truck.mjs";
import { backhoe } from "./fleet/backhoe.mjs";
import { fireEngine } from "./fleet/fire-engine.mjs";
import { cruiser } from "./fleet/cruiser.mjs";
import { bullet } from "./fleet/bullet.mjs";

// The Blender body keeps its painted tank, plumbing and signs in one draw.
globalThis.self = globalThis;
globalThis.createImageBitmap = async (blob) => {
  const image = await loadImage(Buffer.from(await blob.arrayBuffer()));
  const { width, height } = image;
  const ctx = createCanvas(width, height).getContext("2d");
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, width, height);
};
const file = readFileSync(new URL("./fleet/water-tank.glb", import.meta.url));
const tank = await new GLTFLoader().parseAsync(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
  "",
);
const scene = new Scene();
for (const root of [
  ...passengerCars(),
  ...modelCars(),
  ...trucks(),
  tractor(),
  bullockCart(),
  passengerOmni(),
  padmini(),
  ambulance(),
  cruiser(),
  waterTanker(tank.scene.getObjectByName("WaterTank")),
  minibus(),
  fireEngine(),
  miniTruck(),
  backhoe(),
  bullet(),
]) {
  root.position.x = scene.children.length * 3.4;
  scene.add(root);
  let triangles = 0;
  root.traverse((o) => {
    if (o.isMesh) triangles += o.geometry.index.count / 3;
  });
  console.log(root.name, triangles, "triangles");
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
