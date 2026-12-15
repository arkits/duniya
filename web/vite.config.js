import { defineConfig } from "vite";
import { sentryVitePlugin } from "@sentry/vite-plugin";

// Vercel sets VERCEL_* during its builds. Source maps are only generated and
// uploaded when the Sentry build credentials are present, then deleted from
// dist so they are never served.
const env = process.env;
const release = env.VERCEL_GIT_COMMIT_SHA;
const upload = env.SENTRY_AUTH_TOKEN && env.SENTRY_ORG && env.SENTRY_PROJECT;

export default defineConfig({
  define: {
    __RELEASE__: JSON.stringify(release ?? ""),
    __DEPLOY_ENV__: JSON.stringify(env.VERCEL_ENV ?? "local"),
  },
  build: { sourcemap: upload ? "hidden" : false },
  plugins: upload
    ? [
        sentryVitePlugin({
          org: env.SENTRY_ORG,
          project: env.SENTRY_PROJECT,
          authToken: env.SENTRY_AUTH_TOKEN,
          release: { name: release },
          sourcemaps: { filesToDeleteAfterUpload: ["dist/**/*.map"] },
          telemetry: false,
        }),
      ]
    : [],
});
