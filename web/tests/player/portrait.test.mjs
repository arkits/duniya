import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });

for (const name of ["Kabir", "Mira"]) {
  test(
    name + " closes both lids over the cornea and reopens them",
    async () => {
      const data = await readFile(
        new URL("../../public/" + name.toLowerCase() + ".glb", import.meta.url),
      );
      const { scene } = await new GLTFLoader().parseAsync(
        new Uint8Array(data).buffer,
        "",
      );
      const skin = scene.getObjectByName(name + "_Skin");
      const g = skin.geometry;
      const blink = skin.morphTargetDictionary.blink;
      assert.equal(
        g.morphAttributes.normal[blink].count,
        g.attributes.position.count,
      );
      // Work in the sculpt's unscaled rest coordinates. Keep only the eye
      // band for ray tests, including the brow and the lower orbital rim.
      const mm = name === "Mira" ? 0.00097 : 0.001;
      const p = g.attributes.position;
      const band = [];
      for (let i = 0; i < g.index.count; i += 3) {
        const tri = g.index.array.subarray(i, i + 3);
        if (
          tri.some(
            (j) =>
              p.getZ(j) > 70 * mm && Math.abs(p.getY(j) - 1645 * mm) < 20 * mm,
          )
        )
          band.push(...tri);
      }
      g.setIndex(band);
      const head = new T.Mesh(
        g,
        new T.MeshBasicMaterial({ side: T.DoubleSide }),
      );
      const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1));
      function exposed(side, weight) {
        head.morphTargetInfluences[blink] = weight;
        let count = 0;
        for (let x = 21; x <= 45; x += 3) {
          for (let y = 1640; y <= 1649; y++) {
            ray.ray.origin.set(side * x * mm, y * mm, 0.22);
            const hit = ray.intersectObject(head)[0];
            assert.ok(hit, "gap in the orbital mesh");
            if (
              Math.abs(hit.uv.x * 2048 - 1404) < 72 &&
              Math.abs(hit.uv.y * 1536 - 830) < 72
            )
              count++;
          }
        }
        return count;
      }
      for (const side of [-1, 1]) {
        const open = exposed(side, 0);
        const mid = exposed(side, 0.62);
        assert.ok(open > 30 && mid > 0 && mid < open);
        assert.equal(exposed(side, 1), 0);
        assert.equal(exposed(side, 0), open);
      }
    },
  );
}
