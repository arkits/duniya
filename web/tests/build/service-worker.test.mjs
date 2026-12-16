import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { serviceWorker } from "../../build/service-worker.mjs";

const ORIGIN = "https://duniya.test";

/** Runs the worker against a fake network. `store` is its cache, by URL. */
function start({ html = "page", bundled = [], files = [], store = new Map() }) {
  const listeners = {};
  const fetched = [];
  const net = { online: true };
  const fetch = async (request) => {
    const url = new URL(request.url ?? request, ORIGIN).href;
    if (!net.online) throw new TypeError("offline");
    fetched.push(url.replace(ORIGIN, ""));
    return new Response("net " + url, {
      status: url.includes("missing") ? 404 : 200,
    });
  };
  const cache = {
    keys: async () => [...store.keys()].map((url) => ({ url })),
    match: async (url) => store.get(url)?.clone(),
    put: async (url, response) => void store.set(url, response),
    add: async (url) => void store.set(url, await fetch(url)),
    delete: async ({ url }) => store.delete(url),
  };
  runInNewContext(serviceWorker({ html, bundled, files }), {
    self: {
      location: { origin: ORIGIN },
      clients: { claim: async () => {} },
      addEventListener: (type, fn) => (listeners[type] = fn),
    },
    caches: { open: async () => cache },
    fetch,
    URL,
    console,
  });
  const send = async (type, fields = {}) => {
    const waits = [];
    let answer;
    listeners[type]({
      ...fields,
      waitUntil: (p) => waits.push(p),
      respondWith: (p) => (answer = p),
    });
    const response = await answer;
    await Promise.all(waits);
    return response;
  };
  const get = (path, { mode = "cors", headers = {} } = {}) =>
    send("fetch", {
      request: {
        url: new URL(path, ORIGIN).href,
        method: "GET",
        mode,
        headers: new Headers(headers),
      },
    });
  const held = () => [...store.keys()].map((url) => url.replace(ORIGIN, ""));
  return { send, get, held, fetched, net, store };
}

test("installing keeps the page and code, not the models", async () => {
  const sw = start({ bundled: ["/assets/a.js"], files: ["/van.glb?v=1"] });
  await sw.send("install");
  assert.deepEqual(sw.fetched, ["/assets/a.js", "/"]);
  sw.net.online = false;
  const page = await sw.get("/?quality=low", { mode: "navigate" });
  assert.equal(await page.text(), `net ${ORIGIN}/`);
});

test("hashed files are kept on first use and then need no network", async () => {
  const sw = start({});
  await sw.get("/van.glb?v=1");
  sw.net.online = false;
  assert.equal((await sw.get("/van.glb?v=1")).status, 200);
  await assert.rejects(sw.get("/bus.glb?v=1"), /offline/);
});

test("errors are not kept, and unhashed or partial requests are left alone", async () => {
  const sw = start({});
  assert.equal((await sw.get("/missing.glb?v=1")).status, 404);
  assert.equal(await sw.get("/van.glb"), undefined);
  assert.equal(
    await sw.get("/a.mp3?v=1", { headers: { range: "bytes=0-" } }),
    undefined,
  );
  assert.deepEqual(sw.held(), []);
});

test("the first visit's files are kept from the page's list", async () => {
  const sw = start({});
  const urls = [
    ORIGIN + "/van.glb?v=1",
    ORIGIN + "/api",
    "https://sentry.test/x?v=1",
    "https://fonts.gstatic.com/a.woff2",
  ];
  await sw.send("message", { data: { type: "keep", urls } });
  assert.deepEqual(sw.held(), [
    "/van.glb?v=1",
    "https://fonts.gstatic.com/a.woff2",
  ]);
});

test("an update refetches only changed files the player had", async () => {
  const old = start({
    html: "old",
    bundled: ["/assets/old.js", "/assets/same.js"],
    files: ["/van.glb?v=1", "/bus.glb?v=1", "/never.glb?v=1"],
  });
  await old.send("install");
  await old.get("/van.glb?v=1");
  await old.get("/bus.glb?v=1");

  const next = start({
    html: "new",
    bundled: ["/assets/new.js", "/assets/same.js"],
    files: ["/van.glb?v=2", "/bus.glb?v=1", "/never.glb?v=2"],
    store: old.store,
  });
  await next.send("install");
  assert.deepEqual(next.fetched, ["/assets/new.js", "/van.glb?v=2", "/"]);
  // The old version is still running until it is closed.
  assert.ok(next.held().includes("/assets/old.js"));

  await next.send("activate");
  const shell = next.held().filter((url) => url.startsWith("/?v="));
  assert.equal(shell.length, 1);
  assert.deepEqual(
    next
      .held()
      .filter((url) => url !== shell[0])
      .sort(),
    ["/assets/new.js", "/assets/same.js", "/bus.glb?v=1", "/van.glb?v=2"],
  );
});
