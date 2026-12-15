import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { normalizePath } from "vite";

// Vite hashes bundled imports, but copies public/ verbatim. Keep the paths
// intact for the model builders and use the same URLs in JS, HTML and CSS.
export function publicAssetUrls(directory) {
  const urls = {};
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = "/" + normalizePath(relative(directory, file));
    const hash = createHash("sha256")
      .update(readFileSync(file))
      .digest("hex")
      .slice(0, 16);
    urls[path] = path + "?v=" + hash;
  }
  return urls;
}
