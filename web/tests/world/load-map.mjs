import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createOpenWorld } from "../../src/world/open/index.ts";

const read = (url) =>
  readFileSync(new URL("../../public" + url, import.meta.url));

// Read the shipped tiles and models, leaving image decoding to the browser.
export function loadMap(t, scene = new T.Scene()) {
  t.mock.method(T.TextureLoader.prototype, "loadAsync", async (url) => {
    assert.ok(read(url).length > 0, url);
    return new T.Texture();
  });
  t.mock.method(T.ImageLoader.prototype, "loadAsync", async () => ({}));
  t.mock.method(globalThis, "fetch", async (url) => new Response(read(url)));
  globalThis.self = globalThis;
  t.after(() => {
    delete globalThis.self;
  });
  t.mock.method(T.TextureLoader.prototype, "load", (_, loaded) =>
    loaded(new T.Texture()),
  );
  t.mock.method(GLTFLoader.prototype, "loadAsync", async function (url) {
    const data = await new Response(read(url)).arrayBuffer();
    return this.parseAsync(data, "");
  });
  return createOpenWorld(scene, {
    quality: "low",
    seaMaterial: new T.MeshBasicMaterial(),
  });
}
