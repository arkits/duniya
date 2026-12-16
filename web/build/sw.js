// The service worker. It lets the installed game start offline. service-worker.mjs
// puts `const BUILD = { shell, precache, files }` in front of this at build time.
//
// Every build file has a content hash in its URL, so those are served from the
// cache first and one cache is shared by all versions. The page itself comes
// from the network when there is one. Only the code is fetched up front: the
// game has over 80 MB of models and textures, so they are kept as they are used.
const CACHE = "duniya";
const FONT_CSS = "https://fonts.googleapis.com";
const FONT_FILES = "https://fonts.gstatic.com";
const absolute = (path) => new URL(path, self.location.origin).href;
const shell = absolute(BUILD.shell);

/** A URL whose contents never change. */
function immutable(url) {
  if (url.origin === FONT_FILES) return true;
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/assets/") || url.searchParams.has("v"))
  );
}

// Vary only ever names Origin or Accept-Encoding here, neither of which
// changes the file.
const find = (cache, url) => cache.match(url, { ignoreVary: true });

/** Keep a copy. A full disk must not break the request being answered. */
async function keep(cache, url, response) {
  if (response.status !== 200) return;
  try {
    await cache.put(url, response);
  } catch (e) {
    console.warn("Not cached: " + url, e);
  }
}

async function install() {
  const cache = await caches.open(CACHE);
  const held = await cache.keys();
  const urls = new Set(held.map((request) => request.url));
  const paths = new Set(held.map((request) => new URL(request.url).pathname));
  const wanted = [
    ...BUILD.precache,
    // New versions of whatever this player already had.
    ...BUILD.files.filter((file) =>
      paths.has(new URL(absolute(file)).pathname),
    ),
  ];
  for (const url of new Set(wanted.map(absolute)))
    if (!urls.has(url)) await cache.add(url);
  const page = await fetch("/", { cache: "no-cache" });
  if (!page.ok) throw new Error("Page: " + page.status);
  await cache.put(shell, page);
}

/** Drop files that this build no longer uses. */
async function activate() {
  const cache = await caches.open(CACHE);
  const current = new Set(
    [BUILD.shell, ...BUILD.precache, ...BUILD.files].map(absolute),
  );
  for (const request of await cache.keys())
    if (
      new URL(request.url).origin === self.location.origin &&
      !current.has(request.url)
    )
      await cache.delete(request);
  await self.clients.claim();
}

async function page(request) {
  try {
    return await fetch(request);
  } catch (e) {
    const cached = await find(await caches.open(CACHE), shell);
    if (cached) return cached;
    throw e;
  }
}

async function file(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const cached = await find(cache, request.url);
  if (cached) return cached;
  const response = await fetch(request);
  event.waitUntil(keep(cache, request.url, response.clone()));
  return response;
}

/** Answer from the cache and refresh the copy for next time. */
async function fontCss(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const cached = await find(cache, request.url);
  const fresh = fetch(request).then(async (response) => {
    await keep(cache, request.url, response.clone());
    return response;
  });
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

/** The first visit loads before this worker exists. The page sends what it used. */
async function keepAll(urls) {
  const cache = await caches.open(CACHE);
  // One at a time, so a phone never holds all the models in memory.
  for (const url of urls) {
    const { origin } = new URL(url);
    if (origin !== FONT_CSS && !immutable(new URL(url))) continue;
    if (await find(cache, url)) continue;
    try {
      await keep(cache, url, await fetch(url, { cache: "force-cache" }));
    } catch {
      // Offline again. It is kept the next time it is used.
    }
  }
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));
self.addEventListener("message", (event) => {
  if (event.data?.type === "keep") event.waitUntil(keepAll(event.data.urls));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (immutable(url)) event.respondWith(file(event));
  else if (url.origin === FONT_CSS) event.respondWith(fontCss(event));
  else if (
    request.mode === "navigate" &&
    url.origin === self.location.origin &&
    (url.pathname === "/" || url.pathname === "/index.html")
  )
    event.respondWith(page(request));
});
