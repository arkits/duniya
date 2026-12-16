import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const source = new URL("./sw.js", import.meta.url);

/** sw.js for one build: `html` is the page, `bundled` and `files` are URLs. */
export function serviceWorker({ html, bundled, files }) {
  const hash = createHash("sha256").update(html).digest("hex").slice(0, 16);
  const build = { shell: "/?v=" + hash, precache: bundled, files };
  return `const BUILD = ${JSON.stringify(build)};\n${readFileSync(source, "utf8")}`;
}

/** Emits /sw.js, listing the bundled code and the hashed public/ URLs. */
export function serviceWorkerPlugin(urls) {
  return {
    name: "duniya-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const bundled = Object.keys(bundle)
          .filter((name) => /\.(js|css)$/.test(name))
          .map((name) => "/" + name);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: serviceWorker({
            html: bundle["index.html"].source,
            bundled,
            files: Object.values(urls),
          }),
        });
      },
    },
  };
}
