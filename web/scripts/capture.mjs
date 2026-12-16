// Capture normal gameplay with the same controls as the player. No scene overrides.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const destination = process.argv[2] ?? "docs";
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const press = (key) => page.keyboard.press(key);
  const shot = async (name, delay) => {
    await page.waitForTimeout(delay);
    await page.screenshot({
      path: join(destination, name + ".jpg"),
      quality: 95,
    });
    console.log(name, await page.locator("#street").innerText());
    if (errors.length) throw new Error(errors.join("\n"));
  };
  await page.goto(process.env.GAME_URL ?? "http://127.0.0.1:5173");
  await page.click("#play");
  await page.waitForSelector("#load", { state: "detached", timeout: 60000 });
  await shot("fort-street", 850);
  await press("e");
  await press("f");
  await page.locator("#fares.on").filter({ hasText: "PICKUP" }).waitFor();
  await shot("fort-taxi", 1400);
  await press("2");
  await shot("chowpatty", 1500);
  await press("4");
  await shot("gateway", 1100);
  await press("c");
  await page.locator('#hud[data-character="Mira"]').waitFor();
  await shot("mira", 1050);
  await press("1");
  await shot("market", 1350);
  await press("c");
  await page.locator('#hud[data-character="Kabir"]').waitFor();
  await press("3");
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => parseInt(document.querySelector("#speed").textContent) > 91,
  );
  await shot("sea-link", 0);
  await page.keyboard.up("w");
} finally {
  await browser.close();
}
