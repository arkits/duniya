import { chromium } from "playwright";
import assert from "node:assert/strict";
// CHROMIUM_ARGS picks the GPU backend, e.g. "--use-angle=vulkan
// --enable-features=Vulkan --ignore-gpu-blocklist" on a Linux desktop. Without
// a GPU this is far too slow to drive anywhere: CI runs smoke.mjs instead.
const gpu = process.env.CHROMIUM_ARGS?.split(/\s+/).filter(Boolean) ?? [];
const browser = await chromium.launch({
  args: [
    ...gpu,
    ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
    "--enable-unsafe-swiftshader",
  ],
});
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 720 } });
  const errors = [];
  const requests = [];
  p.on("request", (r) => requests.push(new URL(r.url())));
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto(process.env.GAME_URL || "http://127.0.0.1:5173/");
  await p.click("#play");
  await p.waitForSelector("#load", { state: "detached", timeout: 30000 });
  const snap = async (name) =>
    p.screenshot({ path: "/tmp/duniya-" + name + ".jpg" });
  await p.waitForTimeout(750);
  await p.waitForFunction(() =>
    /^\d+ FPS$/.test(document.querySelector("#fps").textContent),
  );
  const icon = await p.locator('link[rel="icon"]').getAttribute("href");
  const built = await p.locator('script[src^="/assets/"]').count();
  if (built) assert.match(icon, /^\/favicon\.svg\?v=[a-f0-9]{16}$/);
  else assert.equal(icon, "/favicon.svg");
  assert.ok((await p.request.get(new URL(icon, p.url()).href)).ok());
  await snap("start");
  await p.keyboard.press("Space");
  await p.waitForTimeout(180);
  await snap("jump");
  await p.waitForTimeout(750);
  await p.keyboard.press("r");
  await p.keyboard.press("e");
  await p.locator("#fares.on").filter({ hasText: "FOR HIRE" }).waitFor();
  await p.keyboard.press("f");
  await p.locator("#fares.on").filter({ hasText: "PICKUP" }).waitFor();
  await p.waitForTimeout(400);
  await snap("pickup");
  await p.keyboard.down("w");
  await p.waitForFunction(
    () => parseInt(document.querySelector("#speed").textContent) > 80,
  );
  await p.keyboard.up("w");
  await snap("drive");
  await p.keyboard.down("Space");
  await p.waitForFunction(
    () => parseInt(document.querySelector("#speed").textContent) === 0,
  );
  await p.keyboard.up("Space");
  await p.keyboard.press("e");
  await p.waitForFunction(
    () => document.querySelector("#speed").textContent === "",
  );
  await p.waitForSelector("#fares.on", { state: "detached" });
  await p.keyboard.press("r");
  await p.keyboard.down("Shift");
  await p.keyboard.down("w");
  await p.waitForTimeout(1500);
  await snap("run");
  await p.keyboard.up("w");
  await p.keyboard.up("Shift");
  await p.mouse.move(600, 400);
  await p.mouse.down();
  await p.mouse.move(340, 410, { steps: 4 });
  await p.mouse.up();
  await snap("sea");
  const travel = async (key, district) => {
    await p.keyboard.press(key);
    await p.waitForFunction(
      (name) => document.querySelector("#street").textContent === name,
      district,
    );
    await p.evaluate(() => new Promise(requestAnimationFrame));
  };
  for (const character of ["Kabir", "Mira"]) {
    await travel("1", "Fort District");
    if (character === "Mira") await p.keyboard.press("c");
    await p.locator('#hud[data-character="' + character + '"]').waitFor();
    await travel("2", "Girgaum Chowpatty");
    await p.keyboard.press("Space");
    await p.waitForTimeout(320);
    await snap(character + "-beach");
    await travel("4", "Apollo Bunder");
    await snap(character + "-gateway");
    await travel("3", "Bandra–Worli Sea Link");
    assert.equal(await p.locator("#fares.on").count(), 0);
    assert.ok(await p.locator("#objective").isVisible());
    await p.keyboard.down("w");
    await p.waitForFunction(
      () => parseInt(document.querySelector("#speed").textContent) > 65,
    );
    await p.keyboard.up("w");
    await snap(character + "-bike");
    await p.keyboard.down("Space");
    await p.waitForFunction(
      () => parseInt(document.querySelector("#speed").textContent) === 0,
    );
    await p.keyboard.up("Space");
    await p.keyboard.press("e");
    await p.waitForFunction(
      () => document.querySelector("#speed").textContent === "",
    );
    // E does nothing while still stepping down or knocked about by traffic.
    for (let tries = 0; tries < 10; tries++) {
      await p.keyboard.press("e");
      await p.waitForTimeout(500);
      if (await p.locator("#speed").textContent()) break;
    }
    assert.notEqual(await p.locator("#speed").textContent(), "");
    await travel("1", "Fort District");
    await p.waitForSelector("#enter:not(:empty)");
  }
  // N and the pause menu switch the same sound setting.
  const soundItem = p.locator('#pause [data-id="sound"]');
  await p.keyboard.press("n");
  await p.locator("#photo .on", { hasText: "Sound off" }).waitFor();
  await p.keyboard.press("Escape");
  await soundItem.filter({ hasText: "Sound: off" }).click();
  await soundItem.filter({ hasText: "Sound: on" }).waitFor();
  await p.keyboard.press("Escape");
  // A photo is kept, shows up in the gallery and can be deleted.
  await p.keyboard.press("p");
  await p.locator("#photo .on", { hasText: "Photo saved" }).waitFor();
  await p.keyboard.press("Escape");
  await p.click('#pause [data-id="photos"]');
  const tile = p.locator("#gallery .grid button");
  await tile.waitFor();
  await p.waitForTimeout(300);
  await snap("gallery");
  await tile.click();
  await p.waitForFunction(
    () => document.querySelector("#gallery .picture img").naturalWidth === 1200,
  );
  await p.keyboard.press("Delete");
  await p.keyboard.press("Delete");
  await p.locator("#gallery .empty").waitFor();
  assert.equal(await tile.count(), 0);
  await p.keyboard.press("Escape");
  await p.waitForSelector("#pause.open");
  if (built) {
    const origin = new URL(p.url()).origin;
    const assets = requests.filter(
      (u) =>
        u.origin === origin &&
        /\.(glb|bin|png|jpe?g|webp|svg)$/.test(u.pathname),
    );
    assert.ok(assets.some((u) => u.pathname === "/models/omni.glb"));
    for (const url of assets)
      assert.match(url.search, /^\?v=[a-f0-9]{16}$/, url.href);
  }
  assert.deepEqual(errors, []);
  console.log("Passed game smoke test");
} finally {
  await browser.close();
}
