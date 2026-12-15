import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  fitSize,
  fitTextures,
  keepFullSize,
} from "../../src/render/texture-budget.js";
import { isHandheld } from "../../src/render/device.js";

test("images shrink to the limit and keep their shape", () => {
  assert.deepEqual(fitSize(2048, 1024, 512), { width: 512, height: 256 });
  assert.deepEqual(fitSize(4096, 2, 512), { width: 512, height: 1 });
  assert.equal(fitSize(512, 512, 512), null);
  assert.equal(fitSize(64, 32, 512), null);
});

test("an image shared by several textures is shrunk once, the right way up", async () => {
  const made = [];
  globalThis.ImageBitmap = class {
    constructor(width, height) {
      Object.assign(this, { width, height });
    }
    close() {
      this.closed = true;
    }
  };
  globalThis.HTMLImageElement = class {
    width = 1024;
    height = 512;
  };
  globalThis.createImageBitmap = async (image, options) => {
    made.push(options);
    return new ImageBitmap(options.resizeWidth, options.resizeHeight);
  };
  try {
    const map = new T.Texture(new HTMLImageElement());
    const tiled = map.clone();
    const model = new T.Texture(new ImageBitmap(2048, 2048));
    model.flipY = false;
    const original = model.image;
    const sign = new T.Texture({ width: 2048, height: 2048 }); // a canvas
    const root = new T.Group();
    const atlas = new T.Texture(new ImageBitmap(2048, 2048));
    for (const t of [map, tiled, model, sign, atlas])
      root.add(
        new T.Mesh(
          new T.BufferGeometry(),
          new T.MeshStandardMaterial({ map: t }),
        ),
      );
    keepFullSize(root.children.at(-1));
    assert.equal(await fitTextures(root, 512), 2);
    assert.equal(atlas.image.width, 2048);
    assert.equal(map.image, tiled.image);
    assert.equal(map.image.width, 512);
    assert.equal(map.image.height, 256);
    assert.equal(model.image.width, 512);
    assert.ok(original.closed);
    assert.equal(sign.image.width, 2048);
    assert.deepEqual(
      made.map((o) => o.imageOrientation),
      ["flipY", "from-image"],
    );
    assert.equal(await fitTextures(root, 512), 0);
  } finally {
    delete globalThis.ImageBitmap;
    delete globalThis.HTMLImageElement;
    delete globalThis.createImageBitmap;
  }
});

test("handhelds are recognised by touch input", () => {
  assert.equal(isHandheld(undefined), false);
  assert.equal(
    isHandheld(() => ({ matches: true })),
    true,
  );
});
