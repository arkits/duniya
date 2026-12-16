import { writeFileSync } from "node:fs";
import { createCanvas, ImageData } from "@napi-rs/canvas";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
globalThis.document = { createElement: () => createCanvas(1, 1) };
globalThis.ImageData = ImageData;
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
export async function save(file, ...roots) {
  const scene = new T.Scene();
  scene.add(...roots);
  for (const root of roots) {
    let tris = 0;
    root.traverse((o) => {
      if (o.isMesh)
        tris += (o.geometry.index ?? o.geometry.attributes.position).count / 3;
    });
    const box = new T.Box3().setFromObject(root, true);
    console.log(
      root.name,
      tris,
      box.min.toArray(),
      box.max.toArray(),
      root.userData,
    );
  }
  const bytes = await new GLTFExporter().parseAsync(scene, {
    binary: true,
    trs: true,
  });
  writeFileSync(
    new URL("../../public/models/" + file + ".glb", import.meta.url),
    new Uint8Array(bytes),
  );
  console.log(file, bytes.byteLength);
}
