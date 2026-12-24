import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { arsenal, bars } from "../../src/gameplay/arsenal.ts";
import { createGunShop } from "../../src/gameplay/gun-shop.ts";
import { ISSUED, ORDER, createLoadout } from "../../src/gameplay/shooting.ts";
import { arsenalModels } from "../../src/player/arsenal-models.ts";
import { displays } from "../../src/world/open/gun-store-layout.ts";
import { fromStore, gunStores } from "../../src/world/open/gun-stores.ts";

const file = (path) => new URL("../../public/" + path, import.meta.url);
async function loadArms(t) {
  globalThis.self = globalThis;
  t.after(() => delete globalThis.self);
  t.mock.method(T.TextureLoader.prototype, "load", (_, loaded) =>
    loaded(new T.Texture()),
  );
  t.mock.method(T.ImageLoader.prototype, "loadAsync", async () => ({}));
  const data = await new Response(
    readFileSync(file("models/arsenal.glb")),
  ).arrayBuffer();
  return arsenalModels((await new GLTFLoader().parseAsync(data, "")).scene);
}
// As much of an element as the price card needs.
function element() {
  const parts = {},
    classes = new Set();
  return {
    textContent: "",
    innerHTML: "",
    offsetWidth: 330,
    offsetLeft: 900,
    offsetTop: 280,
    clientWidth: 1280,
    clientHeight: 720,
    classes,
    style: { setProperty() {} },
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
    },
    setAttribute() {},
    append() {},
    querySelector: (tag) => (parts[tag] ??= element()),
  };
}

test("every weapon is named, priced, pictured and on show", () => {
  assert.deepEqual(Object.keys(arsenal).sort(), [...ORDER].sort());
  assert.deepEqual(Object.keys(displays).sort(), [...ORDER].sort());
  for (const kind of ORDER) {
    const { name, type, pitch, price, accent } = arsenal[kind];
    assert.ok(name && type && pitch && price > 0, kind);
    assert.match(accent, /^#[0-9a-f]{6}$/);
    for (const [label, share] of bars(kind))
      assert.ok(share > 0 && share <= 1, `${kind} ${label}`);
    if (!ISSUED.includes(kind))
      assert.ok(existsSync(file(`weapons/${kind}.webp`)), kind);
  }
});

test("weapons lift off the wall when looked at, and are paid for once", async (t) => {
  const arms = await loadArms(t),
    card = element();
  globalThis.document = { createElement: () => card };
  t.after(() => delete globalThis.document);
  const gear = createLoadout(),
    heard = [],
    purse = {
      earned: 1000,
      charge(n) {
        this.earned -= n;
        return n;
      },
    },
    camera = new T.PerspectiveCamera(50, 16 / 9),
    fan = new T.Object3D(),
    shop = createGunShop({
      scene: new T.Scene(),
      arms,
      atlas: new T.Texture(),
      fan,
      hud: element(),
      purse,
      gear,
      sound: (what) => heard.push(what),
    });
  const [store] = gunStores.values();
  function stand(u, v, turn, seconds = 1) {
    const at = fromStore(store, u, 0, v);
    camera.position.set(at.x, at.y + 1.5, at.z);
    camera.rotation.y = store.yaw + turn;
    for (let i = 0; i < seconds * 60; i++)
      shop.update(1 / 60, { at, yaw: store.yaw + turn, camera });
  }
  stand(0, 9, 0);
  assert.equal(shop.offer, null);
  assert.ok(shop.root.visible);
  assert.equal(shop.interact(), false);
  assert.deepEqual(heard, []);

  // Each can be looked at from the shop floor.
  for (const [kind, d] of Object.entries(displays)) {
    const far = kind === "pistol" || kind === "revolver" ? 1 : 1.2;
    stand(d.x + far * Math.sin(d.yaw), d.z + far * Math.cos(d.yaw), d.yaw, 0.1);
    assert.equal(shop.offer, kind);
  }
  assert.deepEqual(heard, ["bell"]);
  assert.ok(shop.inside > 0.5);

  const { ak, m4 } = displays;
  stand(-3.5, ak.z, Math.PI / 2);
  assert.ok(card.classes.has("on"));
  assert.equal(card.querySelector("strong").textContent, arsenal.ak.name);
  assert.ok(shop.interact());
  assert.equal(gear.slot, "ak");
  assert.equal(purse.earned, 1000 - arsenal.ak.price);
  assert.deepEqual(heard, ["bell", "buy"]);
  shop.interact();
  assert.equal(purse.earned, 1000 - arsenal.ak.price);

  // Out of reach of what is left.
  stand(-3.5, m4.z, Math.PI / 2);
  assert.equal(shop.offer, "m4");
  assert.ok(card.classes.has("dear"));
  assert.ok(shop.interact());
  assert.equal(gear.owns("m4"), false);
  assert.equal(gear.slot, "ak");
  assert.equal(purse.earned, 1000 - arsenal.ak.price);

  // What was looked at goes back on its mounts.
  stand(0, 0, Math.PI, 3);
  assert.equal(shop.offer, null);
  assert.ok(!card.classes.has("on"));
  shop.root.updateMatrixWorld(true);
  for (const { x, y, z } of [ak, m4]) {
    const home = fromStore(store, x, y, z);
    assert.ok(
      shop.root.children.some((stand) => {
        const mount = stand.children[0];
        return mount?.getWorldPosition(new T.Vector3()).distanceTo(home) < 0.01;
      }),
    );
  }
  shop.update(1 / 60, { at: null, yaw: 0, camera });
  assert.equal(shop.offer, null);
});
