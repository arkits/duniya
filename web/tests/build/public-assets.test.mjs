import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { publicAssetUrls } from "../../scripts/public-assets.mjs";

test("only changed public files get new URLs, including nested assets", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "duniya-assets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "models"));
  const van = join(dir, "models", "omni.glb");
  const image = join(dir, "texture.webp");
  writeFileSync(van, "old");
  writeFileSync(image, "same");
  const before = publicAssetUrls(dir);
  assert.match(
    before["/models/omni.glb"],
    /^\/models\/omni\.glb\?v=[a-f0-9]{16}$/,
  );
  assert.match(before["/texture.webp"], /^\/texture\.webp\?v=/);

  writeFileSync(van, "new");
  writeFileSync(image, "same");
  writeFileSync(join(dir, "extra.bin"), "added");
  const after = publicAssetUrls(dir);
  assert.notEqual(after["/models/omni.glb"], before["/models/omni.glb"]);
  assert.equal(after["/texture.webp"], before["/texture.webp"]);
  assert.match(after["/extra.bin"], /^\/extra\.bin\?v=/);
});
